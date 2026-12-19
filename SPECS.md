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

## Phase 3 — Agent runtime (issues #1–#9)

Issue #1 is the spec; #2–#9 are its tickets. This phase adds a multi-agent enrichment layer beside the summarizer. The summarizer and its output contract do not change, and nothing here rewrites `src/summarize.ts`.

Data shapes settled before code:

- `ChapterContext` — `{ bookTitle, chapterTitle, pages, text, concepts }`, built once per chapter.
- `ChapterInput` — the validated slice an agent receives: `{ bookTitle, chapterTitle, text, concepts, truncated }`.
- `Summary` — `{ overview, concepts: [{ term, definition }], takeaways }`.
- `Diagram` — `{ type, title, concept, code, explanation }`, `code` is Mermaid source without a fence.
- `CodeOutput` — `{ examples: [{ title, language, code, explanation, expectedOutput? }] }`.
- `AgentDefinition<T>` — `{ name, output: ZodType<T>, buildMessages }`; `runAgent` executes one, a LangGraph state graph executes all with `artifacts` and `errors` reducers.

Delivery order: T14, T15, T16, then T17–T19 (independent agent files), T20, T21.

Done when `bun test`, `bun run typecheck`, `bun run check`, and `bun run build` pass. T22 wires the graph into the CLI behind `--enrich`.

### T14 ✅ — Zod contracts (#3)

Install `zod`. `src/schemas/` holds the shared input schema and one output schema per agent, with types inferred by `z.infer`. Exports come from `src/schemas/index.ts`.
**Accept:** invalid input and invalid output are rejected with the offending path; diagram and code outputs carry their structural validators; inferred types match the parsed values.

### T15 ✅ — Chapter context management (#8)

`src/runtime/context.ts` builds a `ChapterContext` from page markdown once: joined text, extracted concepts, and no repeated joining per agent. `contextForAgent` applies a character budget on a page boundary, marks `truncated`, and keeps concepts.
**Accept:** text is joined once; concepts come from headings and bold terms, deduped and capped; an oversized chapter yields text within budget plus an explicit truncation marker; concepts survive truncation.

### T16 ✅ — Reusable agent runtime (#4)

`src/agents/agent.ts` defines `AgentDefinition`, `defineAgent`, `AgentOutputError`. `src/runtime/execute.ts` validates input, calls the chat, extracts JSON, parses with the agent's schema, retries once with the validation problems, and returns the typed output. Non-retryable LLM errors and aborts are not retried.
**Accept:** a valid reply returns the typed output; invalid JSON or a failed schema retries once with feedback, then throws `AgentOutputError`; a 401 throws after one call; an unknown agent name is reported.

### T17 ✅ — Summary agent (#5)

`src/agents/summary.agent.ts` asks for a plain-English overview, concept definitions, and takeaways, and returns the `Summary` schema.
**Accept:** the prompt carries the chapter text and concepts and asks for simple English; the parsed output matches `Summary`; malformed output surfaces as a retry, not a crash.

### T18 ✅ — Mermaid diagram agent (#6)

`src/agents/diagram.agent.ts` picks a diagram type, returns Mermaid source, the source concept, and an explanation. `validateMermaid` checks the declared header and the relationship syntax each type needs; the schema strips an optional fence. Invalid output is retried with the problems.
**Accept:** each supported type accepted by its header; a mismatched header or an edgeless flowchart is rejected; a fence is stripped; retry carries the problem text.

### T19 ✅ — Code example agent (#7)

`src/agents/code.agent.ts` returns one or more examples with a language identifier, code, explanation, and optional expected output. `CodeExampleSchema` rejects a non-identifier language or blank code; no language parser ships, so syntax validation is language-identifier and structure only.
**Accept:** examples parse and keep `expectedOutput` when present; a bad language identifier or blank code is rejected with the field path; the prompt asks for relevant, explained examples.

### T20 ✅ — LangChain model adapter and LangGraph orchestration (#2)

`src/runtime/config.ts` builds a `ChatOpenAI` from the existing `LlmConfig` (base URL, key, model) and adapts it to the repo's `Chat` type, mapping `usage_metadata` to `TokenUsage`. `src/runtime/graph.ts` compiles a `StateGraph` with one node per registered agent over `ChapterState`; artifacts merge, failures land in `errors`, and one failing agent does not stop the others.
**Accept:** a fake LangChain model invoked through the adapter returns content; the graph compiles, runs all built-in agents from one chapter context, merges their artifacts, isolates a failing agent into `errors`, and accepts a new agent without runtime changes.

### T21 ✅ — Module structure (#9)

`schemas/`, `agents/`, and `runtime/` each export through an index; agents never import runtime orchestration, and runtime never contains prompt text.
**Accept:** the barrel files export the public names; a structure test asserts the boundary.

### T22 ✅ — CLI study aids (#1 expected outcome)

`--enrich` runs the agent graph once per chapter after its sections are summarized, then appends a `## Study aids` appendix to the chapter file. The flag is off by default, so a default run stays byte-identical.

Data: `ChapterAids = { artifacts, errors }`. Artifacts are validated again at render time, so a stale cache cannot break a chapter file. Code examples may be empty, because many chapters have no code to show.

Cache: keyed by chapter path, chapter text, model, max chars, and agent names. Only runs with no agent errors are cached, so a transient failure retries next run. A repeat run makes zero model calls.

Failures: an agent that still fails is a report warning, not a failed section. The chapter file still writes, and the exit code stays 0. Abort during enrichment still writes no files.

**Accept:** default output unchanged; `--enrich` appends a recap, a Mermaid diagram, and code examples; a second run makes zero calls; changing max chars or the agent set regenerates; one failing agent warns without failing the run; abort during enrichment writes no files.
