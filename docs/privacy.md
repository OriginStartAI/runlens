# Privacy and threat model

RunLens is a static application. Imported traces are processed in browser memory. It does not upload files, send model requests, install an extension, execute recorded code, fetch URLs from a trace, or use browser storage. Reloading clears the workspace.

The live site's static host receives normal requests for HTML, JavaScript, CSS, the icon and the bundled font. Following an external documentation or GitHub link is a separate user action. Use the local loopback server or your own reviewed static host when you do not want to use the public demo host. Third-party browser extensions, browser crashes, screenshots, downloads and operating-system software are outside this privacy boundary.

## Automatic redaction

Before display, the importer validates the run and creates a redacted copy. Export applies redaction again. The explicit Python recorder redacts inputs and finalized events before writing.

Recognized patterns include common `api_key`, `authorization`, `cookie`, `password`, `secret`, and token fields; bearer credentials; common API-key strings; email addresses; URL basic authentication; and common sensitive query parameters. Values are replaced with visible redaction markers. Deep structures are truncated for traversal safety.

This is **best effort, not complete secret detection**. A secret in an unusual key, customer identity in a sentence, an address, a proprietary prompt, a screenshot encoded as a string, or an unknown credential format may survive. IPs and ordinary business data are not comprehensively anonymized. Do not rely on RunLens as a compliance control. Review payloads and exports yourself.

## Untrusted input

The UI inserts imported values through text nodes / `textContent`; it does not render payloads as HTML. Trace strings do not become executable code or automatically opened links. There is no “rerun this tool” action. A strict Content Security Policy disables outbound connections on the workbench. The local Python HTTP server is bound to 127.0.0.1 in the documented command.

Do not serve a directory that contains production logs or secret files. The development server can serve any file inside the checkout; keep real traces outside it if other users or software on your machine must not access them. The `private-traces/` ignore rule prevents accidental normal git staging, but it is not encryption or access control.

## Sharing and retention

- Original files remain wherever you stored them. Importing does not delete or alter them.
- Downloads create ordinary local files. RunLens cannot revoke them later.
- No screenshot or binary trace attachment is automatically downloaded or displayed.
- Error reports should contain a synthetic reproduction, not your actual customer trace.
- The repository's examples and workbench screenshot use only invented data.

## Security reports

See [SECURITY.md](../SECURITY.md). Do not publish real secrets to demonstrate a bug.
