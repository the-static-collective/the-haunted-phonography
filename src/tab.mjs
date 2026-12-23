// Authored tablature is not an observation about where a recorded note was played.
import {encodeMidiBytes} from './midi.mjs';

export const STANDARD_TUNING = Object.freeze([64,59,55,50,45,40]);
// Presets are stored from the highest (string 1) to lowest string.
export const TUNING_PRESETS = Object.freeze({
  standard:STANDARD_TUNING,
  dropD:Object.freeze([64,59,55,50,45,38]),
  dadgad:Object.freeze([62,57,55,50,45,38]),
  cgcegc:Object.freeze([60,55,52,48,43,36]),
  cgcegd:Object.freeze([62,55,52,48,43,36]),
  cgcgce:Object.freeze([64,60,55,48,43,36])
});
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

export const blankTab = () => ({
  schema:SCHEMA, tempoBpm:100, bars:2, tuning:[...STANDARD_TUNING], notes:[]
});

export function normalizeTab(value) {
  if (value?.schema!==SCHEMA) throw new TypeError('This is not a Tab Phonograph score.');
  const bars = requireRange(value.bars,1,MAX_BARS,'bars');
  const tempoBpm = requireRange(value.tempoBpm,35,300,'tempo');
  if (!Array.isArray(value.tuning) || value.tuning.length!==6) throw new TypeError('Use six tuning notes.');
  const tuning=Array.from(value.tuning,n=>requireRange(n,0,127-MAX_FRET,'tuning note'));
  if (!Array.isArray(value.notes) || value.notes.length>bars*STEPS_PER_BAR*6)
    throw new TypeError('Invalid note list.');
  const seen=new Set();
  const notes=Array.from(value.notes,row=>{
    const step=requireRange(row?.step,0,bars*STEPS_PER_BAR-1,'step');
    const string=requireRange(row?.string,0,5,'string');
    const fret=requireRange(row?.fret,0,MAX_FRET,'fret');
    const length=requireRange(row?.length,1,8,'duration');
    const key=step*6+string;
    if (seen.has(key)) throw new TypeError('Duplicate note in a tab cell.');
    seen.add(key);
    return {step,string,fret,length};
  }).sort((a,b)=>a.step-b.step || a.string-b.string);
  return {schema:SCHEMA,tempoBpm,bars,tuning,notes};
}

export function editTab(value, change) {
  const {step,string,fret,length}=change;
  requireRange(step,0,value.bars*STEPS_PER_BAR-1,'step');
  requireRange(string,0,5,'string');
  const notes=value.notes.filter(n=>n.step!==step || n.string!==string);
  if (fret!==null) notes.push({step,string,fret,length});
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
  return positions(pitch,normalizeTab({...blankTab(),tuning}).tuning);
}

export const pitchAt = (tab,string,fret) => tab.tuning[string]+fret;

export function resolveTab(value) {
  const tab=normalizeTab(value);
  const limit=tab.bars*STEPS_PER_BAR;
  const next=Array(6).fill(limit);
  const events=tab.notes.toReversed().map(n=>{
    const end=Math.min(n.step+n.length,next[n.string]);
    next[n.string]=n.step;
    const note=pitchAt(tab,n.string,n.fret);
    return {
      tick:n.step*STEP,durationTicks:(end-n.step)*STEP,note,velocity:80,channel:n.string,
      provenance:{kind:'authored-fingering',string:n.string,fret:n.fret,openPitch:tab.tuning[n.string]}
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
    return {step,length,candidates};
  }).sort((a,b)=>a.step-b.step || a.candidates.length-b.candidates.length);

  const failed=new Set(), busy=Array(6).fill(0), out=[];
  let work=0;
  function assign(i) {
    if(i===input.length) return true;
    const {step,length,candidates}=input[i];
    const key=i+'|'+busy.map(end=>end>step?end:0).join(',');
    if(failed.has(key)) return false;
    if(++work>50000) {
      throw new RangeError('This switch has too many fingering combinations to check quickly. Tab unchanged.');
    }
    for(const p of candidates) {
      const previous=busy[p.string];
      if(previous>step) continue;
      busy[p.string]=step+length;
      out.push({step,length,...p});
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

async function hash(bytes) {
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
    hash(utf8.encode(tabJson)),hash(utf8.encode(JSON.stringify(performance))),hash(midi)
  ]);
  return {
    tabJson,midi,receipt:{schema:'haunted-phonograph/tab-receipt/v1',tabSha256,performanceSha256,
      midiSha256,eventCount:performance.events.length,projection:'smf-type-0'}
  };
}

export function demoTab() {
  return normalizeTab({...blankTab(),notes:[
    [0,3,7,1],[1,3,9,1],[2,2,7,1],[3,2,9,2],[5,3,9,1],[6,3,7,2],
    [8,4,9,1],[9,4,7,1],[10,3,7,2],[12,1,5,2],[12,2,6,2],[12,3,7,2]
  ].map(([step,string,fret,length])=>({step,string,fret,length}))});
}
