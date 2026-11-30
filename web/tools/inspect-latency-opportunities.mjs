// Derive small transport/timing aggregates from the prior local audit traces.
// Do not copy raw guest/debug traces into this report or a web publication.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,join,dirname} from 'node:path';
import {createHash} from 'node:crypto';
if(!process.argv[2])throw Error('Usage: node web/tools/inspect-latency-opportunities.mjs <local-audit-directory> [report.json]');
const root=resolve(process.argv[2]);
const summarize=values=>{
  const a=values.filter(Number.isFinite).sort((a,b)=>a-b),m=Math.floor(a.length/2);
  return {n:a.length,median:a.length?(a.length%2?a[m]:(a[m-1]+a[m])/2):null,
    p95:a[Math.ceil(a.length*.95)-1]??null,max:a.at(-1)??null};
};
const report={date:'2026-11-30',sourceAuditCommit:'3ac01564',pcmBlockFrames:512,
  transportArithmetic:{stereoFloat32BytesPerSecond:44100*2*4,blocksPerSecond:44100/512,newBuffersPerSecond:2*44100/512},
  scope:'Aggregates derived from the retained 2026-11-29 diagnostic kernel traces; pre-send time excludes postMessage execution, worklet delivery, OS/device and photons.',trials:[]};
for(const file of ['wasm-webgl-baseline-steady.json','wasm-canvas-baseline-steady.json','wasm-webgl-baseline-stall100.json','wasm-webgl-baseline-stall300.json']){
  const bytes=await readFile(join(root,file)),r=JSON.parse(bytes),packets=new Map(r.packets.map(p=>[p.id,p]));
  report.trials.push({trial:r.name,rawSha256:createHash('sha256').update(bytes).digest('hex'),
    pcmReadyToTransferEnqueueMs:summarize(r.events.map(e=>packets.get(e.packet)?.enqueued-e.pcmHost)),
    captureToSubmissionMs:summarize(r.events.map(e=>e.presentEnd-e.captureHost)),
    cpuSliceMs:summarize(r.slices.map(s=>s.duration))});
}
if(process.argv[3]){const out=resolve(process.argv[3]);await mkdir(dirname(out),{recursive:true});await writeFile(out,JSON.stringify(report,null,2)+'\n');}
console.log(JSON.stringify(report,null,2));
