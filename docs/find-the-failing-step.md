# Find the failing step (synthetic tutorial)

A short walkthrough using the built-in synthetic cases. No account, no API key, no real customer data.

## 1. Open the demo

Go to https://originstartai.github.io/runlens/ and pick a synthetic run from the case list. The banner marks it as a **Synthetic demo**.

## 2. Filter to failures

Open the failure filter. You should see one or more `error` events. Select the first one.

## 3. Read the chain

The event detail shows:

- the failing step's input and output;
- its parent link (which step started it);
- whether it is a retry (`retry_of`, `attempt`).

A failed step can be followed by a successful retry. That is why "the run ended successfully" does not mean every step succeeded.

## 4. Compare with the recovered run

Open the comparison view against the recovered synthetic run. The comparison is a structural diff of recorded events; it does not infer a root cause and does not claim the fix is generally correct.

## 5. Export a report

Use the redacted export. It removes common credential keys, bearer strings and emails before writing the report. This is best-effort, not a compliance guarantee. Review before sharing.

## What this exercise does and does not show

- It shows how to locate a recorded failure and follow explicit links.
- It does not prove causality. A missing or incorrect `parent_id` / `retry_of` link means RunLens cannot show that relationship.
- It does not rerun tools or call a model.

## Next step

If the trace is too large to share, run it through [TraceSlim](https://github.com/OriginStartAI/traceslim) to keep the error, its ancestors and explicit retry chains, then import the smaller run back into RunLens.
