import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {demos} from '../lib/demo.js';
import {parseTrace,validateRun,redact,summarize,observations,compareRuns,toMarkdown,filterEvents,MAX_BYTES} from '../lib/trace.js';

const base=()=>structuredClone(demos[0]);
test('synthetic fixture totals include wall time rather than summed overlap',()=>{
  const s=summarize(demos[0]);assert.equal(s.duration,8800);assert.equal(s.errors,2);assert.equal(s.retries,1);assert.ok(Math.abs(s.cost-.0064)<1e-10);
  const parallel=summarize(demos[2]);assert.equal(parallel.duration,6050);assert.equal(parallel.missingCosts,2);assert.equal(parallel.costComplete,false);
});
test('missing cost remains unknown; explicit zero is known',()=>{let r=base();delete r.events[0].cost_usd;assert.equal(summarize(r).missingCosts,1);r.events[0].cost_usd=0;assert.equal(summarize(r).costComplete,true);});
test('cost comparison refuses completeness when either side lacks costs',()=>{const c=compareRuns(demos[0],demos[1]);assert.equal(c.durationDelta,-3450);assert.equal(c.errorsDelta,-2);assert.equal(c.costComparable,true);assert.equal(compareRuns(demos[0],demos[2]).costComparable,false);});
test('JSON, BOM, batch and JSONL imports normalize and redact',()=>{
  const r=base();r.events[0].input={api_key:'abc',email:'fictional@example.com'};
  const parsed=parseTrace('\uFEFF'+JSON.stringify(r));assert.equal(parsed[0].events[0].input.api_key,'[REDACTED]');assert.equal(parsed[0].events[0].input.email,'[REDACTED_EMAIL]');
  assert.equal(parseTrace(JSON.stringify({runs:[r,demos[1]]})).length,2);
  const {events,...header}=r;const jsonl=[{kind:'run',...header},...events.map(e=>({kind:'event',...e}))].map(JSON.stringify).join('\n');assert.equal(parseTrace(jsonl)[0].events.length,7);
});
test('invalid input reports structure and line failures',()=>{
  for(const invalid of ['', 'not json', '{"version":9}', '[]'])assert.throws(()=>parseTrace(invalid));
  assert.throws(()=>parseTrace('{"kind":"run","version":1,"id":"r","name":"R"}\n{broken'),/line 2/);
  assert.throws(()=>parseTrace(' '.repeat(MAX_BYTES+1)),/10 MB/);
  const r=base();r.events[0].duration_ms=-1;assert.throws(()=>validateRun(r),/duration_ms/);
  r.events[0].duration_ms=NaN;assert.throws(()=>validateRun(r),/finite/);
});
test('duplicate IDs, dangling references, cycles and self retry are rejected',()=>{
  const a=base();a.events[1].id=a.events[0].id;assert.throws(()=>validateRun(a),/Duplicate/);
  const b=base();b.events[0].parent_id='missing';assert.throws(()=>validateRun(b),/missing/);
  const c=base();c.events[0].parent_id=c.events[1].id;c.events[1].parent_id=c.events[0].id;assert.throws(()=>validateRun(c),/cycle/);
  const d=base();d.events[0].retry_of=d.events[0].id;assert.throws(()=>validateRun(d),/retry itself/);
});
test('redaction covers nested credentials, headers, email, URL credentials and query tokens',()=>{
  const r=redact({authorization:'anything',nested:[{API_KEY:'do-not-share',note:'Bearer abc.def.secret user@example.com https://me:pass@example.com?q=ok&token=hello',password:'secret'}],prompt:'api_key=very-secret'});
  const json=JSON.stringify(r);for(const secret of ['anything','do-not-share','abc.def.secret','user@example.com','me:pass','token=hello','very-secret'])assert.ok(!json.includes(secret),secret);
  assert.ok(json.includes('REDACTED'));
});
test('redaction does not mutate original; prototype pollution keys are data only',()=>{
  const original={api_key:'secret'};redact(original);assert.equal(original.api_key,'secret');
  const value=JSON.parse('{"__proto__":{"polluted":true},"constructor":{"secret":"x"}}');const clean=redact(value);assert.equal({}.polluted,undefined);assert.equal(Object.getPrototypeOf(clean),null);
});
test('filters honor cursor, status and search',()=>{assert.equal(filterEvents(demos[0],'citation','error').length,1);assert.equal(filterEvents(demos[0],'','all',0).length,1);assert.equal(filterEvents(demos[0],'never found').length,0);});
test('observations only call a recorded retry recovery a recovery',()=>{const notes=observations(demos[0]);assert.equal(notes[0].tone,'warning');assert.equal(notes[1].tone,'error');assert.ok(observations(demos[2]).some(x=>x.title==='Cost data is incomplete'));});
test('report escapes table content and re-redacts exports',()=>{const r=base();r.name='x|<script>\nHello';r.events[0].name='Bearer do-not-share';const text=toMarkdown(r);assert.ok(!text.includes('<script>'));assert.ok(!text.includes('do-not-share'));assert.ok(text.includes('Synthetic demonstration'));});
test('Python recorder example is importable by JavaScript inspector',()=>{
  execFileSync('python',['examples/record_task.py'],{cwd:new URL('..',import.meta.url)});
  const r=parseTrace(readFileSync(new URL('../private-traces/synthetic-invoice.json',import.meta.url),'utf8'))[0];assert.equal(r.events.length,3);assert.equal(summarize(r).errors,1);assert.equal(r.synthetic,true);
});
test('combined numeric overflow and retry cycles cannot break replay totals',()=>{
  const t=base();t.events[0].start_ms=1e308;t.events[0].duration_ms=1e308;assert.throws(()=>validateRun(t),/numeric range/);
  const c=base();c.events[0].cost_usd=1e308;c.events[1].cost_usd=1e308;assert.throws(()=>validateRun(c),/numeric range/);
  const k=base();k.events[0].tokens={input:Number.MAX_SAFE_INTEGER,output:2};assert.throws(()=>validateRun(k),/numeric range/);
  const r=base();r.events[0].retry_of=r.events[1].id;r.events[1].retry_of=r.events[0].id;assert.throws(()=>validateRun(r),/Retry cycle/);
});
