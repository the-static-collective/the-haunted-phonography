// Link payloads are portable snapshots, not invitations with access control.
import {normalizeSession,sessionFile,sessionJson} from './tab-session.mjs';
import {blankTab,hashTabBytes,MAX_BARS,STEPS_PER_BAR} from './tab.mjs';
import {DRUM_STEPS,KIT} from './tab-drums.mjs';

const prefix='#riff=v1.';
export const MAX_RIFF_LINK=7200;
const levels=['ghost','hit','accent'];
const modes=['listen','turn'];
const encoder=new TextEncoder();
const decoder=new TextDecoder('utf-8',{fatal:true});
const malformed=()=>new TypeError('This is not a valid Pass the Riff link.');

export const songId=session=>hashTabBytes(encoder.encode(sessionJson(session)));
const title=text=>typeof text==='string'?text.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,72)||'Untitled riff':'Untitled riff';
const validParent=id=>id===null||typeof id==='string'&&/^[a-f0-9]{64}$/.test(id);
const pitchPart=tab=>[tab.bars,tab.notes.map(n=>
  [n.step,n.string,n.fret,n.length,...(n.origin==='accepted-ring'?[2,n.ringRef]:n.origin==='accepted-answer'?[1]:[])])];
const tuple=(x,n)=>Array.isArray(x)&&x.length===n;

function readPitch(value,base) {
  if(!tuple(value,2)||!Array.isArray(value[1])||value[1].length>MAX_BARS*STEPS_PER_BAR*base.tuning.length)
    throw malformed();
  return {...base,bars:value[0],notes:value[1].map(row=>{
    if(!tuple(row,4)&&!(tuple(row,5)&&row[4]===1)&&!(tuple(row,6)&&row[4]===2))throw malformed();
    const [step,string,fret,length,accepted,ringRef]=row;
    return {step,string,fret,length,...(accepted===2?{origin:'accepted-ring',ringRef}:
      accepted===1?{origin:'accepted-answer'}:{})};
  })};
}
function readKit(value) {
  if(value===null)return null;
  if(!tuple(value,2)||!Array.isArray(value[1])||value[1].length>MAX_BARS*DRUM_STEPS*KIT.length)
    throw malformed();
  return {bars:value[0],hits:value[1].map(row=>{
    if(!tuple(row,3)||!Number.isInteger(row[1])||!Number.isInteger(row[2])) throw malformed();
    const [step,index,strength]=row;
    return {step,voice:KIT[index]?.id,level:levels[strength]};
  })};
}

export function riffFragment(value,{mode,name,parent=null}) {
  const m=modes.indexOf(mode);
  if(m<0||!validParent(parent))throw malformed();
  const {lead,answer,drums,extra}=normalizeSession(sessionFile(value));
  if(extra||[lead,answer].some(t=>t?.notes.some(n=>n.origin==='accepted-midi')))throw new RangeError('This song contains extra or imported notation. Save tab and share the complete file instead of a compact link.');
  const packet=[m,parent,title(name),lead.instrument==='ukulele'?1:0,lead.tempoBpm,lead.tuning,
    pitchPart(lead),answer?pitchPart(answer):null,drums?[drums.bars,drums.hits.map(h=>
      [h.step,KIT.findIndex(v=>v.id===h.voice),levels.indexOf(h.level)])]:null];
  const bytes=encoder.encode(JSON.stringify(packet));
  if(bytes.length*4/3>MAX_RIFF_LINK-prefix.length)
    throw new RangeError('This song is too big for a link. Save tab and share the file instead.');
  return prefix+btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
}

export function readRiff(fragment) {
  if(typeof fragment!=='string'||fragment.length>MAX_RIFF_LINK||!fragment.startsWith(prefix))throw malformed();
  const packed=fragment.slice(prefix.length);
  if(!/^[A-Za-z0-9_-]+$/.test(packed))throw malformed();
  const data=JSON.parse(decoder.decode(Uint8Array.from(atob(packed.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0))));
  if(!tuple(data,9))throw malformed();
  const [m,parent,name,kind,tempoBpm,tuning,original,reply,kit]=data;
  if((m!==0&&m!==1)||(kind!==0&&kind!==1)||!validParent(parent))throw malformed();
  const base={...blankTab(kind?'ukulele':'guitar'),tempoBpm,tuning};
  const lead=readPitch(original,base);
  const answer=reply===null?null:readPitch(reply,base);
  const drums=readKit(kit);
  const session=normalizeSession(sessionFile({lead,answer,drums}));
  return {mode:modes[m],parent,name:title(name),session};
}

// The pasted address is never visited. Only its validated score fragment
// is used; the caller opens a new copy of its *own* current editor URL.
export function extractRiffFragment(input) {
  const text=input.trim();
  if(text.length>MAX_RIFF_LINK+512)throw malformed();
  const fragment=text.startsWith('#')?text:new URL(text).hash;
  readRiff(fragment);
  return fragment;
}

// Try the synchronous user-gesture path for hosts/frames that restrict
// navigator.clipboard. False and exceptions are never reported as copied.
export async function copyRiffText(value,{copySelection,writeText}) {
  try { if(copySelection?.())return true; } catch {}
  try { if(writeText){await writeText(value);return true;} } catch {}
  return false;
}
