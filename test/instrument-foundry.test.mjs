import test from 'node:test';
import assert from 'node:assert/strict';
import {BUILTIN_CARTRIDGES,normalizeCartridge,makeCartridge,blankInstrument,editInstrument,resolveInstrument,translateInstrument,normalizeInstrument,
  instrumentReceipt,instrumentMidi,instrumentJson} from '../src/instrument-foundry.mjs';
const [harp,kazoo,bass]=BUILTIN_CARTRIDGES;
test('Richter blow/draw and conventional available semitone bends are explicit positions',()=>{
  const notes=Object.fromEntries(harp.positions.map(p=>[p.id,p.pitch]));
  assert.deepEqual(Array.from({length:10},(_,i)=>notes['b'+(i+1)]),[60,64,67,72,76,79,84,88,91,96]);
  assert.deepEqual(Array.from({length:10},(_,i)=>notes['d'+(i+1)]),[62,67,71,74,77,81,83,86,89,93]);
  assert.equal(notes['d3-bend3'],68);assert.equal(notes['b10-bend2'],94);
  assert.equal(notes['d5-bend1'],undefined);assert.equal(notes['b7-bend1'],undefined);
  assert.equal(bass.positions.find(p=>p.id==='s4f0').pitch,28);
});
test('one authored cartridge melody resolves to real MIDI with duration and pitch',async()=>{
  let s=blankInstrument(harp);
  s=editInstrument(s,0,'b4',2);s=editInstrument(s,1,'d4',3);
  const p=resolveInstrument(s);
  assert.deepEqual(p.events.map(e=>[e.tick,e.durationTicks,e.note]),[[0,240,72],[240,720,74]]);
  const midi=instrumentMidi(s);assert.equal(new TextDecoder().decode(midi.subarray(0,4)),'MThd');
  assert.ok(midi.some((v,i)=>v===0x90&&midi[i+1]===72));
  const receipt=await instrumentReceipt(s);
  assert.deepEqual(receipt,await instrumentReceipt(normalizeInstrument(JSON.parse(instrumentJson(s)))));
});
test('notation crossing preserves pitch, tick, timing; distinct positions become explicit options',()=>{
  let s=blankInstrument(kazoo);s=editInstrument(s,0,'p67',2);s=editInstrument(s,2,'p72',1);
  const source=instrumentJson(s),p=translateInstrument(s,harp);
  assert.equal(instrumentJson(s),source);
  assert.deepEqual(p.choices[0].candidates,['d2','b3']);
  const audible=v=>resolveInstrument(v).events.map(e=>[e.tick,e.durationTicks,e.note]);
  assert.deepEqual(audible(s),audible(p.score));assert.deepEqual(instrumentMidi(s),instrumentMidi(p.score));
  assert.throws(()=>translateInstrument(editInstrument(blankInstrument(harp),0,'b10',1),kazoo),/no C7/);
});
test('custom cartridge round trip and refusal of executable or invalid fields',()=>{
  const c=makeCartridge('bells','Two bells',[{id:'low',label:'Low bell',group:'Bell',pitch:60},{id:'high',label:'High bell',group:'Bell',pitch:72}]);
  assert.deepEqual(normalizeCartridge(JSON.parse(JSON.stringify(c))),c);
  assert.equal(resolveInstrument(editInstrument(blankInstrument(c),0,'high',1)).events[0].note,72);
  assert.throws(()=>normalizeCartridge({...c,execute:'code'}));
  assert.throws(()=>makeCartridge('duplicate','Bad',[c.positions[0],c.positions[0]]));
  assert.throws(()=>makeCartridge('range','Bad',[{...c.positions[0],pitch:128}]));
  assert.throws(()=>editInstrument(blankInstrument(c),0,'unknown',1));
});
