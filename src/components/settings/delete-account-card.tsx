"use client";

import { useEffect, useRef, useState } from "react";
import { AlertCircle, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useStorageMode } from "@/hooks/use-storage-mode";
import { apiFetch, getApiErrorMessage } from "@/lib/api-client";

export function DeleteAccountCard() {
  const mode = useStorageMode();
  const [isOpen, setIsOpen] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    inputRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !isDeleting) {
        setIsOpen(false);
        setConfirmText("");
        setError(null);
        triggerRef.current?.focus();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isDeleting]);

  if (mode !== "database") {
    return null;
  }

  function closeModal() {
    if (isDeleting) return;
    setIsOpen(false);
    setConfirmText("");
    setError(null);
    triggerRef.current?.focus();
  }

  async function handleDeleteAccount(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (confirmText.trim() !== "DELETE") {
      setError('Please type "DELETE" exactly to confirm.');
      return;
    }

    setError(null);
    setIsDeleting(true);
    try {
      await apiFetch<{ ok: true; deleted: true }>("/api/account", {
        method: "DELETE",
        body: JSON.stringify({ confirm: "DELETE" }),
      });
      window.location.assign("/login?account=deleted");
    } catch (err) {
      setError(
        getApiErrorMessage(err, "Unable to delete your account right now."),
      );
      setIsDeleting(false);
    }
  }

  return (
    <>
      <Card className="p-6 border-border-strong flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-1 max-w-xl">
            <CardTitle>Delete Account</CardTitle>
            <p className="text-body-sm text-text-secondary leading-relaxed">
              Permanently delete your CourseTrack account and remove all stored
              data associated with it, including your profile, sessions, linked
              sign-in accounts, courses, modules, lessons, tasks, study
              sessions, availability, commitments, preferences, assistant
              history, and import records. This cannot be undone.
            </p>
          </div>
          <Button
            ref={triggerRef}
            type="button"
            variant="outline"
            className="border-primary text-on-surface hover:bg-primary hover:text-on-primary"
            onClick={() => {
              setConfirmText("");
              setError(null);
              setIsOpen(true);
            }}
          >
            <Trash2 className="w-4 h-4 stroke-[1.75]" aria-hidden="true" />
            <span>Delete my account</span>
          </Button>
        </div>
      </Card>

      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-overlay"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) closeModal();
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-account-dialog-title"
            className="w-full max-w-md rounded-lg border border-border-strong bg-surface p-6 flex flex-col gap-4 shadow-lg"
          >
            <div className="flex flex-col gap-1.5">
              <h2
                id="delete-account-dialog-title"
                className="text-title-md text-on-surface"
              >
                Permanently delete your account?
              </h2>
              <p className="text-body-sm text-text-secondary leading-relaxed">
                This will immediately remove your account and all data linked to
                it from our database. Consider exporting a JSON backup in{" "}
                <strong className="font-medium text-on-surface">
                  Settings → Data Transfer
                </strong>{" "}
                first. Browser localStorage keys are never modified.
              </p>
            </div>

            <form
              onSubmit={(event) => void handleDeleteAccount(event)}
              className="flex flex-col gap-4"
            >
              <label className="flex flex-col gap-1.5">
                <span className="text-label-md text-on-surface">
                  Type{" "}
                  <code className="font-mono bg-surface-subtle px-1.5 py-0.5 rounded border border-border">
                    DELETE
                  </code>{" "}
                  to confirm
                </span>
                <Input
                  ref={inputRef}
                  type="text"
                  autoComplete="off"
                  value={confirmText}
                  onChange={(event) => {
                    setConfirmText(event.target.value);
                    setError(null);
                  }}
                  placeholder="DELETE"
                  disabled={isDeleting}
                />
              </label>

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded border border-primary bg-surface-subtle px-3 py-2.5 text-body-sm text-on-surface"
                >
                  <AlertCircle
                    className="w-4 h-4 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>{error}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  onClick={closeModal}
                  disabled={isDeleting}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="default"
                  disabled={isDeleting || confirmText.trim() !== "DELETE"}
                >
                  {isDeleting ? "Deleting..." : "Delete my account"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
