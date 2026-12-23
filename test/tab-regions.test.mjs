import {test} from 'node:test';
import assert from 'node:assert/strict';
import {blankTab,normalizeTab} from '../src/tab.mjs';
import {boxCells,clearCells,copyCells,pasteCells} from '../src/tab-regions.mjs';

const n=(string,step,fret,length=1)=>({string,step,fret,length});
const score=(...notes)=>normalizeTab({...blankTab(),notes});
const cell=(string,step)=>({string,step});

test('a reversed box includes both ends, across strings and bars',()=>{
  assert.deepEqual(boxCells(cell(3,8),cell(2,7)),[
    cell(2,7),cell(3,7),cell(2,8),cell(3,8)
  ]);
});

test('copy keeps the placement of chords, leading gaps, and note lengths',()=>{
  const tab=score(n(1,1,7,3),n(2,1,9,2),n(2,3,0,4),n(4,2,6));
  const copied=copyCells(tab,boxCells(cell(1,0),cell(2,3)));
  const pasted=pasteCells(tab,copied,cell(3,8));
  assert.deepEqual(pasted.notes.filter(n=>n.step>=8),[
    n(3,9,7,3),n(4,9,9,2),n(4,11,0,4)
  ]);
  assert.equal(tab.notes.length,4);
});

test('sparse selection copies only marked notes and paste overwrites only written cells',()=>{
  const tab=score(n(1,0,3),n(1,1,4),n(1,2,5),n(2,6,11),n(2,7,12),n(2,8,13));
  const marked=[cell(1,0),cell(1,2)];
  const pasted=pasteCells(tab,copyCells(tab,marked),cell(2,6));
  assert.deepEqual(pasted.notes.filter(n=>n.string===2),[n(2,6,3),n(2,7,12),n(2,8,5)]);
  assert.deepEqual(clearCells(tab,marked).notes,[n(1,1,4),n(2,6,11),n(2,7,12),n(2,8,13)]);
});

test('paste off the neck or beyond the last bar fails all at once',()=>{
  const tab=score(n(0,0,7),n(1,2,9));
  const copied=copyCells(tab,boxCells(cell(0,0),cell(1,2)));
  assert.throws(()=>pasteCells(tab,copied,cell(5,0)),/strings/i);
  assert.throws(()=>pasteCells(tab,copied,cell(0,14)),/bars/i);
  assert.deepEqual(tab.notes,[n(0,0,7),n(1,2,9)]);
});

test('copying blank cells is empty; clearing blank cells leaves the score alone',()=>{
  const tab=score(n(0,0,7));
  assert.deepEqual(copyCells(tab,[cell(0,2)]),[]);
  assert.deepEqual(clearCells(tab,[cell(0,2)]),tab);
});
