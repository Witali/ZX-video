import { SpectrumPlayer } from './emulator.js';
const sleep=ms=>new Promise(r=>setTimeout(r,ms)),surface=document.querySelector('#display'),output=document.querySelector('#result');
let player,report,origin,epoch;const rows=[];
document.addEventListener('visibilitychange',()=>{if(player?.hw)rows.push({hidden:document.hidden,host:performance.now(),t:player.hw.clock.get_tstates()});});
function assert(value,message){if(!value)throw Error(message);}
async function running(){for(let i=0;i<200&&!player.hw.clock.get_running();i++)await sleep(1);assert(player.hw.clock.get_running(),'Startup timeout');}
document.querySelector('#run').onclick=async()=>{
  document.querySelector('#run').disabled=true;
  try{
    player=new SpectrumPlayer(surface,'wasm','wasm');await player.initialize();await player.enableAudio();player.setMuted(true);await sleep(240);
    player.pause(false);await running();await sleep(120);player.pause(true);
    const stopped=player.hw.clock.get_tstates();await sleep(120);assert(player.hw.clock.get_tstates()===stopped,'Paused clock advanced');
    player.pause(false);player.pause(true);await sleep(180);assert(!player.hw.clock.get_running()&&player.hw.clock.get_tstates()===stopped,'Cancelled startup resumed');
    const h=player.hw,before=JSON.stringify(h.cpu.get_state());player.setRenderer('canvas');player.setRenderer('webgl');
    assert(JSON.stringify(h.cpu.get_state())===before&&h.clock.get_tstates()===stopped,'Paused renderer change advanced machine');
    player.pause(false);await running();await sleep(100);
    const key=type=>surface.dispatchEvent(new KeyboardEvent(type,{code:'ArrowLeft',bubbles:true,cancelable:true}));
    key('keydown');key('keydown');assert((h.bus.io_read(0xf7fe)&16)===0&&(h.bus.io_read(0xfefe)&1)===0,'Cursor chord missing');
    window.dispatchEvent(new Event('blur'));assert((h.bus.io_read(0xf7fe)&16)!==0&&(h.bus.io_read(0xfefe)&1)!==0,'Blur left a stuck key');
    origin=h.clock.get_tstates();epoch=performance.now();report={name:'lifecycle-'+crypto.randomUUID().replaceAll('-',''),pauseStable:true,cancelledStartStable:true,
      pausedRendererSwitchStable:true,keyRepeatAndBlurRelease:true};
    document.querySelector('#finish').disabled=false;output.textContent='Lifecycle checks passed. Visibility observation armed.';
  }catch(e){output.textContent='FAILED: '+e.stack;player?.frames.stop();}
};
document.querySelector('#finish').onclick=async()=>{
  document.querySelector('#finish').disabled=true;
  try{const h=player.hw;report.visibilityChanges=rows.map(({hidden,host,t})=>({hidden,elapsedMs:host-epoch,emulatedMs:(t-origin)/3545.4}));
    report.activeMs=performance.now()-epoch;report.emulatedMs=(h.clock.get_tstates()-origin)/3545.4;
    report.returnDebtMs=report.activeMs-report.emulatedMs;report.running=h.clock.get_running();
    report.hiddenObserved=rows.some(r=>r.hidden);report.returnObserved=rows.some(r=>!r.hidden);
    report.passed=report.running&&report.hiddenObserved&&report.returnObserved&&Math.abs(report.returnDebtMs)<30;
    player.pause(true);clearInterval(player.activityTimer);await player.audio.close();
    await fetch('/report',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(report)});output.textContent=JSON.stringify(report,null,2);
  }catch(e){output.textContent='FAILED: '+e.stack;}
};
