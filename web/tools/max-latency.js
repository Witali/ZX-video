import {SpectrumPlayer} from './emulator.js';
const output=document.querySelector('#result'),sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const now=()=>performance.now();
// DI; SP=F000h. A/B/flags clobbered, 9000h holds the previous O bit (0/2).
// SUB 2 / SBC A,A maps pressed=0 to FFh and release=2 to 00h at 4000h.
// The following OUT FD supplies a store-completion upper bound within 11 T.
// Neither the guest nor the host changes INT phase or waits for a guest IRQ.
const kernel=[0xf3,0x31,0x00,0xf0,0x3e,0xdf,0xdb,0xfe,0xe6,0x02,0x47,
  0x3a,0x00,0x90,0xb8,0xca,0x04,0x80,0x78,0x32,0x00,0x90,
  0x78,0xd6,0x02,0x9f,0x32,0x00,0x40,0xd3,0xfd,0xc3,0x04,0x80];
function summarize(a){a=a.filter(Number.isFinite).sort((x,y)=>x-y);const m=Math.floor(a.length/2);
  return {n:a.length,median:a.length?(a.length%2?a[m]:(a[m-1]+a[m])/2):null,
    p95:a[Math.ceil(a.length*.95)-1]??null,p99:a[Math.ceil(a.length*.99)-1]??null,max:a.at(-1)??null};}
async function calibrate(raf){
  const rows=[];for(let i=0;i<16;i++)await new Promise(resolve=>raf.call(window,t=>{rows.push({t,host:now()});resolve();}));
  return {rows,period:(rows.at(-1).t-rows[0].t)/(rows.length-1),callbackLag:summarize(rows.map(r=>r.host-r.t))};
}
async function trial(mode,round,count,suiteId){
  const proto=WebGLRenderer.prototype,draw=proto.drawData,show=proto.displayLayer;
  const raf=window.requestAnimationFrame,cancel=window.cancelAnimationFrame,load=window.loadServerFile;
  const events=[],captures=[],submissions=[],vsync=[],slices=[],pending=new Map(),local=new Map();
  let player,active=null,record=false,lastCapture,recordStartHost,recordStartT,runHost,runT;
  let maxPending=0,driverId=null,driverAlive=false,inDriver=false,serial=-1;
  const continuous=mode==='continuous'||mode==='aligned';
  const hidden=[];const visibility=()=>{if(record)hidden.push({host:now(),hidden:document.hidden});};
  document.addEventListener('visibilitychange',visibility);
  try{
    window.requestAnimationFrame=callback=>{
      let id;
      const invoke=time=>{pending.delete(id);if((mode==='pending'||mode==='aligned-pending')&&player?.hw.clock.get_running())player.hw.clock.pulse();callback(time);};
      if(continuous&&inDriver){id=serial--;local.set(id,invoke);}else id=raf.call(window,invoke);
      pending.set(id,true);maxPending=Math.max(maxPending,pending.size);return id;
    };
    window.cancelAnimationFrame=id=>{pending.delete(id);if(id<0)local.delete(id);else cancel.call(window,id);};
    proto.drawData=function(layer,data,...args){
      if(record){lastCapture={host:now(),t:player.hw.clock.get_tstates(),value:data[0]};captures.push(lastCapture);
        if(active&&active.storeHost!==undefined&&data[0]===active.value&&active.captureHost===undefined)
          Object.assign(active,{captureHost:lastCapture.host,captureT:lastCapture.t});}
      return draw.call(this,layer,data,...args);
    };
    proto.displayLayer=function(...args){const begin=now(),ret=show.apply(this,args);
      if(record){const row={host:begin,end:now(),captureHost:lastCapture?.host,captureT:lastCapture?.t};submissions.push(row);
        if(active?.captureHost!==undefined&&active.submitted===undefined)Object.assign(active,{submitted:row.end,submitBegin:row.host});}
      return ret;
    };
    const surface=document.querySelector('#display');player=new SpectrumPlayer(surface,'wasm','wasm');
    window.loadServerFile=async name=>{const rom=await load(name);rom.set([0xc3,0x00,0x80]);return rom;};
    await player.initialize();window.loadServerFile=load;await player.enableAudio();player.gain.gain.value=0;
    const h=player.hw;kernel.forEach((v,i)=>h.bus.mem_write(0x8000+i,v));
    h.bus.mem_write(0x9000,2);h.bus.mem_write(0x4000,0);h.bus.mem_write(0x5800,7);h.bus.reset(0);
    const read=h.bus.io_read,write=h.bus.io_write,run=h.cpu.run_until;
    h.bus.io_read=function(port){const value=read.call(this,port);
      if(record&&active&&active.inHost===undefined&&port===0xdffe&&(value&2)===(active.value?0:2))
        Object.assign(active,{inHost:now(),inT:h.clock.get_tstates()});return value;};
    h.bus.io_write=function(port,value){
      if(record&&active&&active.storeHost===undefined&&(port&255)===253)
        Object.assign(active,{storeHost:now(),storeT:h.clock.get_tstates()});return write.call(this,port,value);};
    h.cpu.run_until=function(...args){const start=now(),result=run.apply(this,args);
      if(record)slices.push({host:start,duration:now()-start,budgetT:args[0]});return result;};
    const packetSizes=new Set();let packetCount=0;
    h.psg.get_onDataReady().subscribe(p=>{if(record){packetSizes.add(p.left.length);packetCount++;}});
    const stats=()=>new Promise((resolve,reject)=>{
      const listener=({data})=>{if(data.stats){clearTimeout(timer);player.output.port.removeEventListener('message',listener);resolve(data.stats);}};
      const timer=setTimeout(()=>{player.output.port.removeEventListener('message',listener);reject(Error('Worklet timeout'));},3000);
      player.output.port.addEventListener('message',listener);player.output.port.start();player.output.port.postMessage({stats:true});
    });
    const calibration=await calibrate(raf);
    const driver=time=>{
      if(!driverAlive)return;
      // Register the next driver before any display callback it might create.
      driverId=raf.call(window,driver);if(record)vsync.push({t:time,host:now()});
      if(continuous&&h.clock.get_running()){
        inDriver=true;
        try{h.clock.pulse();while(local.size){const [id,callback]=local.entries().next().value;local.delete(id);callback(time);}}
        finally{inDriver=false;}
      }
    };
    driverAlive=true;driverId=raf.call(window,driver);
    let plannedStart=null;
    if(mode.startsWith('aligned')){
      const last=calibration.rows.at(-1);plannedStart=last.t+calibration.period+calibration.callbackLag.median-2;
      // Align only the host start epoch, two ms before the predicted vsync.
      // INT-to-machine-raster phase and all later machine deadlines are fixed.
      await sleep(Math.max(0,plannedStart-now()));
    }
    runHost=now();runT=h.clock.get_tstates();h.clock.run();await sleep(500);
    const audioBefore=await stats();record=true;recordStartHost=now();recordStartT=h.clock.get_tstates();
    const jointCoverage=Array(40).fill(0);
    for(let i=0;i<count;i++){
      // Sample the joint 40-ms cycle of 50-Hz fields / observed 75-Hz vsync.
      // Reset timer nesting through rAF, then target each millisecond bin.
      // Actual dispatch times, not requested offsets, determine coverage.
      const missingBins=jointCoverage.map((n,bin)=>n===0?bin:null).filter(bin=>bin!==null);
      const targetPhase=(i<80?(i+round*13)%40:missingBins.length?missingBins[(i-80)%missingBins.length]:(i+round*13)%40)+.75;
      await sleep(41);
      await new Promise(resolve=>raf.call(window,()=>{
        const phase=((now()-runHost)%40+40)%40;setTimeout(resolve,(targetPhase-phase+40)%40);
      }));
      const host=now();active={id:i,host,t:h.clock.get_tstates(),value:i%2===0?255:0,
        hostFieldPhaseMs:((host-runHost)%20+20)%20,targetJointPhaseMs:targetPhase};events.push(active);
      jointCoverage[Math.floor(((host-runHost)%40+40)%40)]++;
      surface.dispatchEvent(new KeyboardEvent(i%2===0?'keydown':'keyup',{code:'KeyO',bubbles:true,cancelable:true}));
      if(i%24===0)output.textContent='Round '+round+' '+mode+': '+i+'/'+count;
    }
    await sleep(90);const audioAfter=await stats();record=false;active=null;h.clock.stop();
    const metrics={};
    for(const [label,end,begin]of[['domToIN','inHost','host'],['domToStore','storeHost','host'],
      ['storeToCapture','captureHost','storeHost'],['captureToSubmit','submitted','captureHost'],['domToSubmit','submitted','host']])
      metrics[label]=summarize(events.map(e=>e[end]-e[begin]));
    metrics.sliceDuration=summarize(slices.map(s=>s.duration));
    metrics.rafInterval=summarize(vsync.slice(1).map((r,i)=>r.t-vsync[i].t));
    metrics.rafCallbackLag=summarize(vsync.map(r=>r.host-r.t));
    metrics.captureHostLateness=summarize(captures.map(c=>c.host-runHost-(c.t-runT)/3545.4));
    const phaseError=Math.max(...captures.map((c,i)=>Math.abs(c.t-captures[0].t-i*70908)));
    const missing=events.filter(e=>e.submitted===undefined).map(e=>e.id);
    const bins=Array.from({length:20},(_,bin)=>events.filter(e=>Math.floor(e.hostFieldPhaseMs)===bin).length);
    const audio={rendered:audioAfter.rendered-audioBefore.rendered,missing:audioAfter.missing-audioBefore.missing,
      dropped:audioAfter.dropped-audioBefore.dropped,bufferMs:audioAfter.bufferMs};
    const report={name:suiteId+'-round'+round+'-'+mode,suiteId,stimulus:'joint-offset-v3',mode,round,count,calibration,plannedStart,runHost,runT,recordStartHost,recordStartT,
      environment:{sampleRate:player.audio.sampleRate,hidden:document.hidden,dpr:devicePixelRatio},
      elapsedMs:now()-recordStartHost,emulatedMs:(h.clock.get_tstates()-recordStartT)/3545.4,metrics,
      maxPending,phaseErrorT:phaseError,missing,hostFieldPhaseBins:bins,hostJointPhaseBins:jointCoverage,visibilityChanges:hidden,audio,packetCount,packetSizes:[...packetSizes],
      passed:missing.length===0&&maxPending<=1&&phaseError<=1&&!document.hidden&&!hidden.some(r=>r.hidden)&&packetSizes.size===1&&packetSizes.has(512),
      events,captures,submissions,vsync,slices};
    const response=await fetch('/report',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(report)});
    if(!response.ok)throw Error('Report save failed');return report;
  }finally{
    record=false;driverAlive=false;if(driverId!==null)cancel.call(window,driverId);
    for(const id of pending.keys())if(id>=0)cancel.call(window,id);pending.clear();local.clear();
    player?.hw?.clock.stop();player?.releaseKeys();if(player?.activityTimer)clearInterval(player.activityTimer);await player?.audio?.close();
    proto.drawData=draw;proto.displayLayer=show;window.requestAnimationFrame=raf;window.cancelAnimationFrame=cancel;window.loadServerFile=load;
    document.removeEventListener('visibilitychange',visibility);
    const old=document.querySelector('#display'),fresh=document.createElement('div');fresh.id='display';fresh.tabIndex=0;old.replaceWith(fresh);
  }
}
document.querySelector('#run').onclick=async()=>{
  const button=document.querySelector('#run');button.disabled=true;
  try{
    const query=new URL(location.href).searchParams;
    const suiteId='suite-'+crypto.randomUUID().replaceAll('-','');
    const modes=query.has('complete')?['timer','pending','continuous','aligned','aligned-timer','aligned-pending']
      :query.has('controls')?['aligned-timer','aligned-pending']:['timer','pending','continuous','aligned'],trials=[];
    const rounds=Number(new URL(location.href).searchParams.get('rounds'))||3;
    const count=Number(new URL(location.href).searchParams.get('count'))||96;
    const startRound=Number(query.get('start'))||0;
    for(let round=startRound;round<startRound+rounds;round++){
      const order=round%2?[...modes].reverse():[...modes.slice(round%modes.length),...modes.slice(0,round%modes.length)];
      for(const mode of order)trials.push(await trial(mode,round,count,suiteId));
    }
    const aggregate={};for(const mode of modes){
      const rows=trials.filter(r=>r.mode===mode),events=rows.flatMap(r=>r.events);
      aggregate[mode]={domToSubmit:summarize(events.map(e=>e.submitted-e.host)),
        over30ms:events.filter(e=>e.submitted-e.host>30).length,over33ms:events.filter(e=>e.submitted-e.host>33).length,
        worst:events.map(e=>({...e,totalMs:e.submitted-e.host})).sort((a,b)=>b.totalMs-a.totalMs).slice(0,5)};
    }
    output.textContent=JSON.stringify({suiteId,passed:trials.every(r=>r.passed),aggregate,
      trials:trials.map(r=>({name:r.name,passed:r.passed,max:r.metrics.domToSubmit.max,phaseErrorT:r.phaseErrorT,maxPending:r.maxPending,audio:r.audio}))},null,2);
  }catch(error){output.textContent='FAILED: '+error.stack;}
  finally{button.disabled=false;}
};
