import { describe, expect, it } from "vitest";
import { addLessonToModule, createCourseRecord } from "@/lib/course-service";
import { isValidIntegrationPreferences, createDefaultIntegrationPreferences } from "@/lib/integration-service";
import {
  detectCoursePlatformUrl,
  findDuplicateCourse,
  getProviderFromCoursePlatform,
} from "@/lib/integrations/url-detector";
import type { CourseRecord } from "@/types/course";

const SIGMA_8_URL =
  "https://www.apnacollege.in/path-player?courseid=sigma-8&unit=68319b01405b77fb54006b75Unit";
const SIGMA_8_CANONICAL =
  "https://www.apnacollege.in/path-player?courseid=sigma-8";

function makeCourse(overrides: Partial<CourseRecord>): CourseRecord {
  return {
    id: "course-1",
    title: "Sample Course",
    shortTitle: "Sample",
    description: "Sample description",
    category: "DSA & Web Dev",
    platform: "Apna College",
    courseUrl: "",
    thumbnail: "",
    instructor: "Apna College",
    totalDuration: 0,
    completedDuration: 0,
    progress: 0,
    status: "Not Started",
    priority: "Medium",
    targetDate: "2027-02-15",
    createdAt: "2026-12-30T00:00:00.000Z",
    icon: "code-2",
    modules: [],
    ...overrides,
  };
}

describe("Apna College URL detection", () => {
  it("detects valid Sigma 8 URL with www and preserves original deep link & unit ID", () => {
    const result = detectCoursePlatformUrl(SIGMA_8_URL);
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.provider).toBe("apna-college");
      expect(result.coursePlatform).toBe("Apna College");
      expect(result.resourceKind).toBe("apna-college-course");
      expect(result.resourceLabel).toBe("Apna College course");
      expect(result.courseSlug).toBe("sigma-8");
      expect(result.externalUnitId).toBe("68319b01405b77fb54006b75Unit");
      expect(result.suggestedTitle).toBe("Sigma 8");
      expect(result.rawUrl).toBe(SIGMA_8_URL);
      expect(result.canonicalUrl).toBe(SIGMA_8_CANONICAL);
      expect(result.warnings).toEqual([]);
    }
  });

  it("supports URLs with and without www and formats other course slugs cleanly", () => {
    const noWww = detectCoursePlatformUrl(
      "https://apnacollege.in/path-player?courseid=alpha-plus-dsa&unit=abc123Unit",
    );
    expect(noWww.valid).toBe(true);
    if (noWww.valid) {
      expect(noWww.provider).toBe("apna-college");
      expect(noWww.courseSlug).toBe("alpha-plus-dsa");
      expect(noWww.suggestedTitle).toBe("Alpha Plus Dsa");
      expect(noWww.canonicalUrl).toBe(
        "https://www.apnacollege.in/path-player?courseid=alpha-plus-dsa",
      );
    }

    const withVersion = detectCoursePlatformUrl(
      "https://www.apnacollege.in/path-player/?courseid=Delta-5.0",
    );
    expect(withVersion.valid).toBe(true);
    if (withVersion.valid) {
      expect(withVersion.courseSlug).toBe("delta-5.0");
      expect(withVersion.suggestedTitle).toBe("Delta 5.0");
      expect(withVersion.externalUnitId).toBeUndefined();
    }
  });

  it("normalizes HTTP Apna College path-player URLs to HTTPS with warning", () => {
    const result = detectCoursePlatformUrl(
      "http://apnacollege.in/path-player?courseid=sigma-8",
    );
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.canonicalUrl).toBe(SIGMA_8_CANONICAL);
      expect(result.warnings.some((w) => w.includes("HTTPS"))).toBe(true);
    }
  });

  it("rejects missing, empty, invalid, and badly percent-encoded courseid parameters", () => {
    const cases = [
      "https://www.apnacollege.in/path-player",
      "https://www.apnacollege.in/path-player?unit=68319b01405b77fb54006b75Unit",
      "https://www.apnacollege.in/path-player?courseid=",
      "https://www.apnacollege.in/path-player?courseid=%20%20",
      "https://www.apnacollege.in/path-player?courseid=sigma..8",
      "https://www.apnacollege.in/path-player?courseid=bad%20id",
      "https://www.apnacollege.in/path-player?courseid=%E0%A4%A",
      "https://www.apnacollege.in/path-player?courseid=sigma-8&unit=%ZZ",
    ];

    for (const url of cases) {
      const result = detectCoursePlatformUrl(url);
      expect(result.valid, `Expected invalid for ${url}`).toBe(false);
      if (!result.valid) {
        expect(result.code).toBe("INVALID_URL");
      }
    }
  });

  it("rejects embedded credentials and unsupported schemes", () => {
    const creds = detectCoursePlatformUrl(
      "https://user:pass@www.apnacollege.in/path-player?courseid=sigma-8",
    );
    expect(creds.valid).toBe(false);
    if (!creds.valid) expect(creds.code).toBe("EMBEDDED_CREDENTIALS");

    const js = detectCoursePlatformUrl("javascript:alert(1)");
    expect(js.valid).toBe(false);
    if (!js.valid) expect(js.code).toBe("UNSUPPORTED_PROTOCOL");
  });

  it("classifies lookalike and invalid hostnames as 'other', never 'apna-college'", () => {
    const lookalikes = [
      "https://apnacollege.in.evil.example/path-player?courseid=sigma-8",
      "https://evil-apnacollege.in/path-player?courseid=sigma-8",
      "https://fake.apnacollege.in/path-player?courseid=sigma-8",
      "https://apnacollege.com/path-player?courseid=sigma-8",
    ];

    for (const url of lookalikes) {
      const result = detectCoursePlatformUrl(url);
      expect(result.valid).toBe(true);
      if (result.valid) {
        expect(result.provider).toBe("other");
        expect(result.coursePlatform).toBe("Other");
      }
    }
  });

  it("handles unrelated Apna College pages with an honest warning and no course slug", () => {
    const unrelated = detectCoursePlatformUrl("https://www.apnacollege.in/home");
    expect(unrelated.valid).toBe(true);
    if (unrelated.valid) {
      expect(unrelated.provider).toBe("apna-college");
      expect(unrelated.coursePlatform).toBe("Apna College");
      expect(unrelated.resourceKind).toBe("website");
      expect(unrelated.courseSlug).toBeUndefined();
      expect(unrelated.suggestedTitle).toBeUndefined();
      expect(unrelated.warnings.length).toBeGreaterThan(0);
    }

    const unrelatedHttp = detectCoursePlatformUrl(
      "http://apnacollege.in/about",
    );
    expect(unrelatedHttp.valid).toBe(true);
    if (unrelatedHttp.valid) {
      expect(unrelatedHttp.warnings.some((w) => w.includes("HTTP"))).toBe(true);
    }
  });

  it("maps Apna College platform string to provider ID and allows preference storage", () => {
    expect(getProviderFromCoursePlatform("Apna College")).toBe("apna-college");
    const prefs = {
      ...createDefaultIntegrationPreferences(),
      preferredImportPlatform: "Apna College" as const,
    };
    expect(isValidIntegrationPreferences(prefs)).toBe(true);
  });
});

describe("Apna College duplicate detection", () => {
  const existingCourses: CourseRecord[] = [
    makeCourse({
      id: "sigma-8",
      title: "Sigma 8",
      platform: "Apna College",
      courseUrl: SIGMA_8_URL,
    }),
    makeCourse({
      id: "yt-course",
      title: "React Playlist",
      platform: "YouTube",
      courseUrl:
        "https://www.youtube.com/playlist?list=PLillGF-RfqbY3c2r0htQyVbDJJoBFE6Rb",
    }),
  ];

  it("matches duplicate course slug across different unit IDs and www variants", () => {
    const diffUnit = detectCoursePlatformUrl(
      "https://apnacollege.in/path-player?courseid=sigma-8&unit=999999999999999999999999Unit",
    );
    expect(diffUnit.valid).toBe(true);
    if (diffUnit.valid) {
      expect(findDuplicateCourse(diffUnit, existingCourses)).toMatchObject({
        courseId: "sigma-8",
        courseTitle: "Sigma 8",
        reason: "apna-college-course-id",
      });
    }
  });

  it("does not flag different Apna College slugs or other providers as duplicates", () => {
    const otherBatch = detectCoursePlatformUrl(
      "https://www.apnacollege.in/path-player?courseid=sigma-9&unit=68319b01405b77fb54006b75Unit",
    );
    expect(otherBatch.valid).toBe(true);
    if (otherBatch.valid) {
      expect(findDuplicateCourse(otherBatch, existingCourses)).toBeNull();
    }

    const yt = detectCoursePlatformUrl(
      "https://www.youtube.com/playlist?list=PLillGF-RfqbY3c2r0htQyVbDJJoBFE6Rb",
    );
    expect(yt.valid).toBe(true);
    if (yt.valid) {
      expect(findDuplicateCourse(yt, existingCourses)?.courseId).toBe(
        "yt-course",
      );
    }
  });
});

describe("Apna College manual course & lesson creation", () => {
  it("preserves original deep link, module/lesson order, sourceUrl, and unknown durations", () => {
    const created = createCourseRecord(
      {
        title: "Sigma 8",
        description: "Manual curriculum tracking for Sigma 8",
        platform: "Apna College",
        courseUrl: SIGMA_8_URL,
        modules: [
          {
            title: "Module 1 — DSA Foundations",
            lessons: [
              {
                title: "Arrays & Basics",
                duration: 0,
                durationKnown: false,
                type: "Video",
                sourceUrl: SIGMA_8_URL,
              },
              {
                title: "Recursion",
                duration: 45,
                durationKnown: true,
                type: "Video",
              },
            ],
          },
        ],
      },
      [],
    );

    expect(created.platform).toBe("Apna College");
    expect(created.courseUrl).toBe(SIGMA_8_URL);
    expect(created.modules).toHaveLength(1);
    expect(created.modules[0].lessons).toHaveLength(2);
    expect(created.modules[0].lessons[0]).toMatchObject({
      title: "Arrays & Basics",
      duration: 0,
      durationKnown: false,
      sourceUrl: SIGMA_8_URL,
      completed: false,
    });
    expect(created.modules[0].lessons[1]).toMatchObject({
      title: "Recursion",
      duration: 45,
      completed: false,
    });
    expect(created.totalDuration).toBe(45);

    // Inline addLessonToModule also preserves unknown duration & sourceUrl
    const withThird = addLessonToModule(
      [created],
      created.id,
      created.modules[0].id,
      {
        title: "Backtracking (duration TBD)",
        duration: 0,
        durationKnown: false,
        type: "Video",
        sourceUrl:
          "https://www.apnacollege.in/path-player?courseid=sigma-8&unit=abcUnit",
      },
    )[0];

    expect(withThird.modules[0].lessons[2]).toMatchObject({
      title: "Backtracking (duration TBD)",
      duration: 0,
      durationKnown: false,
      sourceUrl:
        "https://www.apnacollege.in/path-player?courseid=sigma-8&unit=abcUnit",
      completed: false,
    });
    expect(withThird.totalDuration).toBe(45);
  });
});
