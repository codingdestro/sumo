# sumo

Turn a long PDF into short chapter notes in Markdown.

Give it a book or paper. It finds the chapters, sends each part to an AI model, and saves notes you can read later — with page numbers, so you can always go back to the source.

## Features

- One Markdown file per chapter, plus a contents file.
- Chapter names and page ranges come from the PDF bookmarks.
- Skips front matter, table of contents, index, and references.
- No bookmarks? It falls back to one section per page.
- Notes include a short summary, key points, and key takeaways.
- Optional study aids per chapter with `--enrich`: a plain-English recap, a Mermaid diagram, and code examples.
- Saves each finished section, so a second run does not pay for it again.
- Summarizes several sections at the same time.
- Shows progress, LLM calls, and tokens used.
- `Ctrl+C` (or SIGTERM) stops safely: running requests are cancelled and finished work is kept.
- Works with any OpenAI-compatible API: DeepSeek, OpenAI, OpenRouter, a local server, and so on.

## Requirements

- [Bun](https://bun.sh) installed.
- An OpenAI-compatible LLM endpoint, API key, and model name.
- A PDF with a text layer. Scanned image-only PDFs are not supported.

## Install

### From source

```bash
# 1. Install Bun (skip if you already have it)
curl -fsSL https://bun.sh/install | bash

# 2. Go to the project folder and install dependencies
cd sumo
bun install
```

### Build a single file

```bash
bun run build
```

This creates `dist/main.js` — one minified file. Run it with Bun:

```bash
bun dist/main.js book.pdf
```

### Install as a global command

```bash
npm install -g @codingdestro/sumo
sumo book.pdf
```

Bun is still needed at runtime.

## Setup

Set these variables in your shell, or put them in a `.env` file in the folder where you run the command:

```bash
LLM_BASE_URL=https://api.deepseek.com/v1
LLM_API_KEY=your-api-key
LLM_MODEL=deepseek-chat
```

Use the base URL and model name from your provider. For a local server, the base URL is usually something like `http://localhost:11434/v1`.

## Use

```bash
# Global command
sumo path/to/book.pdf

# From source
bun run src/cli.ts path/to/book.pdf

# Built single file
bun dist/main.js path/to/book.pdf
```

Options:

| Option              | Default      | What it does                                    |
| ------------------- | ------------ | ----------------------------------------------- |
| `--out <dir>`       | `out/<book>` | Where notes are written                         |
| `--cache-dir <dir>` | `.cache`     | Where finished sections are saved               |
| `--workers <n>`     | `4`          | How many sections to summarize at once          |
| `--max-chars <n>`   | `24000`      | Text sent per request before a section is split |
| `--enrich`          | off          | Also write study aids per chapter               |

Example:

```bash
sumo Bonus_Pdf.pdf --out notes --workers 2 --enrich
```

Output:

```text
out/Bonus_Pdf/
  00-contents.md
  01-chapter-one.md
  02-chapter-two.md
  ...
```

Each chapter file starts with its name, a short description, key details, and page range. Below that are the section notes.

With `--enrich`, each chapter file ends with a `## Study aids` appendix. It holds a recap with concepts and takeaways, one Mermaid diagram linked to its source concept, and code examples when the chapter has code worth showing. Study aids are cached too, so a repeat run with the same options makes no model calls. A failed study aid is reported as a warning and does not fail the run.

## Run it again

Run the same command again. Finished sections are read from the cache, so only missing ones are sent to the model. This is how you resume after stopping.

To start fresh, delete the cache:

```bash
rm -rf .cache
```

## Stop a run

Press `Ctrl+C`, or send SIGTERM. Running requests are cancelled, no half-written chapter files are created, and everything finished so far stays in the cache. Run the same command again to continue.

Exit codes: `130` for SIGINT, `143` for SIGTERM, `1` for a failed run, `2` for a usage error.

## Uninstall

```bash
# If you installed the global command
npm uninstall -g @codingdestro/sumo

# Remove the project folder, dependencies, and output
rm -rf sumo
```

If you installed Bun only for this project, remove it too:

```bash
rm -rf ~/.bun
```

## License

MIT — see [LICENSE](LICENSE).
