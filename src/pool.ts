export async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
  signal?: AbortSignal,
): Promise<Array<R | undefined>> {
  if (limit < 1) throw new Error("Concurrency limit must be at least 1");

  const results = new Array<R | undefined>(items.length);
  let next = 0;

  const run = async () => {
    while (!signal?.aborted) {
      const index = next++;
      if (index >= items.length) return;
      results[index] = await worker(items[index], index);
    }
  };

  const runners = Array.from({ length: Math.min(limit, items.length) }, run);
  await Promise.all(runners);

  return results;
}
