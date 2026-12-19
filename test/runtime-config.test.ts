import { describe, expect, test } from "bun:test";
import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { AIMessage } from "@langchain/core/messages";
import { FakeListChatModel } from "@langchain/core/utils/testing";
import { ChatOpenAI } from "@langchain/openai";
import { createChatModel, createLangChainChat } from "../src/runtime/config";

const config = {
	baseUrl: "http://api.test/v1",
	apiKey: "secret",
	model: "cheap",
};

describe("createChatModel", () => {
	test("builds a ChatOpenAI from the shared config", () => {
		expect(createChatModel(config)).toBeInstanceOf(ChatOpenAI);
	});
});

describe("createLangChainChat", () => {
	test("adapts a LangChain reply to the Chat type", async () => {
		const chat = createLangChainChat(
			config,
			new FakeListChatModel({ responses: ["hello"] }),
		);

		const reply = await chat([
			{ role: "system", content: "Be brief." },
			{ role: "user", content: "hi" },
		]);

		expect(reply.content).toBe("hello");
		expect(reply.usage).toBeUndefined();
	});

	test("maps LangChain usage metadata to token usage", async () => {
		const model = {
			invoke: async () =>
				new AIMessage({
					content: "hi",
					usage_metadata: {
						input_tokens: 10,
						output_tokens: 5,
						total_tokens: 15,
					},
				}),
		} as unknown as BaseChatModel;

		const reply = await createLangChainChat(
			config,
			model,
		)([{ role: "user", content: "hi" }]);

		expect(reply.usage).toEqual({ prompt: 10, completion: 5, total: 15 });
	});
});
