"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  FileJson,
  RefreshCw,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { useStorageMode } from "@/hooks/use-storage-mode";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  BACKUP_KEY_LABELS,
  BACKUP_KEY_NAMES,
  BACKUP_STORAGE_KEYS,
  VERCEL_SAFE_REQUEST_BYTES,
  buildBrowserBackup,
  compareBackupsForVerification,
  measureJsonBytes,
  restoreBackupToLocalStorage,
  validateBackupFile,
  type BackupKeyInspection,
  type BackupValidationResult,
  type ConflictResolutionChoice,
  type CourseTrackBackupFile,
  type ImportCommitSummary,
  type ImportPreviewReport,
  type VerificationReport,
} from "@/lib/backup-format";
import { cn } from "@/lib/utils";

const CHOICE_LABELS: Record<ConflictResolutionChoice, string> = {
  keep: "Keep existing",
  overwrite: "Overwrite",
  copy: "Import as copy",
};

const VERIFY_STATUS_LABELS = {
  match: "match",
  mismatch: "mismatch",
  "kept-existing": "kept existing",
  copied: "copied",
  "missing-in-db": "missing in DB",
  "extra-in-db": "extra in DB",
} as const;

function snapshotSignature(backup: CourseTrackBackupFile): string {
  return BACKUP_KEY_NAMES.map((k) => `${k}:${backup.checksums[k] ?? "null"}`).join("|");
}

function downloadJsonFile(data: unknown, filename: string): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function formatDateStamp(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatCounterEntries(map: Record<string, number>): string {
  const entries = Object.entries(map).filter(([, count]) => count > 0);
  if (entries.length === 0) return "None";
  return entries.map(([k, v]) => `${v} ${k}`).join(", ");
}

function inspectSnapshotKeys(backup: CourseTrackBackupFile): BackupKeyInspection[] {
  return BACKUP_KEY_NAMES.map((key) => {
    const raw = backup.rawKeys[key];
    if (raw === null) {
      return {
        key,
        storageKey: BACKUP_STORAGE_KEYS[key],
        present: false,
        validJson: true,
        checksumValid: true,
        recordCount: null,
      };
    }
    let validJson = true;
    let recordCount: number | null = null;
    let error: string | undefined;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        recordCount = parsed.length;
      } else if (parsed && typeof parsed === "object") {
        if (key === "availability") {
          const commits = (parsed as { commitments?: unknown }).commitments;
          recordCount = Array.isArray(commits) ? commits.length : 0;
        } else {
          recordCount = 1;
        }
      }
    } catch {
      validJson = false;
      error = "Malformed JSON (preserved verbatim in backup)";
    }
    return {
      key,
      storageKey: BACKUP_STORAGE_KEYS[key],
      present: true,
      validJson,
      checksumValid: true,
      recordCount,
      ...(error ? { error } : {}),
    };
  });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function extractApiError(
  payload: unknown,
  fallback: string,
  status?: number,
): string {
  if (status === 413) {
    return "This backup exceeds the hosting platform's 4.5 MB request size limit (HTTP 413). Nothing was imported. Run the import from your local computer against the database (16 MB limit) or reduce the backup size.";
  }
  if (payload && typeof payload === "object") {
    const obj = payload as { error?: unknown; code?: unknown };
    if (typeof obj.error === "string" && obj.error.trim()) {
      return obj.error.trim();
    }
  }
  return fallback;
}

export function DataTransferView() {
  const storageMode = useStorageMode();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Current browser snapshot state
  const [snapshot, setSnapshot] = useState<CourseTrackBackupFile | null>(null);
  const [snapshotError, setSnapshotError] = useState<string | null>(null);
  const [isLoadingSnapshot, setIsLoadingSnapshot] = useState(true);
  const [downloadedSignature, setDownloadedSignature] = useState<string | null>(null);

  // Restore state
  const [restoreValidation, setRestoreValidation] = useState<BackupValidationResult | null>(null);
  const [restoreFileName, setRestoreFileName] = useState<string | null>(null);
  const [isRestoreDialogOpen, setIsRestoreDialogOpen] = useState(false);
  const [restoreFeedback, setRestoreFeedback] = useState<string | null>(null);

  // Preview & Import state
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const [preview, setPreview] = useState<ImportPreviewReport | null>(null);
  const [previewSignature, setPreviewSignature] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const [conflictChoices, setConflictChoices] = useState<
    Record<string, ConflictResolutionChoice>
  >({});
  const [lastImportedResolutions, setLastImportedResolutions] = useState<
    Record<string, ConflictResolutionChoice>
  >({});
  const [isImporting, setIsImporting] = useState(false);
  const [importSummary, setImportSummary] = useState<ImportCommitSummary | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  // Verify & DB Export state
  const [isVerifying, setIsVerifying] = useState(false);
  const [isExportingDb, setIsExportingDb] = useState(false);
  const [verification, setVerification] = useState<VerificationReport | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verifyExportedAt, setVerifyExportedAt] = useState<string | null>(null);

  const loadSnapshot = useCallback(async () => {
    setIsLoadingSnapshot(true);
    setSnapshotError(null);
    try {
      const next = await buildBrowserBackup();
      setSnapshot(next);
    } catch (err) {
      setSnapshotError(
        err instanceof Error ? err.message : "Failed to read browser storage.",
      );
    } finally {
      setIsLoadingSnapshot(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void buildBrowserBackup()
      .then((next) => {
        if (cancelled) return;
        setSnapshot(next);
        setSnapshotError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setSnapshotError(
          err instanceof Error ? err.message : "Failed to read browser storage.",
        );
      })
      .finally(() => {
        if (!cancelled) setIsLoadingSnapshot(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const currentSignature = useMemo(
    () => (snapshot ? snapshotSignature(snapshot) : null),
    [snapshot],
  );
  const snapshotKeys = useMemo(
    () => (snapshot ? inspectSnapshotKeys(snapshot) : []),
    [snapshot],
  );
  const snapshotSizeBytes = useMemo(
    () => (snapshot ? measureJsonBytes({ backup: snapshot, dryRun: true }) : 0),
    [snapshot],
  );
  const exceedsVercelLimit = snapshotSizeBytes > VERCEL_SAFE_REQUEST_BYTES;
  const backupDownloaded = Boolean(
    currentSignature && downloadedSignature === currentSignature,
  );
  const activePreview =
    preview && previewSignature === currentSignature ? preview : null;

  const unresolvedConflicts = useMemo(() => {
    if (!activePreview) return [];
    return activePreview.conflicts.filter((c) => {
      const choice = conflictChoices[c.conflictKey];
      return !choice || !c.allowedChoices.includes(choice);
    });
  }, [activePreview, conflictChoices]);

  const canImport =
    Boolean(snapshot) &&
    backupDownloaded &&
    Boolean(activePreview) &&
    unresolvedConflicts.length === 0 &&
    !isImporting;

  const handleDownloadBackup = () => {
    if (!snapshot || !currentSignature) return;
    downloadJsonFile(snapshot, `coursetrack-backup-${formatDateStamp()}.json`);
    setDownloadedSignature(currentSignature);
  };

  const handleSelectRestoreFile = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    setRestoreFeedback(null);
    setRestoreValidation(null);
    const file = event.target.files?.[0];
    if (!file) {
      setRestoreFileName(null);
      return;
    }
    setRestoreFileName(file.name);
    try {
      const text = await file.text();
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        setRestoreValidation({
          valid: false,
          error: "Selected file is not valid JSON.",
          keys: [],
        });
        return;
      }
      const validation = await validateBackupFile(parsed);
      setRestoreValidation(validation);
    } catch {
      setRestoreValidation({
        valid: false,
        error: "Unable to read the selected backup file.",
        keys: [],
      });
    }
  };

  const handleConfirmRestore = () => {
    if (!restoreValidation?.valid || !restoreValidation.backup) return;
    setIsRestoreDialogOpen(false);
    try {
      const result = restoreBackupToLocalStorage(restoreValidation.backup);
      setRestoreFeedback(
        `Restored ${result.restoredKeys.length} storage key(s)` +
          (result.skippedNullKeys.length > 0
            ? `; skipped ${result.skippedNullKeys.length} empty key(s).`
            : "."),
      );
      setPreview(null);
      setPreviewSignature(null);
      setImportSummary(null);
      setConflictChoices({});
      setLastImportedResolutions({});
      setDownloadedSignature(null);
      void loadSnapshot();
    } catch (err) {
      setRestoreValidation({
        valid: false,
        error: err instanceof Error ? err.message : "Failed to restore backup.",
        keys: restoreValidation.keys,
      });
    }
  };

  const handlePreviewImport = async () => {
    if (!snapshot || !currentSignature) return;
    setIsPreviewLoading(true);
    setPreviewError(null);
    setImportError(null);
    setImportSummary(null);
    try {
      const res = await fetch("/api/import/local-data", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          backup: snapshot,
          dryRun: true,
        }),
      });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        setPreviewError(
          extractApiError(
            data,
            `Preview failed (HTTP ${res.status}).`,
            res.status,
          ),
        );
        return;
      }
      const payload = data as { preview?: ImportPreviewReport };
      if (!payload.preview) {
        setPreviewError("Preview response was missing report details.");
        return;
      }
      setPreview(payload.preview);
      setPreviewSignature(currentSignature);
      setConflictChoices({});
    } catch {
      setPreviewError("Network error while previewing import.");
    } finally {
      setIsPreviewLoading(false);
    }
  };

  const handleCommitImport = async () => {
    if (!snapshot || !canImport || !activePreview) return;
    setIsImporting(true);
    setImportError(null);
    try {
      const scopedChoices: Record<string, ConflictResolutionChoice> = {};
      for (const c of activePreview.conflicts) {
        const chosen = conflictChoices[c.conflictKey];
        if (chosen) scopedChoices[c.conflictKey] = chosen;
      }

      const res = await fetch("/api/import/local-data", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          backup: snapshot,
          dryRun: false,
          backupDownloadedConfirmed: true,
          conflictResolutions: scopedChoices,
        }),
      });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        setImportError(
          extractApiError(
            data,
            `Import failed (HTTP ${res.status}).`,
            res.status,
          ),
        );
        return;
      }
      const payload = data as { summary?: ImportCommitSummary };
      if (!payload.summary) {
        setImportError("Import response was missing summary details.");
        return;
      }
      setImportSummary(payload.summary);
      setLastImportedResolutions(scopedChoices);
    } catch {
      setImportError("Network error while importing data.");
    } finally {
      setIsImporting(false);
    }
  };

  const fetchDbExport = async (): Promise<CourseTrackBackupFile | null> => {
    const res = await fetch("/api/import/export", {
      method: "GET",
      cache: "no-store",
    });
    const data: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      setVerifyError(
        extractApiError(
          data,
          `Database export failed (HTTP ${res.status}).`,
        ),
      );
      return null;
    }
    const payload = data as { backup?: CourseTrackBackupFile };
    if (!payload.backup) {
      setVerifyError("Export response was missing backup payload.");
      return null;
    }
    return payload.backup;
  };

  const handleVerify = async () => {
    if (!snapshot) return;
    setIsVerifying(true);
    setVerifyError(null);
    setVerification(null);
    try {
      const dbBackup = await fetchDbExport();
      if (!dbBackup) return;
      const activeResolutions =
        Object.keys(lastImportedResolutions).length > 0
          ? lastImportedResolutions
          : conflictChoices;
      const report = compareBackupsForVerification(
        snapshot.rawKeys,
        dbBackup.rawKeys,
        activeResolutions,
      );
      setVerification(report);
      setVerifyExportedAt(dbBackup.exportedAt);
    } catch {
      setVerifyError("Network error while verifying database data.");
    } finally {
      setIsVerifying(false);
    }
  };

  const handleExportDb = async () => {
    setIsExportingDb(true);
    setVerifyError(null);
    try {
      const dbBackup = await fetchDbExport();
      if (!dbBackup) return;
      downloadJsonFile(dbBackup, `coursetrack-db-export-${formatDateStamp()}.json`);
    } catch {
      setVerifyError("Network error while exporting database data.");
    } finally {
      setIsExportingDb(false);
    }
  };

  const restoreWillOverwriteCount = restoreValidation?.keys.filter((k) => k.present).length ?? 0;

  return (
    <div className="flex flex-col gap-6 pb-8">
      <PageHeader
        title="Data Transfer"
        description="Back up browser storage, preview and import into your signed-in PostgreSQL account, and verify field-by-field fidelity. Import never modifies or deletes your browser keys."
        actions={
          <Button
            type="button"
            variant="outline"
            onClick={() => void loadSnapshot()}
            disabled={isLoadingSnapshot}
          >
            <RefreshCw
              className={cn("w-4 h-4 stroke-[1.75]", isLoadingSnapshot && "animate-spin")}
              aria-hidden="true"
            />
            <span>Refresh Snapshot</span>
          </Button>
        }
      />

      <div
        role="status"
        className="flex items-start gap-2.5 px-4 py-3 rounded-md border border-border bg-surface-subtle text-body-sm text-on-surface"
      >
        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">
              Active storage mode:
            </span>
            <Badge variant={storageMode === "database" ? "default" : "outline"}>
              {storageMode === "database" ? "Database (PostgreSQL)" : "Local (browser storage)"}
            </Badge>
          </div>
          <p className="text-text-secondary">
            Data Transfer always reads your existing <code className="font-mono text-label-sm">coursetrack:*:v1</code> browser keys without changing or deleting them. Rolling back via <code className="font-mono text-label-sm">STORAGE_MODE=local</code> will <strong className="text-on-surface">not</strong> include edits made in the database after the switch — download <strong className="text-on-surface">Export Database JSON</strong> (Step 5) first if you want a copy of those edits.
          </p>
        </div>
      </div>

      {snapshotError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 px-4 py-3 rounded-md border border-border bg-surface text-body-md text-on-surface"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{snapshotError}</span>
        </div>
      )}

      {/* Step 1 — Download Backup */}
      <Card className="flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <Badge variant="outline">Step 1</Badge>
              <CardTitle>Download Browser Backup (JSON)</CardTitle>
            </div>
            <p className="text-body-md text-text-secondary">
              Saves all seven localStorage keys verbatim — including any malformed or invalid records — with SHA-256 checksums. Required before importing.
              {snapshot && (
                <span className="ml-1 font-mono text-label-sm text-on-surface">
                  ({formatBytes(snapshotSizeBytes)})
                </span>
              )}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {backupDownloaded && (
              <Badge variant="default">
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Backup downloaded</span>
              </Badge>
            )}
            <Button
              type="button"
              variant="default"
              onClick={handleDownloadBackup}
              disabled={!snapshot || isLoadingSnapshot}
            >
              <Download className="w-4 h-4 stroke-[1.75]" aria-hidden="true" />
              <span>Download Backup JSON</span>
            </Button>
          </div>
        </div>

        {exceedsVercelLimit && (
          <div
            role="alert"
            className="flex items-start gap-2.5 px-3 py-2.5 rounded-md border border-primary bg-surface-subtle text-body-sm text-on-surface"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              Your backup payload is <strong>{formatBytes(snapshotSizeBytes)}</strong>, which approaches or exceeds Vercel&apos;s default 4.5 MB request body limit. On a hosted Vercel deployment, Preview/Import will return HTTP 413 with nothing imported. Download the backup here and run the import locally against your database (16 MB limit) instead.
            </span>
          </div>
        )}

        <div className="overflow-x-auto border border-border rounded-md">
          <table className="w-full text-left border-collapse text-body-sm">
            <thead>
              <tr className="border-b border-border bg-surface-subtle text-text-secondary">
                <th className="py-2 px-3 font-medium">Data Store</th>
                <th className="py-2 px-3 font-medium">Storage Key</th>
                <th className="py-2 px-3 font-medium">Status</th>
                <th className="py-2 px-3 font-medium text-right">Records</th>
                <th className="py-2 px-3 font-medium">SHA-256</th>
              </tr>
            </thead>
            <tbody>
              {snapshotKeys.map((item) => {
                const checksum = snapshot?.checksums[item.key];
                return (
                  <tr
                    key={item.key}
                    className="border-b border-border last:border-b-0"
                  >
                    <td className="py-2 px-3 font-medium text-on-surface whitespace-nowrap">
                      {BACKUP_KEY_LABELS[item.key]}
                    </td>
                    <td className="py-2 px-3 font-mono text-label-sm text-text-secondary whitespace-nowrap">
                      {item.storageKey}
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap">
                      {!item.present ? (
                        <Badge variant="outline">Empty</Badge>
                      ) : !item.validJson ? (
                        <Badge variant="outline">Invalid JSON</Badge>
                      ) : (
                        <Badge variant="default">Present</Badge>
                      )}
                    </td>
                    <td className="py-2 px-3 text-right tabular-nums text-on-surface whitespace-nowrap">
                      {item.recordCount === null ? "—" : item.recordCount}
                    </td>
                    <td className="py-2 px-3 font-mono text-label-sm text-text-secondary whitespace-nowrap">
                      {checksum ? `${checksum.slice(0, 12)}…` : "—"}
                    </td>
                  </tr>
                );
              })}
              {!isLoadingSnapshot && snapshotKeys.length === 0 && (
                <tr>
                  <td
                    colSpan={5}
                    className="py-4 px-3 text-center text-text-secondary"
                  >
                    No browser snapshot available.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Step 2 — Restore from Backup */}
      <Card className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <Badge variant="outline">Step 2</Badge>
            <CardTitle>Restore Browser Backup</CardTitle>
          </div>
          <p className="text-body-md text-text-secondary">
            Validate a previously downloaded CourseTrack JSON backup and restore non-empty keys back into this browser&apos;s localStorage after confirmation.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => void handleSelectRestoreFile(e)}
            className="hidden"
            aria-label="Select backup JSON file"
          />
          <Button
            type="button"
            variant="outline"
            onClick={() => fileInputRef.current?.click()}
          >
            <FileJson className="w-4 h-4 stroke-[1.75]" aria-hidden="true" />
            <span>Select Backup File</span>
          </Button>
          {restoreFileName && (
            <span className="text-body-sm text-text-secondary font-mono truncate max-w-full">
              {restoreFileName}
            </span>
          )}
        </div>

        {restoreValidation && !restoreValidation.valid && (
          <div
            role="alert"
            className="flex items-start gap-2.5 px-3 py-2.5 rounded-md border border-border bg-surface-subtle text-body-sm text-on-surface"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{restoreValidation.error ?? "Backup validation failed."}</span>
          </div>
        )}

        {restoreValidation?.valid && (
          <div className="flex flex-col gap-3">
            <div className="overflow-x-auto border border-border rounded-md">
              <table className="w-full text-left border-collapse text-body-sm">
                <thead>
                  <tr className="border-b border-border bg-surface-subtle text-text-secondary">
                    <th className="py-2 px-3 font-medium">Data Store</th>
                    <th className="py-2 px-3 font-medium">Included</th>
                    <th className="py-2 px-3 font-medium">JSON</th>
                    <th className="py-2 px-3 font-medium">Checksum</th>
                    <th className="py-2 px-3 font-medium text-right">Records</th>
                  </tr>
                </thead>
                <tbody>
                  {restoreValidation.keys.map((k) => (
                    <tr
                      key={k.key}
                      className="border-b border-border last:border-b-0"
                    >
                      <td className="py-2 px-3 font-medium text-on-surface whitespace-nowrap">
                        {BACKUP_KEY_LABELS[k.key]}
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        {k.present ? "Yes" : "No (skipped)"}
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        {!k.present ? "—" : k.validJson ? "Valid" : "Invalid (raw kept)"}
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        {!k.present ? "—" : k.checksumValid ? "Match" : "Mismatch"}
                      </td>
                      <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                        {k.recordCount === null ? "—" : k.recordCount}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {restoreValidation.keys.some(
              (k) => k.present && (!k.checksumValid || !k.validJson),
            ) && (
              <div className="flex items-start gap-2.5 px-3 py-2.5 rounded-md border border-border bg-surface-subtle text-body-sm text-on-surface">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  One or more keys contain malformed JSON or a checksum mismatch. Restoring will write those raw strings verbatim.
                </span>
              </div>
            )}

            <div className="flex items-center justify-end">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsRestoreDialogOpen(true)}
                disabled={restoreWillOverwriteCount === 0}
              >
                <Upload className="w-4 h-4 stroke-[1.75]" aria-hidden="true" />
                <span>Restore to Browser Storage</span>
              </Button>
            </div>
          </div>
        )}

        {restoreFeedback && (
          <div className="flex items-center gap-2 text-body-sm text-on-surface px-3 py-2 rounded-md border border-border bg-surface-subtle">
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{restoreFeedback}</span>
          </div>
        )}
      </Card>

      {/* Step 3 — Preview Import (Dry Run) */}
      <Card className="flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <Badge variant="outline">Step 3</Badge>
              <CardTitle>Preview Import (Dry Run)</CardTitle>
            </div>
            <p className="text-body-md text-text-secondary">
              Inspects what will be created, skipped, warned, rejected, or conflicted in your signed-in account. Writes nothing to the database.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={() => void handlePreviewImport()}
            disabled={!snapshot || isPreviewLoading}
          >
            <Database className="w-4 h-4 stroke-[1.75]" aria-hidden="true" />
            <span>{isPreviewLoading ? "Previewing..." : "Preview Import"}</span>
          </Button>
        </div>

        {previewError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 px-3 py-2.5 rounded-md border border-border bg-surface-subtle text-body-sm text-on-surface"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{previewError}</span>
          </div>
        )}

        {activePreview && (
          <div className="flex flex-col gap-4">
            {/* Counts grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              {[
                ["Courses", activePreview.counts.courses],
                ["Modules", activePreview.counts.modules],
                ["Lessons", activePreview.counts.lessons],
                ["Chapters", activePreview.counts.lessonsWithChapter],
                ["Unknown dur.", activePreview.counts.lessonsUnknownDuration],
                ["Tasks", activePreview.counts.tasks],
                ["Sessions", activePreview.counts.studySessions],
                ["Commitments", activePreview.counts.commitments],
                ["Overnight", activePreview.counts.overnightCommitments],
                ["Conversations", activePreview.counts.conversations],
                ["Messages", activePreview.counts.messages],
                ["Remapped refs", activePreview.counts.remappableRefs],
              ].map(([label, value]) => (
                <div
                  key={String(label)}
                  className="p-3 rounded-md border border-border bg-surface-subtle flex flex-col gap-0.5"
                >
                  <span className="text-label-sm text-text-secondary">
                    {label}
                  </span>
                  <span className="text-title-md font-title tabular-nums text-on-surface">
                    {value}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-3 text-body-sm text-text-secondary">
              <span>
                <strong className="text-on-surface">Will create:</strong>{" "}
                {formatCounterEntries(activePreview.willCreate)}
              </span>
              <span>
                <strong className="text-on-surface">Identical (skip):</strong>{" "}
                {formatCounterEntries(activePreview.willSkipIdentical)}
              </span>
              <span>
                <strong className="text-on-surface">Preferences:</strong>{" "}
                {activePreview.counts.preferencesPresent ? "Included" : "Not present"}
              </span>
              <span>
                <strong className="text-on-surface">Integrations:</strong>{" "}
                {activePreview.counts.integrationPreferencesPresent
                  ? "Included"
                  : "Not present"}
              </span>
            </div>

            {/* Warnings */}
            {activePreview.warnings.length > 0 && (
              <div className="flex flex-col gap-2">
                <h4 className="text-label-md font-medium text-on-surface">
                  Warnings ({activePreview.warnings.length})
                </h4>
                <div className="flex flex-col gap-1.5">
                  {activePreview.warnings.map((w, idx) => (
                    <div
                      key={`${w.code}-${w.recordId ?? idx}-${idx}`}
                      className="flex items-start gap-2 px-3 py-2 rounded-md border border-border bg-surface-subtle text-body-sm text-on-surface"
                    >
                      <AlertTriangle
                        className="w-4 h-4 shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <span className="font-mono text-label-sm text-text-secondary">
                          {w.code} · {BACKUP_KEY_LABELS[w.key]}
                        </span>
                        <span>{w.message}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Invalid records */}
            {activePreview.invalidRecords.length > 0 && (
              <div className="flex flex-col gap-2">
                <h4 className="text-label-md font-medium text-on-surface">
                  Invalid Records ({activePreview.invalidRecords.length})
                </h4>
                <div className="overflow-x-auto border border-border rounded-md">
                  <table className="w-full text-left border-collapse text-body-sm">
                    <thead>
                      <tr className="border-b border-border bg-surface-subtle text-text-secondary">
                        <th className="py-2 px-3 font-medium">Key</th>
                        <th className="py-2 px-3 font-medium">Record</th>
                        <th className="py-2 px-3 font-medium">Reason</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activePreview.invalidRecords.map((inv, idx) => (
                        <tr
                          key={`${inv.key}-${inv.index ?? "all"}-${idx}`}
                          className="border-b border-border last:border-b-0"
                        >
                          <td className="py-2 px-3 whitespace-nowrap font-medium">
                            {BACKUP_KEY_LABELS[inv.key]}
                          </td>
                          <td className="py-2 px-3 font-mono text-label-sm text-text-secondary whitespace-nowrap">
                            {inv.recordId ?? (inv.index !== null ? `#${inv.index}` : "whole key")}
                          </td>
                          <td className="py-2 px-3 text-on-surface">
                            <div>{inv.reason}</div>
                            <div className="font-mono text-label-sm text-text-secondary truncate max-w-md">
                              {inv.rawPreview}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Conflicts */}
            {activePreview.conflicts.length > 0 && (
              <div className="flex flex-col gap-2">
                <h4 className="text-label-md font-medium text-on-surface">
                  Conflicts requiring choice ({unresolvedConflicts.length} remaining)
                </h4>
                <div className="flex flex-col gap-2">
                  {activePreview.conflicts.map((conflict) => {
                    const selected = conflictChoices[conflict.conflictKey];
                    return (
                      <div
                        key={conflict.conflictKey}
                        className="p-3 rounded-md border border-border flex flex-col gap-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium text-body-md text-on-surface">
                            {conflict.label}
                          </span>
                          <span className="font-mono text-label-sm text-text-secondary">
                            {conflict.conflictKey}
                          </span>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-body-sm">
                          <div className="p-2 rounded bg-surface-subtle text-text-secondary">
                            <span className="font-medium text-on-surface">DB:</span>{" "}
                            {conflict.existingSummary}
                          </div>
                          <div className="p-2 rounded bg-surface-subtle text-text-secondary">
                            <span className="font-medium text-on-surface">Backup:</span>{" "}
                            {conflict.incomingSummary}
                          </div>
                        </div>
                        <div
                          className="flex flex-wrap gap-2"
                          role="radiogroup"
                          aria-label={`Conflict resolution for ${conflict.label}`}
                        >
                          {conflict.allowedChoices.map((choice) => (
                            <Button
                              key={choice}
                              type="button"
                              variant={selected === choice ? "default" : "outline"}
                              size="sm"
                              aria-pressed={selected === choice}
                              onClick={() =>
                                setConflictChoices((prev) => ({
                                  ...prev,
                                  [conflict.conflictKey]: choice,
                                }))
                              }
                            >
                              {CHOICE_LABELS[choice]}
                            </Button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </Card>

      {/* Step 4 — Import Into Database */}
      <Card className="flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <Badge variant="outline">Step 4</Badge>
              <CardTitle>Import Into Signed-In Account</CardTitle>
            </div>
            <p className="text-body-md text-text-secondary">
              Runs inside a single PostgreSQL transaction and is safe to retry. Browser localStorage is never modified or deleted.
            </p>
          </div>
          <Button
            type="button"
            variant="default"
            onClick={() => void handleCommitImport()}
            disabled={!canImport}
          >
            <Upload className="w-4 h-4 stroke-[1.75]" aria-hidden="true" />
            <span>{isImporting ? "Importing..." : "Import Into Database"}</span>
          </Button>
        </div>

        <ul className="flex flex-col gap-1.5 text-body-sm text-text-secondary">
          <li className="flex items-center gap-2">
            <CheckCircle2
              className={cn(
                "w-4 h-4 shrink-0",
                backupDownloaded ? "text-on-surface" : "text-text-secondary/50",
              )}
              aria-hidden="true"
            />
            <span className={backupDownloaded ? "text-on-surface" : ""}>
              Download a JSON backup of the current browser snapshot
            </span>
          </li>
          <li className="flex items-center gap-2">
            <CheckCircle2
              className={cn(
                "w-4 h-4 shrink-0",
                activePreview ? "text-on-surface" : "text-text-secondary/50",
              )}
              aria-hidden="true"
            />
            <span className={activePreview ? "text-on-surface" : ""}>
              Run Preview Import for the current snapshot
            </span>
          </li>
          <li className="flex items-center gap-2">
            <CheckCircle2
              className={cn(
                "w-4 h-4 shrink-0",
                activePreview && unresolvedConflicts.length === 0
                  ? "text-on-surface"
                  : "text-text-secondary/50",
              )}
              aria-hidden="true"
            />
            <span
              className={
                activePreview && unresolvedConflicts.length === 0
                  ? "text-on-surface"
                  : ""
              }
            >
              Resolve all conflicts ({unresolvedConflicts.length} remaining)
            </span>
          </li>
        </ul>

        {importError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 px-3 py-2.5 rounded-md border border-border bg-surface-subtle text-body-sm text-on-surface"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{importError}</span>
          </div>
        )}

        {importSummary && (
          <div className="p-4 rounded-md border border-border bg-surface-subtle flex flex-col gap-2 text-body-sm">
            <div className="flex flex-wrap items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-on-surface" aria-hidden="true" />
              <span className="font-medium text-on-surface">
                {importSummary.alreadyImported
                  ? "Already imported (idempotent retry — no duplicates created)"
                  : "Import completed atomically"}
              </span>
              <Badge variant="outline">
                {importSummary.remappedRefs} ref(s) remapped
              </Badge>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-text-secondary">
              <span>
                <strong className="text-on-surface">Created:</strong>{" "}
                {formatCounterEntries(importSummary.created)}
              </span>
              <span>
                <strong className="text-on-surface">Updated:</strong>{" "}
                {formatCounterEntries(importSummary.updated)}
              </span>
              <span>
                <strong className="text-on-surface">Copied:</strong>{" "}
                {formatCounterEntries(importSummary.copied)}
              </span>
              <span>
                <strong className="text-on-surface">Skipped identical:</strong>{" "}
                {formatCounterEntries(importSummary.skippedIdentical)}
              </span>
              <span>
                <strong className="text-on-surface">Kept existing:</strong>{" "}
                {formatCounterEntries(importSummary.keptExisting)}
              </span>
              <span>
                <strong className="text-on-surface">Invalid reported:</strong>{" "}
                {importSummary.invalidCount}
              </span>
            </div>
          </div>
        )}
      </Card>

      {/* Step 5 — Verify & Export Database */}
      <Card className="flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <Badge variant="outline">Step 5</Badge>
              <CardTitle>Verify &amp; Export Database</CardTitle>
            </div>
            <p className="text-body-md text-text-secondary">
              Compares individual records and key fields — not just counts — between browser storage and your PostgreSQL account, and exports your database workspace as JSON.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => void handleExportDb()}
              disabled={isExportingDb}
            >
              <Download className="w-4 h-4 stroke-[1.75]" aria-hidden="true" />
              <span>{isExportingDb ? "Exporting..." : "Export Database JSON"}</span>
            </Button>
            <Button
              type="button"
              variant="default"
              onClick={() => void handleVerify()}
              disabled={!snapshot || isVerifying}
            >
              <ShieldCheck className="w-4 h-4 stroke-[1.75]" aria-hidden="true" />
              <span>{isVerifying ? "Verifying..." : "Verify Browser vs DB"}</span>
            </Button>
          </div>
        </div>

        {verifyError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 px-3 py-2.5 rounded-md border border-border bg-surface-subtle text-body-sm text-on-surface"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{verifyError}</span>
          </div>
        )}

        {verification && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2 text-body-sm">
              <Badge variant="default">{verification.matches} matched</Badge>
              <Badge variant="outline">{verification.mismatches} mismatched</Badge>
              <Badge variant="outline">
                {verification.keptExisting} kept existing
              </Badge>
              <Badge variant="outline">
                {verification.copied} copied
              </Badge>
              <Badge variant="outline">
                {verification.missingInDb} missing in DB
              </Badge>
              <Badge variant="outline">
                {verification.extraInDb} extra in DB
              </Badge>
              {verifyExportedAt && (
                <span className="text-text-secondary text-label-sm font-mono">
                  Checked {new Date(verifyExportedAt).toLocaleString()}
                </span>
              )}
            </div>

            <div className="overflow-x-auto border border-border rounded-md">
              <table className="w-full text-left border-collapse text-body-sm">
                <thead>
                  <tr className="border-b border-border bg-surface-subtle text-text-secondary">
                    <th className="py-2 px-3 font-medium">Entity</th>
                    <th className="py-2 px-3 font-medium text-right">Browser</th>
                    <th className="py-2 px-3 font-medium text-right">Database</th>
                  </tr>
                </thead>
                <tbody>
                  {(
                    [
                      ["Courses", verification.counts.courses],
                      ["Modules", verification.counts.modules],
                      ["Lessons", verification.counts.lessons],
                      ["Tasks", verification.counts.tasks],
                      ["Study Sessions", verification.counts.studySessions],
                      ["Commitments", verification.counts.commitments],
                      ["Conversations", verification.counts.conversations],
                      ["Messages", verification.counts.messages],
                    ] as const
                  ).map(([label, pair]) => (
                    <tr
                      key={label}
                      className="border-b border-border last:border-b-0"
                    >
                      <td className="py-2 px-3 font-medium text-on-surface">
                        {label}
                      </td>
                      <td className="py-2 px-3 text-right tabular-nums">
                        {pair.local}
                      </td>
                      <td className="py-2 px-3 text-right tabular-nums">
                        {pair.db}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {verification.diffs.length > 0 && (
              <div className="overflow-x-auto border border-border rounded-md">
                <table className="w-full text-left border-collapse text-body-sm">
                  <thead>
                    <tr className="border-b border-border bg-surface-subtle text-text-secondary">
                      <th className="py-2 px-3 font-medium">Type</th>
                      <th className="py-2 px-3 font-medium">Record</th>
                      <th className="py-2 px-3 font-medium">Result</th>
                      <th className="py-2 px-3 font-medium">Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {verification.diffs.map((d, idx) => (
                      <tr
                        key={`${d.entity}-${d.recordKey}-${idx}`}
                        className="border-b border-border last:border-b-0"
                      >
                        <td className="py-2 px-3 whitespace-nowrap">
                          {d.entity}
                        </td>
                        <td className="py-2 px-3 text-on-surface">
                          <div className="font-medium">{d.label}</div>
                          <div className="font-mono text-label-sm text-text-secondary">
                            {d.recordKey}
                          </div>
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap">
                          <Badge
                            variant={d.status === "match" ? "default" : "outline"}
                          >
                            {VERIFY_STATUS_LABELS[d.status]}
                          </Badge>
                        </td>
                        <td className="py-2 px-3 text-text-secondary">
                          {d.mismatches.length > 0 ? d.mismatches.join(", ") : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </Card>

      <ConfirmDialog
        open={isRestoreDialogOpen}
        title="Restore browser storage?"
        description={`This will overwrite ${restoreWillOverwriteCount} non-empty CourseTrack key(s) in this browser's localStorage with the exact raw contents of "${restoreFileName ?? "selected backup"}". Empty keys in the backup will be skipped.`}
        confirmLabel="Restore Backup"
        cancelLabel="Cancel"
        onConfirm={handleConfirmRestore}
        onCancel={() => setIsRestoreDialogOpen(false)}
      />
    </div>
  );
}
