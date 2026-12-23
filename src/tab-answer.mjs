// Tab Answer works on written notes only, unlike Field Answer's audio evidence.
// Replies are inspectable, in-memory proposals, not edits or source evidence.
import {MAX_BARS,MAX_FRET,normalizeTab,pitchAt,resolveTab,STEPS_PER_BAR} from './tab.mjs';
import {cellKey} from './tab-regions.mjs';

const replyBars=2;
const replySteps=replyBars*STEPS_PER_BAR;
const issued=new WeakMap();
const mode=(pitch)=>pitch%12;

function topAt(notes,step,tab) {
  return notes.filter(n=>n.step===step)
    .sort((a,b)=>pitchAt(tab,b.string,b.fret)-pitchAt(tab,a.string,a.fret)||a.string-b.string)[0];
}
function vary(tab,n,notes,preferred,near) {
  const open=tab.tuning[n.string],old=open+n.fret;
  const other=new Set(notes.filter(x=>x.step===n.step&&x!==n)
    .map(x=>pitchAt(tab,x.string,x.fret)));
  const choices=Array.from({length:MAX_FRET+1},(_,fret)=>fret).filter(fret=>
    fret!==n.fret && Math.abs(fret-n.fret)<=7 && !other.has(open+fret));
  choices.sort((a,b)=>{
    const at=open+a,bt=open+b;
    return Number(mode(at)!==preferred)-Number(mode(bt)!==preferred) ||
      Math.abs(at-near)-Math.abs(bt-near) || Math.abs(at-old)-Math.abs(bt-old) || a-b;
  });
  if(choices.length)n.fret=choices[0];
}
function authoredEnds(tab) {
  return resolveTab({...tab,bars:MAX_BARS}).events.map(e=>(e.tick+e.durationTicks)/240);
}

// Share the exact same placement/refusal rules with the native RING adapter.
export function reserveAnswerBars(target,to) {
  const ends=authoredEnds(target);
  let start=(Math.floor(to/STEPS_PER_BAR)+1)*STEPS_PER_BAR;
  while(start+replySteps<=MAX_BARS*STEPS_PER_BAR) {
    const blocked=target.notes.some((n,i)=>n.step<start+replySteps&&ends[i]>start);
    if(!blocked)break;
    start+=STEPS_PER_BAR;
  }
  if(start+replySteps>MAX_BARS*STEPS_PER_BAR)
    throw new RangeError('No room for two empty reply bars after this selection.');
  return start;
}

export function draftAnswer(value,cells,destination=value) {
  const tab=normalizeTab(value), target=normalizeTab(destination);
  if(tab.tempoBpm!==target.tempoBpm || tab.tuning.length!==target.tuning.length ||
     !tab.tuning.every((pitch,i)=>pitch===target.tuning[i]))
    throw new RangeError('The Answer track needs the original tuning and tempo.');
  if(!Array.isArray(cells)||!cells.length) throw new RangeError('Select a lick to answer.');
  if(cells.some(({string,step})=>!Number.isInteger(string)||string<0||string>=tab.tuning.length||
    !Number.isInteger(step)||step<0||step>=tab.bars*STEPS_PER_BAR)) {
    throw new RangeError('Select cells inside the written tab.');
  }
  const from=Math.min(...cells.map(c=>c.step)),to=Math.max(...cells.map(c=>c.step));
  if(to-from>=replySteps) throw new RangeError('Select a phrase no longer than two bars.');
  const selected=new Set(cells.map(cellKey));
  const sounding=new Map(resolveTab(tab).events.map(e=>[cellKey({step:e.tick/240,string:e.channel}),e]));
  const notes=tab.notes.filter(n=>selected.has(cellKey(n))).map(n=>{
    const step=n.step-from;
    const length=Math.min(sounding.get(cellKey(n)).durationTicks/240,replySteps-step);
    return {string:n.string,step,fret:n.fret,length};
  });
  const attacks=[...new Set(notes.map(n=>n.step))];
  if(attacks.length<2) throw new RangeError('Select notes with at least two distinct starts.');

  // Echo the phrasing. Move only the top voice in the last two attacks
  // (in a two-attack call the first attack stays as the echo).
  const opening=topAt(notes,attacks[0],tab),ending=topAt(notes,attacks.at(-1),tab);
  const startPitch=pitchAt(tab,opening.string,opening.fret),endPitch=pitchAt(tab,ending.string,ending.fret);
  const alternate=notes.find(n=>mode(pitchAt(tab,n.string,n.fret))!==mode(endPitch));
  const landingClass=alternate?mode(pitchAt(tab,alternate.string,alternate.fret)):mode(endPitch+10);
  vary(tab,ending,notes,landingClass,endPitch-2);
  if(attacks.length>2) {
    const approach=topAt(notes,attacks.at(-2),tab), landing=pitchAt(tab,ending.string,ending.fret);
    vary(tab,approach,notes,mode(startPitch)===mode(landing)?mode(landing+10):mode(startPitch),landing-2);
  }

  const start=reserveAnswerBars(target,to);
  const draft=Object.freeze({
    start,bars:Math.max(target.bars,(start+replySteps)/STEPS_PER_BAR),
    notes:Object.freeze(notes.map(n=>Object.freeze({...n,step:start+n.step})))
  });
  issued.set(draft,{source:JSON.stringify(tab),target:JSON.stringify(target)});
  return draft;
}

function confirmBase(value,draft) {
  const tab=normalizeTab(value),bound=issued.get(draft);
  if(!bound)throw new TypeError('No live Answer proposal.');
  if(JSON.stringify(tab)!==bound.source)throw new RangeError('The tab changed. Ask for a new reply.');
  return tab;
}

export function hearAnswer(value,draft) {
  const tab=confirmBase(value,draft);
  const performance=resolveTab({...tab,bars:replyBars,
    notes:draft.notes.map(n=>({...n,step:n.step-draft.start}))});
  return {...performance,events:performance.events.map(e=>({...e,
    provenance:{...e.provenance,kind:'proposed-answer'}}))};
}

export function keepAnswer(value,draft,destination=value) {
  confirmBase(value,draft);
  const target=normalizeTab(destination);
  if(JSON.stringify(target)!==issued.get(draft).target)
    throw new RangeError('The Answer track changed. Ask for a new reply.');
  return normalizeTab({...target,bars:draft.bars,notes:[...target.notes,
    ...draft.notes.map(n=>({...n,origin:'accepted-answer'}))]});
}
