// Dependency-free ZIP32 stored entries: fixed paths, fixed date, UTF-8, CRC32.
const table=Array.from({length:256},(_,i)=>{let v=i;for(let j=0;j<8;j++)v=(v>>>1)^((v&1)?0xedb88320:0);return v>>>0;});
export function crc32(bytes){let c=0xffffffff;for(const b of bytes)c=(c>>>8)^table[(c^b)&255];return (c^0xffffffff)>>>0;}
const enc=new TextEncoder();
export function zipStored(files){
  const rows=[];let localBytes=0,dirBytes=0;
  for(const [path,bytes] of files){
    if(!/^[a-zA-Z0-9_.\/-]+$/.test(path)||path.startsWith('/')||path.split('/').includes('..')||!(bytes instanceof Uint8Array))throw Error('Invalid stage ZIP file');
    const filename=enc.encode(path),crc=crc32(bytes);
    rows.push({filename,bytes,crc,offset:localBytes});
    localBytes+=30+filename.length+bytes.length;dirBytes+=46+filename.length;
  }
  if(rows.length>65535||localBytes+dirBytes+22>0xffffffff)throw Error('Stage ZIP exceeds its size bound.');
  const out=new Uint8Array(localBytes+dirBytes+22),v=new DataView(out.buffer);
  const u16=(p,n)=>v.setUint16(p,n,true),u32=(p,n)=>v.setUint32(p,n,true);
  let p=0;
  for(const r of rows){
    u32(p,0x04034b50);u16(p+4,20);u16(p+6,0x800);u16(p+12,33);
    u32(p+14,r.crc);u32(p+18,r.bytes.length);u32(p+22,r.bytes.length);u16(p+26,r.filename.length);
    out.set(r.filename,p+30);out.set(r.bytes,p+30+r.filename.length);p+=30+r.filename.length+r.bytes.length;
  }
  for(const r of rows){
    u32(p,0x02014b50);u16(p+4,20);u16(p+6,20);u16(p+8,0x800);u16(p+14,33);
    u32(p+16,r.crc);u32(p+20,r.bytes.length);u32(p+24,r.bytes.length);u16(p+28,r.filename.length);u32(p+42,r.offset);
    out.set(r.filename,p+46);p+=46+r.filename.length;
  }
  u32(p,0x06054b50);u16(p+8,rows.length);u16(p+10,rows.length);u32(p+12,dirBytes);u32(p+16,localBytes);
  return out;
}
