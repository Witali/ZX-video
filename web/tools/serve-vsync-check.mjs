// Loopback-only diagnostic: explicit static assets and numeric local reports.
import {createServer} from 'node:http';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,extname,sep} from 'node:path';
const root=resolve(fileURLToPath(new URL('../',import.meta.url)));
const evidence=resolve(root,'../.tmp/vsync-presentation');await mkdir(evidence,{recursive:true});
const assets=new Map([['/vsync-lifecycle.html','tools/vsync-lifecycle.html'],['/vsync-lifecycle.js','tools/vsync-lifecycle.js'],['/vsync-stress.html','tools/vsync-stress.html'],['/vsync-stress.js','tools/vsync-stress.js'],['/renderer-check.html','tools/renderer-check.html'],['/','tools/vsync-check.html'],['/vsync-check.js','tools/vsync-check.js'],
  ...['emulator.js','frame-scheduler.js','audio-worklet.js','audio-filter.js','audio-buffer.js','wasm-cpu.js'].map(p=>['/'+p,p])]);
const types={'.html':'text/html','.js':'text/javascript','.wasm':'application/wasm','.json':'application/json'};
createServer(async(req,res)=>{
  try{
    const path=new URL(req.url,'http://localhost').pathname;
    if(req.method==='POST'&&path==='/report'){
      const chunks=[];let size=0;
      for await(const chunk of req){size+=chunk.length;if(size>8e6)throw Error('Too large');chunks.push(chunk);}
      const report=JSON.parse(Buffer.concat(chunks));if(!/^[a-z0-9-]+$/.test(report.name))throw Error('Invalid name');
      // Never overwrite another tab/run's evidence, even for an older client.
      await writeFile(resolve(evidence,report.name+'.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
      console.log('Saved '+report.name);res.writeHead(200);res.end('Saved');return;
    }
    if(req.method!=='GET')throw Error('Method');
    if(path.startsWith('/disks/')&&['ZX-video-refined_part02.trd','elektronika.trd','Expedition-33-Demo.trd'].includes(path.slice(7))){res.writeHead(200);res.end(await readFile(resolve(root,'../../..',path.slice(7))));return;}
    const relative=assets.get(path)||(path.startsWith('/vendor/')?path.slice(1):null);
    if(!relative)throw Error('Not allowed');const file=resolve(root,relative);
    if(!file.startsWith(root+sep))throw Error('Invalid path');
    res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream','Cache-Control':'no-store'});
    res.end(await readFile(file));
  }catch{res.writeHead(404);res.end('Not found');}
}).listen(Number(process.argv[2]||4190),'127.0.0.1',()=>console.log('Local vsync checks: http://127.0.0.1:'+(process.argv[2]||4190)+'/'));
