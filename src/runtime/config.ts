import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { ChatOpenAI } from "@langchain/openai";
import type { LlmConfig } from "../config";
import type { Chat, ChatMessage, TokenUsage } from "../llm";

export function createChatModel(
	config: LlmConfig,
	model = config.model,
): ChatOpenAI {
	return new ChatOpenAI({
		model,
		apiKey: config.apiKey,
		configuration: { baseURL: config.baseUrl },
	});
}

function toLangChainMessage(
	message: ChatMessage,
): SystemMessage | HumanMessage {
	return message.role === "system"
		? new SystemMessage(message.content)
		: new HumanMessage(message.content);
}

function toTokenUsage(
	usage:
		| { input_tokens?: number; output_tokens?: number; total_tokens?: number }
		| undefined,
): TokenUsage | undefined {
	if (!usage) return undefined;

	const prompt = usage.input_tokens ?? 0;
	const completion = usage.output_tokens ?? 0;

	return {
		prompt,
		completion,
		total: usage.total_tokens ?? prompt + completion,
	};
}

export function createLangChainChat(
	config: LlmConfig,
	model: BaseChatModel = createChatModel(config),
): Chat {
	return async (messages) => {
		const reply = await model.invoke(messages.map(toLangChainMessage));

		return {
			content: reply.text,
			usage: toTokenUsage(reply.usage_metadata),
		};
	};
}
