# RunLens trace format v1

One JSON object describes one recorded execution. All timing values are nonnegative milliseconds **relative to the beginning of the run**. No machine path, account, email or provider key is required.

```json
{
  "version": 1,
  "id": "sample-run",
  "name": "Check a fictional invoice",
  "description": "A synthetic arithmetic check.",
  "synthetic": true,
  "events": [
    {
      "id": "check-1",
      "name": "Validate total",
      "type": "check",
      "status": "error",
      "start_ms": 0,
      "duration_ms": 12,
      "cost_usd": 0,
      "input": {"subtotal": 100, "tax": 20, "total": 110},
      "output": {"expected_total": 120},
      "error": {"code": "TOTAL_MISMATCH", "message": "Expected 120, received 110."}
    }
  ]
}
```

## Run fields

| Field | Required | Meaning |
|---|---|---|
| `version` | yes | Number `1` |
| `id`, `name` | yes | Nonempty strings, up to 500 characters each |
| `description` | no | Displayed context; truncated to 5,000 characters |
| `synthetic` | no | Set `true` for invented examples; never mark real records as synthetic |
| `events` | yes | 1–5,000 event objects |

## Event fields

| Field | Required | Meaning |
|---|---|---|
| `id`, `name` | yes | Nonempty strings, up to 500 characters; event IDs unique within a run |
| `type` | yes | `tool`, `model`, `decision`, `check` or `handoff` |
| `status` | yes | `success`, `error`, `running` or `skipped` |
| `start_ms` | yes | Finite, nonnegative offset from run start |
| `duration_ms` | yes | Finite, nonnegative recorded duration; unfinished work may use 0 |
| `cost_usd` | no | Finite, nonnegative **direct** cost for this event; omitted means unknown |
| `tokens` | no | Object with optional nonnegative integer `input`, `output`, `cached` |
| `parent_id` | no | Existing event ID; parent cycles are rejected |
| `retry_of` | no | Existing event ID, distinct from itself; indicates a deliberate retry |
| `attempt` | no | Positive integer |
| `input`, `output` | no | JSON values captured by your producer |
| `error` | no | String or producer-supplied JSON object; `code` and `message` are recommended |
| `model` | no | Model identifier for inspection |

Event ordering in the file is not significant; the UI sorts by start offset. Equal offsets retain input ordering. Unknown event fields are kept in the Full event tab and exported after redaction; unsupported top-level fields are dropped. References must resolve inside that run.

## JSONL

The first line is a run header with `kind: "run"` and no `events`. Following lines are events with `kind: "event"`:

```jsonl
{"kind":"run","version":1,"id":"example","name":"One step","synthetic":true}
{"kind":"event","id":"a","name":"Read an example","type":"tool","status":"success","start_ms":0,"duration_ms":100,"cost_usd":0,"output":{"ok":true}}
```

A JSONL file holds one run. To import several, use a JSON array, a `runs` bundle, or several files. File import is atomic: if a selected file is invalid, none of that batch is added.

## Accounting semantics

- Elapsed time = maximum of `start_ms + duration_ms`. It includes gaps and overlaps; it is not the sum of step durations.
- Cost = sum of known direct `cost_usd` values. Any missing value makes the total incomplete. Zero means known zero, not unknown.
- Never repeat a child’s cost on its orchestration parent. There is no automatic inclusive/exclusive span conversion.
- Token total = input + output. Cached tokens are an input subset and are not added again.
- Failed calls may still have a cost; record it if known.
- A success status means the producer recorded success, not that the result is objectively correct.

## Import limits and security

10 MB combined import size, up to 20 runs per import, 40 runs per tab, 5,000 events per run, and 30 levels for displayed/exported redaction traversal. Deep payloads are replaced with `[DEPTH_LIMIT]`. These limits keep a small static inspector responsive; they do not turn arbitrary JSON into a safe public artifact. See [privacy](privacy.md).
