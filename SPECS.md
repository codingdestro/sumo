# Specs — PDF Section Summarizer

One ticket per PLAN.md step (T1–T7). T8–T10 are phase 2, added after the first implementation. Each ticket is done when its acceptance tests pass and the ticket is marked here.

## Output contract

`summarize <pdf>` writes `out/<book>/`:

- `00-contents.md` — the outline as a contents map (headings + page ranges), no summary.
- `NN-<slug>.md` — one file per top-level outline entry, with YAML front matter:

  ```yaml
  ---
  name: Chapter One
  description: One sentence on what the chapter is about.
  key_details:
    - The facts worth remembering.
  pages: 3-17
  source: book.pdf
  model: <model id>
  ---
  ```

  Body: the chapter summary (short prose + bullets + key takeaways), followed by nested section summaries as `##` headings with their own page ranges.

Skipped entirely: front matter, index, bibliography.

## Tickets

### T1 ✅ — Project scaffold and parser adapter

Bun + TypeScript project, `@llamaindex/liteparse` installed. `src/pdf.ts` exposes `parsePdf(input: string | Uint8Array)` returning the typed Liteparse result. Test fixture PDF is generated in code (no binary committed).
**Accept:** parses a 5-page fixture with a nested outline; page numbers are 1-based; outline keeps level and page index; per-page markdown is non-empty.

### T2 ✅ — Outline tree and page assignment

`src/outline.ts` turns the flat outline into a nested tree and assigns every page to a node. Leaf entries are summary units; a parent owns its pages before the first child (intro). No outline → one section per page (amended: Liteparse emits no headings without bookmarks).
**Accept:** nested fixture maps 5 pages to the right nodes; parent-only pages become the parent's intro; empty outline falls back without throwing.

### T3 ✅ — Skip rules and contents map

Classify front matter, index, and bibliography by title patterns; emit `00-contents.md` from the tree.
**Accept:** fixture's "Front Matter" and "Bibliography" are skipped; contents file lists only summarized sections with page ranges.

### T4 ✅ — Section text, prompt, and merge

Slice page markdown per node; split by page when over the input budget; prompt returns name, description, key details, prose, bullets, takeaways; merge segments in a second call.
**Accept:** a short section makes one request; an over-budget section makes segment requests plus one merge; a failed request retries once.

### T5 ✅ — Cache and resume

Per-section results cached under `.cache/<pdf-hash>/`, keyed by section path + content hash.
**Accept:** second run makes zero LLM requests; changing a section's text invalidates only that section.

### T6 ✅ — Render chapter files

Write `NN-<slug>.md` per top-level entry with front matter and nested sections in order.
**Accept:** filenames and front matter match the output contract; page ranges are correct.

### T7 — Integration and real run (tests done; real-book run pending LLM credentials)

End-to-end test with a fake OpenAI-compatible server; run on a real PDF.
**Accept:** one command produces the full folder; output reads as usable notes.

### T8 ✅ — Progress, status, LLM calls, and token usage

Every section gets a status: `summarized`, `cached`, `skipped`, or `failed`. Live progress goes to **stderr**, one line per section (`[3/12] Chapter One › Section A — summarized, 1 call, 820 tokens`), so stdout stays limited to the final report. A run report sums sections per status, LLM calls (retries included), and tokens.

Tokens come from the OpenAI-compatible `usage` object (`prompt_tokens`, `completion_tokens`, `total_tokens`). When an endpoint omits `usage`, report `n/a` and count the call as unknown — no estimation from characters. Cached sections count as cached, not as calls or tokens.

Implementation consequence: `Chat` returns `{ content, usage? }` instead of `string`; usage flows through `summarizeSection` but is **not** cached (a cached rerun reports zero new tokens).
**Accept:** a fake chat with usage yields exact per-run totals; a cached rerun reports 0 calls and all sections cached; a response without usage reports `n/a` without throwing; progress appears only on stderr.

### T9 ✅ — Fixed-size worker pool

Sections are summarized with a fixed concurrency limit, default 4, `--workers 1` meaning sequential. Workers never change output: results are collected and rendered in outline order regardless of completion order, and the cache stays one file per section.

Failures are isolated: a section that still fails after its retry is marked failed, other sections continue, the run finishes, and the CLI exits 1 with the failed sections listed. In-flight requests must never exceed the limit.
**Accept:** a staggered fake chat completes out of order while files and ordering match a sequential run; a test counts maximum in-flight requests and never sees more than N; one failing section still leaves every other summary written and reports the failure.

### T10 ✅ — Commander CLI and colored logs

Replace the hand-rolled `Bun.argv` parsing with `commander`, and color status output with `picocolors`.

Command: `summarize <pdf>` with `--out <dir>` (default `out/<book>`), `--cache-dir <dir>` (default `.cache`), `--workers <n>` (default 4), `--max-chars <n>` (default 24000). `--help` documents every option. Exit codes: 0 success, 1 run/config failure, 2 usage error.

Log colors: green summarized, cyan cached, dim skipped, red failed. `picocolors` auto-disables on non-TTY and honors `NO_COLOR`.
**Accept:** an argument-parsing test maps flags to pipeline options; `--help` lists all flags; a non-TTY run emits no ANSI escapes and a forced-color run does; a bad flag exits 2.

### T11 ✅ — Processing spinner

While requests are in flight, a spinner on stderr shows `summarizing · N/M done`. It clears before each per-section line is printed so log lines never fight the spinner, and resumes afterwards. The spinner is TTY-only: when stderr is not a TTY nothing is written and the existing plain lines are unchanged.

Use `ora` rather than hand-rolling escape sequences.
**Accept:** a disabled spinner writes nothing and never throws; a non-TTY spawn produces no `\r` spinner frames; a TTY-enabled spinner clears and restarts without corrupting section lines.

### T12 ✅ — SIGINT/SIGTERM abort of in-flight requests

The CLI installs one `AbortController` for the run. On SIGINT or SIGTERM it aborts every in-flight LLM fetch, stops the spinner, starts no new sections, and leaves completed section caches intact. The aborted run writes no chapter files and reports how many sections finished.

Exit codes: 130 for SIGINT, 143 for SIGTERM. A second signal exits immediately. Once aborted, retries stop; aborted sections are not counted as failures.
**Accept:** an aborted pipeline result has `aborted: true`, no files, no failures; a fake chat that aborts mid-run makes exactly one attempt; the worker pool starts no new tasks after abort; a spawned CLI killed with SIGTERM exits 143 and prints the abort message.

### T13 ✅ — Configuration header

Before summarizing, print a header with the settings actually used for this run: model, workers, max chars, output path, cache path, total sections, and how many sections are already cached (counted by checking the cache keys, not guessed).

The header is printed after the PDF is parsed and the section list is built, so the numbers are real. It goes to stderr before any progress line, and the spinner starts after it.
**Accept:** a first run reports 0 cached; a rerun reports every section cached; the header shows the CLI-supplied `--workers`, `--out`, and `--max-chars` values; a unit test asserts the reported cache count matches the cache state.
