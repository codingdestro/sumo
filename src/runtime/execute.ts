import { isAbortError } from "../abort";
import { type AgentDefinition, AgentOutputError } from "../agents/agent";
import { type Chat, LlmRequestError } from "../llm";
import { type ChapterInput, ChapterInputSchema } from "../schemas/common";

const MAX_ATTEMPTS = 2;

export function extractJsonObject(content: string): unknown {
	const trimmed = content.trim();
	const fenced = /^```(?:json)?\s*\n([\s\S]*?)\n?```$/.exec(trimmed);
	const text = fenced ? fenced[1] : trimmed;
	const start = text.indexOf("{");
	const end = text.lastIndexOf("}");

	if (start === -1 || end <= start) {
		throw new Error("Response did not contain a JSON object");
	}

	return JSON.parse(text.slice(start, end + 1));
}

function retryPrompt(problems: string[]): string {
	return [
		"Your previous reply was invalid:",
		...problems.map((problem) => `- ${problem}`),
		"Return only the JSON object requested, with no fence and no extra text.",
	].join("\n");
}

function formatIssue(issue: { path: PropertyKey[]; message: string }): string {
	const path = issue.path.join(".");
	return `${path.length > 0 ? path : "output"}: ${issue.message}`;
}

export async function runAgent<TOutput>(
	agent: AgentDefinition<TOutput>,
	input: ChapterInput,
	chat: Chat,
): Promise<TOutput> {
	const messages = agent.buildMessages(ChapterInputSchema.parse(input));
	let problems: string[] = [];

	for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
		if (attempt > 0 && problems.length > 0) {
			messages.push({ role: "user", content: retryPrompt(problems) });
		}

		let content: string;

		try {
			content = (await chat(messages)).content;
		} catch (error) {
			if (isAbortError(error)) throw error;
			if (error instanceof LlmRequestError && !error.retryable) throw error;
			if (attempt > 0) throw error;

			problems = [];
			continue;
		}

		let json: unknown;

		try {
			json = extractJsonObject(content);
		} catch {
			problems = ["Response did not contain a JSON object."];
			continue;
		}

		const parsed = agent.output.safeParse(json);

		if (parsed.success) return parsed.data;

		problems = parsed.error.issues.map(formatIssue);
	}

	throw new AgentOutputError(agent.name, problems);
}
