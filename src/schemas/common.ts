import { z } from "zod";

export const ChapterInputSchema = z.object({
	bookTitle: z.string().trim().min(1),
	chapterTitle: z.string().trim().min(1),
	text: z.string().trim().min(1),
	concepts: z.array(z.string().trim().min(1)).default([]),
	truncated: z.boolean().default(false),
});

export type ChapterInput = z.infer<typeof ChapterInputSchema>;
