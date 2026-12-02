// Test-only machine: production adapter/clock/CPU, deterministic host wakes.
import fs from 'node:fs';
import vm from 'node:vm';
import {performance as hostPerformance} from 'node:perf_hooks';
import {createWasmCpu} from '../wasm-cpu.js';
globalThis.window=new EventTarget();globalThis.document=new EventTarget();document.hidden=false;
const {SpectrumPlayer}=await import('../emulator.js');
export async function keyboardMachine({backend='wasm',disk=null}={}) {
  let now=0,wake,inside=false,last;
  const transitions=[],edges=[],slices=[],rows=[],fields=[],pcm=[];
  globalThis.window=new EventTarget();globalThis.document=new EventTarget();document.hidden=false;
  globalThis.performance={now:()=>now,timeOrigin:1700000000000};
  const context=vm.createContext({console,ZXContext:{debugMode:false},performance:{now:()=>now},
    setInterval:fn=>{wake=fn;return 1;},clearInterval(){}});
  vm.runInContext(fs.readFileSync('web/vendor/zx-dream.js','utf8'),context);
  let cpu;
  if(backend==='wasm') {
    cpu=await createWasmCpu(async name=>{
      const bytes=new Uint8Array(fs.readFileSync('web/vendor/roms/'+name));
      if(!disk)bytes.set([0xc3,0,0x80]);return bytes;
    },{audio:Boolean(disk),binary:fs.readFileSync('web/vendor/spectrum-z80.wasm')});
  } else {
    vm.runInContext('var cpu=new ZX_Z80();',context);cpu=context.cpu;
    if(backend==='js-step')cpu.run_until=undefined;
  }
  context.cpu=cpu;context.image=disk;
  vm.runInContext(`
    var h={cpu,bus:new ZX_Bus(),clock:new ZX_Clock(),keyboard:new ZX_Keyboard()};
    if(!cpu.screen){var memory=new Uint8Array(65536);memory.set([0xc3,0,0x80]);h.bus.on_mem_read(a=>memory[a]);h.bus.on_instruction_read(a=>memory[a]);h.bus.on_mem_write((a,v)=>memory[a]=v);}
    cpu.connect(h.bus);h.clock.connect(h.bus,cpu);h.keyboard.connect(h.bus);
    new ZX_PortFE().connect(h.bus);new ZX_Port7FFD().connect(h.bus);
    if(image){h.disk=new ZX_BetaDisk();h.drives=Array.from({length:4},()=>new ZX_Floppy());h.disk.connect(h.bus,h.clock,h.drives);h.drives[0].insertTRD(image);}
    h.bus.opt('TSTATES_PER_INTRQ',70908);h.bus.opt('INTRQ_PERIOD',20);h.bus.opt('EXTENDED_MEMORY',0);
    h.bus.reset(image?2:0);
  `,context);
  const h=context.h,read=h.bus.io_read;
  if(!disk)h.drives=[{insertTRD(){}}];
  if(!disk) {
    // DI; LD BC,DFFEh; IN A,(C); LD (4000h),A; JP 8004h.
    [0xf3,0x01,0xfe,0xdf,0xed,0x78,0x32,0,0x40,0xc3,4,0x80].forEach((v,i)=>h.bus.mem_write(0x8000+i,v));
  }
  const surface=new EventTarget();surface.focus=()=>{};
  const player=new SpectrumPlayer(surface,backend,'wasm');player.hw=h;
  player.frames={stop:()=>h.clock.stop(),start:()=>h.clock.run()};
  const hardwareSwitch=h.keyboard.switchKeys;
  h.keyboard.switchKeys=function(keys,pressed){edges.push({t:h.clock.get_tstates(),keys,pressed});return hardwareSwitch.call(this,keys,pressed);};
  h.bus.io_read=function(port){const value=read.call(this,port);
    if(inside&&port===0xdffe){
      rows.push({t:h.clock.get_tstates(),value:value&31});
      if((value&31)!==last){last=value&31;transitions.push({t:h.clock.get_tstates(),machineMs:h.clock.get_ms(),value:last});}
    }return value;
  };
  h.bus.on_var_write((name,value)=>{if(value)fields.push(h.clock.get_tstates());},'intrq');
  cpu.audio?.get_onDataReady().subscribe(packet=>pcm.push(packet));
  function pump(time){now=time;inside=true;const start=hostPerformance.now(),before=h.clock.get_tstates();
    try{wake();}finally{inside=false;}
    slices.push({host:now,tBefore:before,tAfter:h.clock.get_tstates(),hostMs:hostPerformance.now()-start});
  }
  function advance(ms,quantum=4){const end=now+ms;while(now<end)pump(Math.min(end,now+quantum));}
  function key(time,code,pressed=true,timestamp=time){now=time;const event=new Event(pressed?'keydown':'keyup',{cancelable:true});
    Object.defineProperties(event,{code:{value:code},timeStamp:{value:timestamp}});surface.dispatchEvent(event);return event.defaultPrevented;}
  function until(test,ms,label){const end=now+ms;while(!test()&&now<end)advance(20);if(!test())throw Error(label+' at '+now+' ms');}
  function press(code,ms=160){key(now,code);advance(ms);key(now,code,false);advance(240);}
  h.clock.run();
  return {h,cpu,player,surface,context,transitions,edges,rows,fields,pcm,slices,pump,advance,key,press,until,
    row:port=>read.call(h.bus,port)&31,get now(){return now;},setNow(time){now=time;}};
}
