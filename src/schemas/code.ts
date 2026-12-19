import { z } from "zod";

const LANGUAGE_PATTERN = /^[a-z0-9+#._-]{1,20}$/i;

export const CodeExampleSchema = z
	.object({
		title: z.string().trim().min(1),
		language: z.string().trim().min(1),
		code: z.string().min(1),
		explanation: z.string().trim().min(1),
		expectedOutput: z.string().trim().min(1).optional(),
	})
	.superRefine((example, ctx) => {
		if (!LANGUAGE_PATTERN.test(example.language)) {
			ctx.addIssue({
				code: "custom",
				path: ["language"],
				message: `"${example.language}" is not a code language identifier`,
			});
		}

		if (example.code.trim().length === 0) {
			ctx.addIssue({
				code: "custom",
				path: ["code"],
				message: "Code is empty",
			});
		}
	});

export const CodeOutputSchema = z.object({
	examples: z.array(CodeExampleSchema),
});

export type CodeExample = z.infer<typeof CodeExampleSchema>;
export type CodeOutput = z.infer<typeof CodeOutputSchema>;
