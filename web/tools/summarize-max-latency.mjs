// Aggregate local numeric traces; publish neither raw events nor firmware.
import fs from 'node:fs';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
const root=resolve(process.argv[2]||'.tmp/max-latency');
const output=resolve(process.argv[3]||'web/reports/max-latency/browser.json');
const modes=['timer','pending','continuous','aligned-timer','aligned-pending','aligned'];
function summarize(a){a=a.filter(Number.isFinite).sort((x,y)=>x-y);const m=Math.floor(a.length/2);
  return {n:a.length,median:a.length?(a.length%2?a[m]:(a[m-1]+a[m])/2):null,
    p95:a[Math.ceil(a.length*.95)-1]??null,p99:a[Math.ceil(a.length*.99)-1]??null,max:a.at(-1)??null};}
const files=fs.readdirSync(root).filter(f=>f.endsWith('.json')).map(file=>{
  const bytes=fs.readFileSync(join(root,file));return {file,sha256:createHash('sha256').update(bytes).digest('hex'),...JSON.parse(bytes)};
});
function aggregate(rows){
  return modes.filter(mode=>rows.some(r=>r.mode===mode)).map(mode=>{
    const trials=rows.filter(r=>r.mode===mode).sort((a,b)=>a.round-b.round);
    const events=trials.flatMap(r=>r.events.map(e=>({...e,trial:r.name,runHost:r.runHost,runT:r.runT,
      period:r.calibration.period,rows:r.vsync})));
    const metrics={};
    for(const [label,end,begin]of[['domToIN','inHost','host'],['domToStore','storeHost','host'],
      ['storeToCapture','captureHost','storeHost'],['captureToSubmit','submitted','captureHost'],['domToSubmit','submitted','host']])
      metrics[label]=summarize(events.map(e=>e[end]-e[begin]));
    metrics.nativeDueToSubmit=summarize(events.map(e=>e.submitted-e.runHost-(e.captureT-e.runT)/3545.4));
    metrics.sliceDuration=summarize(trials.flatMap(r=>r.slices.map(s=>s.duration)));
    metrics.rafInterval=summarize(trials.flatMap(r=>r.vsync.slice(1).map((v,i)=>v.t-r.vsync[i].t)));
    metrics.rafCallbackLag=summarize(trials.flatMap(r=>r.vsync.map(v=>v.host-v.t)));
    metrics.startLeadEstimate=summarize(trials.filter(r=>r.plannedStart!==null).map(r=>r.plannedStart+2-r.runHost));
    const fieldBins=Array(20).fill(0),jointBins=Array(40).fill(0);
    for(const e of events){fieldBins[Math.floor(((e.host-e.runHost)%20+20)%20)]++;jointBins[Math.floor(((e.host-e.runHost)%40+40)%40)]++;}
    const worst=events.map(e=>{
      const nativeDue=e.runHost+(e.captureT-e.runT)/3545.4;
      const eligible=e.rows.find(v=>v.host>=nativeDue);
      return {trial:e.trial,event:e.id,totalMs:e.submitted-e.host,inputToINMs:e.inHost-e.host,
        INToStoreMs:e.storeHost-e.inHost,storeToCaptureMs:e.captureHost-e.storeHost,captureToSubmitMs:e.submitted-e.captureHost,
        hostFieldPhaseMs:((e.host-e.runHost)%20+20)%20,hostJointPhaseMs:((e.host-e.runHost)%40+40)%40,
        nativeDueToSubmissionMs:e.submitted-nativeDue,
        firstEligibleRafToSubmissionMs:eligible?e.submitted-eligible.host:null};
    }).sort((a,b)=>b.totalMs-a.totalMs).slice(0,8);
    return {mode,trials:trials.length,events:events.length,metrics,
      tailCounts:{over28ms:events.filter(e=>e.submitted-e.host>28).length,over30ms:events.filter(e=>e.submitted-e.host>30).length,
        over33ms:events.filter(e=>e.submitted-e.host>33).length},hostFieldPhaseBins:fieldBins,hostJointPhaseBins:jointBins,
      maxPending:Math.max(...trials.map(r=>r.maxPending)),maxNativePhaseErrorT:Math.max(...trials.map(r=>r.phaseErrorT)),
      missing:trials.flatMap(r=>r.missing),audio:{missingFrames:trials.reduce((s,r)=>s+r.audio.missing,0),
        droppedFrames:trials.reduce((s,r)=>s+r.audio.dropped,0),renderedFrames:trials.reduce((s,r)=>s+r.audio.rendered,0)},
      passed:trials.every(r=>r.passed),perTrial:trials.map(r=>({name:r.name,metrics:r.metrics.domToSubmit,
        audio:r.audio,calibratedPeriod:r.calibration.period,rawSha256:r.sha256})),worst};
  });
}
const suiteIds=[...new Set(files.filter(r=>r.stimulus==='joint-offset-v3').map(r=>r.suiteId))];
const suiteId=process.argv[4]||(suiteIds.length===1?suiteIds[0]:null);
if(!suiteId)throw Error('Select one suite explicitly as argument 4: '+suiteIds.join(', '));
const primary=files.filter(r=>r.stimulus==='joint-offset-v3'&&r.suiteId===suiteId);
if(primary.length!==18)throw Error('Expected three complete six-variant joint-phase rounds; found '+primary.length);
for(const mode of modes){const rows=primary.filter(r=>r.mode===mode);
  if(rows.length!==3||new Set(rows.map(r=>r.round)).size!==3)throw Error('Incomplete mode '+mode);
}
for(const r of primary)if(!r.passed||r.environment.sampleRate!==44100||r.environment.hidden
  ||r.missing.length||r.phaseErrorT!==0||r.maxPending>1||r.packetSizes.length!==1||r.packetSizes[0]!==512)
  throw Error('Invalid measurement conditions: '+r.name);
const epochs=[...new Set(primary.flatMap(r=>r.captures.map(c=>c.t%70908)))];
if(epochs.length!==1)throw Error('Machine INT epoch changed between trials');
const report={date:'2026-11-30',baselineCommit:'0f519c63',suiteId,passed:true,profile:{ramKiB:128,tstatesPerField:70908,fieldMs:20,intPulseT:36,nativeEpochRemainderT:epochs[0],
  extraContention:false,pcmBlockFrames:512,sampleRate:44100,audioQueueLimitMs:100},
  scope:'Foreground synthetic DOM through actual WASM/AY/WebGL to canvas submission; observed finite-sample maxima, not OS input, physical scanout or guaranteed browser bounds.',
  primary:{stimulus:'targeted 40-ms joint-phase timer offsets after rAF',trials:primary.length,variants:aggregate(primary)},
  supersededEvidence:'legacy.json retains preliminary timer-clustered runs and a mixed, overwritten namespace. Do not combine these with this isolated suite.',
  sources:Object.fromEntries(['web/vendor/zx-dream.js','web/vendor/spectrum-z80.wasm','web/emulator.js','web/wasm-cpu.js',
    'web/audio-worklet.js','web/audio-buffer.js','web/tools/max-latency.js'].map(file=>[file,createHash('sha256').update(fs.readFileSync(file)).digest('hex')]))};
fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report.primary.variants.map(v=>({mode:v.mode,n:v.events,latency:v.metrics.domToSubmit,
  tail:v.tailCounts,jointBinsCovered:v.hostJointPhaseBins.filter(n=>n).length,audio:v.audio,passed:v.passed})),null,2));
