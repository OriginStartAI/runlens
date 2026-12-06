# RunLens

### Inspect what your agent actually did.

An agent finishes a task. A check fails. Where did the run go wrong?

RunLens turns a local execution trace into a timeline you can inspect: steps, inputs, outputs, errors, retries, elapsed time, and recorded costs. Compare two runs and export a redacted debugging report.

**[Open the live workbench](https://originstartai.github.io/runlens/)** · [Tutorials](https://originstartai.github.io/runlens/tutorials/) · [Record your first trace](docs/getting-started.md) · [Find the failing step](docs/find-the-failing-step.md) · [Trace format](docs/trace-format.md) · [Privacy](docs/privacy.md)

![RunLens inspecting a synthetic research task](docs/workbench.png)

**No account. No API key. No trace uploads.** The sample runs are explicitly synthetic, so you can explore before bringing your own data.

## Try it locally

Python 3.10 or newer:

```sh
git clone https://github.com/OriginStartAI/runlens.git
cd runlens
python -m http.server 4178 --bind 127.0.0.1
```

Open **http://127.0.0.1:4178** in a modern browser. There is no frontend build or package install. Use an HTTP server, not a `file://` URL, because the app uses JavaScript modules.

## What you can do

- **Replay the recorded timeline.** Play, pause, step or scrub to a point in a run. Tool calls are never executed.
- **Find a failed step.** Filter by status, search event names and errors, or jump to the first recorded failure.
- **Inspect the evidence.** Review the recorded input, output, error, model, token counts, parent step and retry link.
- **Read costs honestly.** Sum direct costs supplied by your recorder. Unknown costs remain unknown; parallel durations are not added to elapsed time.
- **Compare two runs.** See elapsed-time, error-count and recorded-cost differences. Incomplete costs are labeled.
- **Share a smaller artifact.** Export redacted JSON or a Markdown summary. Review every export; automatic redaction is best effort.

## Record a run in Python

The optional recorder has no runtime dependencies. Install from this checkout:

```sh
python -m pip install ./sdk/python
```

```python
from runlens_trace import Recorder

run = Recorder("Check a total")

try:
    with run.step("Validate arithmetic", type="check", cost_usd=0,
                  input={"subtotal": 100, "tax": 20, "total": 110}) as event:
        raise ValueError("Expected total 120, received 110")
finally:
    # The recorder records exceptions but never swallows them.
    run.write("private-traces/check.json")
```

Import that file into RunLens. The UI accepts JSON, JSONL, and a bundle of up to 20 runs per import. Each run supports at most 5,000 events. The combined file import limit is 10 MB; one tab holds up to 40 runs.

Want a no-network example that handles its own failure and exports a trace?

```sh
python examples/record_task.py
```

With Node.js 20+, validate a file or create a shareable report from your terminal:

```sh
node bin/runlens.mjs validate examples/research-failure.json
node bin/runlens.mjs report examples/research-failure.json --out my-report.md
```

The report command refuses to overwrite an existing file. Review the generated report before sharing it.

See [recording and retry examples](docs/getting-started.md) for explicit parent links, cost fields, and JSONL export. Use your own recorder or language if you prefer: the [v1 format](docs/trace-format.md) is small and independent of any model provider.

## What “replay” means

This is a trace inspector, not a browser session player or an agent executor. Replay reveals recorded events; it does **not** rerun tools, make model calls, recreate missing observations or prove a result is correct. Errors come from the supplied trace. “Recovered” means a successful retry is explicitly linked in that trace, not that RunLens inferred a root cause.

Costs are **recorded direct USD costs**, not a live pricing lookup or a billing audit. A parent orchestration event should record zero direct cost instead of repeating its children’s costs. Currency conversion and provider billing reconciliation are outside v0.1.

## Privacy by design, with limits

Trace files are parsed in this browser tab. RunLens has no backend, analytics, remote model, external font request, localStorage or IndexedDB. The static host still receives normal page/asset requests when you open the demo; it does not receive the file you import. Self-host or use the loopback server for sensitive work.

Imported payloads are rendered as text, not HTML. Common credential keys, bearer strings and email addresses are redacted before display and again on export. This **cannot** identify every secret, personal identifier or confidential passage. It is not a compliance or anonymization guarantee. Read [the privacy model and limitations](docs/privacy.md) before importing real traces.

## Development and checks

Node.js 20+ and Python 3.10+ are sufficient. No npm dependencies are required.

```sh
npm test
npm run check
python -m unittest discover -s tests -p "test_*.py"
```

Tests cover validation, cycles, malformed JSONL, incomplete cost reporting, parallel timing, credential redaction, comparison, filtering, Python recorder exception propagation, atomic export and a recorder-to-inspector round trip. See [contributing](CONTRIBUTING.md) and [optional CI setup](docs/ci.md).

## Roadmap

- [x] Portable traces and explicit Python recording
- [x] Timeline, failure inspection, comparison and redacted exports
- [ ] OpenTelemetry span import with clearly defined attribute mapping
- [ ] Adapters for public agent frameworks
- [ ] Search inside payloads and operator-defined redaction rules
- [ ] Larger traces with virtualized rendering

These are directions, not promises of already supported integrations. Start with a useful issue containing a **synthetic** trace. Do not submit production logs, API keys or personal data.

## Related tools

- [StreamScope](https://github.com/OriginStartAI/streamscope) — a local SSE fault lab for streaming failures. [Demo](https://originstartai.github.io/streamscope/).
- [TraceSlim](https://github.com/OriginStartAI/traceslim) — turn a large run into a minimal trace that imports here.

Both are independent tools; no OriginStart account or API key is needed.

## Project

An independent open-source tool published by [OriginStartAI](https://github.com/OriginStartAI). No OriginStart account or service is needed; the format works with any agent that can emit it. Entirely new code and synthetic fixtures for this project. MIT license. Manrope is bundled under its SIL Open Font License; see [third-party notices](THIRD_PARTY_NOTICES.md).
