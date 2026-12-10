import { readFileSync } from "node:fs";

function readPackageVersion(): string {
	const file = new URL("../package.json", import.meta.url);
	const pkg = JSON.parse(readFileSync(file, "utf8")) as { version?: unknown };

	if (typeof pkg.version !== "string") {
		throw new Error("package.json has no version");
	}

	return pkg.version;
}

export const VERSION = readPackageVersion();
