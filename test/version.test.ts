import { describe, expect, test } from "bun:test";
import { createProgram } from "../src/args";
import { VERSION } from "../src/version";

describe("version", () => {
	test("matches the package version", async () => {
		const pkg = (await Bun.file(
			new URL("../package.json", import.meta.url),
		).json()) as { version: string };

		expect(VERSION).toBe(pkg.version);
	});

	for (const flag of ["-v", "--version"]) {
		test(`prints the version for ${flag}`, () => {
			let output = "";
			const program = createProgram().configureOutput({
				writeOut: (value) => {
					output += value;
				},
			});

			let code: string | undefined;

			try {
				program.parse([flag], { from: "user" });
			} catch (error) {
				code = (error as { code?: string }).code;
			}

			expect(code).toBe("commander.version");
			expect(output.trim()).toBe(VERSION);
		});
	}
});
