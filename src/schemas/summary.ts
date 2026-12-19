import { z } from "zod";

export const SummaryConceptSchema = z.object({
	term: z.string().trim().min(1),
	definition: z.string().trim().min(1),
});

export const SummarySchema = z.object({
	overview: z.string().trim().min(1),
	concepts: z.array(SummaryConceptSchema).min(1),
	takeaways: z.array(z.string().trim().min(1)).min(1),
});

export type SummaryConcept = z.infer<typeof SummaryConceptSchema>;
export type Summary = z.infer<typeof SummarySchema>;
