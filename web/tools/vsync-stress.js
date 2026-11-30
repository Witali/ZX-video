import { SpectrumPlayer } from './emulator.js';
const now=()=>performance.now(),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const output=document.querySelector('#result');
function summary(values){const a=values.filter(Number.isFinite).sort((a,b)=>a-b);return {n:a.length,median:a[Math.floor(a.length/2)]??null,p95:a[Math.ceil(a.length*.95)-1]??null,max:a.at(-1)??null};}
async function trial(mode,renderer,load,stall,suiteId,renderMs=0){
  const renderCost=renderMs;
  const proto=(renderer==='canvas'?PutImageDataRenderer:WebGLRenderer).prototype;
  const draw=proto.drawData,show=proto.displayLayer,loader=window.loadServerFile;
  const captures=[],submissions=[],slices=[],phases=[];let player,record=false,current,epoch,origin,occupancy=load;
  try{
    proto.drawData=function(layer,data,...args){const begin=now();if(record){current={host:begin,t:player.hw.clock.get_tstates(),value:data[0]};captures.push(current);}
      const result=draw.call(this,layer,data,...args);while(now()-begin<renderMs){}return result;};
    proto.displayLayer=function(...args){const result=show.apply(this,args);if(record&&current)submissions.push({...current,submitted:now()});return result;};
    player=new SpectrumPlayer(document.querySelector('#display'),'wasm','wasm');player.setRenderer(renderer);
    window.loadServerFile=async name=>{const rom=await loader(name);rom.set([0xc3,0,0x80]);rom.set([0xfb,0xed,0x4d],0x38);return rom;};
    await player.initialize();window.loadServerFile=loader;await player.enableAudio();player.setMuted(true);
    const h=player.hw;
    // Each native interrupt wakes HALT; increment the screen byte once. The
    // completed-bank snapshot must stay frozen while later guest writes run.
    [0xf3,0x31,0,0xf0,0x3e,0x47,0x32,0,0x58,0xfb,0x76,0x21,0,0x40,0x34,0xc3,0x0a,0x80]
      .forEach((v,i)=>h.bus.mem_write(0x8000+i,v));h.bus.reset(0);
    const run=h.cpu.run_until;
    h.cpu.run_until=function(budget,...args){const start=now(),result=run.call(this,budget,...args);
      const target=start+Math.max(0,budget)/3545.4*occupancy;
      while(now()<target){} // Controlled host work, with no change to native T-states.
      if(record)slices.push({host:start,end:now(),duration:now()-start,budgetT:budget});return result;};
    const packetSizes=new Set();h.psg.get_onDataReady().subscribe(p=>{if(record)packetSizes.add(p.left.length);});
    const stats=()=>new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('Stats timeout')),3000);
      const fn=({data})=>{if(data.stats){clearTimeout(timeout);player.output.port.removeEventListener('message',fn);resolve(data.stats);}};
      player.output.port.addEventListener('message',fn);player.output.port.start();player.output.port.postMessage({stats:true});});
    await sleep(240);const originalRun=h.clock.run;
    h.clock.run=function(){epoch=now();origin=h.clock.get_tstates();return originalRun.apply(this,arguments);};
    if(mode==='baseline'){player.frames.stop();h.display.set_external_presentation(false);h.clock.run();}else player.frames.start();
    while(!h.clock.get_running())await sleep(1);
    await sleep(250);const audioBefore=await stats();record=true;
    const checkpoint=label=>{const row={label,host:now(),t:h.clock.get_tstates()};row.debtMs=row.host-epoch-(row.t-origin)/3545.4;phases.push(row);};
    checkpoint('load-start');await sleep(1500);checkpoint('load-end');
    if(stall){const begin=now();while(now()-begin<stall){}checkpoint('stall-end');}
    occupancy=0;renderMs=0;checkpoint('recovery-start');await sleep(1000);checkpoint('recovery-end');
    const audioAfter=await stats();record=false;player.frames.stop();
    const ids=new Set(submissions.map(s=>s.t)),eligible=captures.filter(c=>c.host<submissions.at(-1)?.submitted);
    const missing=eligible.filter(c=>!ids.has(c.t));
    const duplicate=submissions.length-new Set(submissions.map(s=>s.t)).size;
    if(!captures.length)throw Error('No native captures recorded');
    const report={name:suiteId+'-'+mode+'-'+renderer+'-load'+Math.round(load*100)+'-stall'+stall+'-render'+renderCost,suiteId,mode,renderer,load,stall,renderCost,
      epoch,origin,phases,packetSizes:[...packetSizes],captureCount:captures.length,eligibleCaptures:eligible.length,submittedCount:submissions.length,
      missingCount:missing.length,duplicateCount:duplicate,phaseErrorT:Math.max(0,...captures.slice(1).map((c,i)=>Math.abs(c.t-captures[i].t-70908))),
      delay:summary(submissions.map(s=>s.submitted-epoch-(s.t-origin)/3545.4)),gap:summary(submissions.slice(1).map((s,i)=>s.submitted-submissions[i].submitted)),
      slice:summary(slices.map(s=>s.duration)),audio:{rendered:audioAfter.rendered-audioBefore.rendered,missing:audioAfter.missing-audioBefore.missing,dropped:audioAfter.dropped-audioBefore.dropped},
      hidden:document.hidden,captures,submissions,slices};
    const response=await fetch('/report',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(report)});
    if(!response.ok)throw Error('Save failed');return report;
  }finally{record=false;player?.frames?.stop();clearInterval(player?.activityTimer);await player?.audio?.close();
    proto.drawData=draw;proto.displayLayer=show;window.loadServerFile=loader;
    const old=document.querySelector('#display'),fresh=document.createElement('div');fresh.id='display';fresh.tabIndex=0;old.replaceWith(fresh);}
}
document.querySelector('#run').onclick=async()=>{const button=document.querySelector('#run');button.disabled=true;
  try{const suiteId='stress-'+crypto.randomUUID().replaceAll('-',''),trials=[];
    for(const renderer of ['webgl','canvas'])for(const [load,stall,renderCost=0] of [[.5,0],[.9,0],[1.25,0],[0,100],[0,0,8],[0,0,20]])
      for(const mode of ['baseline','production']){output.textContent=renderer+' '+mode+' occupancy='+load+' stall='+stall+' render='+renderCost;
        trials.push(await trial(mode,renderer,load,stall,suiteId,renderCost));}
    output.textContent=JSON.stringify({suiteId,trials:trials.map(({captures,submissions,slices,...r})=>r)},null,2);
  }catch(e){output.textContent='FAILED: '+e.stack;}finally{button.disabled=false;}};
