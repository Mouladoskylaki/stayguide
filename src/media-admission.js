// Pure Worker-compatible admission. Structural facts only, never decoder/privacy proof.
const MIME=Object.freeze({jpeg:'image/jpeg',png:'image/png',webp:'image/webp'});
const fail=code=>({ok:false,code});
const ascii=(b,o,n)=>String.fromCharCode(...b.subarray(o,o+n));
export function identifyMedia(bytes,declaredMime){
 try{
 if(!(bytes instanceof Uint8Array))return fail('invalid_bytes');
 let format;
 if(bytes.length>=3&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255)format='jpeg';
 else if(bytes.length>=8&&[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v))format='png';
 else if(bytes.length>=12&&ascii(bytes,0,4)==='RIFF'&&ascii(bytes,8,4)==='WEBP')format='webp';
 else return fail('unsupported_type');
 if(declaredMime!==MIME[format])return fail('mime_mismatch');
 return {ok:true,format,mime:MIME[format],byteLength:bytes.length};
 }catch{return fail('invalid_bytes');}
}

const MAX_BYTES=8*1024*1024,MAX_PARTS=4096;
const bad=code=>{throw code;};
const be16=(b,i)=>b[i]*256+b[i+1];
const be32=(b,i)=>b[i]*16777216+b[i+1]*65536+b[i+2]*256+b[i+3];
const le24=(b,i)=>b[i]+b[i+1]*256+b[i+2]*65536;
const le32=(b,i)=>le24(b,i)+b[i+3]*16777216;
const crcTable=Uint32Array.from({length:256},(_,n)=>{let c=n;for(let i=0;i<8;i++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
function crc(b,start,end){let c=0xffffffff;for(let i=start;i<end;i++)c=crcTable[(c^b[i])&255]^(c>>>8);return (c^0xffffffff)>>>0;}
function png(b){
 let i=8,count=0,width,height,color,depth,palette=0,data=0,ended=false,closedData=false;const seen=new Set(),z=[];
 const allowed=new Set(['IHDR','PLTE','IDAT','IEND','tRNS','cHRM','gAMA','iCCP','sBIT','sRGB','tEXt','zTXt','iTXt','bKGD','hIST','pHYs','sPLT','tIME','eXIf']);
 while(i<b.length){
  if(++count>MAX_PARTS)bad('structure_limit');
  if(b.length-i<12)bad('malformed_container');
  const n=be32(b,i),type=ascii(b,i+4,4),start=i+8;
  if(n>b.length-start-4)bad('malformed_container');
  if(['acTL','fcTL','fdAT'].includes(type))bad('animation_rejected');
  if(!/^[A-Za-z]{4}$/.test(type)||type[2]!==type[2].toUpperCase()||!allowed.has(type))bad('unsupported_structure');
  if(crc(b,i+4,start+n)!==be32(b,start+n))bad('malformed_container');
  if(count===1&&type!=='IHDR')bad('malformed_container');
  if(type!=='IDAT'&&type!=='tEXt'&&type!=='zTXt'&&type!=='iTXt'&&type!=='sPLT'&&seen.has(type))bad('malformed_container');
  const fixed={cHRM:32,gAMA:4,sRGB:1,pHYs:9,tIME:7};
  if(Object.hasOwn(fixed,type)&&n!==fixed[type])bad('malformed_container');
  if(['cHRM','gAMA','iCCP','sBIT','sRGB'].includes(type)&&(palette||data))bad('malformed_container');
  if(type==='sRGB'&&b[start]>3||type==='gAMA'&&be32(b,start)===0||type==='pHYs'&&b[start+8]>1)bad('malformed_container');
  if(type==='IHDR'){
   if(n!==13)bad('malformed_container');width=be32(b,start);height=be32(b,start+4);depth=b[start+8];color=b[start+9];
   if(!width||!height||width>0x7fffffff||height>0x7fffffff||!({0:[1,2,4,8,16],2:[8,16],3:[1,2,4,8],4:[8,16],6:[8,16]}[color]?.includes(depth))||b[start+10]!==0||b[start+11]!==0||b[start+12]>1)bad('malformed_container');
  }else if(type==='PLTE'){
   if(data||!n||n>768||n%3||[0,4].includes(color)||color===3&&n/3>2**depth)bad('malformed_container');palette=n/3;
  }else if(type==='tRNS'){
   if(data||color===3&&(!palette||!n||n>palette)||color===0&&n!==2||color===2&&n!==6||![0,2,3].includes(color))bad('malformed_container');
  }else if(type==='IDAT'){
   if(closedData||color===3&&!palette)bad('malformed_container');
   for(let p=start;p<start+n&&z.length<2;p++)z.push(b[p]);data+=n;
  }else if(type==='IEND'){
   if(n||data<6||z.length!==2||(z[0]&15)!==8||(z[0]>>>4)>7||((z[0]*256+z[1])%31)!==0||(z[1]&32))bad('malformed_container');
   ended=true;i=start+4;if(i!==b.length)bad('malformed_container');break;
  }
  if(data&&type!=='IDAT')closedData=true;
  seen.add(type);i=start+n+4;
 }
 if(!ended)bad('malformed_container');return {width,height};
}
function jpeg(b){
 let i=2,count=0,width,height,components=null,scans=0,scanBytes=0,restart=0,ended=false;
 const quant=new Set(),huffman=new Set();
 while(i<b.length){
  if(++count>MAX_PARTS)bad('structure_limit');
  if(b[i++]!==255)bad('malformed_container');while(b[i]===255)i++;
  if(i>=b.length)bad('malformed_container');const m=b[i++];
  if(m===217){ended=true;if(!scans||!scanBytes||i!==b.length)bad('malformed_container');break;}
  if(m===0||m===216||m===1||m>=208&&m<=215)bad('malformed_container');
  if(i+2>b.length)bad('malformed_container');const n=be16(b,i),s=i+2,e=i+n;
  if(n<2||e>b.length)bad('malformed_container');
  if(scans)bad('unsupported_structure');
  if(m===219){
   if(s===e)bad('malformed_container');
   let p=s;while(p<e){const q=b[p++],precision=q>>>4,id=q&15;if(precision>1||id>3||p+64*(precision+1)>e)bad('malformed_container');for(let j=0;j<64;j++)if(precision?be16(b,p+j*2)===0:b[p+j]===0)bad('malformed_container');quant.add(id);p+=64*(precision+1);}if(p!==e)bad('malformed_container');
  }else if(m===196){
   if(s===e)bad('malformed_container');
   let p=s;while(p<e){if(p+17>e)bad('malformed_container');const id=b[p++];if((id>>>4)>1||(id&15)>3)bad('malformed_container');let sum=0,left=1;for(let j=0;j<16;j++){const v=b[p++];sum+=v;left=left*2-v;if(left<0)bad('malformed_container');}if(!sum||sum>256||p+sum>e)bad('malformed_container');huffman.add(id);p+=sum;}
  }else if(m===192){
   if(components||n<11||b[s]!==8)bad('unsupported_structure');height=be16(b,s+1);width=be16(b,s+3);const c=b[s+5];
   if(!width||!height||![1,3].includes(c)||n!==8+3*c)bad('malformed_container');components=new Map();
   for(let k=0;k<c;k++){const p=s+6+k*3,id=b[p],hv=b[p+1],q=b[p+2];if(components.has(id)||!(hv>>>4)||!(hv&15)||(hv>>>4)>4||(hv&15)>4||q>3)bad('malformed_container');components.set(id,q);}
  }else if(m===221){if(n!==4)bad('malformed_container');restart=be16(b,s);}
  else if(m===218){
   // Conservative supported subset: baseline sequential, single interleaved scan.
   if(!components||scans++)bad('unsupported_structure');const c=b[s];
   if(c!==components.size||n!==6+2*c||b[e-3]!==0||b[e-2]!==63||b[e-1]!==0)bad('unsupported_structure');
   const ids=new Set();for(let k=0;k<c;k++){const id=b[s+1+k*2],tables=b[s+2+k*2];if(!components.has(id)||ids.has(id)||!quant.has(components.get(id))||!huffman.has(tables>>>4)||!huffman.has(16+(tables&15)))bad('malformed_container');ids.add(id);}
   i=e;let expectedRestart=0;
   while(i<b.length){
    if(b[i]!==255){scanBytes++;i++;continue;}
    if(i+1>=b.length)bad('malformed_container');const next=b[i+1];
    if(next===0){scanBytes++;i+=2;continue;}
    if(next>=208&&next<=215){if(!restart||next!==208+expectedRestart)bad('malformed_container');expectedRestart=(expectedRestart+1)%8;i+=2;continue;}
    break;
   }
   continue;
  }else if(!(m>=224&&m<=239)&&m!==254)bad('unsupported_structure');
  i=e;
 }
 if(!ended||!components)bad('malformed_container');return {width,height};
}
function webp(b){
 if(le32(b,4)+8!==b.length)bad('malformed_container');
 let i=12,count=0,canvas=null,flags=0,image=null,alpha=false;const seen=new Set();
 while(i<b.length){
  if(++count>MAX_PARTS)bad('structure_limit');if(b.length-i<8)bad('malformed_container');
  const type=ascii(b,i,4),n=le32(b,i+4),s=i+8,e=s+n;
  if(n>b.length-s||e+(n&1)>b.length||n&1&&b[e]!==0)bad('malformed_container');
  if(type==='ANIM'||type==='ANMF')bad('animation_rejected');
  if(!['VP8X','VP8 ','VP8L','ALPH','ICCP','EXIF','XMP '].includes(type))bad('unsupported_structure');
  if(seen.has(type)||image&&['VP8X','ICCP','ALPH','VP8 ','VP8L'].includes(type))bad('malformed_container');
  if(type==='VP8X'){
   if(count!==1||n!==10)bad('malformed_container');flags=b[s];if(flags&2)bad('animation_rejected');
   if(flags&193||b[s+1]||b[s+2]||b[s+3])bad('malformed_container');canvas={width:le24(b,s+4)+1,height:le24(b,s+7)+1};
  }else if(type==='VP8 '){
   if(n<11||(b[s]&1)||((b[s]>>>1)&7)>3||!(b[s]&16)||ascii(b,s+3,3)!=='\x9d\x01\x2a')bad('malformed_container');
   const part=le24(b,s)>>>5;if(!part||part>n-3)bad('malformed_container');
   const w=le16(b,s+6),h=le16(b,s+8);if(w>>>14||h>>>14)bad('unsupported_structure');image={width:w&16383,height:h&16383};
  }else if(type==='VP8L'){
   if(n<6||b[s]!==47)bad('malformed_container');const bits=le32(b,s+1);if(bits>>>29)bad('malformed_container');
   if(seen.has('ALPH'))bad('malformed_container');alpha=!!(bits&0x10000000);image={width:(bits&16383)+1,height:((bits>>>14)&16383)+1};
  }else if(type==='ALPH'){
   if(!canvas||n<2||(b[s]&3)>1||((b[s]>>>4)&3)>1||(b[s]&192))bad('malformed_container');alpha=true;
  }else if(!canvas||!n||['EXIF','XMP '].includes(type)&&!image)bad('malformed_container');
  seen.add(type);i=e+(n&1);
 }
 if(!image||!image.width||!image.height)bad('malformed_container');
 if(!canvas&&(seen.size!==1||alpha&&seen.has('ALPH')))bad('unsupported_structure');
 if(canvas&&(canvas.width!==image.width||canvas.height!==image.height||!!(flags&16)!==alpha||!!(flags&32)!==seen.has('ICCP')||!!(flags&8)!==seen.has('EXIF')||!!(flags&4)!==seen.has('XMP ')))bad('malformed_container');
 return image;
}
const le16=(b,i)=>b[i]+b[i+1]*256;
export function inspectMediaStructure(bytes,declaredMime){
 const identity=identifyMedia(bytes,declaredMime);if(!identity.ok)return identity;
 if(bytes.length>MAX_BYTES)return fail('byte_limit');
 try{
  const facts=({jpeg,png,webp}[identity.format])(bytes);
  return {...identity,...facts,animated:false,validation:'structure_only'};
 }catch(code){return fail(['animation_rejected','structure_limit','unsupported_structure','malformed_container'].includes(code)?code:'malformed_container');}
}

// Experimental implementation defaults, not approval of D-013 product policy.
// Aspect 100 is carried from the desktop feasibility safety bound; still provisional.
export const EXPERIMENTAL_MEDIA_POLICY=Object.freeze({maxBytes:MAX_BYTES,maxPixels:24_000_000,maxAxis:8192,maxAspect:100});
export function resolveMediaPolicy(overrides={}){
 try{
  if(!overrides||typeof overrides!=='object'||Array.isArray(overrides))return fail('invalid_policy');
  if(Object.keys(overrides).some(k=>!Object.hasOwn(EXPERIMENTAL_MEDIA_POLICY,k)))return fail('invalid_policy');
  const p={...EXPERIMENTAL_MEDIA_POLICY,...overrides};
  if(!['maxBytes','maxPixels','maxAxis'].every(k=>Number.isSafeInteger(p[k])&&p[k]>0)||p.maxBytes>MAX_BYTES||!Number.isFinite(p.maxAspect)||p.maxAspect<1)return fail('invalid_policy');
  return {ok:true,policy:Object.freeze(p)};
 }catch{return fail('invalid_policy');}
}
export function admitMedia(bytes,options={}){
 try{
  if(!options||typeof options!=='object'||Array.isArray(options)||Object.keys(options).some(k=>!['mime','policy'].includes(k)))return fail('invalid_options');
  const resolved=resolveMediaPolicy(options.policy);if(!resolved.ok)return resolved;
  if(!(bytes instanceof Uint8Array))return fail('invalid_bytes');
  if(bytes.length>resolved.policy.maxBytes)return fail('byte_limit');
  const facts=inspectMediaStructure(bytes,options.mime);if(!facts.ok)return facts;
  const pixels=facts.width*facts.height,axis=Math.max(facts.width,facts.height),aspect=axis/Math.min(facts.width,facts.height);
  if(!Number.isSafeInteger(pixels)||pixels>resolved.policy.maxPixels)return fail('pixel_limit');
  if(axis>resolved.policy.maxAxis)return fail('axis_limit');
  if(aspect>resolved.policy.maxAspect)return fail('aspect_limit');
  return {...facts,pixelCount:pixels};
 }catch{return fail('invalid_bytes');}
}
