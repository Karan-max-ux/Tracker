import { config as loadEnv } from "dotenv";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { PrismaClient } from "../src/generated/prisma/client";

loadEnv({ path: ".env.local" });
loadEnv({ path: ".env" });

if (process.env.NODE_ENV === "production") {
  console.error("Refusing to run dev seed when NODE_ENV=production.");
  process.exit(1);
}

const connectionString = process.env.DATABASE_URL?.trim();
if (!connectionString) {
  console.error("DATABASE_URL is required to run the dev seed.");
  process.exit(1);
}

const pool = new Pool({ connectionString });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

async function main() {
  const devUser = await prisma.user.upsert({
    where: { email: "dev@coursetrack.local" },
    update: {},
    create: {
      id: "dev-user-local",
      name: "CourseTrack Dev",
      email: "dev@coursetrack.local",
      emailVerified: false,
    },
  });

  // Neutral availability defaults (all 7 days disabled)
  const weekdays = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
  for (const day of weekdays) {
    await prisma.availabilityDay.upsert({
      where: { userId_day: { userId: devUser.id, day } },
      update: {},
      create: {
        userId: devUser.id,
        day,
        enabled: false,
      },
    });
  }

  await prisma.userPreference.upsert({
    where: { userId: devUser.id },
    update: {},
    create: {
      userId: devUser.id,
      displayName: "CourseTrack Dev",
      timeZone: "Asia/Kolkata",
      dateFormat: "mmm",
      weekStartDay: "mon",
      dailyTargetMinutes: 180,
      weeklyTargetMinutes: 1080,
      preferredStudyDays: ["mon", "tue", "wed", "thu", "fri"],
      minSessionMinutes: 25,
      preferredSessionMinutes: 45,
      maxSessionMinutes: 90,
      shortBreakMinutes: 10,
      longBreakMinutes: 20,
      longBreakFrequency: 2,
      preferredStartTime: "09:00",
      preferredEndTime: "21:00",
      studyTimePreference: "flexible",
      focusPreference: "balanced",
      schedulingStrategy: "balanced",
      allowMultipleSessionsPerDay: true,
      allowWeekendStudy: true,
      defaultCoursePriority: "medium",
      notifications: {
        "daily-reminders": true,
        "deadline-reminders": true,
        "missed-task-reminders": true,
        "revision-reminders": true,
        "weekly-summary": true,
      },
      theme: "light",
      density: "comfortable",
    },
  });

  await prisma.integrationPreference.upsert({
    where: { userId: devUser.id },
    update: {},
    create: {
      userId: devUser.id,
      preferredImportPlatform: "YouTube",
      autoDetectPlatformFromUrl: true,
      showManualFallbackTips: true,
      dismissedNotices: [],
    },
  });

  const sampleCourse = await prisma.course.upsert({
    where: { userId_slug: { userId: devUser.id, slug: "dev-sample-course" } },
    update: {},
    create: {
      userId: devUser.id,
      slug: "dev-sample-course",
      clientId: "seed-course-1",
      title: "Sample DSA Study Track",
      shortTitle: "Sample DSA",
      description: "Dev-only seed course demonstrating chapter grouping and unknown durations.",
      category: "Computer Science",
      platform: "Apna College",
      courseUrl: "https://www.apnacollege.in/path-player?courseid=sigma-8",
      canonicalUrl: "https://www.apnacollege.in/path-player?courseid=sigma-8",
      instructor: "Sample Instructor",
      totalDuration: 60,
      completedDuration: 0,
      progress: 0,
      status: "Not Started",
      priority: "Medium",
      targetDate: "2027-01-30",
      icon: "code-2",
    },
  });

  const sampleModule = await prisma.courseModule.upsert({
    where: {
      courseId_clientId: {
        courseId: sampleCourse.id,
        clientId: "seed-module-1",
      },
    },
    update: {},
    create: {
      courseId: sampleCourse.id,
      userId: devUser.id,
      clientId: "seed-module-1",
      title: "Module 1: Foundations",
      order: 0,
      defaultOpen: true,
    },
  });

  await prisma.courseLesson.upsert({
    where: {
      moduleId_clientId: {
        moduleId: sampleModule.id,
        clientId: "seed-lesson-1",
      },
    },
    update: {},
    create: {
      moduleId: sampleModule.id,
      userId: devUser.id,
      clientId: "seed-lesson-1",
      title: "Variables & Data Types",
      chapter: "Chapter 1: Basics",
      order: 0,
      duration: 60,
      durationKnown: true,
      type: "Video",
    },
  });

  await prisma.courseLesson.upsert({
    where: {
      moduleId_clientId: {
        moduleId: sampleModule.id,
        clientId: "seed-lesson-2",
      },
    },
    update: {},
    create: {
      moduleId: sampleModule.id,
      userId: devUser.id,
      clientId: "seed-lesson-2",
      title: "Practice Problem Set",
      chapter: "Chapter 1: Basics",
      order: 1,
      duration: 0,
      durationKnown: false,
      type: "Exercise",
    },
  });

  console.log(`Dev seed completed for user ${devUser.email} (id: ${devUser.id}).`);
}

main()
  .catch((error) => {
    console.error("Dev seed failed:", error instanceof Error ? error.message : error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });
