import { describe, expect, test } from "bun:test";
import { join, resolve } from "node:path";
import {
	codeAgent,
	createAgentRegistry,
	defaultAgents,
	defineAgent,
	diagramAgent,
	summaryAgent,
} from "../src/agents";
import {
	buildChapterGraph,
	ChapterState,
	contextForAgent,
	createChapterContext,
	createChatModel,
	createLangChainChat,
	runAgent,
	runChapterAgents,
} from "../src/runtime";
import {
	ChapterInputSchema,
	CodeOutputSchema,
	DiagramSchema,
	SummarySchema,
	validateMermaid,
} from "../src/schemas";

const root = resolve(import.meta.dir, "..");

async function sources(pattern: string): Promise<Array<[string, string]>> {
	const files = [...new Bun.Glob(pattern).scanSync({ cwd: root })];

	return Promise.all(
		files.map(async (file) => [file, await Bun.file(join(root, file)).text()]),
	);
}

describe("module barrels", () => {
	test("schemas exports the contracts", () => {
		expect(ChapterInputSchema).toBeDefined();
		expect(SummarySchema).toBeDefined();
		expect(DiagramSchema).toBeDefined();
		expect(CodeOutputSchema).toBeDefined();
		expect(validateMermaid).toBeDefined();
	});

	test("agents exports the built-ins and runtime helpers", () => {
		expect(summaryAgent.name).toBe("summary");
		expect(diagramAgent.name).toBe("diagram");
		expect(codeAgent.name).toBe("code");
		expect(defineAgent).toBeDefined();
		expect(createAgentRegistry).toBeDefined();
		expect(defaultAgents.map((agent) => agent.name)).toEqual([
			"summary",
			"diagram",
			"code",
		]);
	});

	test("runtime exports execution and orchestration", () => {
		expect(createChapterContext).toBeDefined();
		expect(contextForAgent).toBeDefined();
		expect(runAgent).toBeDefined();
		expect(buildChapterGraph).toBeDefined();
		expect(runChapterAgents).toBeDefined();
		expect(ChapterState).toBeDefined();
		expect(createChatModel).toBeDefined();
		expect(createLangChainChat).toBeDefined();
	});
});

describe("module boundaries", () => {
	test("agents do not import runtime", async () => {
		for (const [file, source] of await sources("src/agents/*.ts")) {
			expect(`${file}:${/from "\.\.\/runtime/.test(source)}`).toBe(
				`${file}:false`,
			);
		}
	});

	test("schemas depend on neither agents nor runtime", async () => {
		for (const [file, source] of await sources("src/schemas/*.ts")) {
			expect(`${file}:${/from "\.\.\/(agents|runtime)/.test(source)}`).toBe(
				`${file}:false`,
			);
		}
	});

	test("runtime holds no agent prompts", async () => {
		for (const [file, source] of await sources("src/runtime/*.ts")) {
			expect(`${file}:${source.includes("Return only a JSON object")}`).toBe(
				`${file}:false`,
			);
		}
	});
});
