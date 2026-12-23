import test from 'node:test';
import assert from 'node:assert/strict';
import {readMidi,proposeMidiNotation} from '../src/music-door.mjs';
import {encodeMidiBytes,encodeMidiTracks} from '../src/midi.mjs';
import {demoTab,normalizeTab,resolveTab} from '../src/tab.mjs';
import {BUILTIN_CARTRIDGES,resolveInstrument} from '../src/instrument-foundry.mjs';
import {sessionMidi,sessionReceipt,sessionJson,normalizeSession,resolveSession} from '../src/tab-session.mjs';
import {riffFragment} from '../src/tab-pass.mjs';
import {seedDrums} from '../src/tab-drums.mjs';
import {stageSource,makeStagePackage} from '../src/tab-stage.mjs';

const p=(notes,tempo=100)=>({schema:'haunted-phonograph/resolved-performance/v1',ppq:480,tempoBpm:tempo,endTick:1920,
  events:notes.map(([tick,durationTicks,note,channel=0,velocity=80])=>({tick,durationTicks,note,channel,velocity,provenance:{}}))});
test('SMF evidence retains pitches, velocity, timing and explicit quantization proposal',async()=>{
  const original=encodeMidiBytes(p([[19,240,40,0,102],[490,470,43],[1100,310,45]]));
  const source=await readMidi(original);
  assert.equal(source.tempoBpm,100);assert.equal(source.division,480);
  assert.deepEqual(source.lanes[0].notes.map(e=>[e.tick,e.endTick,e.pitch,e.velocity]),[[19,259,40,102],[490,960,43,80],[1100,1410,45,80]]);
  const bass=BUILTIN_CARTRIDGES.find(c=>c.id==='bass-eadg');
  const proposed=proposeMidiNotation(source,'0:0',{tempoBpm:100,cartridge:bass});
  assert.ok(proposed.receipt.timingChanged);assert.ok(proposed.receipt.maxErrorMs>0);
  assert.deepEqual(resolveInstrument(proposed.score).events.map(e=>e.note),[40,43,45]);
  assert.ok(proposed.score.notes.every(n=>n.midiRef===source.sha256));
  assert.equal(proposed.receipt.sourceNotes[0].velocity,102);
});
test('exact grid and polyphonic tablature keep pitches and lengths; cartridge overlap is refused',async()=>{
  const source=await readMidi(encodeMidiBytes(p([[0,480,60],[0,240,64],[480,240,67]])));
  const proposal=proposeMidiNotation(source,'0:0',{tempoBpm:100,instrument:'guitar'});
  const notes=resolveTab(proposal.score).events.map(e=>[e.tick,e.durationTicks,e.note]).sort();
  assert.deepEqual(notes,[[0,240,64],[0,480,60],[480,240,67]].sort());assert.equal(proposal.receipt.timingChanged,false);
  assert.throws(()=>proposeMidiNotation(source,'0:0',{tempoBpm:100,cartridge:BUILTIN_CARTRIDGES[1]}),/monophonic/);
  const ukulele=proposeMidiNotation(source,'0:0',{tempoBpm:100,instrument:'ukulele'});
  assert.deepEqual(resolveTab(ukulele.score).events.map(e=>e.note).sort(),[60,64,67]);
});
test('type 1 separates explicit lanes and keeps root source',async()=>{
  const source=await readMidi(encodeMidiTracks([{name:'Guitar',performance:p([[0,240,64]])},{name:'Bass',performance:p([[0,240,40,15]])}]));
  assert.equal(source.format,1);assert.deepEqual(source.lanes.map(l=>[l.name,l.channel,l.notes[0].pitch]),[['Guitar',0,64],['Bass',15,40]]);
  const percussion=await readMidi(encodeMidiBytes(p([[0,240,36,9]])));
  assert.throws(()=>proposeMidiNotation(percussion,'0:9',{tempoBpm:100,cartridge:BUILTIN_CARTRIDGES[1]}),/percussion/);
  const truncated=encodeMidiBytes(p([[0,240,60]])).slice(0,-1);await assert.rejects(readMidi(truncated),/Truncated/);
});
test('running status and variable tempo are recognized, tempo-map import refuses',async()=>{
  const track=Uint8Array.of(0,0xff,0x51,3,7,0xa1,0x20,0,0x90,60,80,0x81,0x70,60,0,0,0xff,0x51,3,6,0x1a,0x80,0,0xff,0x2f,0);
  const bytes=new Uint8Array(22+track.length);bytes.set(Uint8Array.of(77,84,104,100,0,0,0,6,0,0,0,1,1,224,77,84,114,107),0);
  new DataView(bytes.buffer).setUint32(18,track.length);bytes.set(track,22);
  const src=await readMidi(bytes);assert.equal(src.variableTempo,true);assert.equal(src.lanes[0].notes[0].endTick,240);
  assert.throws(()=>proposeMidiNotation(src,'0:0',{tempoBpm:100}),/Tempo changes/);
});
test('added bass shares clock, survives full song save, MIDI and Stage projection without silent link omission',async()=>{
  const source=await readMidi(encodeMidiBytes(p([[0,480,40],[480,480,43],[960,480,45]])));
  const bass=proposeMidiNotation(source,'0:0',{tempoBpm:100,cartridge:BUILTIN_CARTRIDGES[2]}).score;
  const lead=demoTab(),drums=seedDrums({bars:2,hits:[]});
  const session={lead,answer:null,drums,extra:bass};
  const restored=normalizeSession(JSON.parse(sessionJson(session)));
  assert.deepEqual(restored,session);
  const performance=resolveSession(restored);
  assert.equal(performance.events.filter(e=>e.channel===15).length,3);
  assert.equal(performance.events.length,12+33+3);
  assert.deepEqual((await readMidi(sessionMidi(restored))).lanes.find(l=>l.channel===15).notes.map(n=>n.pitch),[40,43,45]);
  assert.equal((await sessionReceipt(restored)).tracks.length,3);
  assert.throws(()=>riffFragment(restored,{mode:'turn',name:'Unsafe link'}),/complete file/);
  assert.throws(()=>normalizeSession({...JSON.parse(sessionJson(restored)),extra:{...bass,tempoBpm:90}}),/share the song tempo/);
  const stage=await makeStagePackage(await stageSource(restored,'Bass and band'),['drums']);
  assert.ok(stage.files.has('stems/extra.wav'));assert.ok(stage.plan.backingParts.some(p=>p.key==='extra'));
  assert.ok(!stage.plan.backingParts.some(p=>p.key==='drums'));
  assert.deepEqual(stage.files.get('song.mid'),sessionMidi(restored));
});
