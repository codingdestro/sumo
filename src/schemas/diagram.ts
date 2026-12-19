import { z } from "zod";

export const DiagramTypeSchema = z.enum([
	"flowchart",
	"sequence",
	"class",
	"state",
	"mindmap",
]);

export type DiagramType = z.infer<typeof DiagramTypeSchema>;

const HEADERS: Record<DiagramType, RegExp> = {
	flowchart: /^flowchart\s+(TD|TB|BT|LR|RL)\b/,
	sequence: /^sequenceDiagram\b/,
	class: /^classDiagram\b/,
	state: /^stateDiagram(-v2)?\b/,
	mindmap: /^mindmap\b/,
};

const EDGES: Record<DiagramType, RegExp> = {
	flowchart: /(-->|---|==>|-\.->)/,
	sequence: /(->>|-->>|->|-->)/,
	class: /(<\|--|\*--|o--|-->|\.\.>|--\|>)/,
	state: /-->/,
	mindmap: /./,
};

export function stripMermaidFence(code: string): string {
	const trimmed = code.trim();
	const fenced = /^```(?:mermaid)?\s*\n([\s\S]*?)\n?```$/.exec(trimmed);

	return (fenced ? fenced[1] : trimmed).trim();
}

export function validateMermaid(diagram: {
	type: DiagramType;
	code: string;
}): string[] {
	const problems: string[] = [];
	const lines = diagram.code
		.split("\n")
		.map((line) => line.trim())
		.filter((line) => line.length > 0);
	const header = lines[0] ?? "";

	if (!HEADERS[diagram.type].test(header)) {
		problems.push(
			`The first line must open a ${diagram.type} diagram with the matching Mermaid header, got "${header}".`,
		);
	}

	if (diagram.type === "mindmap") {
		if (lines.length < 2) {
			problems.push("A mindmap needs at least one child node.");
		}
	} else if (!lines.some((line) => EDGES[diagram.type].test(line))) {
		problems.push(
			`The ${diagram.type} diagram needs at least one edge between nodes.`,
		);
	}

	return problems;
}

export const DiagramSchema = z
	.object({
		type: DiagramTypeSchema,
		title: z.string().trim().min(1),
		concept: z.string().trim().min(1),
		code: z.string().trim().min(1).transform(stripMermaidFence),
		explanation: z.string().trim().min(1),
	})
	.superRefine((diagram, ctx) => {
		for (const problem of validateMermaid(diagram)) {
			ctx.addIssue({ code: "custom", message: problem });
		}
	});

export type Diagram = z.infer<typeof DiagramSchema>;
