import { describe, expect, test } from "bun:test";
import { PassThrough } from "node:stream";
import { createSpinner } from "../src/spinner";

describe("createSpinner", () => {
  test("writes nothing when disabled", async () => {
    const stream = new PassThrough();
    let output = "";
    stream.on("data", (chunk) => {
      output += chunk.toString();
    });

    const spinner = createSpinner(false, stream as unknown as NodeJS.WriteStream);

    spinner.start("summarizing");
    spinner.update("summarizing · 1/3 done");
    spinner.clear();
    spinner.stop();

    await Bun.sleep(10);

    expect(output).toBe("");
  });

  test("renders frames when enabled", async () => {
    const stream = new PassThrough();
    const tty = stream as unknown as { isTTY: boolean; columns: number };
    tty.isTTY = true;
    tty.columns = 80;

    let output = "";
    stream.on("data", (chunk) => {
      output += chunk.toString();
    });

    const spinner = createSpinner(true, stream as unknown as NodeJS.WriteStream);

    spinner.start("summarizing");
    await Bun.sleep(120);
    spinner.stop();

    expect(output.length).toBeGreaterThan(0);
  });
});
