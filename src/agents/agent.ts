import type { z } from "zod";
import type { ChatMessage } from "../llm";
import type { ChapterInput } from "../schemas/common";

export interface AgentDefinition<TOutput> {
	readonly name: string;
	readonly output: z.ZodType<TOutput>;
	readonly buildMessages: (input: ChapterInput) => ChatMessage[];
}

export class AgentOutputError extends Error {
	constructor(
		readonly agent: string,
		readonly problems: string[],
	) {
		super(`Agent "${agent}" returned invalid output: ${problems.join("; ")}`);
		this.name = "AgentOutputError";
	}
}

export function defineAgent<TOutput>(
	definition: AgentDefinition<TOutput>,
): AgentDefinition<TOutput> {
	if (definition.name.trim().length === 0) {
		throw new Error("An agent needs a name");
	}

	return definition;
}

export interface AgentRegistry {
	get(name: string): AgentDefinition<unknown>;
	names(): string[];
}

export function createAgentRegistry(
	agents: readonly AgentDefinition<unknown>[],
): AgentRegistry {
	const byName = new Map<string, AgentDefinition<unknown>>();

	for (const agent of agents) {
		if (byName.has(agent.name)) {
			throw new Error(`Duplicate agent name "${agent.name}"`);
		}
		byName.set(agent.name, agent);
	}

	return {
		get(name) {
			const agent = byName.get(name);

			if (!agent) {
				throw new Error(
					`Unknown agent "${name}". Registered: ${[...byName.keys()].join(", ")}`,
				);
			}

			return agent;
		},
		names: () => [...byName.keys()],
	};
}
