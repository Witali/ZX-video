// Immutable release smoke through real ROM, TR-DOS, WASM Z80 and keyboard
// matrix ports. Addresses identify this hash's native menu and CLASSIC game.
import {readFile, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createWasmCpu} from '../wasm-cpu.js';

const site=resolve(process.argv[2] || '.tmp/web-site');
const load=path=>readFile(resolve(site,path));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const disk=await load('disks/elektronika.trd');
assert.equal(sha(disk),'f5845fdd2bf0c8f61c454be36dbbd7c633124ebf90d4d58036df11e4e9078167');
let now=0, wake;
const context=vm.createContext({console,ZXContext:{debugMode:false},
  performance:{now:()=>now},setInterval:fn=>{wake=fn;return 1;},clearInterval:()=>{}});
vm.runInContext((await load('vendor/zx-dream.js')).toString(),context);
const cpu=await createWasmCpu(name=>load('vendor/roms/'+name),
  {audio:true,binary:await load('vendor/spectrum-z80.wasm')});
context.cpu=cpu;context.image=disk;
vm.runInContext(`
var h={cpu,bus:new ZX_Bus(),clock:new ZX_Clock(),keyboard:new ZX_Keyboard(),
  disk:new ZX_BetaDisk(),drives:Array.from({length:4},()=>new ZX_Floppy()),display:new ZX_Display()};
h.cpu.connect(h.bus);h.clock.connect(h.bus,h.cpu);
[new ZX_PortFE(),new ZX_Port7FFD(),h.keyboard].forEach(device=>device.connect(h.bus));
h.display.set_screen_source(cpu.screen);h.display.connect(h.bus,h.clock);
h.disk.connect(h.bus,h.clock,h.drives);
h.bus.opt('TSTATES_PER_INTRQ',70908);h.bus.opt('INTRQ_PERIOD',20);h.bus.opt('EXTENDED_MEMORY',0);
var fields=[];h.bus.on_var_write((name,value)=>{if(value)fields.push(h.clock.get_tstates());},'intrq');
h.drives[0].insertTRD(image);h.bus.reset(2);h.clock.run();
`,context);
const h=context.h;
const read=address=>h.bus.mem_read(address);
const word=address=>read(address)|(read(address+1)<<8);
const screen=()=>Uint8Array.from({length:6912},(_,index)=>read(0x4000+index));
function advance(ms){const end=now+ms;while(now<end){now+=4;wake();}}
function until(test,timeout,label){
  const end=now+timeout;
  while(now<end&&!test())advance(20);
  assert(test(),label+` at ${now} ms (PC ${cpu.get_state().pc.toString(16)})`);
}
function press(keys,ms=160){
  h.keyboard.switchKeys(keys,true);advance(ms);
  h.keyboard.switchKeys(keys,false);advance(240);
}
const key=(index,bit)=>[{index,bit}];
const space=key(7,0),enter=key(6,0);
const pcm={packets:0,left:0,right:0};
cpu.audio.get_onDataReady().subscribe(packet=>{
  pcm.packets++;
  for(let index=0;index<packet.sampleCount;index++){
    pcm.left+=packet.left[index]**2;pcm.right+=packet.right[index]**2;
  }
});
until(()=>read(33647)===1&&read(33654)===1&&read(33661)===1,40000,'Cold menu and CLASSIC preview');
advance(1000);
assert.equal(read(33648),0,'Default game');
assert.equal(read(33658),0,'Default Russian menu');
const menuSha256=sha(screen()),menuMs=now;
assert(pcm.left>.01&&pcm.right>.01,'Menu must produce stereo AY');
press(key(6,1)); // L toggles the native menu language.
assert.equal(read(33658),1);
press(key(6,1));
assert.equal(read(33658),0);
press([{index:0,bit:0},{index:4,bit:4}]); // Caps Shift + 6, cursor Down
assert.equal(read(33648),1,'Spectrum cursor Down selects the next game');
press([{index:0,bit:0},{index:4,bit:3}]); // Caps Shift + 7, cursor Up
assert.equal(read(33648),0);
press(enter);
until(()=>read(63735)===2&&word(63737)===63594,40000,'CLASSIC game calibration and ISR');
advance(1000);
const gameMs=now,activeFrames=word(63730);
press(space);
until(()=>word(63737)===63481,2000,'SPACE opens pause');
const pausedScreen=sha(screen()),frozenFrames=word(63730);
advance(600);
assert.equal(word(63730),frozenFrames,'Pause must freeze the game clock');
assert.notEqual(pausedScreen,menuSha256,'Pause overlay differs from menu');
press(space);
until(()=>word(63737)===63594,2000,'SPACE resumes');
advance(500);
assert(word(63730)>frozenFrames,'Game frames must advance after resume');
const resumedScreen=sha(screen());
assert.notEqual(resumedScreen,pausedScreen,'Pause overlay is removed');
press(enter);
advance(1000);
assert.equal(read(63735),2,'Enter reset retains detected 128K profile');
assert.equal(word(63737),63594,'Enter reset restores game ISR');
press(key(4,0)); // 0 returns through BASIC and the real TR-DOS loader.
until(()=>read(33647)===1&&read(33654)===1&&cpu.get_state().pc>=32781&&cpu.get_state().pc<33237,40000,'Return to menu');
advance(1000);
assert.equal(read(33648),0);
assert.equal(sha(screen()),menuSha256,'Return restores the native menu and preview');
const report={diskSha256:sha(disk),emulatedMs:now,menuMs,gameMs,menuSha256,
  pausedScreen,resumedScreen,activeFrames,pcm,
  matrixChecks:['language L','cursor Down/Up','Enter launch','Space pause','Space resume','Enter reset','0 menu return'],
  nativeFields:context.fields.length,scope:'Real WASM Z80, ROM, Beta Disk, AY and physical matrix port values for the default CLASSIC Nu Pogodi variant.'};
console.log(JSON.stringify(report,null,2));
if(process.argv[3])await writeFile(process.argv[3],JSON.stringify(report,null,2)+'\n');
