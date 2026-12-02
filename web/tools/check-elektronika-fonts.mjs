// Read real Spectrum raster bytes after cold boot and native pause drawing.
// The test uses the ordinary timestamped adapter, real ROM/FDC and WASM CPU.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {keyboardMachine} from './keyboard-test-machine.mjs';
const disk=fs.readFileSync(process.argv[2]||'.tmp/web-site/disks/elektronika.trd');
const sha=data=>createHash('sha256').update(data).digest('hex');
assert.equal(sha(disk),'ef2b1a23a41de6fe7774464d7e7c6bfab21399843009493a3b5b1fe4edd41b1f');
const glyphs={'Т':'00fe101010101000','Ф':'00107c92927c1000','Й':'1842464a52624200','Ё':'247e407c40407e00'};
for(const letter of ['Т','Ф'])for(const row of Buffer.from(glyphs[letter],'hex')){
  assert.equal(row&1,0,letter+' retains right-hand cell padding');
  for(let x=0;x<7;x++)assert.equal(Boolean(row&(128>>>x)),Boolean(row&(128>>>(6-x))),letter+' mirrors around x=3');
}
const cyrillic='АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ';
const directory=disk.subarray(16,32),menuStart=(directory[14]+16*directory[15])*256;
const font=disk.subarray(menuStart+35481-32768,menuStart+35481-32768+264);
const rom=fs.readFileSync('web/vendor/roms/48.rom'),alignment=[];
for(const letter of cyrillic+'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'){
  const encoded=letter==='T'?'Т':letter;
  const at=cyrillic.indexOf(encoded);
  const rows=at>=0?font.subarray(at*8,at*8+8):rom.subarray(0x3c00+letter.charCodeAt(0)*8,0x3c00+letter.charCodeAt(0)*8+8);
  // Body baseline is row 6. The authored Д/Ц/Щ descend into row 7.
  // Ё now shares E's full-height body; centered row-0 dots may touch its bar.
  const body=[...rows].map((value,row)=>value&&row>0&&row<7?row:-1).filter(row=>row>=0);
  assert.equal(body.at(-1),6,letter+' body baseline');
  assert.equal(body[0],1,letter+' capital body top');
  assert.equal(Boolean(rows[7]),'ДЦЩ'.includes(letter),letter+' descender');
  assert.equal(Boolean(rows[0]),'ЁЙ'.includes(letter),letter+' diacritic');
  alignment.push({letter,bodyTop:body[0],baseline:body.at(-1),descender:Boolean(rows[7]),diacritic:Boolean(rows[0])});
}
let f=await keyboardMachine({disk});
const read=a=>f.h.bus.mem_read(a),word=a=>read(a)|(read(a+1)<<8);
const screen=()=>Uint8Array.from({length:6912},(_,i)=>read(0x4000+i));
function occurrences(hex){
  const glyph=Buffer.from(hex,'hex'),matches=[];
  for(let row=0;row<24;row++)for(let column=0;column<32;column++){
    const bytes=Array.from({length:8},(_,dy)=>{const y=row*8+dy;return read(0x4000+((y&192)<<5)+((y&7)<<8)+((y&56)<<2)+column);});
    if(bytes.every((value,i)=>value===glyph[i]))matches.push({row,column});
  }
  return matches;
}
function menu(){f.until(()=>read(33647)===1&&read(33648)===0&&read(33654)===1,40000,'Cold native menu');f.advance(1000);}
menu();
const main=Object.fromEntries(Object.entries(glyphs).map(([letter,hex])=>[letter,occurrences(hex)]));
assert(main['Ф'].length>=1,'Main menu Ф must have a single-pixel stem');
assert(main['Т'].length>=1,'Main menu Т must use the symmetric seven-pixel top bar');
assert(main['Й'].length>=4,'Main menu Й bodies must share the normal baseline');
assert(main['Ё'].length>=1,'Main menu Ё must keep centered dots and a full-height E body');
const cases=[];
for(const [index,name,letter]of [[9,'Veselye futbolisty','Ф'],[10,'Veselyy povar','Ё'],[17,'Nochnoy vorishka','Й']]){
  // A fresh machine prevents the previous game's ISR marker from falsely
  // satisfying readiness while the next game's TR-DOS load is still running.
  if(cases.length){f=await keyboardMachine({disk});menu();}
  for(let item=0;item<index;item++){f.advance(900);f.press('ArrowDown');assert.equal(read(33648),item+1);}
  f.advance(900);f.press('Enter');
  f.until(()=>read(63735)===2&&word(63737)===63609,40000,name+' active ISR');f.advance(1000);
  f.press('Space');f.until(()=>word(63737)===63481,2000,name+' pause');
  const matches=occurrences(glyphs[letter]);assert(matches.length>=1,name+' visible pause title glyph');
  const symmetricT=occurrences(glyphs['Т']);assert(symmetricT.length>=1,name+' visible symmetric pause Т');
  const before=sha(screen()),frames=word(63730);f.advance(600);
  assert.equal(word(63730),frames);assert.equal(sha(screen()),before);
  cases.push({name,letter,matches,symmetricT,pausedScreenSha256:before,guestClockFrozen:true});
  f.press('Space');f.until(()=>word(63737)===63609,2000,name+' resume');
  f.press('Digit0');menu();
}
const report={passed:true,diskSha256:sha(disk),alignmentChecked:alignment.length,alignment,
  symmetricGlyphs:['Т','Ф'],
  mainMenuGlyphs:main,pauseCases:cases,
  scope:'Actual raster glyph rows after real ROM/TR-DOS cold boot and three native pause menus; normal WASM CPU and timestamped keyboard. All 19 decompressed fonts and executable preservation are checked separately by the font patch proof.'};
console.log(JSON.stringify(report,null,2));
if(process.argv[3])fs.writeFileSync(process.argv[3],JSON.stringify(report,null,2)+'\n');
