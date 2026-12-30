"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { INITIAL_COURSES } from "@/data/mock/courses";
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
  storageError: string | null;
  getCourse: (id: string) => CourseRecord | undefined;
  createCourse: (input: CreateCourseInput) => CourseRecord;
  updateCourse: (id: string, patch: UpdateCourseInput) => void;
  deleteCourse: (id: string) => void;
  addModule: (courseId: string, title: string) => void;
  deleteModule: (courseId: string, moduleId: string) => void;
  addLesson: (
    courseId: string,
    moduleId: string,
    input: CreateLessonInput,
  ) => void;
  deleteLesson: (courseId: string, moduleId: string, lessonId: string) => void;
  toggleLesson: (courseId: string, moduleId: string, lessonId: string) => void;
  clearStorageError: () => void;
}

const CoursesContext = createContext<CoursesContextValue | null>(null);

// Module-level external store for localStorage synchronization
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
  cachedCourses = result.value;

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

export function CoursesProvider({ children }: { children: React.ReactNode }) {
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
    (updater: (prev: CourseRecord[]) => CourseRecord[]) => {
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
    },
    [],
  );

  const getCourse = useCallback(
    (id: string) => courses.find((course) => course.id === id),
    [courses],
  );

  const createCourse = useCallback(
    (input: CreateCourseInput): CourseRecord => {
      const current = getCoursesSnapshot();
      const created = createCourseRecord(input, current);
      commit((prev) => [created, ...prev]);
      return created;
    },
    [commit],
  );

  const updateCourse = useCallback(
    (id: string, patch: UpdateCourseInput) => {
      commit((prev) => updateCourseInList(prev, id, patch));
    },
    [commit],
  );

  const deleteCourse = useCallback(
    (id: string) => {
      commit((prev) => deleteCourseFromList(prev, id));
    },
    [commit],
  );

  const addModule = useCallback(
    (courseId: string, title: string) => {
      commit((prev) => addModuleToCourse(prev, courseId, title));
    },
    [commit],
  );

  const deleteModule = useCallback(
    (courseId: string, moduleId: string) => {
      commit((prev) => deleteModuleFromCourse(prev, courseId, moduleId));
    },
    [commit],
  );

  const addLesson = useCallback(
    (courseId: string, moduleId: string, input: CreateLessonInput) => {
      commit((prev) => addLessonToModule(prev, courseId, moduleId, input));
    },
    [commit],
  );

  const deleteLesson = useCallback(
    (courseId: string, moduleId: string, lessonId: string) => {
      commit((prev) =>
        deleteLessonFromModule(prev, courseId, moduleId, lessonId),
      );
    },
    [commit],
  );

  const toggleLesson = useCallback(
    (courseId: string, moduleId: string, lessonId: string) => {
      commit((prev) => toggleLessonInCourse(prev, courseId, moduleId, lessonId));
    },
    [commit],
  );

  const clearStorageError = useCallback(() => setStorageError(null), []);

  const summary = useMemo(() => computeWorkspaceSummary(courses), [courses]);

  const value = useMemo<CoursesContextValue>(
    () => ({
      courses,
      summary,
      isHydrated,
      storageError,
      getCourse,
      createCourse,
      updateCourse,
      deleteCourse,
      addModule,
      deleteModule,
      addLesson,
      deleteLesson,
      toggleLesson,
      clearStorageError,
    }),
    [
      courses,
      summary,
      isHydrated,
      storageError,
      getCourse,
      createCourse,
      updateCourse,
      deleteCourse,
      addModule,
      deleteModule,
      addLesson,
      deleteLesson,
      toggleLesson,
      clearStorageError,
    ],
  );

  return (
    <CoursesContext.Provider value={value}>{children}</CoursesContext.Provider>
  );
}

export function useCourses(): CoursesContextValue {
  const context = useContext(CoursesContext);
  if (!context) {
    throw new Error("useCourses must be used within a CoursesProvider");
  }
  return context;
}
