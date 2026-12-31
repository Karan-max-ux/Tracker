export const BACKUP_STORAGE_KEYS = {
  courses: "coursetrack:courses:v1",
  tasks: "coursetrack:tasks:v1",
  studySessions: "coursetrack:study-sessions:v1",
  availability: "coursetrack:availability:v1",
  preferences: "coursetrack:preferences:v1",
  assistant: "coursetrack:assistant:v1",
  integrations: "coursetrack:integrations:v1",
} as const;

export type BackupKeyName = keyof typeof BACKUP_STORAGE_KEYS;

export const BACKUP_KEY_NAMES: readonly BackupKeyName[] = [
  "courses",
  "tasks",
  "studySessions",
  "availability",
  "preferences",
  "assistant",
  "integrations",
];

export const BACKUP_KEY_LABELS: Record<BackupKeyName, string> = {
  courses: "Courses",
  tasks: "Tasks",
  studySessions: "Study Sessions",
  availability: "Availability & Commitments",
  preferences: "Preferences",
  assistant: "AI Assistant History",
  integrations: "Integration Preferences",
};

export interface CourseTrackBackupFile {
  schemaVersion: 1;
  source: "browser-local-storage" | "database";
  exportedAt: string;
  rawKeys: Record<BackupKeyName, string | null>;
  checksums: Record<BackupKeyName, string | null>;
}

export interface BackupKeyInspection {
  key: BackupKeyName;
  storageKey: string;
  present: boolean;
  validJson: boolean;
  checksumValid: boolean;
  recordCount: number | null;
  error?: string;
}

export interface BackupValidationResult {
  valid: boolean;
  error?: string;
  backup?: CourseTrackBackupFile;
  keys: BackupKeyInspection[];
}

export type ConflictResolutionChoice = "keep" | "overwrite" | "copy";

export interface ImportInvalidRecord {
  key: BackupKeyName;
  index: number | null;
  recordId?: string;
  reason: string;
  rawPreview: string;
}

export interface ImportWarning {
  code:
    | "SHARED_URL"
    | "SLUG_COLLISION"
    | "ORPHAN_REFERENCE"
    | "STREAMING_RECOVERED"
    | "CHECKSUM_MISMATCH"
    | "INVALID_KEY_JSON";
  key: BackupKeyName;
  recordId?: string;
  message: string;
}

export interface ImportConflictItem {
  conflictKey: string; // e.g. "courses:cid-1", "tasks:task-1", "preferences:singleton"
  key: BackupKeyName;
  clientId: string;
  label: string;
  allowedChoices: ConflictResolutionChoice[];
  existingSummary: string;
  incomingSummary: string;
}

export interface ImportEntityCounts {
  courses: number;
  modules: number;
  lessons: number;
  lessonsWithChapter: number;
  lessonsUnknownDuration: number;
  tasks: number;
  studySessions: number;
  availabilityDays: number;
  availabilityWindows: number;
  commitments: number;
  overnightCommitments: number;
  preferencesPresent: boolean;
  integrationPreferencesPresent: boolean;
  conversations: number;
  messages: number;
  remappableRefs: number;
}

export interface ImportPreviewReport {
  idempotencyKey: string;
  counts: ImportEntityCounts;
  warnings: ImportWarning[];
  invalidRecords: ImportInvalidRecord[];
  conflicts: ImportConflictItem[];
  willCreate: Record<string, number>;
  willSkipIdentical: Record<string, number>;
}

export interface ImportCommitSummary {
  idempotencyKey: string;
  alreadyImported: boolean;
  created: Record<string, number>;
  updated: Record<string, number>;
  copied: Record<string, number>;
  skippedIdentical: Record<string, number>;
  keptExisting: Record<string, number>;
  remappedRefs: number;
  invalidCount: number;
  warnings: ImportWarning[];
  invalidRecords: ImportInvalidRecord[];
}

export type VerificationDiffStatus =
  | "match"
  | "mismatch"
  | "kept-existing"
  | "copied"
  | "missing-in-db"
  | "extra-in-db";

export interface VerificationFieldDiff {
  entity: string;
  recordKey: string;
  label: string;
  status: VerificationDiffStatus;
  mismatches: string[];
}

export interface VerificationReport {
  matches: number;
  mismatches: number;
  keptExisting: number;
  copied: number;
  missingInDb: number;
  extraInDb: number;
  diffs: VerificationFieldDiff[];
  counts: {
    courses: { local: number; db: number };
    modules: { local: number; db: number };
    lessons: { local: number; db: number };
    tasks: { local: number; db: number };
    studySessions: { local: number; db: number };
    commitments: { local: number; db: number };
    conversations: { local: number; db: number };
    messages: { local: number; db: number };
  };
}

export const VERCEL_SAFE_REQUEST_BYTES = 4 * 1024 * 1024; // 4 MB margin below Vercel's 4.5 MB default limit

/**
 * Computes exact UTF-8 byte length of a JSON-serialized payload.
 */
export function measureJsonBytes(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).length;
}

/**
 * Computes lowercase SHA-256 hex digest using Web Crypto (works in browser & Node).
 */
export async function computeSha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Reads all seven CourseTrack localStorage keys verbatim (preserving even
 * malformed raw strings so nothing is ever lost or silently dropped).
 */
export async function buildBrowserBackup(): Promise<CourseTrackBackupFile> {
  if (typeof window === "undefined") {
    throw new Error("Browser backup requires a browser environment.");
  }

  const rawKeys = {} as Record<BackupKeyName, string | null>;
  const checksums = {} as Record<BackupKeyName, string | null>;

  for (const key of BACKUP_KEY_NAMES) {
    const storageKey = BACKUP_STORAGE_KEYS[key];
    let raw: string | null = null;
    try {
      raw = window.localStorage.getItem(storageKey);
    } catch {
      raw = null;
    }
    rawKeys[key] = raw;
    checksums[key] = raw === null ? null : await computeSha256Hex(raw);
  }

  return {
    schemaVersion: 1,
    source: "browser-local-storage",
    exportedAt: new Date().toISOString(),
    rawKeys,
    checksums,
  };
}

function estimateRawRecordCount(key: BackupKeyName, parsed: unknown): number | null {
  if (key === "courses" || key === "tasks" || key === "studySessions" || key === "assistant") {
    return Array.isArray(parsed) ? parsed.length : null;
  }
  if (key === "availability") {
    if (parsed && typeof parsed === "object") {
      const obj = parsed as { commitments?: unknown };
      return Array.isArray(obj.commitments) ? obj.commitments.length : 0;
    }
    return null;
  }
  if (key === "preferences" || key === "integrations") {
    return parsed && typeof parsed === "object" ? 1 : null;
  }
  return null;
}

export async function validateBackupFile(
  candidate: unknown,
): Promise<BackupValidationResult> {
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
    return {
      valid: false,
      error: "Backup file must be a JSON object.",
      keys: [],
    };
  }

  const obj = candidate as Record<string, unknown>;
  if (obj.schemaVersion !== 1) {
    return {
      valid: false,
      error: "Unsupported backup schemaVersion (expected 1).",
      keys: [],
    };
  }

  if (obj.source !== "browser-local-storage" && obj.source !== "database") {
    return {
      valid: false,
      error: "Invalid backup source metadata.",
      keys: [],
    };
  }

  if (!obj.rawKeys || typeof obj.rawKeys !== "object" || Array.isArray(obj.rawKeys)) {
    return {
      valid: false,
      error: "Backup is missing the rawKeys object.",
      keys: [],
    };
  }

  const rawKeysObj = obj.rawKeys as Record<string, unknown>;
  const checksumsObj =
    obj.checksums && typeof obj.checksums === "object" && !Array.isArray(obj.checksums)
      ? (obj.checksums as Record<string, unknown>)
      : {};

  const rawKeys = {} as Record<BackupKeyName, string | null>;
  const checksums = {} as Record<BackupKeyName, string | null>;
  const keys: BackupKeyInspection[] = [];

  for (const key of BACKUP_KEY_NAMES) {
    const val = rawKeysObj[key];
    if (val === undefined || val === null) {
      rawKeys[key] = null;
      checksums[key] = null;
      keys.push({
        key,
        storageKey: BACKUP_STORAGE_KEYS[key],
        present: false,
        validJson: true,
        checksumValid: true,
        recordCount: null,
      });
      continue;
    }

    if (typeof val !== "string") {
      return {
        valid: false,
        error: `Backup rawKeys.${key} must be a string or null.`,
        keys: [],
      };
    }

    const actualChecksum = await computeSha256Hex(val);
    const expectedChecksum =
      typeof checksumsObj[key] === "string" ? (checksumsObj[key] as string) : null;
    const checksumValid = !expectedChecksum || expectedChecksum === actualChecksum;

    let validJson = true;
    let recordCount: number | null = null;
    let error: string | undefined;

    try {
      const parsed: unknown = JSON.parse(val);
      recordCount = estimateRawRecordCount(key, parsed);
    } catch {
      validJson = false;
      error = "Raw value is not valid JSON (preserved verbatim in backup).";
    }

    if (!checksumValid && !error) {
      error = "SHA-256 checksum does not match backup metadata.";
    }

    rawKeys[key] = val;
    checksums[key] = expectedChecksum ?? actualChecksum;
    keys.push({
      key,
      storageKey: BACKUP_STORAGE_KEYS[key],
      present: true,
      validJson,
      checksumValid,
      recordCount,
      ...(error ? { error } : {}),
    });
  }

  return {
    valid: true,
    backup: {
      schemaVersion: 1,
      source: obj.source,
      exportedAt:
        typeof obj.exportedAt === "string"
          ? obj.exportedAt
          : new Date().toISOString(),
      rawKeys,
      checksums,
    },
    keys,
  };
}

/**
 * Restores raw backup values back into localStorage verbatim.
 * Only call after explicit user confirmation.
 */
export function restoreBackupToLocalStorage(backup: CourseTrackBackupFile): {
  restoredKeys: BackupKeyName[];
  skippedNullKeys: BackupKeyName[];
} {
  if (typeof window === "undefined") {
    throw new Error("Restore requires a browser environment.");
  }

  const restoredKeys: BackupKeyName[] = [];
  const skippedNullKeys: BackupKeyName[] = [];

  for (const key of BACKUP_KEY_NAMES) {
    const raw = backup.rawKeys[key];
    if (raw === null) {
      skippedNullKeys.push(key);
      continue;
    }
    window.localStorage.setItem(BACKUP_STORAGE_KEYS[key], raw);
    restoredKeys.push(key);
  }

  return { restoredKeys, skippedNullKeys };
}

function safeParseArray(raw: string | null): Array<Record<string, unknown>> {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object"))
      : [];
  } catch {
    return [];
  }
}

function safeParseObject(raw: string | null): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/**
 * Compares key fields (not just counts) between a browser backup/snapshot and
 * a database export backup.
 */
const VERIFY_WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

function canonicalJsonValue(value: unknown): string {
  if (value === null || value === undefined) return "null";
  if (typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJsonValue).join(",")}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJsonValue(v)}`).join(",")}}`;
}

function normalizeIsoTimestamp(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) return "";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value.trim() : parsed.toISOString();
}

function normalizeSortedStrings(value: unknown): string {
  if (!Array.isArray(value)) return "";
  return Array.from(new Set(value.map((x) => String(x)))).sort().join(",");
}

function normalizeWindows(value: unknown): string {
  if (!Array.isArray(value)) return "";
  return value
    .filter((w): w is Record<string, unknown> => Boolean(w && typeof w === "object"))
    .map((w) => `${String(w.startTime ?? "")}-${String(w.endTime ?? "")}`)
    .sort()
    .join(",");
}

function findCopyOrigin(
  candidateKey: string,
  localKeys: Set<string>,
): string | null {
  const match = /^(.+)-copy-\d+$/.exec(candidateKey);
  if (match && localKeys.has(match[1])) {
    return match[1];
  }
  return null;
}

function resolveDiffStatus(
  conflictKey: string,
  mismatches: string[],
  conflictResolutions: Record<string, ConflictResolutionChoice>,
  copiedDbKey: string | null,
): { status: VerificationDiffStatus; details: string[] } {
  const choice = conflictResolutions[conflictKey];
  if (choice === "copy" || copiedDbKey) {
    const suffix = copiedDbKey
      ? `Original DB record kept; backup imported as copy "${copiedDbKey}"`
      : "User chose import as copy";
    return {
      status: "copied",
      details: mismatches.length > 0 ? [suffix, ...mismatches] : [suffix],
    };
  }
  if (choice === "keep" && mismatches.length > 0) {
    return {
      status: "kept-existing",
      details: ["Kept existing DB value", ...mismatches],
    };
  }
  return {
    status: mismatches.length === 0 ? "match" : "mismatch",
    details: mismatches,
  };
}

function remapAssistantPlanCardForVerify(
  raw: unknown,
  dbCourseIdToClientId: Map<string, string>,
): string {
  if (!raw || typeof raw !== "object") return "null";
  const card = raw as Record<string, unknown>;
  const items = Array.isArray(card.items)
    ? card.items.map((item) => {
        if (!item || typeof item !== "object") return item;
        const obj = { ...(item as Record<string, unknown>) };
        if (typeof obj.courseId === "string" && obj.courseId) {
          obj.courseId = dbCourseIdToClientId.get(obj.courseId) ?? obj.courseId;
        } else {
          delete obj.courseId;
        }
        return obj;
      })
    : [];
  return canonicalJsonValue({
    title: String(card.title ?? ""),
    totalLabel: String(card.totalLabel ?? ""),
    items,
  });
}

function remapAssistantProposalsForVerify(
  raw: unknown,
  dbCourseIdToClientId: Map<string, string>,
  dbTaskIdToClientId: Map<string, string>,
  dbSessionIdToClientId: Map<string, string>,
): string {
  if (!Array.isArray(raw)) return "null";
  const normalized = raw.map((prop) => {
    if (!prop || typeof prop !== "object") return prop;
    const p = prop as Record<string, unknown>;
    const payload =
      p.payload && typeof p.payload === "object"
        ? { ...(p.payload as Record<string, unknown>) }
        : {};
    if (typeof payload.courseId === "string" && payload.courseId) {
      payload.courseId =
        dbCourseIdToClientId.get(payload.courseId) ?? payload.courseId;
    } else if ("courseId" in payload) {
      delete payload.courseId;
    }
    if (typeof payload.taskId === "string" && payload.taskId) {
      payload.taskId = dbTaskIdToClientId.get(payload.taskId) ?? payload.taskId;
    } else if ("taskId" in payload) {
      delete payload.taskId;
    }
    if (typeof payload.sessionId === "string" && payload.sessionId) {
      payload.sessionId =
        dbSessionIdToClientId.get(payload.sessionId) ?? payload.sessionId;
    }
    return {
      id: p.id,
      kind: p.kind,
      status: p.status,
      label: p.label,
      summary: p.summary,
      payload,
    };
  });
  return canonicalJsonValue(normalized);
}

/**
 * Compares key fields (not just counts) across all seven CourseTrack domains —
 * courses, modules, lessons (title/order/chapter/duration/durationKnown/completed/completedAt),
 * tasks (incl. course link), study sessions (incl. course/task links), availability
 * windows, commitments, preferences, integration preferences, and assistant
 * conversations & messages (incl. remapped proposal/plan-card links).
 *
 * Records imported via "keep" or "copy" are labeled clearly as "kept-existing"
 * or "copied" rather than reported as false matches.
 */
export function compareBackupsForVerification(
  localRawKeys: Record<BackupKeyName, string | null>,
  dbRawKeys: Record<BackupKeyName, string | null>,
  conflictResolutions: Record<string, ConflictResolutionChoice> = {},
): VerificationReport {
  const diffs: VerificationFieldDiff[] = [];

  const localCourses = safeParseArray(localRawKeys.courses);
  const dbCourses = safeParseArray(dbRawKeys.courses);
  const localTasks = safeParseArray(localRawKeys.tasks);
  const dbTasks = safeParseArray(dbRawKeys.tasks);
  const localSessions = safeParseArray(localRawKeys.studySessions);
  const dbSessions = safeParseArray(dbRawKeys.studySessions);
  const localAvail = safeParseObject(localRawKeys.availability);
  const dbAvail = safeParseObject(dbRawKeys.availability);
  const localCommitments = Array.isArray(localAvail?.commitments)
    ? (localAvail.commitments as Array<Record<string, unknown>>)
    : [];
  const dbCommitments = Array.isArray(dbAvail?.commitments)
    ? (dbAvail.commitments as Array<Record<string, unknown>>)
    : [];
  const localPrefs = safeParseObject(localRawKeys.preferences);
  const dbPrefs = safeParseObject(dbRawKeys.preferences);
  const localIntegrations = safeParseObject(localRawKeys.integrations);
  const dbIntegrations = safeParseObject(dbRawKeys.integrations);
  const localConvs = safeParseArray(localRawKeys.assistant);
  const dbConvs = safeParseArray(dbRawKeys.assistant);

  // Build DB ID -> local clientId maps so cross-entity links compare accurately
  const dbCourseIdToClientId = new Map<string, string>();
  const dbCourseByKey = new Map<string, Record<string, unknown>>();
  for (const c of dbCourses) {
    const cid = typeof c.clientId === "string" && c.clientId ? c.clientId : null;
    if (typeof c.id === "string") {
      dbCourseIdToClientId.set(c.id, cid ?? String(c.slug ?? c.id));
      dbCourseByKey.set(c.id, c);
    }
    if (cid) dbCourseByKey.set(cid, c);
    if (typeof c.slug === "string") dbCourseByKey.set(c.slug, c);
  }

  const dbTaskIdToClientId = new Map<string, string>();
  for (const t of dbTasks) {
    const cid = typeof t.clientId === "string" && t.clientId ? t.clientId : null;
    if (typeof t.id === "string") dbTaskIdToClientId.set(t.id, cid ?? t.id);
  }

  const dbSessionIdToClientId = new Map<string, string>();
  for (const s of dbSessions) {
    const cid = typeof s.clientId === "string" && s.clientId ? s.clientId : null;
    if (typeof s.id === "string") dbSessionIdToClientId.set(s.id, cid ?? s.id);
  }

  const findCopyKeyForLocal = (
    localId: string,
    dbItems: Array<Record<string, unknown>>,
  ): string | null => {
    const pattern = new RegExp(`^${localId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}-copy-\\d+$`);
    for (const item of dbItems) {
      const key = typeof item.clientId === "string" ? item.clientId : "";
      if (key && pattern.test(key)) return key;
    }
    return null;
  };

  // 1. Courses -> Modules -> Lessons
  const localCourseIds = new Set(localCourses.map((c) => String(c.id ?? "")));
  const matchedDbCourseIds = new Set<string>();
  let localModuleCount = 0;
  let dbModuleCount = 0;
  let localLessonCount = 0;
  let dbLessonCount = 0;

  for (const c of dbCourses) {
    const mods = Array.isArray(c.modules) ? c.modules : [];
    dbModuleCount += mods.length;
    for (const m of mods) {
      if (m && typeof m === "object" && Array.isArray((m as { lessons?: unknown }).lessons)) {
        dbLessonCount += (m as { lessons: unknown[] }).lessons.length;
      }
    }
  }

  for (const lc of localCourses) {
    const lid = String(lc.id ?? "");
    const localMods = Array.isArray(lc.modules)
      ? (lc.modules as Array<Record<string, unknown>>)
      : [];
    localModuleCount += localMods.length;
    for (const m of localMods) {
      if (m && Array.isArray(m.lessons)) {
        localLessonCount += m.lessons.length;
      }
    }

    const dc = dbCourseByKey.get(lid);
    if (!dc) {
      diffs.push({
        entity: "Course",
        recordKey: lid,
        label: String(lc.title ?? lid),
        status: "missing-in-db",
        mismatches: ["Course not found in database."],
      });
      continue;
    }

    if (typeof dc.id === "string") matchedDbCourseIds.add(dc.id);
    const mismatches: string[] = [];
    if (String(lc.title ?? "") !== String(dc.title ?? "")) mismatches.push("title");
    if (String(lc.shortTitle ?? lc.title ?? "") !== String(dc.shortTitle ?? "")) {
      mismatches.push("shortTitle");
    }
    if (String(lc.description ?? "").trim() !== String(dc.description ?? "").trim()) {
      mismatches.push("description");
    }
    if (String(lc.category ?? "General") !== String(dc.category ?? "General")) {
      mismatches.push("category");
    }
    if (String(lc.instructor ?? "Self-paced") !== String(dc.instructor ?? "Self-paced")) {
      mismatches.push("instructor");
    }
    if (String(lc.platform ?? "") !== String(dc.platform ?? "")) mismatches.push("platform");
    if (String(lc.courseUrl ?? "").trim() !== String(dc.courseUrl ?? "").trim()) {
      mismatches.push("courseUrl");
    }
    if (String(lc.targetDate ?? "") !== String(dc.targetDate ?? "")) mismatches.push("targetDate");
    if (String(lc.priority ?? "Medium") !== String(dc.priority ?? "Medium")) {
      mismatches.push("priority");
    }
    if (typeof lc.status === "string" && String(lc.status) !== String(dc.status ?? "")) {
      mismatches.push("status");
    }
    if (typeof lc.isUrgent === "boolean" && lc.isUrgent !== Boolean(dc.isUrgent)) {
      mismatches.push("isUrgent");
    }

    const dbMods = Array.isArray(dc.modules)
      ? (dc.modules as Array<Record<string, unknown>>)
      : [];

    if (localMods.length !== dbMods.length) {
      mismatches.push(`modules(${localMods.length} vs ${dbMods.length})`);
    } else {
      const dbModByKey = new Map<string, { mod: Record<string, unknown>; idx: number }>();
      dbMods.forEach((m, idx) => {
        const key = typeof m.clientId === "string" && m.clientId ? m.clientId : String(m.id ?? idx);
        dbModByKey.set(key, { mod: m, idx });
      });

      localMods.forEach((lm, mIdx) => {
        const mKey = typeof lm.id === "string" && lm.id ? lm.id : `mod-${mIdx}`;
        const matched = dbModByKey.get(mKey) ?? (dbMods[mIdx] ? { mod: dbMods[mIdx], idx: mIdx } : null);
        if (!matched) {
          mismatches.push(`module[${mKey}].missing`);
          return;
        }
        const dm = matched.mod;
        if (String(lm.title ?? "") !== String(dm.title ?? "")) {
          mismatches.push(`module[${mKey}].title`);
        }
        const localModOrder = typeof lm.order === "number" ? Math.max(0, Math.floor(lm.order)) : mIdx;
        const dbModOrder = typeof dm.order === "number" ? Math.max(0, Math.floor(dm.order)) : matched.idx;
        if (localModOrder !== dbModOrder) {
          mismatches.push(`module[${mKey}].order(${localModOrder} vs ${dbModOrder})`);
        }
        if (Boolean(lm.defaultOpen) !== Boolean(dm.defaultOpen)) {
          mismatches.push(`module[${mKey}].defaultOpen`);
        }

        const lLessons = Array.isArray(lm.lessons)
          ? (lm.lessons as Array<Record<string, unknown>>)
          : [];
        const dLessons = Array.isArray(dm.lessons)
          ? (dm.lessons as Array<Record<string, unknown>>)
          : [];

        if (lLessons.length !== dLessons.length) {
          mismatches.push(`module[${mKey}].lessons(${lLessons.length} vs ${dLessons.length})`);
          return;
        }

        const dbLessonByKey = new Map<string, { lesson: Record<string, unknown>; idx: number }>();
        dLessons.forEach((l, idx) => {
          const key = typeof l.clientId === "string" && l.clientId ? l.clientId : String(l.id ?? idx);
          dbLessonByKey.set(key, { lesson: l, idx });
        });

        lLessons.forEach((ll, lIdx) => {
          const lKey = typeof ll.id === "string" && ll.id ? ll.id : `les-${mIdx}-${lIdx}`;
          const lMatch = dbLessonByKey.get(lKey) ?? (dLessons[lIdx] ? { lesson: dLessons[lIdx], idx: lIdx } : null);
          if (!lMatch) {
            mismatches.push(`lesson[${lKey}].missing`);
            return;
          }
          const dl = lMatch.lesson;
          if (String(ll.title ?? "") !== String(dl.title ?? "")) {
            mismatches.push(`lesson[${lKey}].title`);
          }
          const localOrder = typeof ll.order === "number" ? Math.max(0, Math.floor(ll.order)) : lIdx;
          const dbOrder = typeof dl.order === "number" ? Math.max(0, Math.floor(dl.order)) : lMatch.idx;
          if (localOrder !== dbOrder) {
            mismatches.push(`lesson[${lKey}].order(${localOrder} vs ${dbOrder})`);
          }
          const localChapter = typeof ll.chapter === "string" ? ll.chapter.trim() : "";
          const dbChapter = typeof dl.chapter === "string" ? dl.chapter.trim() : "";
          if (localChapter !== dbChapter) {
            mismatches.push(`lesson[${lKey}].chapter`);
          }
          const localKnown = ll.durationKnown !== false;
          const dbKnown = dl.durationKnown !== false;
          if (localKnown !== dbKnown) {
            mismatches.push(`lesson[${lKey}].durationKnown`);
          }
          const localDur = localKnown && typeof ll.duration === "number" ? Math.round(ll.duration) : 0;
          const dbDur = dbKnown && typeof dl.duration === "number" ? Math.round(dl.duration) : 0;
          if (localDur !== dbDur) {
            mismatches.push(`lesson[${lKey}].duration(${localDur} vs ${dbDur})`);
          }
          if (Boolean(ll.completed) !== Boolean(dl.completed)) {
            mismatches.push(`lesson[${lKey}].completed`);
          }
          if (normalizeIsoTimestamp(ll.completedAt) !== normalizeIsoTimestamp(dl.completedAt)) {
            mismatches.push(`lesson[${lKey}].completedAt`);
          }
        });
      });
    }

    const copiedDbKey = findCopyKeyForLocal(lid, dbCourses);
    const resolved = resolveDiffStatus(
      `courses:${lid}`,
      mismatches,
      conflictResolutions,
      copiedDbKey,
    );
    diffs.push({
      entity: "Course",
      recordKey: lid,
      label: String(lc.title ?? lid),
      status: resolved.status,
      mismatches: resolved.details,
    });
  }

  for (const dc of dbCourses) {
    if (typeof dc.id === "string" && !matchedDbCourseIds.has(dc.id)) {
      const key = String(dc.clientId ?? dc.slug ?? dc.id);
      const copyOrigin = findCopyOrigin(key, localCourseIds);
      diffs.push({
        entity: "Course",
        recordKey: key,
        label: String(dc.title ?? dc.id),
        status: copyOrigin ? "copied" : "extra-in-db",
        mismatches: copyOrigin ? [`Copied record (from ${copyOrigin})`] : [],
      });
    }
  }

  // Helper for collection entities matched by clientId
  const compareCollection = (
    entity: string,
    conflictPrefix: string,
    localItems: Array<Record<string, unknown>>,
    dbItems: Array<Record<string, unknown>>,
    diffFields: (li: Record<string, unknown>, di: Record<string, unknown>) => string[],
  ) => {
    const localIds = new Set(localItems.map((i) => String(i.id ?? "")));
    const dbMap = new Map<string, Record<string, unknown>>();
    for (const item of dbItems) {
      const key = typeof item.clientId === "string" && item.clientId ? item.clientId : String(item.id ?? "");
      dbMap.set(key, item);
    }
    const matched = new Set<string>();
    for (const li of localItems) {
      const lk = String(li.id ?? "");
      const di = dbMap.get(lk);
      if (!di) {
        diffs.push({
          entity,
          recordKey: lk,
          label: String(li.title ?? lk),
          status: "missing-in-db",
          mismatches: [`${entity} not found in database.`],
        });
        continue;
      }
      matched.add(lk);
      const mismatches = diffFields(li, di);
      const copiedDbKey = findCopyKeyForLocal(lk, dbItems);
      const resolved = resolveDiffStatus(
        `${conflictPrefix}:${lk}`,
        mismatches,
        conflictResolutions,
        copiedDbKey,
      );
      diffs.push({
        entity,
        recordKey: lk,
        label: String(li.title ?? lk),
        status: resolved.status,
        mismatches: resolved.details,
      });
    }
    for (const [dk, di] of dbMap) {
      if (!matched.has(dk)) {
        const copyOrigin = findCopyOrigin(dk, localIds);
        diffs.push({
          entity,
          recordKey: dk,
          label: String(di.title ?? dk),
          status: copyOrigin ? "copied" : "extra-in-db",
          mismatches: copyOrigin ? [`Copied record (from ${copyOrigin})`] : [],
        });
      }
    }
  };

  // 2. Tasks (incl. linked courseId)
  compareCollection("Task", "tasks", localTasks, dbTasks, (li, di) => {
    const m: string[] = [];
    if (String(li.title ?? "") !== String(di.title ?? "")) m.push("title");
    if (String(li.description ?? "").trim() !== String(di.description ?? "").trim()) m.push("description");
    if (String(li.status ?? "") !== String(di.status ?? "")) m.push("status");
    if (String(li.priority ?? "") !== String(di.priority ?? "")) m.push("priority");
    if (String(li.dueDate ?? "") !== String(di.dueDate ?? "")) m.push("dueDate");
    const localDur = li.durationMinutes !== undefined && li.durationMinutes !== null ? String(li.durationMinutes) : "";
    const dbDur = di.durationMinutes !== undefined && di.durationMinutes !== null ? String(di.durationMinutes) : "";
    if (localDur !== dbDur) m.push("durationMinutes");
    if (normalizeIsoTimestamp(li.completedAt) !== normalizeIsoTimestamp(di.completedAt)) {
      m.push("completedAt");
    }
    const localCourseId = typeof li.courseId === "string" ? li.courseId.trim() : "";
    const dbCourseId =
      typeof di.courseId === "string" && di.courseId.trim()
        ? (dbCourseIdToClientId.get(di.courseId.trim()) ?? di.courseId.trim())
        : "";
    if (localCourseId !== dbCourseId) m.push("courseId");
    return m;
  });

  // 3. Study Sessions (incl. linked courseId & taskId)
  compareCollection("StudySession", "studySessions", localSessions, dbSessions, (li, di) => {
    const m: string[] = [];
    if (String(li.title ?? "") !== String(di.title ?? "")) m.push("title");
    if (String(li.description ?? "").trim() !== String(di.description ?? "").trim()) m.push("description");
    if (String(li.date ?? "") !== String(di.date ?? "")) m.push("date");
    if (String(li.startTime ?? "") !== String(di.startTime ?? "")) m.push("startTime");
    if (String(li.endTime ?? "") !== String(di.endTime ?? "")) m.push("endTime");
    if (String(li.status ?? "") !== String(di.status ?? "")) m.push("status");
    if (normalizeIsoTimestamp(li.completedAt) !== normalizeIsoTimestamp(di.completedAt)) {
      m.push("completedAt");
    }
    const localCourseId = typeof li.courseId === "string" ? li.courseId.trim() : "";
    const dbCourseId =
      typeof di.courseId === "string" && di.courseId.trim()
        ? (dbCourseIdToClientId.get(di.courseId.trim()) ?? di.courseId.trim())
        : "";
    if (localCourseId !== dbCourseId) m.push("courseId");
    const localTaskId = typeof li.taskId === "string" ? li.taskId.trim() : "";
    const dbTaskId =
      typeof di.taskId === "string" && di.taskId.trim()
        ? (dbTaskIdToClientId.get(di.taskId.trim()) ?? di.taskId.trim())
        : "";
    if (localTaskId !== dbTaskId) m.push("taskId");
    return m;
  });

  // 4. Availability Windows (weekly schedule singleton)
  const localWeekly = Array.isArray(localAvail?.weekly)
    ? (localAvail.weekly as Array<Record<string, unknown>>)
    : null;
  const dbWeekly = Array.isArray(dbAvail?.weekly)
    ? (dbAvail.weekly as Array<Record<string, unknown>>)
    : null;
  if (localWeekly || dbWeekly) {
    if (localWeekly && !dbWeekly) {
      diffs.push({
        entity: "Availability",
        recordKey: "weekly",
        label: "Weekly availability windows",
        status: "missing-in-db",
        mismatches: ["Weekly availability not found in database."],
      });
    } else if (!localWeekly && dbWeekly) {
      const dbHasEnabled = dbWeekly.some((d) => Boolean(d.enabled));
      if (dbHasEnabled) {
        diffs.push({
          entity: "Availability",
          recordKey: "weekly",
          label: "Weekly availability windows",
          status: "extra-in-db",
          mismatches: [],
        });
      }
    } else if (localWeekly && dbWeekly) {
      const m: string[] = [];
      for (const day of VERIFY_WEEKDAYS) {
        const lDay = localWeekly.find((d) => d.day === day);
        const dDay = dbWeekly.find((d) => d.day === day);
        const lEnabled = Boolean(lDay?.enabled);
        const dEnabled = Boolean(dDay?.enabled);
        if (lEnabled !== dEnabled) {
          m.push(`${day}.enabled`);
        }
        const lWins = lEnabled ? normalizeWindows(lDay?.windows) : "";
        const dWins = dEnabled ? normalizeWindows(dDay?.windows) : "";
        if (lWins !== dWins) {
          m.push(`${day}.windows`);
        }
      }
      const resolved = resolveDiffStatus("availability:singleton", m, conflictResolutions, null);
      diffs.push({
        entity: "Availability",
        recordKey: "weekly",
        label: "Weekly availability windows",
        status: resolved.status,
        mismatches: resolved.details,
      });
    }
  }

  // 5. Commitments (incl. overnight, weekdays, enabled, date range)
  compareCollection("Commitment", "commitments", localCommitments, dbCommitments, (li, di) => {
    const m: string[] = [];
    if (String(li.title ?? "") !== String(di.title ?? "")) m.push("title");
    if (String(li.category ?? "") !== String(di.category ?? "")) m.push("category");
    if (String(li.description ?? "").trim() !== String(di.description ?? "").trim()) m.push("description");
    if ((li.enabled !== false) !== (di.enabled !== false)) m.push("enabled");
    if (String(li.startTime ?? "") !== String(di.startTime ?? "")) m.push("startTime");
    if (String(li.endTime ?? "") !== String(di.endTime ?? "")) m.push("endTime");
    if (String(li.recurrence ?? "") !== String(di.recurrence ?? "")) m.push("recurrence");
    if (normalizeSortedStrings(li.weekdays) !== normalizeSortedStrings(di.weekdays)) m.push("weekdays");
    if (String(li.startDate ?? "") !== String(di.startDate ?? "")) m.push("startDate");
    if (String(li.endDate ?? "") !== String(di.endDate ?? "")) m.push("endDate");
    if (String(li.specificDate ?? "") !== String(di.specificDate ?? "")) m.push("specificDate");
    return m;
  });

  // 6. Preferences (singleton)
  if (localPrefs || dbPrefs) {
    if (localPrefs && !dbPrefs) {
      diffs.push({
        entity: "Preferences",
        recordKey: "singleton",
        label: "User Preferences",
        status: "missing-in-db",
        mismatches: ["Preferences not found in database."],
      });
    } else if (!localPrefs && dbPrefs) {
      diffs.push({
        entity: "Preferences",
        recordKey: "singleton",
        label: "User Preferences",
        status: "extra-in-db",
        mismatches: [],
      });
    } else if (localPrefs && dbPrefs) {
      const m: string[] = [];
      const scalarFields = [
        "displayName",
        "timeZone",
        "dateFormat",
        "weekStartDay",
        "dailyTargetMinutes",
        "weeklyTargetMinutes",
        "minSessionMinutes",
        "preferredSessionMinutes",
        "maxSessionMinutes",
        "shortBreakMinutes",
        "longBreakMinutes",
        "longBreakFrequency",
        "preferredStartTime",
        "preferredEndTime",
        "studyTimePreference",
        "focusPreference",
        "schedulingStrategy",
        "allowMultipleSessionsPerDay",
        "allowWeekendStudy",
        "defaultCoursePriority",
        "density",
      ];
      for (const f of scalarFields) {
        if (f in localPrefs && String(localPrefs[f] ?? "") !== String(dbPrefs[f] ?? "")) {
          m.push(f);
        }
      }
      if (
        "preferredStudyDays" in localPrefs &&
        normalizeSortedStrings(localPrefs.preferredStudyDays) !==
          normalizeSortedStrings(dbPrefs.preferredStudyDays)
      ) {
        m.push("preferredStudyDays");
      }
      if (
        "notifications" in localPrefs &&
        canonicalJsonValue(localPrefs.notifications) !== canonicalJsonValue(dbPrefs.notifications)
      ) {
        m.push("notifications");
      }
      const resolved = resolveDiffStatus("preferences:singleton", m, conflictResolutions, null);
      diffs.push({
        entity: "Preferences",
        recordKey: "singleton",
        label: "User Preferences",
        status: resolved.status,
        mismatches: resolved.details,
      });
    }
  }

  // 7. Integration Preferences (singleton)
  if (localIntegrations || dbIntegrations) {
    if (localIntegrations && !dbIntegrations) {
      diffs.push({
        entity: "IntegrationPreferences",
        recordKey: "singleton",
        label: "Integration Preferences",
        status: "missing-in-db",
        mismatches: ["Integration preferences not found in database."],
      });
    } else if (!localIntegrations && dbIntegrations) {
      diffs.push({
        entity: "IntegrationPreferences",
        recordKey: "singleton",
        label: "Integration Preferences",
        status: "extra-in-db",
        mismatches: [],
      });
    } else if (localIntegrations && dbIntegrations) {
      const m: string[] = [];
      for (const f of [
        "preferredImportPlatform",
        "autoDetectPlatformFromUrl",
        "showManualFallbackTips",
      ]) {
        if (
          f in localIntegrations &&
          String(localIntegrations[f] ?? "") !== String(dbIntegrations[f] ?? "")
        ) {
          m.push(f);
        }
      }
      if (
        "dismissedNotices" in localIntegrations &&
        normalizeSortedStrings(localIntegrations.dismissedNotices) !==
          normalizeSortedStrings(dbIntegrations.dismissedNotices)
      ) {
        m.push("dismissedNotices");
      }
      const resolved = resolveDiffStatus("integrations:singleton", m, conflictResolutions, null);
      diffs.push({
        entity: "IntegrationPreferences",
        recordKey: "singleton",
        label: "Integration Preferences",
        status: resolved.status,
        mismatches: resolved.details,
      });
    }
  }

  // 8. Assistant Conversations & Messages (incl. remapped proposal & plan-card links)
  const localMsgCount = localConvs.reduce(
    (sum, c) => sum + (Array.isArray(c.messages) ? c.messages.length : 0),
    0,
  );
  const dbMsgCount = dbConvs.reduce(
    (sum, c) => sum + (Array.isArray(c.messages) ? c.messages.length : 0),
    0,
  );

  compareCollection("Conversation", "assistant", localConvs, dbConvs, (lc, dc) => {
    const m: string[] = [];
    if (String(lc.title ?? "") !== String(dc.title ?? "")) m.push("title");

    const lMsgs = Array.isArray(lc.messages)
      ? (lc.messages as Array<Record<string, unknown>>)
      : [];
    const dMsgs = Array.isArray(dc.messages)
      ? (dc.messages as Array<Record<string, unknown>>)
      : [];
    if (lMsgs.length !== dMsgs.length) {
      m.push(`messages(${lMsgs.length} vs ${dMsgs.length})`);
      return m;
    }

    const dbMsgByKey = new Map<string, Record<string, unknown>>();
    dMsgs.forEach((msg, idx) => {
      const key = typeof msg.clientId === "string" && msg.clientId ? msg.clientId : String(msg.id ?? idx);
      dbMsgByKey.set(key, msg);
    });

    lMsgs.forEach((lm, idx) => {
      const mKey = typeof lm.id === "string" && lm.id ? lm.id : `msg-${idx}`;
      const dm = dbMsgByKey.get(mKey) ?? dMsgs[idx];
      if (!dm) {
        m.push(`message[${mKey}].missing`);
        return;
      }
      if (String(lm.role ?? "") !== String(dm.role ?? "")) m.push(`message[${mKey}].role`);
      if (String(lm.content ?? "").trim() !== String(dm.content ?? "").trim()) {
        m.push(`message[${mKey}].content`);
      }
      if (String(lm.status ?? "") !== String(dm.status ?? "")) {
        m.push(`message[${mKey}].status(${String(lm.status ?? "")} vs ${String(dm.status ?? "")})`);
      }
      if (String(lm.sourceMode ?? "") !== String(dm.sourceMode ?? "")) {
        m.push(`message[${mKey}].sourceMode`);
      }
      if (String(lm.errorMessage ?? "") !== String(dm.errorMessage ?? "")) {
        m.push(`message[${mKey}].errorMessage`);
      }
      if (
        remapAssistantPlanCardForVerify(lm.planCard, dbCourseIdToClientId) !==
        remapAssistantPlanCardForVerify(dm.planCard, dbCourseIdToClientId)
      ) {
        m.push(`message[${mKey}].planCard`);
      }
      if (
        remapAssistantProposalsForVerify(
          lm.actionProposals,
          dbCourseIdToClientId,
          dbTaskIdToClientId,
          dbSessionIdToClientId,
        ) !==
        remapAssistantProposalsForVerify(
          dm.actionProposals,
          dbCourseIdToClientId,
          dbTaskIdToClientId,
          dbSessionIdToClientId,
        )
      ) {
        m.push(`message[${mKey}].actionProposals`);
      }
    });
    return m;
  });

  const matches = diffs.filter((d) => d.status === "match").length;
  const mismatches = diffs.filter((d) => d.status === "mismatch").length;
  const keptExisting = diffs.filter((d) => d.status === "kept-existing").length;
  const copied = diffs.filter((d) => d.status === "copied").length;
  const missingInDb = diffs.filter((d) => d.status === "missing-in-db").length;
  const extraInDb = diffs.filter((d) => d.status === "extra-in-db").length;

  return {
    matches,
    mismatches,
    keptExisting,
    copied,
    missingInDb,
    extraInDb,
    diffs,
    counts: {
      courses: { local: localCourses.length, db: dbCourses.length },
      modules: { local: localModuleCount, db: dbModuleCount },
      lessons: { local: localLessonCount, db: dbLessonCount },
      tasks: { local: localTasks.length, db: dbTasks.length },
      studySessions: { local: localSessions.length, db: dbSessions.length },
      commitments: { local: localCommitments.length, db: dbCommitments.length },
      conversations: { local: localConvs.length, db: dbConvs.length },
      messages: { local: localMsgCount, db: dbMsgCount },
    },
  };
}
