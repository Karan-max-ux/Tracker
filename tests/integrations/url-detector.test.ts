import { describe, expect, it } from "vitest";
import {
  canonicalizeCourseUrl,
  detectCoursePlatformUrl,
  findDuplicateCourse,
  getProviderFromCoursePlatform,
} from "@/lib/integrations/url-detector";
import type { CourseRecord } from "@/types/course";

function makeCourse(overrides: Partial<CourseRecord>): CourseRecord {
  return {
    id: "course-1",
    title: "Sample Course",
    shortTitle: "Sample",
    description: "Sample description",
    category: "Computer Science",
    platform: "Other",
    courseUrl: "",
    thumbnail: "",
    instructor: "Instructor",
    totalDuration: 60,
    completedDuration: 0,
    progress: 0,
    status: "Not Started",
    priority: "Medium",
    targetDate: "2027-02-15",
    createdAt: "2026-12-30T00:00:00.000Z",
    icon: "terminal",
    modules: [],
    ...overrides,
  };
}

describe("detectCoursePlatformUrl — validation & safety", () => {
  it("rejects empty and whitespace-only input", () => {
    const empty = detectCoursePlatformUrl("");
    expect(empty.valid).toBe(false);
    if (!empty.valid) expect(empty.code).toBe("EMPTY_URL");

    const spaces = detectCoursePlatformUrl("   \t  ");
    expect(spaces.valid).toBe(false);
    if (!spaces.valid) expect(spaces.code).toBe("EMPTY_URL");
  });

  it("rejects malformed URLs and embedded control characters", () => {
    const malformed = detectCoursePlatformUrl("not-a-url");
    expect(malformed.valid).toBe(false);
    if (!malformed.valid) expect(malformed.code).toBe("INVALID_URL");

    const controlChar = detectCoursePlatformUrl("https://example.com/\nfoo");
    expect(controlChar.valid).toBe(false);
    if (!controlChar.valid) expect(controlChar.code).toBe("INVALID_URL");
  });

  it("rejects unsupported URL protocols", () => {
    for (const raw of [
      "javascript:alert(1)",
      "file:///etc/passwd",
      "ftp://example.com/course",
      "data:text/html,<script>alert(1)</script>",
    ]) {
      const result = detectCoursePlatformUrl(raw);
      expect(result.valid).toBe(false);
      if (!result.valid) expect(result.code).toBe("UNSUPPORTED_PROTOCOL");
    }
  });

  it("rejects URLs containing embedded username or password credentials", () => {
    for (const raw of [
      "https://user:pass@www.youtube.com/watch?v=dQw4w9WgXcQ",
      "https://user@udemy.com/course/react/",
      "https://:secret@coursera.org/learn/ml",
    ]) {
      const result = detectCoursePlatformUrl(raw);
      expect(result.valid).toBe(false);
      if (!result.valid) expect(result.code).toBe("EMBEDDED_CREDENTIALS");
    }
  });

  it("accepts HTTP links and emits normalization warnings", () => {
    const yt = detectCoursePlatformUrl(
      "http://youtube.com/watch?v=dQw4w9WgXcQ",
    );
    expect(yt.valid).toBe(true);
    if (yt.valid) {
      expect(yt.canonicalUrl).toBe("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
      expect(yt.warnings.some((w) => w.includes("HTTPS"))).toBe(true);
    }

    const generic = detectCoursePlatformUrl("http://example.com/course");
    expect(generic.valid).toBe(true);
    if (generic.valid) {
      expect(generic.canonicalUrl).toBe("http://example.com/course");
      expect(generic.warnings.some((w) => w.includes("HTTP"))).toBe(true);
    }
  });
});

describe("detectCoursePlatformUrl — YouTube", () => {
  it("detects youtube.com/watch URLs and strips tracking parameters", () => {
    const result = detectCoursePlatformUrl(
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ&si=abc123&t=42&utm_source=email&feature=shared",
    );
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.provider).toBe("youtube");
      expect(result.coursePlatform).toBe("YouTube");
      expect(result.resourceKind).toBe("youtube-video");
      expect(result.youtubeVideoId).toBe("dQw4w9WgXcQ");
      expect(result.canonicalUrl).toBe(
        "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      );
    }
  });

  it("detects youtu.be URLs with and without playlist context", () => {
    const result = detectCoursePlatformUrl(
      "https://youtu.be/abc123XYZ00?list=PLillGF-RfqbY3c2r0htQyVbDJJoBFE6Rb&si=track",
    );
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.provider).toBe("youtube");
      expect(result.youtubeVideoId).toBe("abc123XYZ00");
      expect(result.youtubePlaylistId).toBe(
        "PLillGF-RfqbY3c2r0htQyVbDJJoBFE6Rb",
      );
      expect(result.resourceLabel).toBe("YouTube video in playlist");
      expect(result.canonicalUrl).toBe(
        "https://www.youtube.com/watch?v=abc123XYZ00&list=PLillGF-RfqbY3c2r0htQyVbDJJoBFE6Rb",
      );
    }
  });

  it("detects YouTube playlist URLs", () => {
    const result = detectCoursePlatformUrl(
      "https://www.youtube.com/playlist?list=PLillGF-RfqbY3c2r0htQyVbDJJoBFE6Rb&utm_medium=web",
    );
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.provider).toBe("youtube");
      expect(result.resourceKind).toBe("youtube-playlist");
      expect(result.youtubePlaylistId).toBe(
        "PLillGF-RfqbY3c2r0htQyVbDJJoBFE6Rb",
      );
      expect(result.canonicalUrl).toBe(
        "https://www.youtube.com/playlist?list=PLillGF-RfqbY3c2r0htQyVbDJJoBFE6Rb",
      );
    }
  });

  it("detects YouTube Shorts, embed, live, and education URLs", () => {
    const shorts = detectCoursePlatformUrl(
      "https://www.youtube.com/shorts/AbCdEf12345?feature=share",
    );
    expect(shorts.valid).toBe(true);
    if (shorts.valid) {
      expect(shorts.resourceKind).toBe("youtube-short");
      expect(shorts.youtubeVideoId).toBe("AbCdEf12345");
      expect(shorts.canonicalUrl).toBe(
        "https://www.youtube.com/watch?v=AbCdEf12345",
      );
    }

    const embed = detectCoursePlatformUrl(
      "https://www.youtube.com/embed/EmBeD123456?autoplay=1",
    );
    expect(embed.valid).toBe(true);
    if (embed.valid) {
      expect(embed.resourceKind).toBe("youtube-video");
      expect(embed.youtubeVideoId).toBe("EmBeD123456");
      expect(embed.canonicalUrl).toBe(
        "https://www.youtube.com/watch?v=EmBeD123456",
      );
    }

    const live = detectCoursePlatformUrl(
      "https://www.youtube.com/live/LiVeId12345?si=abc",
    );
    expect(live.valid).toBe(true);
    if (live.valid) {
      expect(live.resourceKind).toBe("youtube-video");
      expect(live.youtubeVideoId).toBe("LiVeId12345");
      expect(live.canonicalUrl).toBe(
        "https://www.youtube.com/watch?v=LiVeId12345",
      );
    }

    const education = detectCoursePlatformUrl(
      "https://www.youtube.com/education",
    );
    expect(education.valid).toBe(true);
    if (education.valid) {
      expect(education.provider).toBe("youtube");
      expect(education.resourceKind).toBe("youtube-education");
      expect(education.warnings.length).toBeGreaterThan(0);
    }
  });
});

describe("detectCoursePlatformUrl — Udemy, Coursera, generic & lookalikes", () => {
  it("detects and canonicalizes Udemy course URLs", () => {
    const result = detectCoursePlatformUrl(
      "https://udemy.com/course/React-The-Complete-Guide/learn/lecture/123?couponCode=TEST&utm_campaign=abc",
    );
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.provider).toBe("udemy");
      expect(result.coursePlatform).toBe("Udemy");
      expect(result.resourceKind).toBe("udemy-course");
      expect(result.courseSlug).toBe("react-the-complete-guide");
      expect(result.canonicalUrl).toBe(
        "https://www.udemy.com/course/react-the-complete-guide/",
      );
    }
  });

  it("detects and canonicalizes Coursera course, specialization, and certificate URLs", () => {
    const course = detectCoursePlatformUrl(
      "https://www.coursera.org/learn/machine-learning?utm_source=email#syllabus",
    );
    expect(course.valid).toBe(true);
    if (course.valid) {
      expect(course.provider).toBe("coursera");
      expect(course.coursePlatform).toBe("Coursera");
      expect(course.resourceKind).toBe("coursera-course");
      expect(course.canonicalUrl).toBe(
        "https://www.coursera.org/learn/machine-learning",
      );
    }

    const spec = detectCoursePlatformUrl(
      "https://coursera.org/specializations/deep-learning/",
    );
    expect(spec.valid).toBe(true);
    if (spec.valid) {
      expect(spec.resourceKind).toBe("coursera-specialization");
      expect(spec.canonicalUrl).toBe(
        "https://www.coursera.org/specializations/deep-learning",
      );
    }

    const cert = detectCoursePlatformUrl(
      "https://www.coursera.org/professional-certificates/google-data-analytics",
    );
    expect(cert.valid).toBe(true);
    if (cert.valid) {
      expect(cert.resourceKind).toBe("coursera-certificate");
      expect(cert.courseSlug).toBe("google-data-analytics");
    }
  });

  it("classifies generic websites and malicious lookalike domains as 'other'", () => {
    const urls = [
      "https://frontendmasters.com/courses/typescript/",
      "https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ",
      "https://evil-youtube.com/watch?v=dQw4w9WgXcQ",
      "https://udemy.com.phishing.org/course/fake/",
      "https://notcoursera.org/learn/fake",
      "https://youtu.be.attacker.test/dQw4w9WgXcQ",
    ];

    for (const url of urls) {
      const result = detectCoursePlatformUrl(url);
      expect(result.valid).toBe(true);
      if (result.valid) {
        expect(result.provider).toBe("other");
        expect(result.coursePlatform).toBe("Other");
        expect(result.resourceKind).toBe("website");
      }
    }
  });

  it("canonicalizes generic URLs by removing tracking params/hashes and sorting remaining params", () => {
    const first = canonicalizeCourseUrl(
      "https://EXAMPLE.com/docs/intro/?b=2&utm_source=x&gclid=123&a=1#top",
    );
    const second = canonicalizeCourseUrl(
      "https://example.com/docs/intro?a=1&b=2&fbclid=xyz&ref=nav",
    );
    expect(first).toBe("https://example.com/docs/intro?a=1&b=2");
    expect(first).toBe(second);
    expect(canonicalizeCourseUrl("javascript:alert(1)")).toBeNull();
  });

  it("maps CoursePlatform strings to integration provider IDs", () => {
    expect(getProviderFromCoursePlatform("YouTube")).toBe("youtube");
    expect(getProviderFromCoursePlatform("Udemy")).toBe("udemy");
    expect(getProviderFromCoursePlatform("Coursera")).toBe("coursera");
    expect(getProviderFromCoursePlatform("Other")).toBe("other");
  });
});

describe("findDuplicateCourse", () => {
  const existingCourses: CourseRecord[] = [
    makeCourse({
      id: "yt-video",
      title: "JS Crash Course",
      platform: "YouTube",
      courseUrl: "https://youtu.be/dQw4w9WgXcQ?si=oldshare",
    }),
    makeCourse({
      id: "yt-playlist",
      title: "React Playlist",
      platform: "YouTube",
      courseUrl:
        "https://www.youtube.com/playlist?list=PLillGF-RfqbY3c2r0htQyVbDJJoBFE6Rb",
    }),
    makeCourse({
      id: "udemy-react",
      title: "React Complete Guide",
      platform: "Udemy",
      courseUrl:
        "https://www.udemy.com/course/react-the-complete-guide/learn/lecture/99",
    }),
    makeCourse({
      id: "generic-docs",
      title: "TypeScript Handbook",
      platform: "Other",
      courseUrl: "https://www.typescriptlang.org/docs/handbook/?utm_source=book",
    }),
  ];

  it("detects equivalent YouTube video URLs across watch, shorts, embed, live, and youtu.be formats", () => {
    const equivalentUrls = [
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      "https://youtube.com/shorts/dQw4w9WgXcQ",
      "https://www.youtube.com/embed/dQw4w9WgXcQ",
      "https://www.youtube.com/live/dQw4w9WgXcQ",
      "http://m.youtube.com/watch?v=dQw4w9WgXcQ&t=90",
    ];

    for (const candidate of equivalentUrls) {
      const detected = detectCoursePlatformUrl(candidate);
      expect(detected.valid).toBe(true);
      if (detected.valid) {
        const dup = findDuplicateCourse(detected, existingCourses);
        expect(dup?.courseId).toBe("yt-video");
        expect(dup?.reason).toBe("youtube-video-id");
      }
    }
  });

  it("detects duplicate YouTube playlists and canonical Udemy/generic URLs", () => {
    const playlist = detectCoursePlatformUrl(
      "http://youtube.com/playlist?list=PLillGF-RfqbY3c2r0htQyVbDJJoBFE6Rb&utm_source=share",
    );
    expect(playlist.valid).toBe(true);
    if (playlist.valid) {
      expect(findDuplicateCourse(playlist, existingCourses)).toMatchObject({
        courseId: "yt-playlist",
        reason: "youtube-playlist-id",
      });
    }

    const udemy = detectCoursePlatformUrl(
      "https://udemy.com/course/react-the-complete-guide/",
    );
    expect(udemy.valid).toBe(true);
    if (udemy.valid) {
      expect(findDuplicateCourse(udemy, existingCourses)).toMatchObject({
        courseId: "udemy-react",
        reason: "canonical-url",
      });
    }

    const docs = detectCoursePlatformUrl(
      "https://www.typescriptlang.org/docs/handbook#intro",
    );
    expect(docs.valid).toBe(true);
    if (docs.valid) {
      expect(findDuplicateCourse(docs, existingCourses)).toMatchObject({
        courseId: "generic-docs",
        reason: "canonical-url",
      });
    }
  });

  it("returns null when no existing course matches the canonical URL or ID", () => {
    const unique = detectCoursePlatformUrl(
      "https://www.udemy.com/course/brand-new-course/",
    );
    expect(unique.valid).toBe(true);
    if (unique.valid) {
      expect(findDuplicateCourse(unique, existingCourses)).toBeNull();
    }
  });
});
