import "server-only";
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import {
  MAX_CONVERSATIONS,
  MAX_MESSAGES_PER_CONVERSATION,
  generateConversationTitle,
} from "@/lib/assistant-service";
import { ApiServiceError } from "@/lib/server/api-utils";
import type {
  AssistantActionProposal,
  AssistantConversation,
  AssistantMessage,
  AssistantMessageStatus,
  AssistantPlanCard,
  AssistantRole,
  AssistantSourceMode,
} from "@/types/assistant";

const CONVERSATION_INCLUDE = {
  messages: {
    orderBy: { createdAt: "asc" as const },
  },
};

type ConversationWithMessages = Prisma.AssistantConversationGetPayload<{
  include: typeof CONVERSATION_INCLUDE;
}>;

const INTERRUPTED_MESSAGE =
  "Response was interrupted. Click Retry to try again.";

function mapDbConversation(
  row: ConversationWithMessages,
): AssistantConversation {
  // Keep existing recovery behavior: never return a message stuck in "streaming".
  const messages: AssistantMessage[] = row.messages
    .slice(-MAX_MESSAGES_PER_CONVERSATION)
    .map((msg) => {
      const status =
        msg.status === "streaming"
          ? ("error" as AssistantMessageStatus)
          : (msg.status as AssistantMessageStatus);
      const record: AssistantMessage = {
        id: msg.id,
        role: msg.role as AssistantRole,
        content: msg.content,
        createdAt: msg.createdAt.toISOString(),
        status,
      };
      if (msg.sourceMode) record.sourceMode = msg.sourceMode as AssistantSourceMode;
      if (status === "error") {
        record.errorMessage = msg.errorMessage ?? INTERRUPTED_MESSAGE;
      } else if (msg.errorMessage) {
        record.errorMessage = msg.errorMessage;
      }
      if (msg.planCardJson && typeof msg.planCardJson === "object") {
        record.planCard = msg.planCardJson as unknown as AssistantPlanCard;
      }
      if (Array.isArray(msg.actionProposalsJson)) {
        record.actionProposals =
          msg.actionProposalsJson as unknown as AssistantActionProposal[];
      }
      return record;
    });

  return {
    id: row.id,
    title: row.title,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    messages,
  };
}

export interface AppendMessageInput {
  role: AssistantRole;
  content: string;
  status?: AssistantMessageStatus;
  sourceMode?: AssistantSourceMode;
  errorMessage?: string;
  planCard?: AssistantPlanCard;
  actionProposals?: AssistantActionProposal[];
}

export async function listConversationsForUser(
  prisma: PrismaClient,
  userId: string,
): Promise<AssistantConversation[]> {
  const rows = await prisma.assistantConversation.findMany({
    where: { userId },
    include: CONVERSATION_INCLUDE,
    orderBy: { updatedAt: "desc" },
    take: MAX_CONVERSATIONS,
  });
  return rows.map(mapDbConversation);
}

export async function getConversationForUser(
  prisma: PrismaClient,
  userId: string,
  conversationId: string,
): Promise<AssistantConversation | null> {
  const row = await prisma.assistantConversation.findFirst({
    where: { id: conversationId, userId },
    include: CONVERSATION_INCLUDE,
  });
  return row ? mapDbConversation(row) : null;
}

export async function createConversationForUser(
  prisma: PrismaClient,
  userId: string,
  input: { title?: string; initialMessage?: AppendMessageInput },
): Promise<AssistantConversation> {
  const created = await prisma.$transaction(async (tx) => {
    const title =
      input.title?.trim() ||
      (input.initialMessage
        ? generateConversationTitle(input.initialMessage.content)
        : "New conversation");

    const conversation = await tx.assistantConversation.create({
      data: {
        userId,
        title,
        ...(input.initialMessage
          ? {
              messages: {
                create: {
                  userId,
                  role: input.initialMessage.role,
                  content: input.initialMessage.content.trim(),
                  status: input.initialMessage.status ?? "complete",
                  sourceMode: input.initialMessage.sourceMode ?? null,
                  errorMessage: input.initialMessage.errorMessage ?? null,
                  planCardJson: input.initialMessage.planCard
                    ? (input.initialMessage.planCard as unknown as Prisma.InputJsonValue)
                    : undefined,
                  actionProposalsJson: input.initialMessage.actionProposals
                    ? (input.initialMessage.actionProposals as unknown as Prisma.InputJsonValue)
                    : undefined,
                },
              },
            }
          : {}),
      },
      include: CONVERSATION_INCLUDE,
    });

    // Enforce MAX_CONVERSATIONS cap by removing oldest conversations.
    const overflow = await tx.assistantConversation.findMany({
      where: { userId },
      orderBy: { updatedAt: "desc" },
      skip: MAX_CONVERSATIONS,
      select: { id: true },
    });
    if (overflow.length > 0) {
      await tx.assistantConversation.deleteMany({
        where: { userId, id: { in: overflow.map((o) => o.id) } },
      });
    }

    return conversation;
  });

  return mapDbConversation(created);
}

export async function updateConversationTitleForUser(
  prisma: PrismaClient,
  userId: string,
  conversationId: string,
  title: string,
): Promise<AssistantConversation> {
  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.assistantConversation.findFirst({
      where: { id: conversationId, userId },
      select: { id: true },
    });
    if (!existing) {
      throw new ApiServiceError(404, "NOT_FOUND", "Conversation not found.");
    }

    return tx.assistantConversation.update({
      where: { id: existing.id },
      data: { title: title.trim() },
      include: CONVERSATION_INCLUDE,
    });
  });

  return mapDbConversation(updated);
}

export async function appendMessageForUser(
  prisma: PrismaClient,
  userId: string,
  conversationId: string,
  input: AppendMessageInput,
): Promise<AssistantConversation> {
  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.assistantConversation.findFirst({
      where: { id: conversationId, userId },
      include: { messages: { orderBy: { createdAt: "asc" }, select: { id: true } } },
    });
    if (!existing) {
      throw new ApiServiceError(404, "NOT_FOUND", "Conversation not found.");
    }

    await tx.assistantMessage.create({
      data: {
        conversationId: existing.id,
        userId,
        role: input.role,
        content: input.content.trim(),
        status: input.status ?? "complete",
        sourceMode: input.sourceMode ?? null,
        errorMessage: input.errorMessage ?? null,
        planCardJson: input.planCard
          ? (input.planCard as unknown as Prisma.InputJsonValue)
          : undefined,
        actionProposalsJson: input.actionProposals
          ? (input.actionProposals as unknown as Prisma.InputJsonValue)
          : undefined,
      },
    });

    // Enforce MAX_MESSAGES_PER_CONVERSATION cap (drop oldest beyond 60).
    const allMessages = await tx.assistantMessage.findMany({
      where: { conversationId: existing.id, userId },
      orderBy: { createdAt: "desc" },
      skip: MAX_MESSAGES_PER_CONVERSATION,
      select: { id: true },
    });
    if (allMessages.length > 0) {
      await tx.assistantMessage.deleteMany({
        where: { userId, id: { in: allMessages.map((m) => m.id) } },
      });
    }

    // Generate title from first user message if conversation is still untitled.
    const nextTitle =
      existing.title === "New conversation" &&
      existing.messages.length === 0 &&
      input.role === "user"
        ? generateConversationTitle(input.content)
        : existing.title;

    return tx.assistantConversation.update({
      where: { id: existing.id },
      data: { title: nextTitle, updatedAt: new Date() },
      include: CONVERSATION_INCLUDE,
    });
  });

  return mapDbConversation(updated);
}

export interface UpdateMessageInput {
  content?: string;
  status?: AssistantMessageStatus;
  sourceMode?: AssistantSourceMode | null;
  errorMessage?: string | null;
  planCard?: AssistantPlanCard | null;
  actionProposals?: AssistantActionProposal[] | null;
}

export async function updateMessageForUser(
  prisma: PrismaClient,
  userId: string,
  conversationId: string,
  messageId: string,
  input: UpdateMessageInput,
): Promise<AssistantConversation> {
  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.assistantMessage.findFirst({
      where: { id: messageId, conversationId, userId },
      select: { id: true },
    });
    if (!existing) {
      throw new ApiServiceError(404, "NOT_FOUND", "Message not found.");
    }

    const data: Prisma.AssistantMessageUpdateInput = {};
    if (input.content !== undefined) data.content = input.content.trim();
    if (input.status !== undefined) data.status = input.status;
    if (input.sourceMode !== undefined) data.sourceMode = input.sourceMode;
    if (input.errorMessage !== undefined) data.errorMessage = input.errorMessage;
    if (input.planCard !== undefined) {
      data.planCardJson =
        input.planCard === null
          ? Prisma.DbNull
          : (input.planCard as unknown as Prisma.InputJsonValue);
    }
    if (input.actionProposals !== undefined) {
      data.actionProposalsJson =
        input.actionProposals === null
          ? Prisma.DbNull
          : (input.actionProposals as unknown as Prisma.InputJsonValue);
    }

    await tx.assistantMessage.update({
      where: { id: existing.id },
      data,
    });

    return tx.assistantConversation.update({
      where: { id: conversationId },
      data: { updatedAt: new Date() },
      include: CONVERSATION_INCLUDE,
    });
  });

  return mapDbConversation(updated);
}

export async function deleteConversationForUser(
  prisma: PrismaClient,
  userId: string,
  conversationId: string,
): Promise<void> {
  const result = await prisma.assistantConversation.deleteMany({
    where: { id: conversationId, userId },
  });
  if (result.count === 0) {
    throw new ApiServiceError(404, "NOT_FOUND", "Conversation not found.");
  }
}
