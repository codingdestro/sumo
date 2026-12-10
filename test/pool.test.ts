import { describe, expect, test } from "bun:test";
import { mapWithConcurrency } from "../src/pool";

describe("mapWithConcurrency", () => {
  test("keeps results in input order even when tasks finish out of order", async () => {
    const delays = [30, 5, 10];

    const results = await mapWithConcurrency(delays, 3, async (delay) => {
      await Bun.sleep(delay);
      return delay * 2;
    });

    expect(results).toEqual([60, 10, 20]);
  });

  test("never exceeds the limit of tasks in flight", async () => {
    let active = 0;
    let peak = 0;

    await mapWithConcurrency([1, 2, 3, 4, 5], 2, async (item) => {
      active++;
      peak = Math.max(peak, active);
      await Bun.sleep(5);
      active--;
      return item;
    });

    expect(peak).toBe(2);
  });

  test("limit 1 runs strictly sequential", async () => {
    let active = 0;
    let peak = 0;

    await mapWithConcurrency([1, 2, 3], 1, async (item) => {
      active++;
      peak = Math.max(peak, active);
      await Bun.sleep(1);
      active--;
      return item;
    });

    expect(peak).toBe(1);
  });

  test("rejects a limit below one", async () => {
    await expect(mapWithConcurrency([1], 0, async () => 1)).rejects.toThrow(/at least 1/);
  });

  test("starts no new tasks after the signal aborts", async () => {
    const controller = new AbortController();
    let started = 0;

    const results = await mapWithConcurrency(
      [1, 2, 3, 4],
      2,
      async (item) => {
        started++;
        await Bun.sleep(5);
        if (item === 1) controller.abort();
        return item;
      },
      controller.signal,
    );

    expect(started).toBe(2);
    expect(results.filter((value) => value !== undefined)).toEqual([1, 2]);
  });
});
