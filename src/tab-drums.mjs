// The tab runs at eighths; a beat uses a sixteenth-note grid on the same clock.
import {MAX_BARS,resolveTab} from './tab.mjs';

export const DRUM_STEPS=16;
export const DRUM_CHANNEL=9; // GM percussion is channel 10 (zero-based 9).
export const KIT=Object.freeze([
  Object.freeze({id:'kick',label:'Kick',note:36}),
  Object.freeze({id:'snare',label:'Snare',note:38}),
  Object.freeze({id:'hat',label:'Hat',note:42}),
  Object.freeze({id:'tom',label:'Grave Tom',note:45}),
  Object.freeze({id:'bell',label:'Séance Bell',note:56}),
]);
const index=new Map(KIT.map((voice,i)=>[voice.id,i]));
const strength=new Set(['ghost','hit','accent']);
const velocities={ghost:38,hit:92,accent:120};

export function normalizeDrums(value) {
  if(!Number.isInteger(value?.bars)||value.bars<1||value.bars>MAX_BARS||
     !Array.isArray(value.hits)||value.hits.length>value.bars*DRUM_STEPS*KIT.length)
    throw new TypeError('Invalid drum grid.');
  const seen=new Set();
  const hits=value.hits.map(hit=>{
    const {step,voice,level}=hit??{};
    const row=index.get(voice);
    if(row===undefined||!Number.isInteger(step)||step<0||step>=value.bars*DRUM_STEPS||!strength.has(level))
      throw new TypeError('Invalid drum hit.');
    const key=step*KIT.length+row;
    if(seen.has(key)) throw new TypeError('Duplicate drum hit.');
    seen.add(key);
    return {step,voice,level};
  }).sort((a,b)=>a.step-b.step||index.get(a.voice)-index.get(b.voice));
  return {bars:value.bars,hits};
}

export function editDrums(value,change) {
  const {step,voice,level}=change;
  const hits=value.hits.filter(h=>h.step!==step||h.voice!==voice);
  if(level!==null) hits.push({step,voice,level});
  return normalizeDrums({...value,hits});
}

const beat={
  kick:[[0,'accent'],[6,'hit'],[10,'hit']],
  snare:[[4,'accent'],[11,'ghost'],[12,'hit']],
  hat:[[0,'hit'],[2,'ghost'],[4,'hit'],[6,'ghost'],[8,'hit'],[10,'ghost'],[12,'hit'],[14,'hit']],
  tom:[[15,'ghost']],
  bell:[[14,'ghost']]
};
function seance(bars) {
  const hits=[];
  for(let offset=0;offset<bars*DRUM_STEPS;offset+=32){
    for(const shift of [0,16])for(const [voice,cells] of Object.entries(beat))
      for(const [step,level] of cells)hits.push({step:offset+shift+step,voice,level});
    hits.push({step:offset+31,voice:'bell',level:'accent'});
  }
  return normalizeDrums({bars,hits:hits.filter(h=>h.step<bars*DRUM_STEPS)});
}
export function seedDrums(value,bars=value?.bars) {
  const part=normalizeDrums(value);
  if(part.hits.length) throw new RangeError('The drum track already has hits. Clear it first to load the Séance beat.');
  return seance(Math.max(2,part.bars,bars));
}

function isSeance(part) {
  const written=JSON.stringify(part.hits);
  return written===JSON.stringify(seance(part.bars).hits)||
    written===JSON.stringify(seance(Math.min(2,part.bars)).hits);
}

export function canFillDrums(value,bars) {
  if(!value||!value.hits.length)return false;
  return value.bars<bars||(isSeance(value)&&value.hits.length!==seance(value.bars).hits.length);
}

export function fillDrums(value,bars,{presetOnly=false}={}) {
  const part=normalizeDrums(value);
  const target=Math.max(part.bars,bars);
  if(!Number.isInteger(target)||target>MAX_BARS)throw new RangeError('Too many drum bars.');
  if(!part.hits.length)return part;
  if(isSeance(part))return seance(target);
  if(presetOnly||part.bars===target)return part;
  const hits=[...part.hits], width=part.bars*DRUM_STEPS;
  for(let offset=width;offset<target*DRUM_STEPS;offset+=width)
    for(const hit of part.hits)if(offset+hit.step<target*DRUM_STEPS)
      hits.push({...hit,step:offset+hit.step});
  return normalizeDrums({bars:target,hits});
}

export function resolveDrums(value,lead) {
  const drums=normalizeDrums(value), performance=resolveTab(lead), stepTicks=performance.ppq/4;
  return {...performance,endTick:drums.bars*DRUM_STEPS*stepTicks,events:drums.hits.map(({step,voice,level})=>({
    tick:step*stepTicks,durationTicks:stepTicks,note:KIT[index.get(voice)].note,
    velocity:velocities[level],channel:DRUM_CHANNEL,provenance:{kind:'authored-drum-hit',track:'drums',voice,level}
  }))};
}
