// Clipboard coordinates are string/fret shapes, not inferred pitches.
import {normalizeTab, STEPS_PER_BAR} from './tab.mjs';

export const cellKey = ({step,string}) => step*6+string;

export function boxCells(a,b) {
  const out=[];
  for(let step=Math.min(a.step,b.step);step<=Math.max(a.step,b.step);step++) {
    for(let string=Math.min(a.string,b.string);string<=Math.max(a.string,b.string);string++) {
      out.push({string,step});
    }
  }
  return out;
}

function picked(tab,cells) {
  if(cells.some(({string,step})=>!Number.isInteger(string)||string<0||string>=tab.tuning.length||
       !Number.isInteger(step)||step<0||step>=tab.bars*STEPS_PER_BAR)) {
    throw new RangeError('Select cells inside the tab.');
  }
  return new Set(cells.map(cellKey));
}

export function copyCells(value,cells) {
  const tab=normalizeTab(value);
  if(!cells.length) return [];
  const selected=picked(tab,cells);
  const start=Math.min(...cells.map(c=>c.step)),top=Math.min(...cells.map(c=>c.string));
  return tab.notes.filter(n=>selected.has(cellKey(n))).map(n=>({
    step:n.step-start,string:n.string-top,fret:n.fret,length:n.length
  }));
}

export function clearCells(value,cells) {
  const tab=normalizeTab(value),selected=picked(tab,cells);
  return {...tab,notes:tab.notes.filter(n=>!selected.has(cellKey(n)))};
}

export function pasteCells(value,clip,at) {
  const tab=normalizeTab(value);
  picked(tab,[at]);
  const incoming=clip.map(n=>({...n,step:at.step+n.step,string:at.string+n.string}));
  if(incoming.some(n=>n.string<0||n.string>=tab.tuning.length))
    throw new RangeError('Paste would run past the strings. Pick a higher string. Tab unchanged.');
  if(incoming.some(n=>n.step<0||n.step>=tab.bars*STEPS_PER_BAR))
    throw new RangeError('Paste would run past the bars. Add a bar or paste earlier. Tab unchanged.');
  const keys=new Set(incoming.map(cellKey));
  return normalizeTab({...tab,notes:[...tab.notes.filter(n=>!keys.has(cellKey(n))),...incoming]});
}
