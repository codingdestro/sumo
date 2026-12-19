import { Annotation } from "@langchain/langgraph";
import type { ChapterContext } from "./context";

export interface AgentRunError {
	agent: string;
	message: string;
}

export const ChapterState = Annotation.Root({
	context: Annotation<ChapterContext>(),
	artifacts: Annotation<Record<string, unknown>>({
		reducer: (left, right) => ({ ...left, ...right }),
		default: () => ({}),
	}),
	errors: Annotation<AgentRunError[]>({
		reducer: (left, right) => [...left, ...right],
		default: () => [],
	}),
});

export type ChapterStateType = typeof ChapterState.State;
export type ChapterStateUpdate = typeof ChapterState.Update;
