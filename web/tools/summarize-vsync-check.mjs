import fs from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const directory='.tmp/vsync-presentation';
const [suite,stress,output='web/reports/vsync-presentation/browser.json']=process.argv.slice(2);
if(!suite||!stress)throw Error('Pass the exact comparison suite and stress suite IDs');
function read(id){return fs.readdirSync(directory).filter(f=>f.startsWith(id+'-')&&f.endsWith('.json')).map(f=>JSON.parse(fs.readFileSync(directory+'/'+f)));}
function summary(values){const a=values.filter(Number.isFinite).sort((a,b)=>a-b),mid=Math.floor(a.length/2);return {n:a.length,
  median:a.length?(a.length%2?a[mid]:(a[mid-1]+a[mid])/2):null,p95:a[Math.ceil(a.length*.95)-1]??null,p99:a[Math.ceil(a.length*.99)-1]??null,max:a.at(-1)??null};}
const runs=read(suite),stressRuns=read(stress);
if(runs.length!==12||stressRuns.length!==24)throw Error('Incomplete series');
const groups=[];
for(const renderer of ['webgl','canvas'])for(const mode of ['baseline','production']){
  const rows=runs.filter(r=>r.mode===mode&&r.renderer===renderer),events=rows.flatMap(r=>r.events);
  const eligible=rows.flatMap(r=>r.captures.filter(c=>c.host<=r.submissions.at(-1).host).map(c=>({...c,due:r.runHost+(c.t-r.runT)/3545.4,
    submission:r.submissions.find(s=>s.captureT===c.t)})));
  const delays=eligible.filter(c=>c.submission).map(c=>c.submission.end-c.due);
  const bins=Array.from({length:40},(_,i)=>rows.reduce((n,r)=>n+r.hostJointPhaseBins[i],0));
  groups.push({renderer,mode,passed:rows.every(r=>r.passed),inputs:events.length,
    latencyMs:summary(events.map(e=>e.submitted-e.host)),over30ms:events.filter(e=>e.submitted-e.host>30).length,
    captureToSubmitMs:summary(events.map(e=>e.submitted-e.captureHost)),
    eligibleFields:eligible.length,unsubmittedFields:eligible.filter(c=>!c.submission).length,
    duplicateSubmissions:rows.reduce((n,r)=>n+r.submissions.length-new Set(r.submissions.map(s=>s.captureT)).size,0),
    fieldDueToSubmissionMs:summary(delays),submissionIntervalMs:summary(rows.flatMap(r=>r.submissions.slice(1).map((s,i)=>s.end-r.submissions[i].end))),
    phaseErrorT:Math.max(...rows.map(r=>r.phaseErrorT)),jointPhaseBins:bins,
    sliceMs:summary(rows.flatMap(r=>r.slices.map(s=>s.duration))),
    audio:{rendered:rows.reduce((n,r)=>n+r.audio.rendered,0),missing:rows.reduce((n,r)=>n+r.audio.missing,0),dropped:rows.reduce((n,r)=>n+r.audio.dropped,0)},
    perRound:rows.map(r=>({round:r.round,maxMs:r.metrics.domToSubmit.max,passed:r.passed}))});
}
const hashes={};for(const f of ['emulator.js','frame-scheduler.js','vendor/zx-dream.js','vendor/spectrum-z80.wasm'])hashes[f]=createHash('sha256').update(fs.readFileSync('web/'+f)).digest('hex');
assert(groups.every(g=>g.passed&&g.jointPhaseBins.every(n=>n>0)), 'Ordinary series/actual phase coverage failed');
assert(stressRuns.every(r=>r.phaseErrorT===0&&r.duplicateCount===0&&!r.hidden&&r.packetSizes.length===1&&r.packetSizes[0]===512), 'Stress native timing/packet invariants failed');
assert(stressRuns.every(r=>Math.abs(r.phases.at(-1).debtMs)<4), 'Recovery checkpoint did not catch up');
const report={scope:'In-app browser, actual WASM Z80/AY and Canvas/WebGL; DOM dispatch to renderer method completion. Physical keyboard, compositor/panel scanout and acoustic output excluded.',
  comparisonSuite:suite,stressSuite:stress,hashes,environment:runs[0].environment,
  rafIntervalMs:summary(runs.flatMap(r=>r.vsync.slice(1).map((v,i)=>v.t-r.vsync[i].t))),groups,
  stress:stressRuns.map(({captures,submissions,slices,epoch,origin,phases,...r})=>({...r,phases:phases.map(({label,debtMs})=>({label,debtMs}))}))};
fs.mkdirSync(output.slice(0,output.lastIndexOf('/')),{recursive:true});fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({groups,stress:report.stress.map(r=>({mode:r.mode,renderer:r.renderer,load:r.load,stall:r.stall,missing:r.missingCount,
  maxDelay:r.delay.max,maxGap:r.gap.max,phase:r.phaseErrorT,recoveredDebt:r.phases.at(-1).debtMs,audio:r.audio}))},null,2));
