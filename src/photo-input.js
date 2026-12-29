/* Check encoded dimensions before allocating a full bitmap. Decode the actual
 * pixels with the browser, then check again after EXIF orientation. */
const PhotoInput=(()=>{
 'use strict';
 const invalid=()=>Error('无法读取照片，请检查文件是否完整，或另存为 JPEG、PNG 或 WebP。');
 function bounds(w,h){
  if(!(w>=32&&h>=32&&w<=32000&&h<=32000&&w*h<=85000000)){
   throw Error('请选短边至少 32 像素、长边不超过 32000 像素且不超过 8500 万像素的照片。')
  }
  return {w,h}
 }
 const word=(s,i)=>256*s[i]+s[i+1];
 const le24=(s,i)=>s[i]+256*s[i+1]+65536*s[i+2];
 const str=(s,i)=>String.fromCharCode(...s.subarray(i,i+4));
 async function jpeg(file,block){
  // Skip large EXIF/ICC segments by offset. Do not buffer the full source.
  let start=0,p=2;
  for(let markers=0;markers<2048&&p<file.size;markers++){
   if(p+12>start+block.length){
    start=p;block=new Uint8Array(await file.slice(start,start+8192).arrayBuffer())
   }
   let j=p-start;
   if(block[j]!==255)throw invalid();
   if(block[j+1]===255){p++;continue}
   const kind=block[j+1],len=word(block,j+2);
   if(kind===1||kind>=208&&kind<=215){p+=2;continue}
   if(kind===217||kind===218||!Number.isFinite(len)||len<2||p+2+len>file.size)throw invalid();
   if(kind>=192&&kind<=207&&![196,200,204].includes(kind)){
    if(len<8)throw invalid();
    return bounds(word(block,j+7),word(block,j+5))
   }
   p+=2+len
  }
  throw invalid()
 }
 async function inspect(file){
  if(!/^image\/(?:png|jpe?g|webp)$/i.test(file.type)&&!/\.(jpe?g|png|webp)$/i.test(file.name))throw Error('仅支持 JPEG、PNG 和 WebP 照片。');
  const b=new Uint8Array(await file.slice(0,8192).arrayBuffer());
  if(b.length<24)throw invalid();
  if(b[0]===255&&b[1]===216&&b[2]===255)return jpeg(file,b);
  if([137,80,78,71,13,10,26,10].every((v,i)=>v===b[i])&&str(b,12)==='IHDR'){
   const view=new DataView(b.buffer);
   return bounds(view.getUint32(16),view.getUint32(20))
  }
  if(str(b,0)==='RIFF'&&str(b,8)==='WEBP'&&b.length>=30){
   switch(str(b,12)){
    case 'VP8X': return bounds(le24(b,24)+1,le24(b,27)+1);
    case 'VP8L': if(b[20]!==47)throw invalid();
     return bounds(1+((b[21]|b[22]<<8)&16383),1+((b[22]>>6|b[23]<<2|b[24]<<10)&16383));
    case 'VP8 ': if(b[23]!==157||b[24]!==1||b[25]!==42)throw invalid();
     return bounds((b[26]|b[27]<<8)&16383,(b[28]|b[29]<<8)&16383)
   }
  }
  throw invalid()
 }
 return {inspect,bounds}
})();
if(typeof module!=='undefined'&&module.exports)module.exports=PhotoInput;
