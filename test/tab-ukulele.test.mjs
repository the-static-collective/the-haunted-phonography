import {test} from 'node:test';
import assert from 'node:assert/strict';
import {blankTab, demoTab, editTab, normalizeTab, resolveTab, retab,
  UKULELE_TUNINGS, makeTabExport, fingeringCandidates} from '../src/tab.mjs';
import {boxCells,copyCells,pasteCells,clearCells} from '../src/tab-regions.mjs';

test('high-G uke is re-entrant, not a four-string guitar with a low G',()=>{
  assert.deepEqual(blankTab('ukulele').tuning,[69,64,60,67]);
  assert.deepEqual(UKULELE_TUNINGS.lowG,[69,64,60,55]);
  assert.deepEqual(UKULELE_TUNINGS.baritone,[64,59,55,50]);
  const s=blankTab('ukulele');
  s.notes=s.tuning.map((_,string)=>({string,fret:0,step:0,length:2}));
  assert.deepEqual(resolveTab(s).events.map(n=>[n.note,n.channel]),[[69,0],[64,1],[60,2],[67,3]]);
  assert.deepEqual(fingeringCandidates(67,s.tuning),[{string:1,fret:3},{string:2,fret:7},{string:3,fret:0}]);
});

test('uke recognises four strings throughout editing, selection and paste',()=>{
  const s=editTab(blankTab('ukulele'),{string:3,step:0,fret:4,length:2});
  const copied=copyCells(s,boxCells({string:3,step:0},{string:3,step:1}));
  const pasted=pasteCells(s,copied,{string:2,step:4});
  assert.deepEqual(pasted.notes,[{step:0,string:3,fret:4,length:2},{step:4,string:2,fret:4,length:2}]);
  const chord=demoTab('ukulele');
  const chordClip=copyCells(chord,boxCells({string:0,step:0},{string:3,step:0}));
  assert.throws(()=>pasteCells(s,chordClip,{string:1,step:0}),/strings/i);
  assert.throws(()=>editTab(s,{string:4,step:0,fret:4,length:1}),/string/i);
  assert.throws(()=>clearCells(s,[{string:4,step:0}]),/inside/i);
});

test('guitar files remain untagged; uke MIDI and tab export come from the same four rows',async()=>{
  const guitar=demoTab();
  assert.equal(Object.hasOwn(normalizeTab(guitar),'instrument'),false);
  assert.throws(()=>normalizeTab({...guitar,instrument:'ukulele'}),/four|4 tuning/i);
  const uke=demoTab('ukulele');
  const bundle=await makeTabExport(uke);
  const reopened=JSON.parse(bundle.tabJson);
  assert.equal(reopened.instrument,'ukulele');
  assert.deepEqual(normalizeTab(reopened),uke);
  assert.equal(bundle.receipt.eventCount,uke.notes.length);
  assert.ok(Array.from(bundle.midi.slice(0,4)).every((n,i)=>n===[77,84,104,100][i]));
  assert.deepEqual((await makeTabExport(reopened)).midi,bundle.midi);
});

test('Keep pitches moves high G to an available fret in low G without flattening the chord',()=>{
  const s=editTab(blankTab('ukulele'),{string:3,step:0,fret:0,length:2});
  const switched=retab(s,UKULELE_TUNINGS.lowG);
  assert.deepEqual(switched.notes,[{string:3,step:0,fret:12,length:2}]);
  assert.deepEqual(resolveTab(switched).events.map(n=>[n.note,n.tick,n.durationTicks]),[[67,0,480]]);
  assert.equal(switched.instrument,'ukulele');
});
