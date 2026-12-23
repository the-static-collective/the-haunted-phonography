import {test} from 'node:test';
import assert from 'node:assert/strict';
import {blankTab, demoTab, editTab, normalizeTab, resolveTab, retab, UKULELE_TUNINGS} from '../src/tab.mjs';
import {boxCells,copyCells,pasteCells} from '../src/tab-regions.mjs';
import {draftAnswer,hearAnswer,keepAnswer} from '../src/tab-answer.mjs';

const cells=(start,end,last=5)=>boxCells({step:start,string:0},{step:end,string:last});
const make=(notes,bars=2)=>normalizeTab({...blankTab(),notes,bars});
const shot=(step,fret,length=1)=>({step,fret,length,string:0});

test('the two-bar ghost replies to the selected rhythm but changes the ending',()=>{
  const tab=make([shot(0,2),shot(2,4),shot(3,7,2),shot(6,5,2)]);
  const before=JSON.stringify(tab);
  const ghost=draftAnswer(tab,cells(0,7));
  assert.equal(ghost.start,8);
  assert.equal(ghost.bars,3);
  assert.deepEqual(ghost.notes.map(n=>[n.step,n.length]),[[8,1],[10,1],[11,2],[14,2]]);
  assert.deepEqual(ghost.notes.slice(0,2).map(n=>n.fret),[2,4]);
  assert.notEqual(ghost.notes.at(-1).fret,5);
  assert.ok(hearAnswer(tab,ghost).events.every(n=>n.provenance.kind==='proposed-answer'));
  assert.equal(hearAnswer(tab,ghost).endTick,3840);
  assert.equal(JSON.stringify(tab),before);
  assert.deepEqual(draftAnswer(tab,cells(0,7)),ghost);
});

test('Keep adds only the approved reply with provenance; stale proposals do not overwrite edits',()=>{
  const tab=make([shot(0,2),shot(2,4),shot(3,7,2),shot(6,5,2),shot(9,12)],4);
  const ghost=draftAnswer(tab,cells(0,7));
  assert.equal(ghost.start,16);
  const kept=keepAnswer(tab,ghost);
  assert.deepEqual(kept.notes.slice(0,tab.notes.length),tab.notes);
  assert.equal(kept.notes.length,tab.notes.length+ghost.notes.length);
  assert.equal(kept.notes.at(-1).origin,'accepted-answer');
  assert.equal(resolveTab(kept).events.at(-1).provenance.kind,'accepted-answer');
  const clip=copyCells(kept,cells(16,23));
  assert.equal(pasteCells(tab,clip,{string:0,step:16}).notes.at(-1).origin,'accepted-answer');
  const edited=editTab(tab,shot(23,1));
  assert.throws(()=>keepAnswer(edited,ghost),/changed/i);
  assert.throws(()=>keepAnswer(tab,{...ghost}),/proposal/i);
});

test('answer works on uke and retains accepted-note origin through a tuning change',()=>{
  const tab=demoTab('ukulele');
  const ghost=draftAnswer(tab,cells(0,7,3));
  const kept=keepAnswer(tab,ghost);
  assert.ok(ghost.notes.every(n=>n.string<4));
  assert.equal(kept.instrument,'ukulele');
  const retuned=retab(kept,UKULELE_TUNINGS.lowG);
  assert.equal(retuned.notes.filter(n=>n.origin==='accepted-answer').length,ghost.notes.length);
});

test('empty and oversized calls refuse, and there is no wraparound past the last bar',()=>{
  const tab=make([shot(0,1),shot(1,3),shot(118,5),shot(119,6)],16);
  assert.throws(()=>draftAnswer(tab,cells(2,4)),/two distinct/i);
  assert.throws(()=>draftAnswer(tab,cells(0,16)),/two bars/i);
  assert.throws(()=>draftAnswer(tab,cells(118,119)),/room/i);
});
