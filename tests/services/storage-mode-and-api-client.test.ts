import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  ApiClientError,
  apiFetch,
  resetUnauthorizedRedirectFlagForTests,
} from "@/lib/api-client";
import { getStorageMode } from "@/lib/env";

describe("Phase 7G-2 storage mode & api-client", () => {
  const originalStorageMode = process.env.STORAGE_MODE;

  afterEach(() => {
    vi.unstubAllGlobals();
    resetUnauthorizedRedirectFlagForTests();
    if (originalStorageMode === undefined) {
      delete process.env.STORAGE_MODE;
    } else {
      process.env.STORAGE_MODE = originalStorageMode;
    }
  });

  it("getStorageMode defaults to database, supports local rollback, and rejects invalid values", () => {
    delete process.env.STORAGE_MODE;
    expect(getStorageMode()).toBe("database");

    process.env.STORAGE_MODE = "local";
    expect(getStorageMode()).toBe("local");

    process.env.STORAGE_MODE = "DATABASE";
    expect(getStorageMode()).toBe("database");

    process.env.STORAGE_MODE = "hybrid";
    expect(() => getStorageMode()).toThrow(/Invalid STORAGE_MODE/i);
  });

  it("apiFetch returns parsed JSON on 2xx and throws ApiClientError on server error without touching localStorage", async () => {
    const getItemSpy = vi.fn();
    const setItemSpy = vi.fn();
    vi.stubGlobal("window", {
      localStorage: { getItem: getItemSpy, setItem: setItemSpy },
      location: { pathname: "/courses", search: "", assign: vi.fn() },
    });

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true, value: 42 }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );
    const data = await apiFetch<{ ok: true; value: number }>("/api/courses");
    expect(data).toEqual({ ok: true, value: 42 });

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: false,
            code: "CONFLICT",
            error: "Duplicate URL.",
            fieldErrors: { courseUrl: "Already exists." },
          }),
          { status: 409, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );
    await expect(apiFetch("/api/courses", { method: "POST", body: "{}" })).rejects.toMatchObject({
      status: 409,
      code: "CONFLICT",
      message: "Duplicate URL.",
      fieldErrors: { courseUrl: "Already exists." },
    });
    expect(getItemSpy).not.toHaveBeenCalled();
    expect(setItemSpy).not.toHaveBeenCalled();
  });

  it("apiFetch redirects to /login on HTTP 401 (expired session)", async () => {
    const assign = vi.fn();
    vi.stubGlobal("window", {
      location: { pathname: "/tasks", search: "?tab=overdue", assign },
    });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        new Response(
          JSON.stringify({ ok: false, code: "UNAUTHORIZED", error: "Sign in required." }),
          { status: 401, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );

    await expect(apiFetch("/api/tasks")).rejects.toBeInstanceOf(ApiClientError);
    expect(assign).toHaveBeenCalledWith("/login?next=%2Ftasks%3Ftab%3Doverdue");
  });

  it("apiFetch turns network failures into NETWORK_ERROR without silent fallback", async () => {
    vi.stubGlobal("window", {
      location: { pathname: "/dashboard", search: "", assign: vi.fn() },
    });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new TypeError("Failed to fetch")));

    await expect(apiFetch("/api/courses")).rejects.toMatchObject({
      status: 0,
      code: "NETWORK_ERROR",
    });
  });
});
