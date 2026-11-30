// Actual shared clock/display with an ideal host and four-T polling CPU.
// This isolates missed-vsync scheduling from OS jitter, real Z80 execution
// and physical scanout; it is not an action-to-photon hardware model.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const source=fs.readFileSync('web/vendor/zx-dream.js','utf8');
function run(mode){
  const context=vm.createContext({mode});vm.runInContext(source,context);
  return JSON.parse(JSON.stringify(vm.runInContext(`(function(){
    var now=0,hostTick,cpuT=0,matrix=0,memory=0,id=0,maxPending=0,inDriver=false;
    var pending=new Map(),local=new Map(),registered=new Set(),events=[],frames=[],active=null;
    var continuous=mode==='continuous'||mode==='aligned',aligned=mode.indexOf('aligned')===0;
    performance={now:()=>now};setInterval=fn=>{hostTick=fn;return 1;};clearInterval=()=>{};
    requestAnimationFrame=fn=>{
      var key=++id;registered.add(key);maxPending=Math.max(maxPending,registered.size);
      var callback=t=>{registered.delete(key);if(mode==='pending'||mode==='aligned-pending')clock.pulse();fn(t);};
      (inDriver?local:pending).set(key,callback);return key;
    };
    cancelAnimationFrame=key=>{registered.delete(key);local.delete(key);pending.delete(key);};
    var bus=new ZX_Bus(),clock=new ZX_Clock();
    var cpu={get_tstates:()=>cpuT,set_tstates:t=>{cpuT=t;},process:()=>{
      cpuT+=4;
      if(memory!==matrix){memory=matrix;bus.mem_write(0x4000,memory);if(active)active.store=now;}
    }};
    clock.connect(bus,cpu);bus.opt('TSTATES_PER_INTRQ',70908);bus.opt('INTRQ_PERIOD',20);
    NullRenderer=function(){var bank;
      this.set_threading=()=>{};this.bind=()=>{};this.drawBorder=()=>{};
      this.drawData=(layer,data,dirty)=>{
        bank={t:clock.get_tstates(),host:now,value:data[0]};frames.push(bank);dirty.fill(0);
        if(active&&active.store!==undefined&&bank.value===active.value&&active.capture===undefined)active.capture=now;
      };
      this.displayLayer=()=>{if(active&&active.capture!==undefined&&active.shown===undefined)active.shown=now;};
      this.copyLayerToScreen=this.displayLayer;
    };
    var display=new ZX_Display();display.connect(bus,clock);
    bus.opt('RENDERING_PARAMS',{scale:1,scaleType:1,rendererType:0,renderOnAnimationFrame:true});display.bind([]);clock.run();
    var nextTick=4,period=1000/75,phase=aligned?2:12,vsyncIndex=0,nextVsync=phase,inputIndex=0;
    // Sweep the complete 40-ms joint cycle of 50-Hz fields and 75-Hz vsync.
    var inputTime=i=>50+80*i+.5*i+.05,nextInput=inputTime(0),end=6500;
    while(now<end){
      now=Math.min(nextTick,nextVsync,nextInput,end);
      if(now>=nextInput-1e-7){active={id:inputIndex,host:now,value:inputIndex%2===0?255:0};events.push(active);matrix=active.value;
        inputIndex++;nextInput=inputIndex<80?inputTime(inputIndex):Infinity;}
      if(now>=nextTick-1e-7){hostTick();nextTick+=4;}
      if(now>=nextVsync-1e-7){
        var batch=[...pending.values()];pending.clear();
        if(continuous){inDriver=true;clock.pulse();while(local.size){var pair=local.entries().next().value;local.delete(pair[0]);pair[1](now);}inDriver=false;}
        batch.forEach(fn=>fn(now));nextVsync=phase+(++vsyncIndex)*period;
      }
    }
    clock.pulse();clock.stop();
    return{mode,hostVsyncPhaseMs:phase,events,frames,maxPending,
      maximumMs:Math.max(...events.map(e=>e.shown-e.host)),missing:events.filter(e=>e.shown===undefined).map(e=>e.id)};
  })()`,context,{timeout:30000})));
}
const modes=['timer','pending','continuous','aligned-timer','aligned-pending','aligned'];
const rows=modes.map(run),reference=rows[0].frames.map(f=>f.t);
for(const r of rows){
  assert.equal(r.events.length,80);assert.equal(r.missing.length,0);assert(r.maxPending<=1);
  assert.deepEqual(r.frames.map(f=>f.t),reference,'Identical native field timestamps under every host presentation policy');
}
const aligned=rows.find(r=>r.mode==='aligned');
assert(aligned.maximumMs<rows.find(r=>r.mode==='aligned-timer').maximumMs-2);
assert(aligned.maximumMs<rows.find(r=>r.mode==='aligned-pending').maximumMs-2);
const report={scope:'Actual clock/display, deterministic 75-Hz monitor and four-T polling CPU; idealized host scheduling, not real Z80 or physical scanout.',
  sourceSha256:createHash('sha256').update(source).digest('hex'),passed:true,
  cases:rows.map(({events,frames,...r})=>({...r,events:events.length,nativeFrames:frames.length})),
  evidence:'A 4-ms timer can run just before a field deadline. Aligned pending-only presentation can still miss the eligible vsync; continuous pulse-and-flush handles that case without moving native fields.'};
console.log(JSON.stringify(report,null,2));if(process.argv[2])fs.writeFileSync(process.argv[2],JSON.stringify(report,null,2)+'\n');
