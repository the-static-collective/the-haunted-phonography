import {normalizeTab,resolveTab,fingeringCandidates,STEPS_PER_BAR} from './tab.mjs';
import {cellKey} from './tab-regions.mjs';
import {reserveAnswerBars} from './tab-answer.mjs';
import {createProposal,deepFreeze} from './provenance-core.mjs';
import {propagateRingWeb,webCanonicalHash} from './ring-web.mjs';

const issued=new WeakMap();
const offsets=[-5,-2,2,5,7];

function selectedEvents(tab,cells){
  if(!Array.isArray(cells)||cells.some(c=>!Number.isInteger(c.string)||!Number.isInteger(c.step)||
    c.string<0||c.string>=tab.tuning.length||c.step<0||c.step>=tab.bars*STEPS_PER_BAR))
    throw new RangeError('Select cells inside the original tab.');
  const keys=new Set(cells.map(cellKey));
  const events=resolveTab(tab).events.filter(e=>keys.has(cellKey({step:e.tick/240,string:e.channel})));
  if(events.length!==4)throw new RangeError('Haunt needs exactly four notes. Try the first four notes of the demo.');
  if(events.slice(1).some((e,i)=>e.tick!==events[i].tick+events[i].durationTicks))
    throw new RangeError('Haunt needs four consecutive, non-overlapping notes without gaps.');
  if(events.reduce((sum,e)=>sum+e.durationTicks,0)>16*240)
    throw new RangeError('Select a four-note phrase no longer than two bars.');
  return events;
}

export async function draftRing(value,cells,destination,variation=1){
  const tab=normalizeTab(value),target=normalizeTab(destination);
  if(!Number.isInteger(variation)||variation<1||variation>99)
    throw new RangeError('Choose a variation number from 1 to 99.');
  if(tab.tempoBpm!==target.tempoBpm||tab.instrument!==target.instrument||
      !tab.tuning.every((n,i)=>n===target.tuning[i]))
    throw new RangeError('Answer track needs the same tuning and tempo.');
  const events=selectedEvents(tab,cells);
  const pitches=events.map(e=>e.note), durationsQuarter=events.map(e=>e.durationTicks/480);
  const allowedOffsets=offsets.filter(shift=>pitches.every(n=>n+shift>=0&&n+shift<=127&&
    fingeringCandidates(n+shift,target.tuning).length));
  if(!allowedOffsets.length)throw new RangeError('No RING displacement fits this tuning. Nothing changed.');
  const sourceHash=await webCanonicalHash(tab);
  const selectionHash=await webCanonicalHash(events);
  const score={
    schema:'haunted-phonograph/score/v1',sourceHash,
    observationRefs:{}, // Written music, not an acoustic observation.
    material:{motif:createProposal({subject:'motif-material',value:{pitches,durationsQuarter},
      parentRefs:[sourceHash,selectionHash],proposer:{id:'tab-phonograph'},
      policy:{id:'authored-tab-as-compositional-seed',version:'1'}})},
    role:'lead',
    mutation:{law:'interval-preserving-motif-displacement/v1',
      stream:'tab-phonograph/ring-displacement/v1',allowedOffsets}
  };
  const seed='tab-ring/v1:'+variation;
  const trace=await propagateRingWeb({score,seed});
  const start=reserveAnswerBars(target,Math.floor((events.at(-1).tick+events.at(-1).durationTicks-1)/240));
  let step=start;
  const notes=trace.finalState.pitches.map((pitch,i)=>{
    const length=trace.finalState.durationsQuarter[i]*2;
    if(!Number.isInteger(length)||length<1||length>8||step+length>start+16)
      throw new RangeError('This RING rhythm does not fit the tab grid. Nothing changed.');
    const original=events[i].provenance;
    const candidates=fingeringCandidates(pitch,target.tuning).sort((a,b)=>
      Number(a.string!==original.string)-Number(b.string!==original.string)||
      Math.abs(a.fret-original.fret)-Math.abs(b.fret-original.fret)||a.string-b.string||a.fret-b.fret);
    if(!candidates.length)throw new RangeError('RING pitch cannot be fingered in this tuning.');
    const n={step,...candidates[0],length};
    step+=length;return Object.freeze(n);
  });
  const draft=Object.freeze({kind:'ring',start,bars:Math.max(target.bars,(start+16)/8),
    notes:Object.freeze(notes),receipt:deepFreeze({schema:'haunted-phonograph/tab-ring-proposal/v1',
      status:'proposed',sourceHash,selectionHash,selection:events,score,trace,suggestedNotes:notes})
  });
  issued.set(draft,{source:JSON.stringify(tab),target:JSON.stringify(target)});
  return draft;
}

function verify(value,draft,destination){
  const tab=normalizeTab(value),target=normalizeTab(destination),bound=issued.get(draft);
  if(!bound)throw new TypeError('No live RING proposal.');
  if(bound.source!==JSON.stringify(tab)||bound.target!==JSON.stringify(target))
    throw new RangeError('The tab changed. Make another Haunt.');
  return target;
}
export function hearRing(value,draft,destination){
  const tab=verify(value,draft,destination);
  const performance=resolveTab({...tab,bars:2,notes:draft.notes.map(n=>({...n,step:n.step-draft.start,origin:'accepted-ring',ringRef:draft.receipt.trace.traceHash}))});
  return {...performance,events:performance.events.map(e=>({...e,
    provenance:{...e.provenance,kind:'proposed-ring'}}))};
}
export function keepRing(value,draft,destination){
  const target=verify(value,draft,destination);
  return normalizeTab({...target,bars:draft.bars,notes:[...target.notes,...draft.notes.map(n=>({...n,origin:'accepted-ring',ringRef:draft.receipt.trace.traceHash}))]});
}
