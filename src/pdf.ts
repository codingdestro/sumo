import { LiteParse, type ParseResult } from "@llamaindex/liteparse";

const parser = new LiteParse({
	ocrEnabled: false,
	outputFormat: "markdown",
	quiet: true,
});

export type ParsedDocument = ParseResult;

export async function parsePdf(
	input: string | Uint8Array,
): Promise<ParsedDocument> {
	return parser.parse(input);
}
