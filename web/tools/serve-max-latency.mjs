// Loopback-only diagnostic: explicit static assets and numeric local reports.
import {createServer} from 'node:http';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,extname,sep} from 'node:path';
const root=resolve(fileURLToPath(new URL('../',import.meta.url)));
const evidence=resolve(root,'../.tmp/max-latency');await mkdir(evidence,{recursive:true});
const assets=new Map([['/','tools/max-latency.html'],['/max-latency.js','tools/max-latency.js'],
  ...['emulator.js','audio-worklet.js','audio-filter.js','audio-buffer.js','wasm-cpu.js'].map(p=>['/'+p,p])]);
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
    const relative=assets.get(path)||(path.startsWith('/vendor/')?path.slice(1):null);
    if(!relative)throw Error('Not allowed');const file=resolve(root,relative);
    if(!file.startsWith(root+sep))throw Error('Invalid path');
    res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream','Cache-Control':'no-store'});
    res.end(await readFile(file));
  }catch{res.writeHead(404);res.end('Not found');}
}).listen(Number(process.argv[2]||4189),'127.0.0.1',()=>console.log('Local maximum-latency study: http://127.0.0.1:'+(process.argv[2]||4189)+'/'));
