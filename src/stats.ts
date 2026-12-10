import type { Chat, ChatReply } from "./llm";

export interface SectionCounts {
  summarized: number;
  cached: number;
  skipped: number;
  failed: number;
}

export interface RunStats {
  sections: SectionCounts;
  calls: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  unknownUsageCalls: number;
}

export interface SectionUsage {
  calls: number;
  tokens: number | null;
}

export function createRunStats(): RunStats {
  return {
    sections: { summarized: 0, cached: 0, skipped: 0, failed: 0 },
    calls: 0,
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    unknownUsageCalls: 0,
  };
}

export function trackUsage(chat: Chat, stats: RunStats): { chat: Chat; usage: SectionUsage } {
  const usage: SectionUsage = { calls: 0, tokens: null };

  const tracked: Chat = async (messages) => {
    stats.calls++;
    usage.calls++;

    let reply: ChatReply;

    try {
      reply = await chat(messages);
    } catch (error) {
      stats.unknownUsageCalls++;
      usage.tokens = null;
      throw error;
    }

    if (reply.usage) {
      stats.promptTokens += reply.usage.prompt;
      stats.completionTokens += reply.usage.completion;
      stats.totalTokens += reply.usage.total;
      usage.tokens = (usage.tokens ?? 0) + reply.usage.total;
    } else {
      stats.unknownUsageCalls++;
      usage.tokens = null;
    }

    return reply;
  };

  return { chat: tracked, usage };
}
