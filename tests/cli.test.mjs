import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {execFileSync,spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {demos} from '../lib/demo.js';

const root=fileURLToPath(new URL('..',import.meta.url));
test('CLI validates and exports without overwriting an existing artifact',()=>{
 const dir=mkdtempSync(join(root,'tests','cli-'));
 try{
  const trace=join(dir,'trace.json'),report=join(dir,'report.md');writeFileSync(trace,JSON.stringify(demos[0]));
  const result=JSON.parse(execFileSync(process.execPath,['bin/runlens.mjs','validate',trace],{cwd:root,encoding:'utf8'}));
  assert.equal(result.runs[0].events,7);assert.equal(result.runs[0].errors,2);
  execFileSync(process.execPath,['bin/runlens.mjs','report',trace,'--out',report],{cwd:root});
  const before=readFileSync(report,'utf8');assert.ok(before.includes('Synthetic demonstration'));
  const repeat=spawnSync(process.execPath,['bin/runlens.mjs','report',trace,'--out',report],{cwd:root,encoding:'utf8'});
  assert.equal(repeat.status,1);assert.match(repeat.stderr,/already exists/);assert.equal(readFileSync(report,'utf8'),before);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test('CLI invalid input exits nonzero and does not report success',()=>{
 const result=spawnSync(process.execPath,['bin/runlens.mjs','validate','does-not-exist.json'],{cwd:root,encoding:'utf8'});assert.equal(result.status,1);assert.equal(JSON.parse(result.stderr).ok,false);
});
