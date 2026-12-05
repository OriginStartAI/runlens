/** Portable, local trace validation and deterministic inspection. No network calls. */
export const MAX_BYTES = 10 * 1024 * 1024;
export const MAX_EVENTS = 5000;
const statuses = new Set(['success', 'error', 'running', 'skipped']);
const types = new Set(['tool', 'model', 'decision', 'check', 'handoff']);
const sensitive = /^(?:authorization|proxy[-_]?authorization|cookie|set[-_]?cookie|password|passwd|secret|client[-_]?secret|api[-_]?key|access[-_]?token|refresh[-_]?token|private[-_]?key|token)$/i;

export function scrubString(value) {
  return value
    .replace(/\b(?:sk|rk)-(?:proj-)?[A-Za-z0-9_-]{12,}\b/g, '[REDACTED_KEY]')
    .replace(/\bgh[pousr]_[A-Za-z0-9]{12,}\b/g, '[REDACTED_KEY]')
    .replace(/\bBearer\s+[A-Za-z0-9._~+\/-]+=*/gi, 'Bearer [REDACTED]')
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[REDACTED_EMAIL]')
    .replace(/(https?:\/\/)[^/\s:@]+:[^/\s@]+@/gi, '$1[REDACTED]@')
    .replace(/([?&](?:api_key|key|token|access_token|secret|password|code)=)[^&#\s]*/gi, '$1[REDACTED]')
    .replace(/((?:authorization|api[-_]?key|password|secret|access[-_]?token)\s*[:=]\s*)(?:"[^"\n]*"|'[^'\n]*'|[^\s,;\n]+)/gi, '$1[REDACTED]');
}

export function redact(value, depth = 0) {
  if (depth > 30) return '[DEPTH_LIMIT]';
  if (typeof value === 'string') return scrubString(value);
  if (Array.isArray(value)) return value.map(x => redact(x, depth + 1));
  if (value && typeof value === 'object') {
    const result = Object.create(null);
    for (const [key, item] of Object.entries(value)) {
      result[scrubString(key)] = sensitive.test(key) ? '[REDACTED]' : redact(item, depth + 1);
    }
    return result;
  }
  return value;
}

function finite(value, name, optional = false) {
  if (value === undefined && optional) return;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) throw Error(`${name} must be a finite number greater than or equal to zero.`);
}
function short(value, name) {
  if (typeof value !== 'string' || !value.trim() || value.length > 500) throw Error(`${name} must be a nonempty string of at most 500 characters.`);
}

export function validateRun(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('A run must be a JSON object.');
  if (input.version !== 1) throw Error('Unsupported trace version. Expected version: 1.');
  short(input.id, 'Run id'); short(input.name, 'Run name');
  if (!Array.isArray(input.events) || !input.events.length) throw Error('Add at least one event to the events array.');
  if (input.events.length > MAX_EVENTS) throw Error(`A run may contain at most ${MAX_EVENTS} events.`);
  const seen = new Set();
  for (const [i, event] of input.events.entries()) {
    const label = `Event ${i + 1}`;
    if (!event || typeof event !== 'object' || Array.isArray(event)) throw Error(`${label} must be an object.`);
    short(event.id, `${label} id`); short(event.name, `${label} name`);
    if (seen.has(event.id)) throw Error(`Duplicate event id: ${event.id}.`);
    seen.add(event.id);
    if (!types.has(event.type)) throw Error(`${label} type must be tool, model, decision, check or handoff.`);
    if (!statuses.has(event.status)) throw Error(`${label} status must be success, error, running or skipped.`);
    finite(event.start_ms, `${label} start_ms`); finite(event.duration_ms, `${label} duration_ms`);
    if (!Number.isFinite(event.start_ms + event.duration_ms)) throw Error(`${label} timing exceeds the supported numeric range.`);
    finite(event.cost_usd, `${label} cost_usd`, true);
    if (event.tokens !== undefined) {
      if (!event.tokens || typeof event.tokens !== 'object') throw Error(`${label} tokens must be an object.`);
      for (const field of ['input', 'output', 'cached']) if (event.tokens[field] !== undefined) {
        finite(event.tokens[field], `${label} tokens.${field}`);
        if (!Number.isSafeInteger(event.tokens[field])) throw Error(`${label} token counts must be safe integers.`);
      }
    }
    if (event.attempt !== undefined && (!Number.isSafeInteger(event.attempt) || event.attempt < 1)) throw Error(`${label} attempt must be a positive integer.`);
    if (event.parent_id !== undefined) short(event.parent_id, `${label} parent_id`);
    if (event.retry_of !== undefined) short(event.retry_of, `${label} retry_of`);
  }
  if (!Number.isFinite(input.events.reduce((sum, e) => sum + (e.cost_usd || 0), 0))) throw Error('Combined event costs exceed the supported numeric range.');
  if (!Number.isSafeInteger(input.events.reduce((sum, e) => sum + (e.tokens?.input || 0) + (e.tokens?.output || 0), 0))) throw Error('Combined token counts exceed the supported numeric range.');
  const byId = new Map(input.events.map(e => [e.id, e]));
  for (const event of input.events) {
    for (const key of ['parent_id', 'retry_of']) if (event[key] && !byId.has(event[key])) throw Error(`Event ${event.id} references missing ${key}: ${event[key]}.`);
    const visit = new Set([event.id]); let node = event;
    while (node.parent_id) {
      if (visit.has(node.parent_id)) throw Error(`Parent cycle detected at event ${event.id}.`);
      visit.add(node.parent_id); node = byId.get(node.parent_id);
    }
    if (event.retry_of === event.id) throw Error(`Event ${event.id} cannot retry itself.`);
    const retried = new Set([event.id]); let retry = event;
    while (retry.retry_of) {
      if (retried.has(retry.retry_of)) throw Error(`Retry cycle detected at event ${event.id}.`);
      retried.add(retry.retry_of); retry = byId.get(retry.retry_of);
    }
  }
  // Construct a bounded display object; arbitrary top-level fields are not propagated.
  return {
    version: 1, id: input.id, name: input.name,
    description: typeof input.description === 'string' ? input.description.slice(0, 5000) : '',
    synthetic: input.synthetic === true,
    events: input.events.map(e => ({...e})).sort((a, b) => a.start_ms - b.start_ms),
  };
}

export function parseTrace(text) {
  if (new TextEncoder().encode(text).length > MAX_BYTES) throw Error('Trace exceeds the 10 MB file limit. Split it into smaller runs.');
  const clean = text.replace(/^\uFEFF/, '').trim();
  if (!clean) throw Error('This file is empty. Import a JSON or JSONL trace.');
  let parsed;
  try { parsed = JSON.parse(clean); }
  catch {
    const lines = clean.split(/\r?\n/).filter(x => x.trim());
    const objects = lines.map((line, i) => {try {return JSON.parse(line);} catch {throw Error(`Invalid JSON on line ${i + 1}.`);}});
    if (objects[0]?.kind !== 'run') throw Error('JSONL must begin with a run header: {"kind":"run","version":1,"id":"...","name":"..."}.');
    parsed = {...objects[0], events: objects.slice(1).map((e, i) => {
      if (e.kind !== 'event') throw Error(`JSONL line ${i + 2} must have kind: event.`);
      const {kind, ...rest} = e; return rest;
    })};
  }
  const runs = Array.isArray(parsed) ? parsed : parsed?.runs || [parsed];
  if (!Array.isArray(runs) || runs.length > 20 || !runs.length) throw Error('Import between 1 and 20 runs at a time.');
  // Redact before putting imported data into UI state. Keep validation strict before redaction.
  return runs.map(x => redact(validateRun(x)));
}

export function summarize(run) {
  const events = run.events;
  const durations = events.map(e => e.start_ms + e.duration_ms);
  const known = events.filter(e => e.cost_usd !== undefined);
  const unknown = events.filter(e => e.cost_usd === undefined);
  return {
    duration: Math.max(0, ...durations),
    cost: known.reduce((sum, e) => sum + e.cost_usd, 0),
    costComplete: !unknown.length, missingCosts: unknown.length,
    tokens: events.reduce((n, e) => n + (e.tokens?.input || 0) + (e.tokens?.output || 0), 0),
    errors: events.filter(e => e.status === 'error').length,
    retries: events.filter(e => e.retry_of).length,
    slowest: events.reduce((best, e) => !best || e.duration_ms > best.duration_ms ? e : best, null),
  };
}

export function observations(run) {
  const stats = summarize(run); const result = [];
  for (const event of run.events.filter(e => e.status === 'error')) {
    const recovery = run.events.find(e => e.retry_of === event.id && e.status === 'success');
    result.push({tone: recovery ? 'warning' : 'error', title: recovery ? 'A failed step recovered' : 'A recorded failure needs review',
      eventId: event.id, text: `${event.name}: ${typeof event.error === 'string' ? event.error : event.error?.message || 'No error message was recorded.'}${recovery ? ` A successful retry is recorded as ${recovery.name}.` : ''}`});
  }
  if (stats.missingCosts) result.push({tone:'warning',title:'Cost data is incomplete',text:`${stats.missingCosts} of ${run.events.length} events have no direct cost recorded. The displayed total is a lower bound, not the full bill.`});
  if (stats.slowest) result.push({tone:'info',title:'Longest recorded step',eventId:stats.slowest.id,text:`${stats.slowest.name} took ${(stats.slowest.duration_ms / 1000).toFixed(2)} seconds. Overlapping event durations are not added to run elapsed time.`});
  if (!stats.errors) result.push({tone:'success',title:'No recorded errors',text:'Every event is free of an error status. This does not prove the final result is correct; inspect its checks and outputs.'});
  return result;
}

export function filterEvents(run, query = '', status = 'all', cursor = Infinity) {
  const search = query.toLowerCase();
  return run.events.filter(e => e.start_ms <= cursor && (status === 'all' || e.status === status) && `${e.name} ${e.type} ${e.error ? JSON.stringify(e.error) : ''}`.toLowerCase().includes(search));
}

export function compareRuns(a, b) {
  const x = summarize(a), y = summarize(b);
  return {durationDelta: y.duration - x.duration, costDelta: y.cost - x.cost, costComparable: x.costComplete && y.costComplete, errorsDelta: y.errors - x.errors, tokensDelta: y.tokens - x.tokens};
}

export function toMarkdown(run) {
  const safe = redact(run), s = summarize(safe);
  const cell = x => String(x).replace(/[|\r\n]/g,' ').replace(/[`<>]/g,'');
  const rows = safe.events.map(e => `| ${cell(e.name)} | ${e.type} | ${e.status} | ${e.start_ms} | ${e.duration_ms} | ${e.cost_usd === undefined ? 'unknown' : e.cost_usd.toFixed(6)} |`);
  return `# ${cell(safe.name)}\n\nGenerated by RunLens. ${safe.synthetic ? 'Synthetic demonstration data.' : 'Imported trace; claims reflect the supplied record.'}\n\nElapsed: ${s.duration} ms. Recorded direct cost: $${s.cost.toFixed(6)}${s.costComplete ? '' : ' (incomplete)'}.\nErrors: ${s.errors}. Retries: ${s.retries}.\n\n## Events\n\n| Step | Type | Status | Start ms | Duration ms | Direct cost USD |\n|---|---|---|---:|---:|---:|\n${rows.join('\n')}\n\n## Observations\n\n${observations(safe).map(x => `- ${cell(x.title)}: ${cell(x.text)}`).join('\n')}\n\nRedaction is best effort. Review this file before sharing. Replay does not execute tools or network requests.\n`;
}
