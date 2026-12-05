#!/usr/bin/env node
import {readFile,writeFile,stat} from 'node:fs/promises';
import {parseTrace,summarize,toMarkdown,MAX_BYTES} from '../lib/trace.js';

const [command,path,...rest]=process.argv.slice(2);
if(command==='--help'||command==='-h'||!command){
  console.log('RunLens\n\n  node bin/runlens.mjs validate trace.json\n  node bin/runlens.mjs report trace.json --out report.md\n\nReads JSON/JSONL locally. No network or model calls. Report output refuses to overwrite an existing file.');
}else{
  try{
    if(!['validate','report'].includes(command)||!path)throw Error('Use validate <file> or report <file> --out <new-report.md>.');
    if(command==='report'&&(rest.length!==2||rest[0]!=='--out'))throw Error('Report requires --out <new-report.md>.');
    if(command==='validate'&&rest.length)throw Error('validate accepts one input file.');
    const file=await stat(path);if(file.size>MAX_BYTES)throw Error('Trace exceeds the 10 MB file limit.');
    const runs=parseTrace(await readFile(path,'utf8'));
    if(command==='report'){
      if(runs.length!==1)throw Error('Report supports one run at a time. Split a multi-run bundle first.');
      await writeFile(rest[1],toMarkdown(runs[0]),{encoding:'utf8',flag:'wx'});
      console.log(JSON.stringify({ok:true,reportWritten:true,reviewBeforeSharing:true}));
    }else{
      console.log(JSON.stringify({ok:true,runs:runs.map(run=>{const s=summarize(run);return {events:run.events.length,elapsed_ms:s.duration,recorded_cost_usd:s.cost,cost_complete:s.costComplete,missing_costs:s.missingCosts,errors:s.errors,retries:s.retries};})},null,2));
    }
  }catch(error){
    const message=error.code==='EEXIST'?'Output file already exists; choose another path.':error.code==='ENOENT'?'Input file or output directory does not exist.':error.message;
    console.error(JSON.stringify({ok:false,error:message}));process.exitCode=1;
  }
}
