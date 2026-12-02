// Real unchanged TRD/ROM/FDC/SM5A program. Compare timestamped DOM delivery
// with an independent input reference scheduled on the device timer queue.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {keyboardMachine} from './keyboard-test-machine.mjs';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const disk=fs.readFileSync(process.argv[2]||'.tmp/web-site/disks/elektronika.trd');
assert.equal(hash(disk),'ef2b1a23a41de6fe7774464d7e7c6bfab21399843009493a3b5b1fe4edd41b1f');
const hz=3545.4;
async function trial(mode) {
  const f=await keyboardMachine({disk});const get=a=>f.h.bus.mem_read(a),word=a=>get(a)|(get(a+1)<<8);
  f.until(()=>get(33647)===1&&get(33654)===1,40000,'Cold native menu');
  for(let selected=1;selected<=11;selected++){
    f.advance(900);f.press('ArrowDown');assert.equal(get(33648),selected,'Slalom menu selection');
  }
  f.advance(900);f.press('Enter');f.until(()=>get(63735)===2&&word(63737)===63609,40000,'Slalom ISR/profile');
  f.advance(1500);f.press('Digit1',200);f.advance(1000);
  const start=f.now,startT=f.h.clock.get_tstates(),rowStart=f.rows.length,fieldStart=f.fields.length,pcmStart=f.pcm.length;
  const events=[];
  for(let i=0;i<16;i++){
    const t=start+20+i*100,phase=(i+.5)/4;
    for(const [offset,code,pressed]of[[phase,'KeyO',true],[40+phase,'KeyO',false],[41+phase,'KeyP',true],[81+phase,'KeyP',false]])events.push({time:t+offset,code,pressed});
    // Four pairs also test overlapping presses with identical timestamps.
    if(i%4===3)for(const [offset,code,pressed]of[[84+phase,'KeyO',true],[84+phase,'KeyP',true],[89+phase,'KeyO',false],[92+phase,'KeyP',false]])events.push({time:t+offset,code,pressed});
  }
  events.sort((a,b)=>a.time-b.time);
  if(mode==='reference')for(const event of events) {
    f.h.clock.setTimeout(()=>f.h.keyboard.switchKeys(f.player.keys.get(event.code),event.pressed),event.time-f.h.clock.get_ms());
  }
  if(mode==='immediate-control')f.h.clock.queue_host_event=undefined;
  const end=start+1800,stallBegin=start+76,stallEnd=start+176;
  let index=0,tick=start+4;
  while(f.now<end){
    const stalled=mode==='queued-stall'||mode==='immediate-control';
    if(stalled&&tick>=stallBegin&&tick<stallEnd)tick=stallEnd;
    const inputTime=mode==='reference'?Infinity:events[index]?.time??Infinity;
    const delivery=stalled&&inputTime>=stallBegin&&inputTime<stallEnd?stallEnd:inputTime;
    const time=Math.min(tick,delivery,end);f.setNow(time);
    if(mode!=='reference'&&delivery<=time){
      // Deliver all queued DOM edges before the catch-up callback, preserving
      // their original event.timeStamp rather than the delayed callback time.
      do {const e=events[index++];f.key(time,e.code,e.pressed,e.time);}
      while(index<events.length&&events[index].time<=time);
    }
    if(tick<=time){f.pump(time);tick=time+4;}
  }
  const bytes=Uint8Array.from({length:0xc000},(_,i)=>get(0x4000+i));
  const packets=f.pcm.slice(pcmStart),pcmHash=createHash('sha256');
  for(const packet of packets){pcmHash.update(new Uint8Array(packet.left.buffer));pcmHash.update(new Uint8Array(packet.right.buffer));}
  const rows=f.rows.slice(rowStart),fields=f.fields.slice(fieldStart);
  return {mode,rows,fields,memorySha256:hash(bytes),screenSha256:hash(bytes.subarray(0,6912)),pcmSha256:pcmHash.digest('hex'),
    pcmPackets:packets.length,inputEvents:events.length,emulatedTstates:f.h.clock.get_tstates()-startT,hostWorkloadMs:1800,
    pendingInputs:f.player.pendingInputs.size,keyboardIdle:f.row(0xdffe)===31};
}
const reference=await trial('reference'),queued=await trial('queued'),stalled=await trial('queued-stall'),control=await trial('immediate-control');
for(const result of [queued,stalled]){
  assert.deepEqual(result.rows,reference.rows,result.mode+' actual keyboard IN trace');
  assert.deepEqual(result.fields,reference.fields,result.mode+' native fields');
  for(const key of ['memorySha256','screenSha256','pcmSha256','pcmPackets','emulatedTstates'])assert.equal(result[key],reference[key],result.mode+' '+key);
  assert.equal(result.pendingInputs,0);assert(result.keyboardIdle);
}
const traceHash=rows=>hash(JSON.stringify(rows));
assert.notEqual(traceHash(control.rows),traceHash(reference.rows),'Control must expose the untimestamped burst distortion');
const report={passed:true,diskSha256:hash(disk),
  sourceHashes:Object.fromEntries(['web/emulator.js','web/vendor/zx-dream.js','web/wasm-cpu.js'].map(file=>[file,hash(fs.readFileSync(file))])),
  scope:'Unmodified Autóslalom v0.7.1 plus menu-font corrections TRD cold boot, real Spectrum/TR-DOS ROM/Beta Disk, WASM Z80/AY. 16 phases, 40-ms O/P holds, one-ms neutral gaps, simultaneous O+P, and a synthetic 100-ms host stall. Deterministic event delivery; not physical keyboard/browser/panel latency.',
  reference:'Independent device-timer events at original host-to-machine deadlines; no guest instruction patches.',
  results:[reference,queued,stalled,control].map(({rows,fields,...result})=>({...result,keyboardReads:rows.length,keyboardTraceSha256:traceHash(rows),nativeFields:fields.length,fieldTraceSha256:traceHash(fields)})),
  queuedMatchesReference:{keyboardReads:true,nativeFields:true,wholeVisibleRAM:true,screen:true,stereoPCM:true},
  immediateControlMatchesReference:{keyboardReads:traceHash(control.rows)===traceHash(reference.rows),screen:control.screenSha256===reference.screenSha256,memory:control.memorySha256===reference.memorySha256},
  limits:'Correct timing does not force an original firmware latch to accept an input it did not sample. Events older than already executed CPU history cannot be replayed retroactively.'};
console.log(JSON.stringify(report,null,2));if(process.argv[3])fs.writeFileSync(process.argv[3],JSON.stringify(report,null,2)+'\n');
