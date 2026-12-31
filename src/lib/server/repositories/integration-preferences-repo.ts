import "server-only";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import {
  createDefaultIntegrationPreferences,
  isValidIntegrationPreferences,
  normalizeIntegrationPreferences,
} from "@/lib/integration-service";
import { ApiServiceError } from "@/lib/server/api-utils";
import type { CoursePlatform } from "@/types";
import type { IntegrationPreferences } from "@/types/integration";

type IntegrationPrefRow = Prisma.IntegrationPreferenceGetPayload<
  Record<string, never>
>;

function mapDbIntegrationPref(row: IntegrationPrefRow): IntegrationPreferences {
  return {
    version: 1,
    preferredImportPlatform: row.preferredImportPlatform as CoursePlatform,
    autoDetectPlatformFromUrl: row.autoDetectPlatformFromUrl,
    showManualFallbackTips: row.showManualFallbackTips,
    dismissedNotices: [...row.dismissedNotices],
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Returns non-sensitive integration UI preferences or defaults without writing
 * a row when untouched. Never stores or returns secrets, keys, or tokens.
 */
export async function getIntegrationPreferencesForUser(
  prisma: PrismaClient,
  userId: string,
): Promise<{ preferences: IntegrationPreferences; isDefault: boolean }> {
  const row = await prisma.integrationPreference.findUnique({
    where: { userId },
  });
  if (!row) {
    return {
      preferences: createDefaultIntegrationPreferences(),
      isDefault: true,
    };
  }
  return {
    preferences: mapDbIntegrationPref(row),
    isDefault: false,
  };
}

export async function saveIntegrationPreferencesForUser(
  prisma: PrismaClient,
  userId: string,
  input: Omit<IntegrationPreferences, "updatedAt">,
): Promise<IntegrationPreferences> {
  const candidate: IntegrationPreferences = {
    version: 1,
    preferredImportPlatform: input.preferredImportPlatform,
    autoDetectPlatformFromUrl: input.autoDetectPlatformFromUrl,
    showManualFallbackTips: input.showManualFallbackTips,
    dismissedNotices: input.dismissedNotices,
    updatedAt: new Date().toISOString(),
  };

  if (!isValidIntegrationPreferences(candidate)) {
    throw new ApiServiceError(
      400,
      "VALIDATION_ERROR",
      "Invalid integration preferences payload.",
    );
  }

  const normalized = normalizeIntegrationPreferences(candidate);
  const saved = await prisma.integrationPreference.upsert({
    where: { userId },
    update: {
      preferredImportPlatform: normalized.preferredImportPlatform,
      autoDetectPlatformFromUrl: normalized.autoDetectPlatformFromUrl,
      showManualFallbackTips: normalized.showManualFallbackTips,
      dismissedNotices: normalized.dismissedNotices,
    },
    create: {
      userId,
      preferredImportPlatform: normalized.preferredImportPlatform,
      autoDetectPlatformFromUrl: normalized.autoDetectPlatformFromUrl,
      showManualFallbackTips: normalized.showManualFallbackTips,
      dismissedNotices: normalized.dismissedNotices,
    },
  });

  return mapDbIntegrationPref(saved);
}
