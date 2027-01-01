"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { INITIAL_COURSES } from "@/data/mock/courses";
import { useStorageMode } from "@/hooks/use-storage-mode";
import { apiFetch, getApiErrorMessage } from "@/lib/api-client";
import {
  COURSES_STORAGE_KEY,
  addLessonToModule,
  addModuleToCourse,
  computeWorkspaceSummary,
  createCourseRecord,
  deleteCourseFromList,
  deleteLessonFromModule,
  deleteModuleFromCourse,
  isCourseRecordArray,
  recalculateCourse,
  toggleLessonInCourse,
  updateCourseInList,
} from "@/lib/course-service";
import { readFromStorage, writeToStorage } from "@/lib/storage";
import type {
  CourseRecord,
  CreateCourseInput,
  CreateLessonInput,
  UpdateCourseInput,
  WorkspaceCourseSummary,
} from "@/types/course";

interface CoursesContextValue {
  courses: CourseRecord[];
  summary: WorkspaceCourseSummary;
  isHydrated: boolean;
  isLoading: boolean;
  loadError: string | null;
  storageError: string | null;
  getCourse: (id: string) => CourseRecord | undefined;
  fetchCourse: (idOrSlug: string) => Promise<CourseRecord | null>;
  createCourse: (
    input: CreateCourseInput & { allowDuplicateUrl?: boolean },
  ) => Promise<CourseRecord>;
  updateCourse: (id: string, patch: UpdateCourseInput) => Promise<boolean>;
  deleteCourse: (id: string) => Promise<boolean>;
  addModule: (courseId: string, title: string) => Promise<boolean>;
  deleteModule: (courseId: string, moduleId: string) => Promise<boolean>;
  addLesson: (
    courseId: string,
    moduleId: string,
    input: CreateLessonInput,
  ) => Promise<boolean>;
  deleteLesson: (
    courseId: string,
    moduleId: string,
    lessonId: string,
  ) => Promise<boolean>;
  toggleLesson: (
    courseId: string,
    moduleId: string,
    lessonId: string,
  ) => Promise<boolean>;
  reload: () => Promise<void>;
  clearStorageError: () => void;
}

const CoursesContext = createContext<CoursesContextValue | null>(null);
const EMPTY_COURSES: CourseRecord[] = [];

// Module-level external store used ONLY when STORAGE_MODE=local
let cachedRaw: string | null | undefined = undefined;
let cachedCourses: CourseRecord[] = INITIAL_COURSES;
const listeners = new Set<() => void>();

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

function getCoursesSnapshot(): CourseRecord[] {
  if (typeof window === "undefined") {
    return INITIAL_COURSES;
  }

  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(COURSES_STORAGE_KEY);
  } catch {
    return cachedCourses;
  }

  if (raw === cachedRaw) {
    return cachedCourses;
  }

  cachedRaw = raw;
  const result = readFromStorage<CourseRecord[]>(
    COURSES_STORAGE_KEY,
    INITIAL_COURSES,
    isCourseRecordArray,
  );
  cachedCourses = result.value.map((course) =>
    recalculateCourse(course, { preservePaused: true }),
  );

  if (!result.fromStorage) {
    writeToStorage(COURSES_STORAGE_KEY, INITIAL_COURSES);
    try {
      cachedRaw = window.localStorage.getItem(COURSES_STORAGE_KEY);
    } catch {
      // Ignore storage access errors
    }
  }

  return cachedCourses;
}

function getServerCoursesSnapshot(): CourseRecord[] {
  return INITIAL_COURSES;
}

function subscribeToCourses(onStoreChange: () => void): () => void {
  listeners.add(onStoreChange);

  const handleStorage = (event: StorageEvent) => {
    if (event.key === COURSES_STORAGE_KEY || event.key === null) {
      cachedRaw = undefined;
      onStoreChange();
    }
  };

  window.addEventListener("storage", handleStorage);
  return () => {
    listeners.delete(onStoreChange);
    window.removeEventListener("storage", handleStorage);
  };
}

function subscribeNoop() {
  return () => {};
}

function toStrictCreateCoursePayload(
  input: CreateCourseInput & { allowDuplicateUrl?: boolean },
) {
  return {
    title: input.title,
    description: input.description ?? "",
    platform: input.platform,
    ...(input.courseUrl !== undefined ? { courseUrl: input.courseUrl } : {}),
    ...(input.thumbnail !== undefined ? { thumbnail: input.thumbnail } : {}),
    ...(input.instructor !== undefined ? { instructor: input.instructor } : {}),
    ...(input.category !== undefined ? { category: input.category } : {}),
    ...(input.estimatedHours !== undefined
      ? { estimatedHours: input.estimatedHours }
      : {}),
    ...(input.targetDate !== undefined ? { targetDate: input.targetDate } : {}),
    ...(input.priority !== undefined ? { priority: input.priority } : {}),
    ...(input.modules !== undefined
      ? {
          modules: input.modules.map((m) => ({
            title: m.title,
            ...(m.lessons !== undefined
              ? {
                  lessons: m.lessons.map((l) => ({
                    title: l.title,
                    ...(l.chapter !== undefined ? { chapter: l.chapter } : {}),
                    duration: l.durationKnown === false ? 0 : l.duration,
                    ...(l.durationKnown !== undefined
                      ? { durationKnown: l.durationKnown }
                      : {}),
                    ...(l.externalId !== undefined
                      ? { externalId: l.externalId }
                      : {}),
                    ...(l.sourceUrl !== undefined
                      ? { sourceUrl: l.sourceUrl }
                      : {}),
                    ...(l.type !== undefined ? { type: l.type } : {}),
                  })),
                }
              : {}),
          })),
        }
      : {}),
    ...(input.allowDuplicateUrl ? { allowDuplicateUrl: true } : {}),
  };
}

function CoursesLocalProvider({ children }: { children: React.ReactNode }) {
  const courses = useSyncExternalStore(
    subscribeToCourses,
    getCoursesSnapshot,
    getServerCoursesSnapshot,
  );
  const isHydrated = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );
  const [storageError, setStorageError] = useState<string | null>(null);

  const commit = useCallback(
    (updater: (prev: CourseRecord[]) => CourseRecord[]): boolean => {
      const current = getCoursesSnapshot();
      const next = updater(current);
      const error = writeToStorage(COURSES_STORAGE_KEY, next);
      cachedCourses = next;
      try {
        cachedRaw = window.localStorage.getItem(COURSES_STORAGE_KEY);
      } catch {
        cachedRaw = undefined;
      }
      setStorageError(error);
      emitChange();
      return error === null;
    },
    [],
  );

  const getCourse = useCallback(
    (id: string) => courses.find((course) => course.id === id),
    [courses],
  );

  const fetchCourse = useCallback(
    async (idOrSlug: string) =>
      getCoursesSnapshot().find((course) => course.id === idOrSlug) ?? null,
    [],
  );

  const createCourse = useCallback(
    async (
      input: CreateCourseInput & { allowDuplicateUrl?: boolean },
    ): Promise<CourseRecord> => {
      const current = getCoursesSnapshot();
      const created = createCourseRecord(input, current);
      const ok = commit((prev) => [created, ...prev]);
      if (!ok) {
        throw new Error("Unable to save course to browser storage.");
      }
      return created;
    },
    [commit],
  );

  const updateCourse = useCallback(
    async (id: string, patch: UpdateCourseInput) =>
      commit((prev) => updateCourseInList(prev, id, patch)),
    [commit],
  );

  const deleteCourse = useCallback(
    async (id: string) => commit((prev) => deleteCourseFromList(prev, id)),
    [commit],
  );

  const addModule = useCallback(
    async (courseId: string, title: string) =>
      commit((prev) => addModuleToCourse(prev, courseId, title)),
    [commit],
  );

  const deleteModule = useCallback(
    async (courseId: string, moduleId: string) =>
      commit((prev) => deleteModuleFromCourse(prev, courseId, moduleId)),
    [commit],
  );

  const addLesson = useCallback(
    async (courseId: string, moduleId: string, input: CreateLessonInput) =>
      commit((prev) => addLessonToModule(prev, courseId, moduleId, input)),
    [commit],
  );

  const deleteLesson = useCallback(
    async (courseId: string, moduleId: string, lessonId: string) =>
      commit((prev) =>
        deleteLessonFromModule(prev, courseId, moduleId, lessonId),
      ),
    [commit],
  );

  const toggleLesson = useCallback(
    async (courseId: string, moduleId: string, lessonId: string) =>
      commit((prev) => toggleLessonInCourse(prev, courseId, moduleId, lessonId)),
    [commit],
  );

  const reload = useCallback(async () => {
    cachedRaw = undefined;
    emitChange();
  }, []);

  const clearStorageError = useCallback(() => setStorageError(null), []);
  const summary = useMemo(() => computeWorkspaceSummary(courses), [courses]);

  const value = useMemo<CoursesContextValue>(
    () => ({
      courses,
      summary,
      isHydrated,
      isLoading: false,
      loadError: null,
      storageError,
      getCourse,
      fetchCourse,
      createCourse,
      updateCourse,
      deleteCourse,
      addModule,
      deleteModule,
      addLesson,
      deleteLesson,
      toggleLesson,
      reload,
      clearStorageError,
    }),
    [
      courses,
      summary,
      isHydrated,
      storageError,
      getCourse,
      fetchCourse,
      createCourse,
      updateCourse,
      deleteCourse,
      addModule,
      deleteModule,
      addLesson,
      deleteLesson,
      toggleLesson,
      reload,
      clearStorageError,
    ],
  );

  return (
    <CoursesContext.Provider value={value}>{children}</CoursesContext.Provider>
  );
}

function CoursesDatabaseProvider({ children }: { children: React.ReactNode }) {
  const [courses, setCourses] = useState<CourseRecord[]>(EMPTY_COURSES);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [storageError, setStorageError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const data = await apiFetch<{ ok: true; courses: CourseRecord[] }>(
        "/api/courses",
      );
      setCourses(data.courses);
    } catch (error) {
      setLoadError(getApiErrorMessage(error, "Failed to load courses."));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void apiFetch<{ ok: true; courses: CourseRecord[] }>("/api/courses")
      .then((data) => {
        if (cancelled) return;
        setCourses(data.courses);
        setLoadError(null);
      })
      .catch((error) => {
        if (cancelled) return;
        setLoadError(getApiErrorMessage(error, "Failed to load courses."));
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const replaceCourse = useCallback((updated: CourseRecord) => {
    setCourses((prev) => {
      const exists = prev.some((c) => c.id === updated.id);
      return exists
        ? prev.map((c) => (c.id === updated.id ? updated : c))
        : [updated, ...prev];
    });
  }, []);

  const getCourse = useCallback(
    (id: string) => courses.find((course) => course.id === id),
    [courses],
  );

  const fetchCourse = useCallback(
    async (idOrSlug: string): Promise<CourseRecord | null> => {
      try {
        const data = await apiFetch<{ ok: true; course: CourseRecord }>(
          `/api/courses/${encodeURIComponent(idOrSlug)}`,
        );
        replaceCourse(data.course);
        return data.course;
      } catch {
        return null;
      }
    },
    [replaceCourse],
  );

  const createCourse = useCallback(
    async (
      input: CreateCourseInput & { allowDuplicateUrl?: boolean },
    ): Promise<CourseRecord> => {
      setStorageError(null);
      try {
        const data = await apiFetch<{ ok: true; course: CourseRecord }>(
          "/api/courses",
          {
            method: "POST",
            body: JSON.stringify(toStrictCreateCoursePayload(input)),
          },
        );
        setCourses((prev) => [data.course, ...prev]);
        return data.course;
      } catch (error) {
        const message = getApiErrorMessage(error, "Failed to create course.");
        setStorageError(message);
        throw error;
      }
    },
    [],
  );

  const updateCourse = useCallback(
    async (id: string, patch: UpdateCourseInput): Promise<boolean> => {
      setStorageError(null);
      try {
        const data = await apiFetch<{ ok: true; course: CourseRecord }>(
          `/api/courses/${encodeURIComponent(id)}`,
          {
            method: "PATCH",
            body: JSON.stringify(patch),
          },
        );
        replaceCourse(data.course);
        return true;
      } catch (error) {
        setStorageError(getApiErrorMessage(error, "Failed to update course."));
        return false;
      }
    },
    [replaceCourse],
  );

  const deleteCourse = useCallback(async (id: string): Promise<boolean> => {
    setStorageError(null);
    try {
      await apiFetch<{ ok: true }>(
        `/api/courses/${encodeURIComponent(id)}`,
        { method: "DELETE" },
      );
      setCourses((prev) => prev.filter((c) => c.id !== id));
      return true;
    } catch (error) {
      setStorageError(getApiErrorMessage(error, "Failed to delete course."));
      return false;
    }
  }, []);

  const addModule = useCallback(
    async (courseId: string, title: string): Promise<boolean> => {
      setStorageError(null);
      try {
        const data = await apiFetch<{ ok: true; course: CourseRecord }>(
          `/api/courses/${encodeURIComponent(courseId)}/modules`,
          {
            method: "POST",
            body: JSON.stringify({ title }),
          },
        );
        replaceCourse(data.course);
        return true;
      } catch (error) {
        setStorageError(getApiErrorMessage(error, "Failed to add module."));
        return false;
      }
    },
    [replaceCourse],
  );

  const deleteModule = useCallback(
    async (courseId: string, moduleId: string): Promise<boolean> => {
      setStorageError(null);
      try {
        const data = await apiFetch<{ ok: true; course: CourseRecord }>(
          `/api/courses/${encodeURIComponent(courseId)}/modules/${encodeURIComponent(moduleId)}`,
          { method: "DELETE" },
        );
        replaceCourse(data.course);
        return true;
      } catch (error) {
        setStorageError(getApiErrorMessage(error, "Failed to delete module."));
        return false;
      }
    },
    [replaceCourse],
  );

  const addLesson = useCallback(
    async (
      courseId: string,
      moduleId: string,
      input: CreateLessonInput,
    ): Promise<boolean> => {
      setStorageError(null);
      try {
        const data = await apiFetch<{ ok: true; course: CourseRecord }>(
          `/api/courses/${encodeURIComponent(courseId)}/modules/${encodeURIComponent(moduleId)}/lessons`,
          {
            method: "POST",
            body: JSON.stringify({
              title: input.title,
              ...(input.chapter !== undefined ? { chapter: input.chapter } : {}),
              duration: input.durationKnown === false ? 0 : input.duration,
              ...(input.durationKnown !== undefined
                ? { durationKnown: input.durationKnown }
                : {}),
              ...(input.externalId !== undefined
                ? { externalId: input.externalId }
                : {}),
              ...(input.sourceUrl !== undefined
                ? { sourceUrl: input.sourceUrl }
                : {}),
              ...(input.type !== undefined ? { type: input.type } : {}),
            }),
          },
        );
        replaceCourse(data.course);
        return true;
      } catch (error) {
        setStorageError(getApiErrorMessage(error, "Failed to add lesson."));
        return false;
      }
    },
    [replaceCourse],
  );

  const deleteLesson = useCallback(
    async (
      courseId: string,
      moduleId: string,
      lessonId: string,
    ): Promise<boolean> => {
      setStorageError(null);
      try {
        const data = await apiFetch<{ ok: true; course: CourseRecord }>(
          `/api/courses/${encodeURIComponent(courseId)}/modules/${encodeURIComponent(moduleId)}/lessons/${encodeURIComponent(lessonId)}`,
          { method: "DELETE" },
        );
        replaceCourse(data.course);
        return true;
      } catch (error) {
        setStorageError(getApiErrorMessage(error, "Failed to delete lesson."));
        return false;
      }
    },
    [replaceCourse],
  );

  const toggleLesson = useCallback(
    async (
      courseId: string,
      moduleId: string,
      lessonId: string,
    ): Promise<boolean> => {
      const targetCourse = courses.find((c) => c.id === courseId);
      const targetModule = targetCourse?.modules.find((m) => m.id === moduleId);
      const targetLesson = targetModule?.lessons.find((l) => l.id === lessonId);
      if (!targetLesson) return false;

      setStorageError(null);
      try {
        const data = await apiFetch<{ ok: true; course: CourseRecord }>(
          `/api/courses/${encodeURIComponent(courseId)}/modules/${encodeURIComponent(moduleId)}/lessons/${encodeURIComponent(lessonId)}`,
          {
            method: "PATCH",
            body: JSON.stringify({ completed: !targetLesson.completed }),
          },
        );
        replaceCourse(data.course);
        return true;
      } catch (error) {
        setStorageError(
          getApiErrorMessage(error, "Failed to update lesson progress."),
        );
        return false;
      }
    },
    [courses, replaceCourse],
  );

  const clearStorageError = useCallback(() => setStorageError(null), []);
  const summary = useMemo(() => computeWorkspaceSummary(courses), [courses]);

  const value = useMemo<CoursesContextValue>(
    () => ({
      courses,
      summary,
      isHydrated: !isLoading,
      isLoading,
      loadError,
      storageError,
      getCourse,
      fetchCourse,
      createCourse,
      updateCourse,
      deleteCourse,
      addModule,
      deleteModule,
      addLesson,
      deleteLesson,
      toggleLesson,
      reload,
      clearStorageError,
    }),
    [
      courses,
      summary,
      isLoading,
      loadError,
      storageError,
      getCourse,
      fetchCourse,
      createCourse,
      updateCourse,
      deleteCourse,
      addModule,
      deleteModule,
      addLesson,
      deleteLesson,
      toggleLesson,
      reload,
      clearStorageError,
    ],
  );

  return (
    <CoursesContext.Provider value={value}>{children}</CoursesContext.Provider>
  );
}

export function CoursesProvider({ children }: { children: React.ReactNode }) {
  const mode = useStorageMode();
  return mode === "database" ? (
    <CoursesDatabaseProvider>{children}</CoursesDatabaseProvider>
  ) : (
    <CoursesLocalProvider>{children}</CoursesLocalProvider>
  );
}

export function useCourses(): CoursesContextValue {
  const context = useContext(CoursesContext);
  if (!context) {
    throw new Error("useCourses must be used within a CoursesProvider");
  }
  return context;
}
