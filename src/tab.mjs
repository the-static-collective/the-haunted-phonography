// Authored tablature is not an observation about where a recorded note was played.
import {encodeMidiBytes} from './midi.mjs';

export const STANDARD_TUNING = Object.freeze([64,59,55,50,45,40]);
// Presets are in tab-display order: string 1 first, bass-side last.
// A re-entrant uke does not descend in pitch all the way down the grid.
export const TUNING_PRESETS = Object.freeze({
  standard:STANDARD_TUNING,
  dropD:Object.freeze([64,59,55,50,45,38]),
  dadgad:Object.freeze([62,57,55,50,45,38]),
  cgcegc:Object.freeze([60,55,52,48,43,36]),
  cgcegd:Object.freeze([62,55,52,48,43,36]),
  cgcgce:Object.freeze([64,60,55,48,43,36])
});
export const UKULELE_TUNINGS = Object.freeze({
  highG:Object.freeze([69,64,60,67]),
  lowG:Object.freeze([69,64,60,55]),
  baritone:Object.freeze([64,59,55,50])
});
const defaults = Object.freeze({guitar:STANDARD_TUNING,ukulele:UKULELE_TUNINGS.highG});
export const STEPS_PER_BAR = 8;
export const MAX_BARS = 16;
export const MAX_FRET = 24;
const SCHEMA = 'haunted-phonograph/tab/v1';
const PPQ = 480;
const STEP = PPQ / 2;
const finiteInt = (v,min,max) => Number.isInteger(v) && v>=min && v<=max;
function requireRange(v,min,max,field) {
  if (!finiteInt(v,min,max)) throw new TypeError(`Invalid ${field}: use ${min}–${max}.`);
  return v;
}

function defaultTuning(instrument) {
  if(!Object.hasOwn(defaults,instrument)) throw new TypeError('Unknown tab instrument.');
  return defaults[instrument];
}

export function blankTab(instrument='guitar') {
  return {schema:SCHEMA,...(instrument==='ukulele'?{instrument}:{}),
    tempoBpm:100,bars:2,tuning:[...defaultTuning(instrument)],notes:[]};
}

export function normalizeTab(value) {
  if (value?.schema!==SCHEMA) throw new TypeError('This is not a Tab Phonograph score.');
  const instrument=value.instrument??'guitar';
  const strings=defaultTuning(instrument).length;
  const bars = requireRange(value.bars,1,MAX_BARS,'bars');
  const tempoBpm = requireRange(value.tempoBpm,35,300,'tempo');
  if (!Array.isArray(value.tuning) || value.tuning.length!==strings) throw new TypeError(`Use ${strings} tuning notes for this instrument.`);
  const tuning=Array.from(value.tuning,n=>requireRange(n,0,127-MAX_FRET,'tuning note'));
  if (!Array.isArray(value.notes) || value.notes.length>bars*STEPS_PER_BAR*strings)
    throw new TypeError('Invalid note list.');
  const seen=new Set();
  const notes=Array.from(value.notes,row=>{
    const step=requireRange(row?.step,0,bars*STEPS_PER_BAR-1,'step');
    const string=requireRange(row?.string,0,strings-1,'string');
    const fret=requireRange(row?.fret,0,MAX_FRET,'fret');
    const length=requireRange(row?.length,1,8,'duration');
    const key=step*6+string;
    if (seen.has(key)) throw new TypeError('Duplicate note in a tab cell.');
    seen.add(key);
    let origin=row.origin==='accepted-answer'?{origin:row.origin}:{};
    if(row.origin==='accepted-ring'){
      if(typeof row.ringRef!=='string'||!/^sha256:[a-f0-9]{64}$/.test(row.ringRef))
        throw new TypeError('A kept RING note needs its trace reference.');
      origin={origin:row.origin,ringRef:row.ringRef};
    }
    if(row.origin==='accepted-midi'){
      if(typeof row.midiRef!=='string'||!/^sha256:[a-f0-9]{64}$/.test(row.midiRef))throw new TypeError('Kept MIDI note needs its source hash.');
      origin={origin:row.origin,midiRef:row.midiRef};
    }
    return {step,string,fret,length,...origin};
  }).sort((a,b)=>a.step-b.step || a.string-b.string);
  return {schema:SCHEMA,...(instrument==='ukulele'?{instrument}:{}),tempoBpm,bars,tuning,notes};
}

export function editTab(value, change) {
  const {step,string,fret,length,origin,ringRef,midiRef}=change;
  requireRange(step,0,value.bars*STEPS_PER_BAR-1,'step');
  requireRange(string,0,value.tuning.length-1,'string');
  const notes=value.notes.filter(n=>n.step!==step || n.string!==string);
  if (fret!==null) notes.push({step,string,fret,length,origin,ringRef,midiRef});
  return normalizeTab({...value,notes});
}

function positions(pitch, open) {
  return open.flatMap((note,string)=>{
    const fret=pitch-note;
    return finiteInt(fret,0,MAX_FRET)?[{string,fret}]:[];
  });
}

export function fingeringCandidates(pitch,tuning) {
  requireRange(pitch,0,127,'pitch');
  return positions(pitch,normalizeTab({...blankTab(tuning?.length===4?'ukulele':'guitar'),tuning}).tuning);
}

export const pitchAt = (tab,string,fret) => tab.tuning[string]+fret;

export function resolveTab(value) {
  const tab=normalizeTab(value);
  const limit=tab.bars*STEPS_PER_BAR;
  const next=Array(tab.tuning.length).fill(limit);
  const events=tab.notes.toReversed().map(n=>{
    const end=Math.min(n.step+n.length,next[n.string]);
    next[n.string]=n.step;
    const note=pitchAt(tab,n.string,n.fret);
    return {
      tick:n.step*STEP,durationTicks:(end-n.step)*STEP,note,velocity:n.origin==='accepted-ring'?88:80,channel:n.string,
      provenance:{kind:n.origin??'authored-fingering',string:n.string,fret:n.fret,openPitch:tab.tuning[n.string],...(n.ringRef?{ringRef:n.ringRef}:{}),...(n.midiRef?{midiRef:n.midiRef}:{})}
    };
  }).reverse();
  return {
    schema:'haunted-phonograph/resolved-performance/v1',ppq:PPQ,tempoBpm:tab.tempoBpm,
    endTick:limit*STEP,mutation:{law:'literal-tab-tuning/v1',stream:null,seed:null},
    events,retainedUncertaintyRefs:[]
  };
}

// Search for a complete, exact placement before replacing any notation.
// A position remains occupied until the *sounding* note ends, not simply
// until the next onset. Respect duplicate pitches in a chord.
export function retab(value, tuning) {
  const source=normalizeTab(value);
  const target=normalizeTab({...source,tuning,notes:[]});
  if (target.tuning.every((pitch,i)=>pitch===source.tuning[i])) return source;

  const input=resolveTab(source).events.map(e=>{
    const step=e.tick/STEP,length=e.durationTicks/STEP;
    const {string,fret}=e.provenance;
    const candidates=positions(e.note,target.tuning).sort((a,b)=>
      Number(a.string!==string)-Number(b.string!==string) ||
      Math.abs(a.fret-fret)-Math.abs(b.fret-fret) || a.fret-b.fret || a.string-b.string);
    if(!candidates.length) {
      throw new RangeError(`Can't keep pitch ${e.note} in bar ${Math.floor(step/STEPS_PER_BAR)+1} (step ${step%STEPS_PER_BAR+1}) within frets 0–${MAX_FRET}. Tab unchanged.`);
    }
    return {step,length,candidates,origin:e.provenance.kind,ringRef:e.provenance.ringRef,midiRef:e.provenance.midiRef};
  }).sort((a,b)=>a.step-b.step || a.candidates.length-b.candidates.length);

  const failed=new Set(), busy=Array(target.tuning.length).fill(0), out=[];
  let work=0;
  function assign(i) {
    if(i===input.length) return true;
    const {step,length,candidates,origin,ringRef,midiRef}=input[i];
    const key=i+'|'+busy.map(end=>end>step?end:0).join(',');
    if(failed.has(key)) return false;
    if(++work>50000) {
      throw new RangeError('This switch has too many fingering combinations to check quickly. Tab unchanged.');
    }
    for(const p of candidates) {
      const previous=busy[p.string];
      if(previous>step) continue;
      busy[p.string]=step+length;
      out.push({step,length,...p,origin,ringRef,midiRef});
      if(assign(i+1)) return true;
      out.pop();
      busy[p.string]=previous;
    }
    failed.add(key);
    return false;
  }
  if(!assign(0)) {
    throw new RangeError("Can't fit all overlapping notes on distinct strings in that tuning. Tab unchanged.");
  }
  return normalizeTab({...target,notes:out});
}

export async function hashTabBytes(bytes) {
  const digest=await globalThis.crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
}

export async function makeTabExport(value) {
  const tab=normalizeTab(value);
  const performance=resolveTab(tab);
  const tabJson=JSON.stringify(tab,null,2)+'\n';
  const utf8=new TextEncoder();
  const midi=encodeMidiBytes(performance);
  const [tabSha256,performanceSha256,midiSha256]=await Promise.all([
    hashTabBytes(utf8.encode(tabJson)),hashTabBytes(utf8.encode(JSON.stringify(performance))),hashTabBytes(midi)
  ]);
  return {
    tabJson,midi,receipt:{schema:'haunted-phonograph/tab-receipt/v1',tabSha256,performanceSha256,
      midiSha256,eventCount:performance.events.length,projection:'smf-type-0'}
  };
}

export function demoTab(instrument='guitar') {
  if(instrument==='ukulele') {
    // An original two-bar C–Am–F–G7 sketch, voiced on a high-G uke.
    const shapes=[[3,0,0,0],[0,0,0,2],[0,1,0,2],[2,1,2,0]];
    const notes=shapes.flatMap((shape,beat)=>
      shape.map((fret,string)=>({step:beat*4,string,fret,length:3})));
    notes.push({step:3,string:0,fret:5,length:1},{step:7,string:0,fret:3,length:1},
      {step:11,string:0,fret:0,length:1},{step:15,string:0,fret:2,length:1});
    return normalizeTab({...blankTab(instrument),tempoBpm:95,notes});
  }
  return normalizeTab({...blankTab(instrument),notes:[
    [0,3,7,1],[1,3,9,1],[2,2,7,1],[3,2,9,2],[5,3,9,1],[6,3,7,2],
    [8,4,9,1],[9,4,7,1],[10,3,7,2],[12,1,5,2],[12,2,6,2],[12,3,7,2]
  ].map(([step,string,fret,length])=>({step,string,fret,length}))});
}
