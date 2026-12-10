export function isAbortError(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("name" in error)) return false;

  const name = (error as { name?: unknown }).name;
  return name === "AbortError" || name === "TimeoutError";
}
