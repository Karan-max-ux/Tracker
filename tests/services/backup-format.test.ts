import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BACKUP_KEY_NAMES,
  BACKUP_STORAGE_KEYS,
  buildBrowserBackup,
  compareBackupsForVerification,
  computeSha256Hex,
  restoreBackupToLocalStorage,
  validateBackupFile,
  type BackupKeyName,
  type CourseTrackBackupFile,
} from "@/lib/backup-format";

function emptyRawKeys(): Record<BackupKeyName, string | null> {
  return {
    courses: null,
    tasks: null,
    studySessions: null,
    availability: null,
    preferences: null,
    assistant: null,
    integrations: null,
  };
}

function emptyChecksums(): Record<BackupKeyName, string | null> {
  return emptyRawKeys();
}

function createMemoryStorage(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    store,
    api: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
    },
  };
}

describe("backup-format", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("buildBrowserBackup reads all 7 keys verbatim including malformed JSON", async () => {
    const malformed = "{broken-json[";
    const coursesJson = JSON.stringify([{ id: "c1", title: "DSA" }]);
    const mem = createMemoryStorage({
      [BACKUP_STORAGE_KEYS.courses]: coursesJson,
      [BACKUP_STORAGE_KEYS.tasks]: malformed,
    });
    vi.stubGlobal("window", { localStorage: mem.api });

    const backup = await buildBrowserBackup();

    expect(backup.schemaVersion).toBe(1);
    expect(backup.source).toBe("browser-local-storage");
    expect(backup.rawKeys.courses).toBe(coursesJson);
    expect(backup.rawKeys.tasks).toBe(malformed);
    expect(backup.rawKeys.studySessions).toBeNull();
    expect(backup.checksums.courses).toBe(await computeSha256Hex(coursesJson));
    expect(backup.checksums.tasks).toBe(await computeSha256Hex(malformed));
    expect(backup.checksums.studySessions).toBeNull();
    for (const key of BACKUP_KEY_NAMES) {
      expect(key in backup.rawKeys).toBe(true);
      expect(key in backup.checksums).toBe(true);
    }
  });

  it("validateBackupFile rejects invalid envelopes and detects malformed JSON & checksum mismatch", async () => {
    expect((await validateBackupFile(null)).valid).toBe(false);
    expect((await validateBackupFile({ schemaVersion: 2 })).valid).toBe(false);
    expect(
      (
        await validateBackupFile({
          schemaVersion: 1,
          source: "unknown",
          rawKeys: emptyRawKeys(),
        })
      ).valid,
    ).toBe(false);
    expect(
      (
        await validateBackupFile({
          schemaVersion: 1,
          source: "browser-local-storage",
        })
      ).valid,
    ).toBe(false);
    expect(
      (
        await validateBackupFile({
          schemaVersion: 1,
          source: "browser-local-storage",
          rawKeys: { ...emptyRawKeys(), courses: 123 },
        })
      ).valid,
    ).toBe(false);

    const coursesRaw = JSON.stringify([{ id: "c1" }]);
    const malformedTasks = "{not valid json";
    const result = await validateBackupFile({
      schemaVersion: 1,
      source: "browser-local-storage",
      exportedAt: "2026-12-31T00:00:00.000Z",
      rawKeys: {
        ...emptyRawKeys(),
        courses: coursesRaw,
        tasks: malformedTasks,
      },
      checksums: {
        ...emptyChecksums(),
        courses: "0".repeat(64),
        tasks: await computeSha256Hex(malformedTasks),
      },
    });

    expect(result.valid).toBe(true);
    const coursesKey = result.keys.find((k) => k.key === "courses")!;
    expect(coursesKey.checksumValid).toBe(false);
    expect(coursesKey.validJson).toBe(true);
    expect(coursesKey.recordCount).toBe(1);

    const tasksKey = result.keys.find((k) => k.key === "tasks")!;
    expect(tasksKey.checksumValid).toBe(true);
    expect(tasksKey.validJson).toBe(false);
    expect(result.backup?.rawKeys.tasks).toBe(malformedTasks);
  });

  it("restoreBackupToLocalStorage writes non-null keys verbatim and skips nulls", () => {
    const existingPrefs = JSON.stringify({ displayName: "Existing" });
    const mem = createMemoryStorage({
      [BACKUP_STORAGE_KEYS.preferences]: existingPrefs,
    });
    vi.stubGlobal("window", { localStorage: mem.api });

    const backup: CourseTrackBackupFile = {
      schemaVersion: 1,
      source: "browser-local-storage",
      exportedAt: "2026-12-31T00:00:00.000Z",
      rawKeys: {
        ...emptyRawKeys(),
        courses: JSON.stringify([{ id: "c1" }]),
        tasks: "{raw-malformed",
      },
      checksums: emptyChecksums(),
    };

    const res = restoreBackupToLocalStorage(backup);

    expect(res.restoredKeys).toEqual(["courses", "tasks"]);
    expect(res.skippedNullKeys).toContain("preferences");
    expect(mem.store.get(BACKUP_STORAGE_KEYS.courses)).toBe(backup.rawKeys.courses);
    expect(mem.store.get(BACKUP_STORAGE_KEYS.tasks)).toBe("{raw-malformed");
    expect(mem.store.get(BACKUP_STORAGE_KEYS.preferences)).toBe(existingPrefs);
  });

  it("compareBackupsForVerification catches single-field mutations across every entity and labels keep/copy accurately", () => {
    const baseLocal = (): Record<BackupKeyName, string | null> => ({
      courses: JSON.stringify([
        {
          id: "c1",
          title: "DSA Master",
          shortTitle: "DSA",
          description: "Core DSA",
          category: "Programming",
          instructor: "Teacher A",
          platform: "Apna College",
          courseUrl: "https://example.com/dsa",
          targetDate: "2027-02-01",
          priority: "High",
          status: "In Progress",
          isUrgent: true,
          modules: [
            {
              id: "m1",
              title: "Module 1",
              order: 0,
              defaultOpen: true,
              lessons: [
                {
                  id: "l1",
                  title: "Variables",
                  order: 0,
                  chapter: "Intro",
                  duration: 25,
                  durationKnown: true,
                  completed: true,
                  completedAt: "2026-12-20T09:00:00.000Z",
                },
                {
                  id: "l2",
                  title: "Operators",
                  order: 1,
                  chapter: "Intro",
                  duration: 0,
                  durationKnown: false,
                  completed: false,
                  completedAt: null,
                },
              ],
            },
          ],
        },
      ]),
      tasks: JSON.stringify([
        {
          id: "t1",
          title: "Solve Arrays",
          description: "10 easy",
          status: "Completed",
          priority: "High",
          dueDate: "2027-01-10",
          durationMinutes: 45,
          completedAt: "2026-12-30T18:00:00.000Z",
          courseId: "c1",
        },
      ]),
      studySessions: JSON.stringify([
        {
          id: "s1",
          title: "Morning Block",
          description: "Arrays focus",
          date: "2027-01-05",
          startTime: "09:00",
          endTime: "10:00",
          status: "Completed",
          completedAt: "2027-01-05T10:00:00.000Z",
          courseId: "c1",
          taskId: "t1",
        },
      ]),
      availability: JSON.stringify({
        weekly: [
          {
            day: "mon",
            enabled: true,
            windows: [{ id: "w1", startTime: "08:00", endTime: "11:00" }],
          },
          { day: "tue", enabled: false, windows: [] },
        ],
        commitments: [
          {
            id: "cm1",
            title: "Sleep",
            category: "Sleep",
            description: "Nightly",
            enabled: true,
            startTime: "23:00",
            endTime: "07:00",
            recurrence: "recurring",
            weekdays: ["mon", "tue"],
            startDate: "2027-01-01",
            endDate: "2027-12-31",
          },
        ],
      }),
      preferences: JSON.stringify({
        displayName: "Learner",
        timeZone: "Asia/Kolkata",
        dateFormat: "mmm",
        weekStartDay: "mon",
        dailyTargetMinutes: 120,
        weeklyTargetMinutes: 600,
        preferredStudyDays: ["mon", "wed"],
        minSessionMinutes: 30,
        preferredSessionMinutes: 60,
        maxSessionMinutes: 120,
        shortBreakMinutes: 10,
        longBreakMinutes: 20,
        longBreakFrequency: 2,
        preferredStartTime: "08:00",
        preferredEndTime: "22:00",
        studyTimePreference: "morning",
        focusPreference: "deep",
        schedulingStrategy: "balanced",
        allowMultipleSessionsPerDay: true,
        allowWeekendStudy: true,
        defaultCoursePriority: "medium",
        density: "comfortable",
        notifications: { overdueTasks: true, upcomingDeadlines: true },
      }),
      integrations: JSON.stringify({
        preferredImportPlatform: "Apna College",
        autoDetectPlatformFromUrl: true,
        showManualFallbackTips: true,
        dismissedNotices: ["n1"],
      }),
      assistant: JSON.stringify([
        {
          id: "cv1",
          title: "Plan Week",
          messages: [
            {
              id: "msg1",
              role: "assistant",
              content: "Focus on Arrays.",
              status: "complete",
              sourceMode: "local-fallback",
              errorMessage: "",
              planCard: {
                title: "Plan",
                totalLabel: "60 min",
                items: [{ id: "pi1", title: "Arrays", durationLabel: "60 min", courseId: "c1" }],
              },
              actionProposals: [
                {
                  id: "p1",
                  kind: "create_session",
                  status: "pending",
                  label: "Schedule",
                  summary: "DSA session",
                  payload: { title: "DSA", date: "2027-01-06", startTime: "09:00", endTime: "10:00", courseId: "c1", taskId: "t1" },
                },
              ],
            },
          ],
        },
      ]),
    });

    const baseDb = (): Record<BackupKeyName, string | null> => {
      const local = baseLocal();
      const courses = JSON.parse(local.courses!) as Array<Record<string, unknown>>;
      const tasks = JSON.parse(local.tasks!) as Array<Record<string, unknown>>;
      const sessions = JSON.parse(local.studySessions!) as Array<Record<string, unknown>>;
      const avail = JSON.parse(local.availability!) as { commitments: Array<Record<string, unknown>> };
      const convs = JSON.parse(local.assistant!) as Array<Record<string, unknown>>;
      // Simulate DB-generated IDs distinct from clientId
      const c = courses[0];
      c.clientId = c.id;
      c.id = "db-course-1";
      const t = tasks[0];
      t.clientId = t.id;
      t.id = "db-task-1";
      t.courseId = "db-course-1";
      const s = sessions[0];
      s.clientId = s.id;
      s.id = "db-sess-1";
      s.courseId = "db-course-1";
      s.taskId = "db-task-1";
      avail.commitments[0].clientId = avail.commitments[0].id;
      avail.commitments[0].id = "db-cm-1";
      const cv = convs[0];
      cv.clientId = cv.id;
      cv.id = "db-cv-1";
      const msg = (cv.messages as Array<Record<string, unknown>>)[0];
      msg.clientId = msg.id;
      msg.id = "db-msg-1";
      (msg.planCard as { items: Array<{ courseId: string }> }).items[0].courseId = "db-course-1";
      const propPayload = (msg.actionProposals as Array<{ payload: { courseId: string; taskId: string } }>)[0].payload;
      propPayload.courseId = "db-course-1";
      propPayload.taskId = "db-task-1";
      return {
        ...local,
        courses: JSON.stringify(courses),
        tasks: JSON.stringify(tasks),
        studySessions: JSON.stringify(sessions),
        availability: JSON.stringify(avail),
        assistant: JSON.stringify(convs),
      };
    };

    // Baseline exact match across all 8 entities (with remapped DB IDs)
    const baseline = compareBackupsForVerification(baseLocal(), baseDb());
    expect(baseline.matches).toBe(8);
    expect(baseline.mismatches).toBe(0);
    expect(baseline.keptExisting).toBe(0);
    expect(baseline.copied).toBe(0);
    expect(baseline.counts.modules).toEqual({ local: 1, db: 1 });

    const mutateDbAndCheck = (
      mutate: (db: Record<BackupKeyName, string | null>) => void,
      expectedEntity: string,
      expectedToken: string,
    ) => {
      const db = baseDb();
      mutate(db);
      const report = compareBackupsForVerification(baseLocal(), db);
      const diff = report.diffs.find((d) => d.entity === expectedEntity);
      expect(diff?.status).toBe("mismatch");
      expect(diff?.mismatches.some((item) => item.includes(expectedToken))).toBe(true);
    };

    // Module title/order/defaultOpen
    mutateDbAndCheck((db) => {
      const arr = JSON.parse(db.courses!);
      arr[0].modules[0].title = "Renamed Module";
      db.courses = JSON.stringify(arr);
    }, "Course", "module[m1].title");
    mutateDbAndCheck((db) => {
      const arr = JSON.parse(db.courses!);
      arr[0].modules[0].order = 3;
      db.courses = JSON.stringify(arr);
    }, "Course", "module[m1].order");
    mutateDbAndCheck((db) => {
      const arr = JSON.parse(db.courses!);
      arr[0].modules[0].defaultOpen = false;
      db.courses = JSON.stringify(arr);
    }, "Course", "module[m1].defaultOpen");

    // Lesson: title, order, chapter, duration, durationKnown, completed, completedAt
    mutateDbAndCheck((db) => {
      const arr = JSON.parse(db.courses!);
      arr[0].modules[0].lessons[0].title = "Vars Renamed";
      db.courses = JSON.stringify(arr);
    }, "Course", "lesson[l1].title");
    mutateDbAndCheck((db) => {
      const arr = JSON.parse(db.courses!);
      arr[0].modules[0].lessons[0].order = 5;
      db.courses = JSON.stringify(arr);
    }, "Course", "lesson[l1].order");
    mutateDbAndCheck((db) => {
      const arr = JSON.parse(db.courses!);
      arr[0].modules[0].lessons[0].chapter = "Different Chapter";
      db.courses = JSON.stringify(arr);
    }, "Course", "lesson[l1].chapter");
    mutateDbAndCheck((db) => {
      const arr = JSON.parse(db.courses!);
      arr[0].modules[0].lessons[0].duration = 99;
      db.courses = JSON.stringify(arr);
    }, "Course", "lesson[l1].duration");
    mutateDbAndCheck((db) => {
      const arr = JSON.parse(db.courses!);
      arr[0].modules[0].lessons[1].durationKnown = true;
      db.courses = JSON.stringify(arr);
    }, "Course", "lesson[l2].durationKnown");
    mutateDbAndCheck((db) => {
      const arr = JSON.parse(db.courses!);
      arr[0].modules[0].lessons[0].completed = false;
      db.courses = JSON.stringify(arr);
    }, "Course", "lesson[l1].completed");
    mutateDbAndCheck((db) => {
      const arr = JSON.parse(db.courses!);
      arr[0].modules[0].lessons[0].completedAt = "2026-12-25T09:00:00.000Z";
      db.courses = JSON.stringify(arr);
    }, "Course", "lesson[l1].completedAt");

    // Links: task -> course, session -> course, session -> task
    mutateDbAndCheck((db) => {
      const arr = JSON.parse(db.tasks!);
      arr[0].courseId = undefined;
      db.tasks = JSON.stringify(arr);
    }, "Task", "courseId");
    mutateDbAndCheck((db) => {
      const arr = JSON.parse(db.studySessions!);
      arr[0].courseId = undefined;
      db.studySessions = JSON.stringify(arr);
    }, "StudySession", "courseId");
    mutateDbAndCheck((db) => {
      const arr = JSON.parse(db.studySessions!);
      arr[0].taskId = undefined;
      db.studySessions = JSON.stringify(arr);
    }, "StudySession", "taskId");

    // Availability windows
    mutateDbAndCheck((db) => {
      const obj = JSON.parse(db.availability!);
      obj.weekly[0].windows[0].endTime = "12:00";
      db.availability = JSON.stringify(obj);
    }, "Availability", "mon.windows");

    // Commitments
    mutateDbAndCheck((db) => {
      const obj = JSON.parse(db.availability!);
      obj.commitments[0].weekdays = ["mon"];
      db.availability = JSON.stringify(obj);
    }, "Commitment", "weekdays");

    // Preferences
    mutateDbAndCheck((db) => {
      const obj = JSON.parse(db.preferences!);
      obj.density = "compact";
      db.preferences = JSON.stringify(obj);
    }, "Preferences", "density");

    // Integration preferences
    mutateDbAndCheck((db) => {
      const obj = JSON.parse(db.integrations!);
      obj.autoDetectPlatformFromUrl = false;
      db.integrations = JSON.stringify(obj);
    }, "IntegrationPreferences", "autoDetectPlatformFromUrl");

    // Assistant message content & remapped proposal link
    mutateDbAndCheck((db) => {
      const arr = JSON.parse(db.assistant!);
      arr[0].messages[0].content = "Different advice.";
      db.assistant = JSON.stringify(arr);
    }, "Conversation", "message[msg1].content");
    mutateDbAndCheck((db) => {
      const arr = JSON.parse(db.assistant!);
      arr[0].messages[0].actionProposals[0].payload.taskId = "db-other-task";
      db.assistant = JSON.stringify(arr);
    }, "Conversation", "message[msg1].actionProposals");

    // Keep & Copy labels (NEVER false matches)
    const dbKeepCopy = baseDb();
    const tasksKc = JSON.parse(dbKeepCopy.tasks!) as Array<Record<string, unknown>>;
    tasksKc[0].title = "Kept DB Title";
    dbKeepCopy.tasks = JSON.stringify(tasksKc);

    const coursesKc = JSON.parse(dbKeepCopy.courses!) as Array<Record<string, unknown>>;
    coursesKc.push({
      ...coursesKc[0],
      id: "db-course-copy-2",
      clientId: "c1-copy-2",
      title: "Copied Course",
    });
    dbKeepCopy.courses = JSON.stringify(coursesKc);

    const kcReport = compareBackupsForVerification(baseLocal(), dbKeepCopy, {
      "tasks:t1": "keep",
      "courses:c1": "copy",
    });
    expect(kcReport.keptExisting).toBe(1);
    expect(kcReport.copied).toBe(2); // original c1 + c1-copy-2
    expect(kcReport.diffs.find((d) => d.recordKey === "t1")?.status).toBe("kept-existing");
    expect(kcReport.diffs.find((d) => d.recordKey === "c1")?.status).toBe("copied");
    expect(kcReport.diffs.find((d) => d.recordKey === "c1-copy-2")?.status).toBe("copied");
    // Ensure keep/copy records are NEVER counted in matches
    expect(kcReport.diffs.filter((d) => d.status === "match").map((d) => d.recordKey)).not.toEqual(
      expect.arrayContaining(["t1", "c1", "c1-copy-2"]),
    );
  });

  it("compareBackupsForVerification compares key fields, not just counts", () => {
    const localRaw = {
      ...emptyRawKeys(),
      courses: JSON.stringify([
        {
          id: "c-match",
          title: "Exact Course",
          platform: "Apna College",
          courseUrl: "https://example.com/1",
          targetDate: "2027-02-01",
          priority: "High",
          modules: [
            {
              id: "m1",
              lessons: [
                { id: "l1", chapter: "Ch 1", durationKnown: false, completed: true },
                { id: "l2", durationKnown: true, completed: false },
              ],
            },
          ],
        },
        {
          id: "c-diff",
          title: "Local Title",
          platform: "Udemy",
          courseUrl: "",
          targetDate: "2027-03-01",
          priority: "Medium",
          modules: [
            {
              id: "m2",
              lessons: [
                { id: "l3", chapter: "Ch A", durationKnown: true, completed: true },
              ],
            },
          ],
        },
        {
          id: "c-missing",
          title: "Missing Course",
          platform: "Other",
          courseUrl: "",
          targetDate: "2027-04-01",
          priority: "Low",
          modules: [],
        },
      ]),
      tasks: JSON.stringify([
        { id: "t1", title: "Task 1", status: "Pending", priority: "High", dueDate: "2027-01-10" },
      ]),
      studySessions: JSON.stringify([
        { id: "s1", title: "Session 1", date: "2027-01-05", startTime: "09:00", endTime: "10:00", status: "Scheduled" },
      ]),
      availability: JSON.stringify({
        weekly: [],
        commitments: [
          { id: "cm1", title: "Sleep", category: "Sleep", startTime: "23:00", endTime: "07:00", recurrence: "recurring" },
        ],
      }),
      assistant: JSON.stringify([
        { id: "cv1", title: "Chat 1", messages: [{ id: "m1" }] },
      ]),
    };

    const dbRaw = {
      ...emptyRawKeys(),
      courses: JSON.stringify([
        {
          id: "db-c-match",
          clientId: "c-match",
          title: "Exact Course",
          shortTitle: "Exact Course",
          platform: "Apna College",
          courseUrl: "https://example.com/1",
          targetDate: "2027-02-01",
          priority: "High",
          modules: [
            {
              id: "db-m1",
              lessons: [
                { id: "db-l1", chapter: "Ch 1", durationKnown: false, completed: true },
                { id: "db-l2", durationKnown: true, completed: false },
              ],
            },
          ],
        },
        {
          id: "db-c-diff",
          clientId: "c-diff",
          title: "Changed Title",
          platform: "Udemy",
          courseUrl: "",
          targetDate: "2027-03-01",
          priority: "Low",
          modules: [
            {
              id: "db-m2",
              lessons: [
                { id: "db-l3", durationKnown: false, completed: false },
              ],
            },
          ],
        },
        {
          id: "db-c-extra",
          clientId: "c-extra",
          title: "Extra Course",
          platform: "Other",
          courseUrl: "",
          targetDate: "2027-05-01",
          priority: "Low",
          modules: [],
        },
      ]),
      tasks: JSON.stringify([
        { id: "db-t1", clientId: "t1", title: "Task 1", status: "Pending", priority: "Low", dueDate: "2027-01-10" },
      ]),
      studySessions: JSON.stringify([
        { id: "db-s1", clientId: "s1", title: "Session 1", date: "2027-01-05", startTime: "09:00", endTime: "10:00", status: "Scheduled" },
      ]),
      availability: JSON.stringify({
        weekly: [],
        commitments: [
          { id: "db-cm1", clientId: "cm1", title: "Sleep", category: "Sleep", startTime: "23:00", endTime: "07:00", recurrence: "recurring" },
        ],
      }),
      assistant: JSON.stringify([
        { id: "db-cv1", clientId: "cv1", title: "Chat 1", messages: [{ id: "db-m1" }] },
      ]),
    };

    const report = compareBackupsForVerification(localRaw, dbRaw);

    expect(report.matches).toBe(5); // c-match, s1, availability weekly, cm1, cv1
    expect(report.mismatches).toBe(2); // c-diff, t1
    expect(report.missingInDb).toBe(1); // c-missing
    expect(report.extraInDb).toBe(1); // c-extra

    const courseDiff = report.diffs.find((d) => d.recordKey === "c-diff")!;
    expect(courseDiff.mismatches).toEqual(
      expect.arrayContaining([
        "title",
        "priority",
        "lesson[l3].chapter",
        "lesson[l3].durationKnown",
        "lesson[l3].completed",
      ]),
    );
    const taskDiff = report.diffs.find((d) => d.recordKey === "t1")!;
    expect(taskDiff.mismatches).toEqual(["priority"]);
  });
});
