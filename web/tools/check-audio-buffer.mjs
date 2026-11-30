// Exercise the real Worklet FIFO, including partial packets and live resize.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { DEFAULT_AUDIO_BUFFER_MS, isAudioBufferMs } from '../audio-buffer.js';

const source=fs.readFileSync('web/audio-worklet.js','utf8').replace(/^import .*;\r?\n/gm,'');
function fixture(rate,bufferMs){
  let Processor;const messages=[];
  const context=vm.createContext({sampleRate:rate,DEFAULT_AUDIO_BUFFER_MS,isAudioBufferMs,
    AudioWorkletProcessor:class{constructor(){this.port={postMessage:data=>messages.push(data)};}},
    registerProcessor(name,type){Processor=type;}});
  vm.runInContext(source,context);
  const p=new Processor({processorOptions:{bufferMs}});
  const send=data=>p.port.onmessage({data});
  const packet=(start,size)=>send({left:Float32Array.from({length:size},(_,i)=>start+i),
    right:Float32Array.from({length:size},(_,i)=>-start-i)});
  const render=(size=128)=>{const left=new Float32Array(size),right=new Float32Array(size);p.process([],[[left,right]]);return [left,right];};
  return {p,send,packet,render,messages};
}
const rates=[];
for(const rate of [44100,48000]){
  // Every supported millisecond limit constrains a large incoming packet.
  for(let ms=50;ms<=300;ms++){
    const f=fixture(rate,ms);f.packet(1,rate);
    assert(f.p.queued*1000/rate<=ms);
    const [left,right]=f.render();
    // The newest tail must survive, in order and stereo aligned.
    const retained=f.p.queued+128;
    assert.equal(left[0],rate-retained+1);assert.equal(left[127],rate-retained+128);
    assert.equal(right[0],-left[0]);assert.equal(right[127],-left[127]);
    assert.equal(f.p.rendered+f.p.queued+f.p.dropped,rate);
  }
  const f=fixture(rate,300);f.packet(1,1000);f.render(128);f.packet(1001,500);
  // Growing the limit must not alter queued PCM, phase or counters.
  f.send({bufferMs:300});assert.equal(f.p.dropped,0);
  let [left,right]=f.render(128);assert.equal(left[0],129);assert.equal(right[127],-256);
  // 44,100/48,000 sample rates, multiple packets and a partially read head.
  const total=Math.floor(rate*.2);f.packet(1501,total-1500);
  f.send({bufferMs:50});assert(f.p.queued<=rate*.05);
  const surviving=f.p.queued;
  [left,right]=f.render(128);assert.equal(left[0],total-surviving+1);assert.equal(right[127],-left[127]);
  assert.equal(f.p.rendered+f.p.queued+f.p.dropped,total);
  for(const value of [null,0,49,301,100.5,'100',NaN,Infinity]){
    f.send({bufferMs:value});assert.equal(f.p.bufferMs,50);
  }
  f.send({clear:true});assert.equal(f.p.queued,0);assert.equal(f.p.bufferMs,50);assert.equal(f.p.dropped,0);
  f.packet(10,20);[left,right]=f.render(128);
  assert.equal(left[19],29);assert.equal(right[19],-29);assert.equal(left[20],0);
  assert.equal(f.p.missing,108);assert.equal(f.p.queued,0);
  f.send({stats:true});assert.equal(f.messages.at(-1).stats.bufferMs,50);
  assert.equal(f.messages.at(-1).stats.queued,0);
  assert.equal(fixture(rate,500).p.bufferMs,DEFAULT_AUDIO_BUFFER_MS);
  rates.push(rate);
}

// User preferences: URL priority, local storage, blocked storage, and live input.
const appSource=fs.readFileSync('web/app.js','utf8').replace(/^import .*;\r?\n/gm,'');
async function app(saved,query='',blocked=false){
  const fields=new Map(),writes=new Map();let href='http://localhost/'+query;
  const element=id=>{
    if(!fields.has(id))fields.set(id,{value:({renderer:'webgl',lowpass:'20000',scope:'root',category:'all'})[id]||'',
      checked:true,dataset:{},handlers:{},classList:{toggle(){}},
      addEventListener(type,fn){this.handlers[type]=fn;},setAttribute(){},append(){},replaceChildren(){}});
    return fields.get(id);
  };
  class Player{
    buffers=[];setAudioBufferMs(v){this.buffers.push(v);}setRenderer(){}setLowpassCutoff(){}setPlayInBackground(){}
  }
  const context=vm.createContext({SpectrumPlayer:Player,keepPhysicalPixelScale(){},DEFAULT_AUDIO_BUFFER_MS,isAudioBufferMs,
    LOWPASS_CUTOFFS:[5000,10000,15000,20000],URL,console,
    document:{hidden:false,getElementById:element,querySelectorAll:()=>[],addEventListener(){},createElement:()=>element(Symbol())},
    location:{get href(){return href;}},history:{replaceState(a,b,url){href=String(url);}},
    localStorage:{getItem(key){if(blocked)throw Error('blocked');return key==='zx-video.audio-buffer'?saved:null;},
      setItem(key,value){if(blocked)throw Error('blocked');writes.set(key,value);}},
    fetch:async()=>({ok:true,json:async()=>({images:[]})})});
  const player=await vm.runInContext(`(async()=>{${appSource}\nreturn player;})()`,context);
  return {fields,writes,player,href:()=>href,set(ms,type){const f=element('audio-buffer');f.value=String(ms);f.handlers[type]();}};
}
for(const [saved,query,blocked,expected]of[
  [null,'',false,100],['225','',false,225],['225','?buffer=50',false,50],['225','?buffer=300',true,300],
  ['225','?buffer=999',false,225],['999','?buffer=garbage',false,100],[null,'',true,100]]){
  const f=await app(saved,query,blocked);assert.equal(f.player.buffers.at(-1),expected);
  assert.equal(f.fields.get('audio-buffer-value').textContent,expected+' ms');
}
const f=await app('150','?disk=test.trd&renderer=canvas&lpf=5000');
f.set(50,'input');assert.equal(f.player.buffers.at(-1),50);assert.equal(f.fields.get('audio-buffer-value').textContent,'50 ms');
f.set(50,'change');assert.equal(f.writes.get('zx-video.audio-buffer'),'50');
const url=new URL(f.href());assert.equal(url.searchParams.get('buffer'),'50');assert.equal(url.searchParams.get('disk'),'test.trd');
assert.equal(url.searchParams.get('renderer'),'canvas');assert.equal(url.searchParams.get('lpf'),'5000');
const blocked=await app(null,'',true);blocked.set(300,'change');assert.equal(new URL(blocked.href()).searchParams.get('buffer'),'300');

// Adapter command wiring both before and after creation of the audio node.
globalThis.window=new EventTarget();globalThis.document=new EventTarget();
const {SpectrumPlayer}=await import('../emulator.js');
const player=new SpectrumPlayer(new EventTarget());const commands=[];
player.setAudioBufferMs(50);assert.equal(player.audioBufferMs,50);
player.output={port:{postMessage:command=>commands.push(command)}};
player.setAudioBufferMs(300);assert.deepEqual(commands,[{bufferMs:300}]);
assert.throws(()=>player.setAudioBufferMs(301),RangeError);
const report={passed:true,sampleRates:rates,limitsPerRate:251,
  cases:['latest stereo tail','partial packet resize','grow without loss','invalid controls','clear preserves setting',
    'underflow accounting','URL/storage priority','live preference and URL preservation','adapter commands']};
console.log(JSON.stringify(report,null,2));
if(process.argv[2])fs.writeFileSync(process.argv[2],JSON.stringify(report,null,2)+'\n');
