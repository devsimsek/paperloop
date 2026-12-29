# Paperloop

Turn a set of questions into an offline worksheet. Answer in your browser and send JSON back to a tutor, coding agent or shell script.

## AI disclaimer

I didn't write any of the code in Paperloop. GPT-6.3 Astra wrote all of it in OpenCode. I'm reviewing the code to see how well Astra can build a project from scratch.

## Run with npx

Use Node.js 22 or later. You can run Paperloop without a global install.

```sh
npx @devsimsek/paperloop demo
npx @devsimsek/paperloop init
npx @devsimsek/paperloop questions.json --open
npx @devsimsek/paperloop --stdin --wait < questions.json > answers.json
```

You need network access for the first download. You can complete the worksheet offline. If you have the `paperloop` executable on your PATH, use it in place of `npx @devsimsek/paperloop`.

## Choose a workflow

**File:** `npx @devsimsek/paperloop questions.json --open` creates an HTML file in a fresh temporary directory and prints its URL on stderr. Use `-o exam.html` to keep it at a specific path. Paperloop refuses to overwrite an existing file. Open the file again or send it to someone else. After submission, choose **Copy JSON** or **Download JSON**. If the browser denies clipboard access, press Ctrl+C or Command+C to copy the selected text.

**Agent:** Pipe a worksheet to `--wait`. Paperloop opens a browser, waits for one submission, writes one JSON object to stdout and exits.

```sh
npx @devsimsek/paperloop --stdin --wait <<'JSON'
{
  "title": "Design review",
  "questions": [
    {"id":"goal","type":"choice","prompt":"Which goal comes first?",
     "options":["Cost","Latency"],"explanation":true}
  ]
}
JSON
```

Paperloop binds a temporary listener to `127.0.0.1` on a random port. Keep the one-session URL on stderr private. Use `--no-open` to open it yourself on the same machine. The listener accepts up to 8 MiB of JSON. Ctrl+C cancels the session. The default timeout is one hour or the worksheet timer plus five minutes, whichever is longer. Set `--timeout 90m` to override it. Set the agent's command timeout long enough for the user to finish. If the listener closes, copy or download the answers from the open tab.

## Commands

| Command or flag | Purpose |
| --- | --- |
| `npx @devsimsek/paperloop init` | Write `questions.json` in the current directory |
| `npx @devsimsek/paperloop demo` | Open the German practice sheet |
| `npx @devsimsek/paperloop validate file.yaml` | Check input without generating HTML |
| `npx @devsimsek/paperloop schema` | Print the draft 2020-12 JSON Schema |
| `npx @devsimsek/paperloop skill` | Print the [agent instructions](skills/paperloop/SKILL.md) |
| `--stdin` | Read a pipe through EOF |
| `--open` | Launch the default browser |
| `-o`, `--output FILE` | Choose a new output file in document mode |
| `--wait --compact` | Return `{ "goal": { "a": "Cost", "e": "Fixed budget", "c": 4 } }` by ID |
| `--theme academic\|minimal\|terminal` | Override the worksheet style |
| `--timer 1200` | Submit current answers at expiry, including incomplete answers. Accepts `20m` and `1h` too |
| `--exam` | Remove `hint` and `answerKey` before writing HTML |
| `-h`, `-v` | Show help or version |

## Writing worksheets

Use JSON, YAML or a Markdown document with a fenced `json` or `yaml` worksheet. Paperloop reads the first matching block and ignores surrounding prose. See [language learning](examples/language.json), [programming](examples/programming.yaml), [math](examples/math.md) and [technical interviews](examples/interview.json).

Provide `title` and a nonempty `questions` array. Optional fields: `version` (1), `description`, `language` (document language, default `en`) and `settings`. Give each question a unique string `id`, a `prompt` and a `type`. Add `tags` (strings), `hint`, `explanation` (boolean) or `answerKey` as needed.

| Type | Additional input | Answer |
| --- | --- | --- |
| `text`, `textarea`, `code` | None | String. Code stays plain text |
| `choice` | `options` | Selected string |
| `multiple` | `options` | Array of selected strings |
| `boolean` | None | `true` or `false` |
| `blanks` | `items`: one label per blank | Strings in label order |
| `matching` | `items`: left labels, `options`: right choices | Selected strings in label order |
| `ordering` | `options` in scrambled order | One string per position |

Supply at least two distinct strings for `options`. Quote numbers in YAML when they represent options. Use the same structure for `answerKey` as for an answer. Paperloop compares exact values and ignores selection order for `multiple`. Omit keys for subjective responses. People can read keys in a normal file's source. Exam mode removes those fields but cannot prevent edits to a local file.

### Math and diagrams

In prompts, descriptions and hints, use `$x^2$` or `\(...\)` inline and `$$...$$` or `\[...\]` for display math. Escape backslashes in JSON: `"Find $\\sqrt{81}$"`. Use a fenced diagram in a YAML block scalar:

````yaml
prompt: |
  Which service handles the write?
  ```mermaid
  flowchart LR
    Browser --> API --> Database
  ```
````

Paperloop embeds KaTeX with its fonts and Mermaid when the worksheet uses their syntax. Diagrams run inside sandboxed frames. Raw HTML stays text. No CDN, analytics or remote assets.

### Settings

- `theme`: `academic` (default), `minimal` or `terminal`. Switch between light and dark in the header.
- `explanations`: `off` (default), `optional` or `required`. A question's `explanation: true` requests an optional field. Global `requireExplanation: true` or `explanations: required` requires reasoning throughout.
- `confidence: true` adds an optional 1 to 5 rating. `shuffle: true` randomizes question order.
- `timer`: positive seconds from first load. `exam: true` excludes hints and keys.
- `drafts`: defaults to true. Paperloop saves progress in browser localStorage when available and clears it on submission. Reopen the same URL in the same browser to recover a draft. Browser policies for `file:` vary. A new `--wait` session uses another origin. Set `drafts: false` on shared machines.

Use Tab and Shift+Tab between controls, arrow keys in choice groups and Alt+Up or Alt+Down between questions.

## Results

```json
{
  "version": 1,
  "title": "Design review",
  "durationSeconds": 31,
  "summary": { "total": 1, "answered": 1, "skipped": 0 },
  "questions": [
    {"id":"goal","type":"choice","prompt":"Which goal comes first?",
     "answer":"Cost","explanation":"Fixed budget"}
  ]
}
```

Rows can include `tags`, `confidence` and `correct`. Empty answers use `null`. Partial arrays retain empty strings and count as skipped. Match answers by ID, especially with shuffling.

## TypeScript API

```ts
import { readFileSync } from 'node:fs'
import { parse, render, ask } from '@devsimsek/paperloop'

const sheet = parse(readFileSync('questions.json', 'utf8'))
const html = render(sheet)
const result = await ask(sheet, { timeoutMs: 900_000 })
```

`validate(value)` asserts `Worksheet` or throws. `parse(source, format?)` supports `auto`, `json`, `yaml` and `md`. `ask` accepts `signal`, `timeoutMs`, `open` and `onReady(url)`. Use `open: false` with `onReady` for custom launchers. Import the schema as `@devsimsek/paperloop/schema.json`. The CLI also checks cross-field rules such as unique IDs and possible answer keys.

## Development

Use `npm test` for CLI and API tests. `npm run test:browser` drives a local Firefox through WebDriver BiDi with a disposable profile. Set `FIREFOX` to its executable path if needed. `npm pack --dry-run` checks package contents. The build prepares renderer fragments for npm so consumers need only `yaml` at runtime.

## Licence

Copyright (C) 2026 devsimsek. See the [MIT licence](LICENSE). The renderer fragments include their licence notices.
