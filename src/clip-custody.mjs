// Record once; custody never depends on the pitch detector or audio decoder.
import {hashTabBytes} from './tab.mjs';
import {zipStored} from './tab-stage-zip.mjs';

export const MAX_CLIP_BYTES=24*1024*1024;
export const MAX_CLIP_SECONDS=30;
const utf8=new TextEncoder();
const json=x=>utf8.encode(JSON.stringify(x,null,2)+'\n');
const safeName=s=>typeof s==='string'?s.split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f]/g,'_').trim().slice(0,120)||'recording':'recording';
const extension=(mime,name)=>{
  const base=mime.toLowerCase().split(';')[0].trim(),known={'audio/wav':'wav','audio/wave':'wav','audio/x-wav':'wav','audio/vnd.wave':'wav',
    'audio/webm':'webm','video/webm':'webm','audio/ogg':'ogg','application/ogg':'ogg','audio/mp4':'m4a',
    'audio/mpeg':'mp3','audio/flac':'flac','audio/aac':'aac','audio/x-m4a':'m4a'};
  const declared=known[base];if(declared)return declared;
  const ext=name.split('.').at(-1)?.toLowerCase();
  return ['wav','webm','ogg','mp3','m4a','flac','aac','opus'].includes(ext)?ext:'bin';
};

export async function captureClip(bytes,{name,mime='',source}={}){
  if(!(bytes instanceof Uint8Array)||bytes.length===0||bytes.length>MAX_CLIP_BYTES)throw Error('Choose or record a nonempty clip of at most 24 MiB.');
  if(!['microphone-recording','local-file'].includes(source))throw Error('Declare the clip source.');
  const original=bytes.slice(),nameLabel=safeName(name);
  const declaredMime=typeof mime==='string'?mime.replace(/[\u0000-\u001f\u007f]/g,'').slice(0,120):'';
  const fileName='clip.'+extension(declaredMime,nameLabel);
  const receipt={schema:'haunted-phonograph/clip-custody/v1',source,
    name:nameLabel,declaredMime,byteLength:original.length,sha256:'sha256:'+await hashTabBytes(original),
    fileName,originalBytes:true,transcoded:false,uploaded:false,authenticated:false};
  return {bytes:original,receipt};
}
export async function verifyClip(clip){
  const r=clip?.receipt;
  if(!r||r.schema!=='haunted-phonograph/clip-custody/v1'||!(clip.bytes instanceof Uint8Array)||
    clip.bytes.length!==r.byteLength||'sha256:'+await hashTabBytes(clip.bytes)!==r.sha256)
    throw Error('Clip contents no longer match their receipt.');
  const rebuilt=await captureClip(clip.bytes,{name:r.name,mime:r.declaredMime,source:r.source});
  if(JSON.stringify(rebuilt.receipt)!==JSON.stringify(r))throw Error('Clip receipt does not match its original source declaration.');
  return rebuilt;
}
export async function preserveClip(clip){
  const verified=await verifyClip(clip);
  return zipStored(new Map([
    [verified.receipt.fileName,verified.bytes],
    ['clip-receipt.json',json(verified.receipt)],
    ['START-HERE.txt',utf8.encode('Original clip, preserved byte-for-byte.\nThe declared media type is supplied by the browser or file, not independently authenticated.\nThe receipt identifies the bytes; it does not authenticate the person, time, or place of recording.\nNo pitch analysis or MIDI is needed to preserve this clip.\n')]
  ]));
}
