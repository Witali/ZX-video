import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {keyboardMachine} from './keyboard-test-machine.mjs';
const results=[];
for(const backend of ['js-step','js','wasm']) {
  const run=async(name,test)=>{const f=await keyboardMachine({backend});f.pump(4);await test(f);results.push({backend,name,passed:true});};
  await run('short press and neutral interval survive a single host wake',f=>{
    f.key(8,'KeyO',true,5);f.key(8,'KeyO',false,6);f.key(8,'KeyP',true,7);f.pump(8);
    assert.deepEqual(f.transitions.map(r=>r.value),[31,29,31,30]);
    for(const [row,target]of f.transitions.slice(1).map((r,i)=>[r,[5,6,7][i]]))assert(Math.abs(row.machineMs-target)<.02);
    assert.equal(f.player.pendingInputs.size,0);
  });
  await run('late-delivered timestamps replay during retained host debt',f=>{
    f.key(104,'KeyO',true,5);f.key(104,'KeyO',false,6);f.pump(104);
    assert.deepEqual(f.transitions.map(r=>r.value),[31,29,31]);
    const duration=f.transitions[2].machineMs-f.transitions[1].machineMs;assert(Math.abs(duration-1)<.02);
  });
  await run('one-ms hold stays one ms across fifty-ms catch-up quanta',f=>{
    f.key(104,'KeyP');f.pump(104);assert.deepEqual(f.transitions.map(r=>r.value),[31]);
    f.key(105,'KeyP',false);f.pump(108);f.pump(112);
    assert.deepEqual(f.transitions.map(r=>r.value),[31,30,31]);
    const duration=f.transitions[2].machineMs-f.transitions[1].machineMs;assert(Math.abs(duration-1)<.02);
  });
  await run('simultaneous O P and Q remain independent',f=>{
    f.key(8,'KeyO',true,5);f.key(8,'KeyP',true,5);f.key(8,'KeyQ',true,5);f.key(8,'KeyO',true,5);f.pump(8);
    assert.deepEqual(f.transitions.map(r=>r.value),[31,28]);assert.equal(f.row(0xfbfe),30);
    f.key(12,'KeyO',false,9);f.pump(12);assert.equal(f.row(0xdffe),30);assert.equal(f.row(0xfbfe),30);
    f.key(16,'KeyP',false,13);f.pump(16);assert.equal(f.row(0xdffe),31);assert.equal(f.row(0xfbfe),30);
    f.key(20,'KeyQ',false,17);f.pump(20);assert.equal(f.row(0xfbfe),31);
  });
  await run('shared Caps Shift survives overlapping arrow releases',f=>{
    for(const code of ['ShiftLeft','ArrowLeft','ArrowUp'])f.key(8,code,true,5);f.pump(8);
    assert.equal(f.row(0xfefe),30);assert.equal(f.row(0xf7fe),15);assert.equal(f.row(0xeffe),23);
    f.key(12,'ArrowLeft',false,9);f.key(12,'ShiftLeft',false,10);f.pump(12);
    assert.equal(f.row(0xfefe),30);assert.equal(f.row(0xf7fe),31);assert.equal(f.row(0xeffe),23);
    f.key(16,'ArrowUp',false,13);f.pump(16);assert.equal(f.row(0xfefe),31);
  });
  await run('epoch stamps normalize to the monotonic origin',f=>{
    f.key(8,'KeyO',true,performance.timeOrigin+5);f.key(8,'KeyO',false,performance.timeOrigin+6);f.pump(8);
    assert.deepEqual(f.transitions.map(r=>r.value),[31,29,31]);
    assert(Math.abs(f.transitions[1].machineMs-5)<.02);
  });
  await run('non-monotonic invalid stamps cannot leave a stuck key',f=>{
    f.key(8,'KeyO',true,6);f.key(8,'KeyO',false,5);f.pump(8);
    assert.equal(f.row(0xdffe),31);assert.equal(f.player.appliedHeld.size,0);
    f.key(9,'KeyP',true,NaN);f.pump(12);assert.equal(f.row(0xdffe),30);
    f.key(13,'KeyP',false,-1);f.pump(16);assert.equal(f.row(0xdffe),31);
  });
  await run('already executed history is not rewound or stretched',f=>{
    f.pump(20);f.key(24,'KeyO',true,5);f.key(24,'KeyO',false,6);
    assert([...f.player.pendingInputs].every(task=>task.lateTstates>0));f.pump(24);
    assert.deepEqual(f.transitions.map(r=>r.value),[31]);assert.equal(f.player.pendingInputs.size,0);
  });
  await run('blur cancels pending edges and releases applied keys',f=>{
    f.key(5,'KeyO');f.surface.dispatchEvent(new Event('blur'));f.pump(8);assert.equal(f.row(0xdffe),31);
    f.key(9,'KeyP');f.pump(12);assert.equal(f.row(0xdffe),30);
    window.dispatchEvent(new Event('blur'));assert.equal(f.row(0xdffe),31);f.pump(16);assert.equal(f.row(0xdffe),31);
  });
  await run('pause resume drops stale edges and uses a fresh host epoch',f=>{
    f.key(5,'KeyO');f.player.pause(true);f.setNow(1000);f.player.pause(false);
    f.key(1004,'KeyP',true,1001);f.key(1004,'KeyP',false,1002);f.pump(1004);
    assert.deepEqual(f.transitions.map(r=>r.value),[31,30,31]);assert.equal(f.player.pendingInputs.size,0);
    assert(Math.abs(f.transitions[2].machineMs-f.transitions[1].machineMs-1)<.02);
  });
  await run('large queued bursts exceed neither timer capacity nor held counts',f=>{
    for(let i=0;i<5000;i++)f.key(8,'KeyO',i%2===0,5+i/10000);f.pump(8);
    assert.equal(f.edges.length,5000);assert.equal(f.player.pendingInputs.size,0);
    assert.equal(f.player.keyCounts.size,0);assert.equal(f.row(0xdffe),31);
  });
  await run('input inserted inside a CPU slice shortens its next deadline',f=>{
    f.h.clock.setTimeout(()=>f.player.holdKeys('scheduled',f.player.keys.get('KeyO'),true,5),.5);
    f.h.clock.setTimeout(()=>f.player.holdKeys('scheduled',null,false,6),1.5);
    f.pump(8);assert.deepEqual(f.transitions.map(r=>r.value),[31,29,31]);
  });
  await run('frequency rebasing does not strand queued keys',f=>{
    f.key(5,'KeyO');f.setNow(6);f.h.bus.opt('TSTATES_PER_INTRQ',72000);f.pump(10);
    assert.equal(f.row(0xdffe),29);f.key(11,'KeyO',false);f.pump(14);assert.equal(f.row(0xdffe),31);
  });
  await run('mount/reset cannot resurrect queued keys',f=>{
    f.key(5,'KeyO');f.player.mount(new Uint8Array(),true);f.pump(9);
    assert.equal(f.row(0xdffe),31);assert.equal(f.player.pendingInputs.size,0);
    assert.equal(f.player.held.size,0);assert.equal(f.player.appliedHeld.size,0);
  });
  await run('touch keys retain their timed hold',async f=>{
    const timer=globalThis.setTimeout;let finish;
    globalThis.setTimeout=fn=>{finish=fn;return 1;};
    try{
      f.setNow(5);const done=f.player.tap('Enter');f.pump(8);assert.equal(f.row(0xbffe),30);
      f.setNow(105);finish();await done;f.pump(108);f.pump(112);assert.equal(f.row(0xbffe),31);
      const edges=f.edges.filter(e=>e.keys[0].index===6);
      assert.equal(edges.length,2);assert(Math.abs((edges[1].t-edges[0].t)/3545.4-100)<.02);
    }finally{globalThis.setTimeout=timer;}
  });
  await run('touch completion after blur cannot revive an old hold',async f=>{
    const timer=globalThis.setTimeout;let finish;
    globalThis.setTimeout=fn=>{finish=fn;return 1;};
    try{
      f.setNow(5);const done=f.player.tap('Enter');f.player.releaseKeys();
      f.setNow(105);finish();await done;f.pump(108);f.pump(112);f.pump(116);
      assert.equal(f.row(0xbffe),31);assert.equal(f.player.pendingInputs.size,0);
    }finally{globalThis.setTimeout=timer;}
  });
}
const report={passed:true,scope:'Real JS and WASM CPU, production adapter/matrix/shared clock; deterministic host timestamps, synthetic polling guest. No physical/browser latency claim.',
 cases:results,sourceHashes:Object.fromEntries(['web/emulator.js','web/vendor/zx-dream.js','web/wasm-cpu.js'].map(file=>[file,createHash('sha256').update(fs.readFileSync(file)).digest('hex')]))};
console.log(JSON.stringify(report,null,2));
if(process.argv[2])fs.writeFileSync(process.argv[2],JSON.stringify(report,null,2)+'\n');
