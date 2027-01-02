// PHOTO-위치넣기(이슈 5619): TypeScript 부품(_shared/jpeg-exif.ts)과 PC 도우미의 C# 부품(basket-pc JpegExif.cs)이 같은 입력에서 같은 바이트를 만드는지 견주는 자료를 만든다.
// 쓰기: node scripts/build-jpeg-exif-parity.mjs → tests/fixtures/jpeg-exif-parity.json. 사진·이름·위치는 모두 지어낸 값이고, 무작위는 씨앗이 고정이라 늘 같은 파일이 나온다.
// 지키는 시험: tests/security/jpeg-exif.test.mjs(자료가 지금 TypeScript 부품과 같음), basket-pc/tests/BasketDrop.Tests/JpegExifTests.cs(C#이 이 자료와 같음).
import {createHash} from 'node:crypto';
import {deflateRawSync} from 'node:zlib';
import {writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {tiff,jpeg,gpsSeoul} from '../tests/security/jpeg-exif-fixture.mjs';
import {readJpegMeta,writeJpegMeta} from '../supabase/functions/_shared/jpeg-exif.ts';

export const PARITY_FILE=fileURLToPath(new URL('../tests/fixtures/jpeg-exif-parity.json',import.meta.url));
const sha=b=>createHash('sha256').update(b).digest('hex');
function random(seed){return ()=>{seed=(seed+0x6d2b79f5)|0;let t=Math.imul(seed^(seed>>>15),1|seed);t=(t+Math.imul(t^(t>>>7),61|t))^t;return ((t^(t>>>14))>>>0)/4294967296;};}

// IFD0 뒤에 썸네일 목록(IFD1)을 단다. 카메라 사진에는 거의 늘 있다.
function withThumb(t,le=true){
 const w=(b,at,v,n)=>{for(let k=0;k<n;k++)b[at+(le?k:n-1-k)]=(v>>>(8*k))&255;};
 const even=t.length+(t.length%2),thumb=Uint8Array.from({length:60},(_,i)=>(i*7+3)%256),out=new Uint8Array(even+2+24+4+thumb.length);
 out.set(t);const n=le?t[8]|t[9]<<8:t[8]<<8|t[9];w(out,8+2+n*12,even,4);
 w(out,even,2,2);[[0x0201,even+30],[0x0202,thumb.length]].forEach(([tag,v],k)=>{const e=even+2+k*12;w(out,e,tag,2);w(out,e+2,4,2);w(out,e+4,1,4);w(out,e+8,v,4);});
 out.set(thumb,even+30);return out;
}
export function buildParity(){
 const ifd0={0x010f:[2,'SYNTH'],0x0110:[2,'Cam 1'],0x0112:[3,[1]],0x0132:[2,'2026:10:01 19:00:00']},exif={0x9003:[2,'2026:10:01 19:00:00'],0x9004:[2,'2026:10:01 19:00:00'],0x9011:[2,'+09:00'],0xa002:[4,[4000]]};
 const note=n=>Uint8Array.from({length:n},(_,i)=>(i*13+5)%256);
 const inputs=[];const add=(name,bytes)=>inputs.push({name,bytes});
 for(const le of [true,false]){
  const o=le?'II':'MM';
  add(`${o} camera, no place`,jpeg(tiff({le,ifd0,exif,makerNote:note(40)}).tiff));
  add(`${o} phone, place`,jpeg(tiff({le,ifd0,exif,gps:gpsSeoul,makerNote:note(41)}).tiff));
  add(`${o} thumbnail, no place`,jpeg(withThumb(tiff({le,ifd0,exif,makerNote:note(12)}).tiff,le)));
  add(`${o} thumbnail, place`,jpeg(withThumb(tiff({le,ifd0,exif,gps:gpsSeoul}).tiff,le)));
  add(`${o} place list without a place`,jpeg(tiff({le,ifd0,exif,gps:{0:[1,[2,3,0,0]],29:[2,'2026:10:01']}}).tiff));
  add(`${o} no Exif list`,jpeg(tiff({le,ifd0}).tiff,{app0:false}));
  add(`${o} odd length`,jpeg(Uint8Array.from([...tiff({le,ifd0:{0x0110:[2,'Camera']}}).tiff,0])));
 }
 add('no Exif, JFIF',jpeg(null));
 add('no Exif, no JFIF',jpeg(null,{app0:false}));
 add('no Exif, place in XMP',jpeg(null,{xmp:'<x exif:GPSLatitude="37,33N"/>'}));
 add('place in XMP',jpeg(tiff({ifd0,exif}).tiff,{xmp:'<x exif:GPSLongitude="126,58E"/>'}));
 add('XMP without a place',jpeg(tiff({ifd0,exif}).tiff,{xmp:'<x dc:title="t"/>'}));
 add('Exif almost full',jpeg(tiff({ifd0,exif,makerNote:note(64900)}).tiff));
 add('Exif full',jpeg(tiff({ifd0,exif,makerNote:note(65200)}).tiff));
 add('broken Exif',jpeg(new Uint8Array([0x49,0x49,42,0,200,0,0,0])));
 add('not JPEG',new Uint8Array([0x89,0x50,0x4e,0x47,0,0]));
 add('cut JPEG',jpeg(tiff({ifd0,exif}).tiff).slice(0,60));
 const cases=[];
 const run=(input,edit,place,addExif)=>{
  const bytes=Uint8Array.from(inputs[input].bytes);for(const [at,v] of edit)bytes[at]=v;
  const r=writeJpegMeta(bytes,{loc:place&&{lat:place[0],lon:place[1]}},{addExif}),m=r.ok?readJpegMeta(r.bytes).meta:null;
  cases.push([input,edit,place,addExif,r.ok?sha(r.bytes):null,r.ok?[m.lat,m.lon]:r.reason]);
 };
 const places=[[37.56,126.98],[-33.86514,-151.2099],[0.00001,-0.00001],[89.99999,179.99999],[-90,180],[35.99999,129.01667],[12,0]];
 inputs.forEach((_,i)=>{for(const addExif of [false,true]){for(const p of places)run(i,[],p,addExif);run(i,[],null,addExif);}});
 run(0,[],[91,0],true);run(0,[],[0,-180.5],true);
 const rnd=random(5619),round=v=>Math.round(v*1e5)/1e5;
 for(let k=0;k<300;k++)run(k%14,[],[round(rnd()*180-90),round(rnd()*360-180)],true);
 // 망가진 EXIF: 아무 바이트나 바꿔도 두 부품이 똑같이 적거나 똑같이 거절한다.
 for(let k=0;k<700;k++){
  const i=k%15,size=inputs[i].bytes.length-400,edit=Array.from({length:1+Math.floor(rnd()*3)},()=>[20+Math.floor(rnd()*Math.max(20,size-20)),rnd()<0.5?Math.floor(rnd()*256):Math.floor(rnd()*16)]);
  run(i,edit,k%3?[35.1,129.04]:null,k%2===0);
 }
 return {inputs:inputs.map(({name,bytes})=>[name,deflateRawSync(bytes).toString('base64'),sha(bytes)]),cases};
}
export const parityText=()=>{const p=buildParity();return `{"inputs":[\n${p.inputs.map(x=>JSON.stringify(x)).join(',\n')}\n],"cases":[\n${p.cases.map(x=>JSON.stringify(x)).join(',\n')}\n]}\n`;};
if(process.argv[1]===fileURLToPath(import.meta.url)){writeFileSync(PARITY_FILE,parityText());console.log('wrote tests/fixtures/jpeg-exif-parity.json');}
