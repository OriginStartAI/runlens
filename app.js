import {parseTrace,validateRun,redact,summarize,observations,filterEvents,compareRuns,toMarkdown,MAX_BYTES} from './lib/trace.js';
import {demos} from './lib/demo.js';

const $ = id => document.getElementById(id);
const state = {runs:demos.map(r=>redact(validateRun(r))),active:0,selected:'check',tab:'output',cursor:Infinity,playing:false,frame:0,comparison:''};
const element=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
const seconds=ms=>`${(ms/1000).toFixed(ms<1000?2:1)}s`;
const money=n=>`$${n.toFixed(4)}`;
const current=()=>state.runs[state.active];
const selected=()=>current().events.find(e=>e.id===state.selected);
const report=(text,error=false)=>{const e=$('message');e.textContent=text;e.hidden=false;e.classList.toggle('error',error);};
function stop(){state.playing=false;cancelAnimationFrame(state.frame);$('play').textContent='Play';$('play').setAttribute('aria-label','Play recorded timeline');}

function chooseRun(index){
  stop();state.active=index;state.cursor=Infinity;state.selected=current().events.find(e=>e.status==='error')?.id||current().events[0].id;
  state.comparison='';$('search').value='';$('status').value='all';$('message').hidden=true;render();
}
function renderLibrary(){
  $('run-count').textContent=state.runs.length;
  $('runs').replaceChildren(...state.runs.map((run,i)=>{
    const s=summarize(run),button=element('button',`run-item${i===state.active?' active':''}`);
    button.setAttribute('aria-pressed',String(i===state.active));button.append(element('strong','',run.name));
    const meta=element('span','run-meta');meta.append(element('span','',`${run.events.length} steps · ${seconds(s.duration)}`),element('span','run-tag',run.synthetic?'Demo':'Imported'));
    button.append(meta);button.addEventListener('click',()=>chooseRun(i));return button;
  }));
}
function renderSummary(){
  const run=current(),s=summarize(run);$('run-title').textContent=run.name;$('run-id').textContent=run.id;
  $('run-description').textContent=run.description||'A local execution record. Select a step to inspect its recorded payload.';
  $('demo-label').textContent=run.synthetic?'Synthetic demo':'Imported locally';
  const stats=[['Elapsed time',seconds(s.duration),'wall time'],['Recorded cost',money(s.cost),s.costComplete?'direct costs':`${s.missingCosts} costs unknown`],['Errors',String(s.errors),`${s.retries} recorded retries`],['Tokens',s.tokens.toLocaleString(),'input + output']];
  $('metrics').replaceChildren(...stats.map(([label,value,note])=>{const dl=element('dl','metric');dl.append(element('dt','',label));const dd=element('dd','',value);dl.append(dd,element('small','',note));return dl;}));
  const choices=[element('option','','Choose another run')];choices[0].value='';
  state.runs.forEach((r,i)=>{if(i!==state.active){const e=element('option','',r.name);e.value=String(i);choices.push(e);}});
  $('compare').replaceChildren(...choices);$('compare').value=state.comparison;renderComparison();
}
function renderComparison(){
  const target=$('comparison-result');target.className='comparison-result';target.replaceChildren();
  if(state.comparison==='')return;
  const b=state.runs[Number(state.comparison)];if(!b)return;
  const c=compareRuns(current(),b);const sign=n=>n>0?'+':'';
  for(const [value,label,formatted] of [[c.durationDelta,'elapsed',`${sign(c.durationDelta)}${seconds(c.durationDelta)}`],[c.errorsDelta,'errors',`${sign(c.errorsDelta)}${c.errorsDelta}`]])target.append(element('span',`delta ${value>0?'positive':value<0?'negative':''}`,`${formatted} ${label}`));
  target.append(element('span','delta',c.costComparable?`${sign(c.costDelta)}${money(c.costDelta)} recorded cost`:'Cost comparison incomplete'));
  target.append(element('span','muted','Compared run minus current run.'));
}
function selectEvent(id){state.selected=id;renderTimeline();renderInspector();}
function renderTimeline(){
  const run=current(),s=summarize(run),cursor=state.cursor===Infinity?s.duration:state.cursor;
  const events=filterEvents(run,$('search').value,$('status').value,cursor);
  $('visible-count').textContent=`${events.length} / ${run.events.length} steps`;
  $('scrub').max=String(Math.max(s.duration,1));$('scrub').value=String(cursor);
  $('position').textContent=seconds(cursor);$('step').disabled=cursor>=s.duration;
  const maxDuration=Math.max(1,...run.events.map(e=>e.duration_ms));
  const rows=events.map(event=>{
    const index=run.events.indexOf(event);const row=element('button',`event-row ${event.status}${event.id===state.selected?' selected':''}${event.parent_id?' child':''}`);
    row.setAttribute('aria-pressed',String(event.id===state.selected));row.setAttribute('aria-label',`${index+1}. ${event.name}, ${event.status}, ${seconds(event.duration_ms)}`);
    row.append(element('span','number',String(index+1)));
    const body=element('span');body.append(element('span','event-name',event.name));
    const meta=element('span','event-meta');meta.append(element('span',`status ${event.status}`,event.status),element('span','',event.type),element('span','',`+${seconds(event.start_ms)}`));
    if(event.retry_of)meta.append(element('span','','retry'));
    if(event.parent_id)meta.append(element('span','','child step'));
    body.append(meta);const track=element('span','duration-track');track.style.display='block';const fill=element('span','duration-fill');fill.style.display='block';fill.style.width=`${event.duration_ms/maxDuration*100}%`;track.append(fill);body.append(track);
    row.append(body,element('span','event-duration',seconds(event.duration_ms)));row.addEventListener('click',()=>selectEvent(event.id));return row;
  });
  $('timeline').replaceChildren(...(rows.length?rows:[element('p','empty','No steps match. Clear the search, change the status, or move the playhead forward.')]));
  $('jump-error').disabled=!run.events.some(e=>e.status==='error');
}
function renderInspector(){
  const event=selected();if(!event)return;
  $('event-type').textContent=event.type;
  const header=element('div');header.append(element('span',`status ${event.status}`,event.status),element('h3','event-detail-name',event.name));
  const fields=[['Event ID',event.id],['Duration',seconds(event.duration_ms)],['Started at',`+${seconds(event.start_ms)}`],['Direct cost',event.cost_usd===undefined?'Unknown':money(event.cost_usd)]];
  if(event.model)fields.push(['Model',String(event.model)]);
  if(event.parent_id)fields.push(['Parent event',event.parent_id]);
  if(event.retry_of)fields.push(['Retry of',event.retry_of]);
  if(event.tokens)fields.push(['Input / output tokens',`${event.tokens.input??'unknown'} / ${event.tokens.output??'unknown'}`]);
  const dl=element('dl','detail-grid');for(const [label,value] of fields){const group=element('div');group.append(element('dt','',label),element('dd','',value));dl.append(group);}header.append(dl);
  if(event.error){const box=element('div','error-box');box.append(element('strong','',typeof event.error==='object'?String(event.error.code||'Recorded error'):'Recorded error'),element('span','',typeof event.error==='string'?event.error:JSON.stringify(event.error,null,2)));header.append(box);}
  $('event-summary').replaceChildren(header);
  renderPayload();
}
function renderPayload(){
  const event=selected();if(!event)return;
  const data=state.tab==='record'?event:event[state.tab];
  $('payload-code').textContent=data===undefined?'No payload recorded.':JSON.stringify(redact(data),null,2);
  document.querySelectorAll('[role=tab]').forEach(tab=>{const active=tab.dataset.tab===state.tab;tab.setAttribute('aria-selected',String(active));tab.tabIndex=active?0:-1;});
  $('payload').setAttribute('aria-labelledby',`tab-${state.tab}`);
}
function renderObservations(){
  $('observations').replaceChildren(...observations(current()).map(x=>{const el=element(x.eventId?'button':'div',`observation ${x.tone}`);el.append(element('h3','',x.title),element('p','',x.text));if(x.eventId)el.addEventListener('click',()=>{stop();state.cursor=Infinity;selectEvent(x.eventId);});return el;}));
}
function render(){renderLibrary();renderSummary();renderTimeline();renderInspector();renderObservations();}

async function importFiles(files){
  stop();
  try{
    if(!files.length)return;
    if(files.length>20)throw Error('Choose at most 20 trace files at a time.');
    if(files.reduce((n,f)=>n+f.size,0)>MAX_BYTES)throw Error('Combined import exceeds 10 MB. Import fewer files.');
    const imported=[];
    for(const file of files){if(file.size>MAX_BYTES)throw Error(`${file.name} exceeds 10 MB.`);try{imported.push(...parseTrace(await file.text()));}catch(e){throw Error(`${file.name}: ${e.message}`);}}
    if(state.runs.length+imported.length>40)throw Error('This tab supports 40 runs. Reload to clear imported runs first.');
    const start=state.runs.length;state.runs.push(...imported);chooseRun(start);report(`${imported.length} run${imported.length===1?'':'s'} imported locally. Common credentials and email addresses were redacted. Review exports before sharing.`);
  }catch(error){report(error.message,true);}
  finally{$('file').value='';}
}
function download(text,type,extension){
  const blob=new Blob([text],{type}),url=URL.createObjectURL(blob),a=element('a');a.href=url;
  a.download=`${current().id.replace(/[^a-zA-Z0-9_-]/g,'_').slice(0,80)}.${extension}`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  report('Export prepared with best effort redaction. Review the file before sharing.');
}
$('import').addEventListener('click',()=>$('file').click());$('file').addEventListener('change',e=>importFiles([...e.target.files]));
document.addEventListener('dragover',e=>{e.preventDefault();});document.addEventListener('drop',e=>{e.preventDefault();if(e.dataTransfer.files.length)importFiles([...e.dataTransfer.files]);});
$('search').addEventListener('input',renderTimeline);$('status').addEventListener('change',renderTimeline);
$('compare').addEventListener('change',e=>{state.comparison=e.target.value;renderComparison();});
$('scrub').addEventListener('input',e=>{stop();state.cursor=Number(e.target.value);const seen=current().events.filter(e=>e.start_ms<=state.cursor);if(seen.length)state.selected=seen.at(-1).id;renderTimeline();renderInspector();});
$('step').addEventListener('click',()=>{stop();const next=current().events.find(e=>e.start_ms>state.cursor);state.cursor=next?next.start_ms:summarize(current()).duration;if(next)state.selected=next.id;renderTimeline();renderInspector();});
function jumpToFirstError(){
  stop();
  let run=current();
  if(!run.events.some(event=>event.status==='error')){
    const index=state.runs.findIndex(candidate=>candidate.events.some(event=>event.status==='error'));
    if(index<0){report('No error event in the loaded runs.',true);return;}
    chooseRun(index);run=current();
  }
  state.cursor=Infinity;
  const error=run.events.find(event=>event.status==='error');
  selectEvent(error.id);
  report(`First error: ${error.name}. Parent and retry links are in the inspector.`);
}
$('jump-error').addEventListener('click',jumpToFirstError);
$('start-failure').addEventListener('click',jumpToFirstError);
$('play').addEventListener('click',()=>{
  if(state.playing){stop();return;}
  const duration=summarize(current()).duration;if(state.cursor===Infinity||state.cursor>=duration)state.cursor=0;
  state.playing=true;$('play').textContent='Pause';$('play').setAttribute('aria-label','Pause recorded timeline');let previous=performance.now();
  const tick=now=>{
    if(!state.playing)return;state.cursor=Math.min(duration,state.cursor+(now-previous)*Number($('speed').value));previous=now;
    const visible=current().events.filter(e=>e.start_ms<=state.cursor);if(visible.length)state.selected=visible.at(-1).id;
    renderTimeline();renderInspector();if(state.cursor>=duration)stop();else state.frame=requestAnimationFrame(tick);
  };state.frame=requestAnimationFrame(tick);
});
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
document.querySelectorAll('[role=tab]').forEach(tab=>{
  tab.addEventListener('click',()=>{state.tab=tab.dataset.tab;renderPayload();});
  tab.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const tabs=[...document.querySelectorAll('[role=tab]')];let i=tabs.indexOf(tab);i=e.key==='Home'?0:e.key==='End'?tabs.length-1:(i+(e.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;tabs[i].click();tabs[i].focus();});
});
$('export-json').addEventListener('click',()=>download(JSON.stringify(redact(current()),null,2)+'\n','application/json','json'));
$('export-report').addEventListener('click',()=>download(toMarkdown(current()),'text/markdown','md'));
render();
