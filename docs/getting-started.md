# Record a trace, inspect a failure

## Start without a provider

Open the live workbench or start the local HTTP server described in the README. The three demos are synthetic:

1. A research task recovers from a 429, then fails a citation check.
2. A second research task passes all recorded checks. Compare it with the first, without treating fictional values as a benchmark.
3. A parallel invoice batch has a total mismatch and missing cost data. Its elapsed time is the maximum recorded event end, not the sum of step durations.

Select a step to inspect it. The Output, Input and Full event tabs reveal only what the trace contains. Use the search and status filters to narrow the timeline. Move the playhead or use Play/Step to reveal events over recorded time.

## Import your own record

Drag a `.json` or `.jsonl` file onto the workbench, or use Import trace. Files stay in memory. Reloading clears imports. An invalid file does not replace your current workspace.

The importer accepts a single run, an array of runs, or `{"runs":[...]}`. See [the exact data contract](trace-format.md). Arbitrary LangChain, OpenAI Agents, browser automation or OpenTelemetry exports are not automatically compatible yet.

## Add explicit Python steps

Install `./sdk/python` from the checkout, then import `Recorder`:

```python
from runlens_trace import Recorder

run = Recorder("Build a fictional brief")
with run.step("Plan", type="model", cost_usd=None,
              input={"task": "Write a fictional product comparison"}) as plan:
    # Your application performs its own model call here.
    plan["output"] = {"sources_required": 3}
    plan["model"] = "your-model-id"
    plan["tokens"] = {"input": 120, "output": 40}

with run.step("Check sources", type="check", cost_usd=0,
              input={"required": 3, "found": 3}) as check:
    check["output"] = {"passed": True}

run.write("private-traces/brief.json")
run.write("private-traces/brief.jsonl", jsonl=True)
```

The recorder does not make the model call, infer token counts, calculate prices or silently retry anything. Supply observed data yourself. `cost_usd=None` omits cost; zero declares a known zero direct cost. Only assign a model cost after it is known or deliberately estimated by your producer. Explain estimates in the event payload.

## Record a retry honestly

```python
first_id = None
try:
    with run.step("Fetch source", cost_usd=0) as first:
        first_id = first["id"]
        raise TimeoutError("Synthetic timeout")
except TimeoutError:
    with run.step("Fetch source again", retry_of=first_id,
                  attempt=2, cost_usd=0) as retry:
        retry["output"] = {"http_status": 200}
```

Your workflow controls the retry. RunLens only records and displays the explicit `retry_of` relationship. A new code path with a similar name is not automatically labeled as a retry.

## Record nested or parallel work

```python
with run.step("Prepare batch", type="decision", cost_usd=0) as parent:
    with run.step("Inspect item", parent_id=parent["id"], cost_usd=0) as child:
        child["output"] = {"passed": True}
```

Explicit parent links avoid assumptions about the active thread or async task. Use the same recorder from several threads if needed, but only mutate each yielded event in its own task. Complete all work before writing the final file. A snapshot taken during work may contain running events with unfinished durations. The lightweight recorder is not a streaming log collector or a multiprocessing aggregator.

## Share a report

Export redacted JSON for another operator to inspect, or export a Markdown summary for an issue. Neither export contains binary screenshots or external attachments. Review it yourself before sharing, especially natural-language payloads or custom field names. Put real traces in a private directory, not the public repository.
