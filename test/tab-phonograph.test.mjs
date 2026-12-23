import {test} from 'node:test';
import assert from 'node:assert/strict';
import {blankTab, resolveTab, normalizeTab, editTab, fingeringCandidates, makeTabExport} from '../src/tab.mjs';
import {encodeMidi, encodeMidiBytes} from '../src/midi.mjs';

test('authored coordinates project directly; an unison keeps both strings', () => {
  let s = blankTab();
  s = editTab(s,{step:0,string:0,fret:0,length:4});
  s = editTab(s,{step:0,string:1,fret:5,length:1});
  s = editTab(s,{step:2,string:0,fret:2,length:2});
  const performance = resolveTab(s);
  assert.deepEqual(performance.events.map(({tick,note,channel,durationTicks}) =>
    [tick,note,channel,durationTicks]), [[0,64,0,480],[0,64,1,240],[480,66,0,480]]);
  assert.equal(performance.events[1].provenance.fret,5);
  assert.equal(performance.events[1].provenance.kind,'authored-fingering');
  assert.equal(s.notes[0].length,4);
  assert.equal(performance.endTick,3840);
  assert.deepEqual(encodeMidiBytes(performance),new Uint8Array(encodeMidi(performance)));
  const bytes=Buffer.from(encodeMidiBytes(performance)).toString('hex');
  assert.match(bytes,/90405000914050/);
  assert.match(bytes,/9640ff2f00$/); // 2880 ticks of trailing rest in the two bars.
});

test('alternate tuning and a different fret change only what the musician specified', () => {
  let s = blankTab();
  s.tuning[5] = 38;
  s = editTab(s,{step:1,string:5,fret:12,length:1});
  assert.deepEqual(resolveTab(s).events.map(x=>[x.tick,x.note]),[[240,50]]);
  assert.deepEqual(fingeringCandidates(64,[64,59,55,50,45,40]).slice(0,3),
    [{string:0,fret:0},{string:1,fret:5},{string:2,fret:9}]);
  assert.deepEqual(fingeringCandidates(127,s.tuning),[]);
});

test('invalid file data is rejected rather than silently dropping a note', () => {
  const s=blankTab();
  const note={step:0,string:0,fret:7,length:1};
  assert.throws(()=>normalizeTab({...s,notes:[note,note]}),/Duplicate/);
  assert.throws(()=>editTab(s,{...note,fret:25}),/fret/);
  assert.throws(()=>normalizeTab({...s,notes:[{...note,step:16}]}),/step/);
  assert.throws(()=>normalizeTab({...s,tuning:[108,59,55,50,45,40]}),/tuning/);
});

test('replay and export receipt are byte-stable and bind the authored score', async () => {
  let s=editTab(blankTab(),{step:0,string:3,fret:7,length:1});
  const first=await makeTabExport(s);
  const second=await makeTabExport(JSON.parse(first.tabJson));
  assert.deepEqual(first,second);
  assert.equal(first.receipt.eventCount,1);
  assert.match(first.receipt.tabSha256,/^[a-f0-9]{64}$/);
  assert.notEqual(first.receipt.midiSha256,(await makeTabExport(blankTab())).receipt.midiSha256);
});
