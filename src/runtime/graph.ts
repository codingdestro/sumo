import { END, START, StateGraph } from "@langchain/langgraph";
import { isAbortError } from "../abort";
import {
	type AgentDefinition,
	createAgentRegistry,
	defaultAgents,
} from "../agents";
import type { Chat } from "../llm";
import { DEFAULT_MAX_CHARS } from "../section";
import { type ChapterContext, contextForAgent } from "./context";
import { runAgent } from "./execute";
import {
	type AgentRunError,
	ChapterState,
	type ChapterStateType,
	type ChapterStateUpdate,
} from "./state";

export interface ChapterGraphOptions {
	chat: Chat;
	agents?: readonly AgentDefinition<unknown>[];
	maxChars?: number;
}

export interface ChapterAgentsResult {
	artifacts: Record<string, unknown>;
	errors: AgentRunError[];
}

export function buildChapterGraph(options: ChapterGraphOptions) {
	const registry = createAgentRegistry(options.agents ?? defaultAgents);
	const names = registry.names();
	const maxChars = options.maxChars ?? DEFAULT_MAX_CHARS;

	if (names.length === 0) {
		throw new Error("A chapter graph needs at least one agent");
	}

	const graph = new StateGraph<
		typeof ChapterState,
		ChapterStateType,
		ChapterStateUpdate,
		string
	>(ChapterState);

	for (const name of names) {
		graph.addNode(name, async (state: typeof ChapterState.State) => {
			try {
				const output = await runAgent(
					registry.get(name),
					contextForAgent(state.context, maxChars),
					options.chat,
				);

				return { artifacts: { [name]: output } };
			} catch (error) {
				if (isAbortError(error)) throw error;

				return {
					errors: [
						{
							agent: name,
							message: error instanceof Error ? error.message : String(error),
						},
					],
				};
			}
		});
		graph.addEdge(START, name);
		graph.addEdge(name, END);
	}

	return graph.compile();
}

export async function runChapterAgents(
	context: ChapterContext,
	options: ChapterGraphOptions,
): Promise<ChapterAgentsResult> {
	const result = await buildChapterGraph(options).invoke({ context });

	return { artifacts: result.artifacts, errors: result.errors };
}
