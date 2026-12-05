# RunLens

An independent trace inspection and debugging workbench. Users import a trace, find a failed step, examine inputs and outputs, understand recorded costs, and export a redacted artifact. Built from scratch with synthetic examples. It never executes tools, retries requests or uploads traces. No sign-in or API key is needed for the demo.

Version 0.1: portable JSON/JSONL format, time-based replay, status and search filters, parent/child steps, direct cost accounting, recorded errors, conservative observations, comparison of imported runs, Markdown/JSON export, and a standard-library Python recorder.

Replay means inspection of recorded events, not replaying side effects. Costs are supplied by the trace producer and may be estimates. Missing costs remain unknown. This is not a screen/video recorder, an automatic cause detector, or an adapter for every agent framework.

All interface copy and public docs are English. Product mode: Operate. Primary action: inspect a synthetic run or import a local trace. Public demo may be hosted as a static GitHub Pages site. No analytics, external fonts, CDN scripts, persistence or account integrations.
