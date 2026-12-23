// Declarative, inert notation cartridges map human coordinates to MIDI pitch.
// First slice intentionally monophonic: no inferred fingering, bend contour or audio transcription.
import {encodeMidiBytes} from './midi.mjs';
import {hashTabBytes,STEPS_PER_BAR,MAX_BARS} from './tab.mjs';
const CART='haunted-phonograph/instrument-cartridge/v1',SCORE='haunted-phonograph/instrument-score/v1';
const PPQ=480,STEP=PPQ/2;
const utf8=new TextEncoder();
const isInt=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
const validId=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{1,48}$/.test(s);
const safeText=(s,max)=>typeof s==='string'&&s.trim()===s&&s.length>0&&s.length<=max&&!/[\u0000-\u001f\u007f]/.test(s);
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join('|')===keys.slice().sort().join('|');
const fail=s=>{throw new Error(s);};
export const noteName=n=>['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B'][n%12]+(Math.floor(n/12)-1);

export function normalizeCartridge(value){
  if(!exact(value,['schema','id','name','positions'])||value.schema!==CART||!validId(value.id)||
    !safeText(value.name,64)||!Array.isArray(value.positions)||value.positions.length<1||value.positions.length>128)
    fail('Invalid instrument cartridge. Include a name and 1–128 declarative positions.');
  const seen=new Set();
  const positions=value.positions.map(p=>{
    if(!exact(p,['id','label','group','pitch'])||!validId(p.id)||seen.has(p.id)||!safeText(p.label,32)||
      !safeText(p.group,32)||!isInt(p.pitch,0,127))fail('Invalid or duplicate instrument position.');
    seen.add(p.id);return {id:p.id,label:p.label,group:p.group,pitch:p.pitch};
  });
  return {schema:CART,id:value.id,name:value.name,positions};
}
export function makeCartridge(id,name,positions){return normalizeCartridge({schema:CART,id,name,positions});}
const richterBlow=[60,64,67,72,76,79,84,88,91,96],richterDraw=[62,67,71,74,77,81,83,86,89,93];
const harp=makeCartridge('harp-c-richter','C harmonica · Richter',richterBlow.flatMap((blow,i)=>{
  const draw=richterDraw[i],hole=i+1;
  const positions=[{id:'b'+hole,label:hole+' blow',group:'Blow',pitch:blow},
    {id:'d'+hole,label:hole+' draw',group:'Draw',pitch:draw}];
  const higher=Math.max(blow,draw),lower=Math.min(blow,draw),direction=blow>draw?'blow':'draw';
  for(let pitch=higher-1;pitch>lower;pitch--)positions.push({
    id:direction[0]+hole+'-bend'+(higher-pitch),label:hole+' '+direction+' −'+(higher-pitch),
    group:'Bends',pitch});
  return positions;
}));
const kazoo=makeCartridge('kazoo-pitch','Kazoo · hum a melody',Array.from({length:25},(_,i)=>{
  const pitch=60+i;return{id:'p'+pitch,label:noteName(pitch),group:'Hum '+(Math.floor(pitch/12)-1),pitch};
}));
const bassOpen=[43,38,33,28],bass=makeCartridge('bass-eadg','Bass · EADG',bassOpen.flatMap((open,string)=>Array.from({length:25},(_,fret)=>({
  id:'s'+(string+1)+'f'+fret,label:noteName(open).replace(/\d+$/,'')+' '+fret,group:'String '+(string+1)+' · '+noteName(open),pitch:open+fret
}))));
export const BUILTIN_CARTRIDGES=Object.freeze([harp,kazoo,bass].map(c=>Object.freeze({...c,positions:Object.freeze(c.positions.map(Object.freeze))})));
export function blankInstrument(cartridge,tempoBpm=100,bars=2){
  return normalizeInstrument({schema:SCORE,cartridge,tempoBpm,bars,notes:[]});
}
export function normalizeInstrument(v){
  if(!exact(v,['schema','cartridge','tempoBpm','bars','notes'])||v.schema!==SCORE||
      !isInt(v.tempoBpm,35,300)||!isInt(v.bars,1,MAX_BARS)||!Array.isArray(v.notes)||v.notes.length>v.bars*STEPS_PER_BAR)
    fail('Invalid monophonic instrument score.');
  const cartridge=normalizeCartridge(v.cartridge),ids=new Set(cartridge.positions.map(p=>p.id)),seen=new Set();
  const notes=v.notes.map(n=>{
    if(!(exact(n,['step','position','length'])||(exact(n,['step','position','length','origin','midiRef'])&&n.origin==='accepted-midi'&&/^sha256:[a-f0-9]{64}$/.test(n.midiRef)))||!isInt(n.step,0,v.bars*STEPS_PER_BAR-1)||seen.has(n.step)||
      !ids.has(n.position)||!isInt(n.length,1,8))fail('Invalid instrument note.');
    seen.add(n.step);return {step:n.step,position:n.position,length:n.length,...(n.origin==='accepted-midi'?{origin:n.origin,midiRef:n.midiRef}:{})};
  }).sort((a,b)=>a.step-b.step);
  return {schema:SCORE,cartridge,tempoBpm:v.tempoBpm,bars:v.bars,notes};
}
export function editInstrument(value,step,position,length=1){
  const v=normalizeInstrument(value);
  if(!isInt(step,0,v.bars*STEPS_PER_BAR-1))fail('Step outside the score.');
  const notes=v.notes.filter(n=>n.step!==step);
  if(position!==null)notes.push({step,position,length});
  return normalizeInstrument({...v,notes});
}
export function resolveInstrument(value){
  const v=normalizeInstrument(value),pos=new Map(v.cartridge.positions.map(p=>[p.id,p]));
  const events=v.notes.map((n,i)=>{
    const p=pos.get(n.position),end=Math.min(n.step+n.length,v.notes[i+1]?.step??v.bars*STEPS_PER_BAR);
    return {tick:n.step*STEP,durationTicks:(end-n.step)*STEP,note:p.pitch,velocity:80,channel:0,
      provenance:{kind:n.origin??'authored-cartridge-position',cartridgeId:v.cartridge.id,position:n.position,label:p.label,...(n.midiRef?{midiRef:n.midiRef}:{})}};
  });
  return {schema:'haunted-phonograph/resolved-performance/v1',ppq:PPQ,tempoBpm:v.tempoBpm,endTick:v.bars*STEPS_PER_BAR*STEP,
    mutation:{law:'literal-cartridge-position/v1',stream:null,seed:null},events,retainedUncertaintyRefs:[]};
}
export const instrumentMidi=v=>encodeMidiBytes(resolveInstrument(v));
export const instrumentJson=v=>JSON.stringify(normalizeInstrument(v),null,2)+'\n';

// Pitch-preserving notation proposal: source is never mutated, each alternate
// is listed, and the caller must explicitly choose to adopt the proposed positions.
export function translateInstrument(source,target){
  const v=normalizeInstrument(source),dest=normalizeCartridge(target),p=resolveInstrument(v);
  const choices=p.events.map((e,i)=>{
    const options=dest.positions.filter(x=>x.pitch===e.note);
    if(!options.length)fail('Target has no '+noteName(e.note)+' at step '+(v.notes[i].step+1)+'. Original unchanged.');
    return {step:v.notes[i].step,pitch:e.note,candidates:options.map(x=>x.id),proposed:options[0].id};
  });
  const translated=normalizeInstrument({...v,cartridge:dest,notes:v.notes.map((n,i)=>({...n,position:choices[i].proposed}))});
  return {score:translated,choices};
}
export async function instrumentReceipt(value){
  const s=normalizeInstrument(value),performance=resolveInstrument(s);
  return {schema:'haunted-phonograph/instrument-receipt/v1',
    scoreSha256:await hashTabBytes(utf8.encode(instrumentJson(s))),
    cartridgeSha256:await hashTabBytes(utf8.encode(JSON.stringify(s.cartridge))),
    performanceSha256:await hashTabBytes(utf8.encode(JSON.stringify(performance))),
    midiSha256:await hashTabBytes(instrumentMidi(s)),eventCount:performance.events.length};
}
