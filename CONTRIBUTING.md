# Contributing

Start with a small, reproducible issue. For a bug, include a synthetic v1 trace, expected behavior, browser version and the smallest failing case. Never attach a real task log, personal code, credential or customer document.

Run the JavaScript tests, syntax checks and Python unit tests listed in the README. For interface changes, check desktop and a 390 px viewport, keyboard focus, long event names, missing payloads, incomplete costs, and import-error recovery.

Keep the static workbench independent of model providers and backend accounts. New adapters must document their mapping, inclusive versus direct costs, missing fields, status mapping and timing units. Add a fixture that actually fails when the adapter is wrong. Don't silently discard errors or convert unknown costs to zero.

An integration is not “supported” just because a diagram describes it. Include an executable public example and tests before adding it to the supported list. Use only newly authored synthetic data or data you have permission to redistribute.
