import {test} from 'node:test';
import assert from 'node:assert/strict';
import {editDrums,normalizeDrums,resolveDrums,seedDrums} from '../src/tab-drums.mjs';
import {blankTab} from '../src/tab.mjs';
import {sessionJson,sessionMidi,sessionReceipt} from '../src/tab-session.mjs';
import {createHash} from 'node:crypto';
const empty={bars:2,hits:[]};

test('one drum cell can be edited without changing an adjacent drum or the source',()=>{
  const first=editDrums(empty,{step:1,voice:'snare',level:'hit'});
  const two=editDrums(first,{step:1,voice:'hat',level:'ghost'});
  assert.equal(first.hits.length,1);
  assert.equal(two.hits.length,2);
  assert.equal(editDrums(two,{step:1,voice:'hat',level:'accent'}).hits[1].level,'accent');
  assert.deepEqual(editDrums(two,{step:1,voice:'hat',level:null}),first);
});
test('Drum grid refuses malformed data and will not stamp over a written beat',()=>{
  const one=editDrums(empty,{step:1,voice:'snare',level:'hit'});
  assert.throws(()=>seedDrums(one),/already/);
  assert.throws(()=>normalizeDrums({bars:2,hits:[...one.hits,...one.hits]}),/duplicate/i);
  for(const bad of [{voice:'tuba'},{step:32},{step:-1},{level:'max'},{level:null}])
    assert.throws(()=>normalizeDrums({bars:2,hits:[{...one.hits[0],...bad}]}),/invalid/i);
});
test('Séance seed is deterministic, projects a quiet/authored ghost hit, and receipts cover the drum part',async()=>{
  const drums=seedDrums(empty),lead=blankTab('ukulele');
  assert.deepEqual(seedDrums(empty),drums);
  const p=resolveDrums(drums,lead);
  assert.equal(p.endTick,3840);
  assert.equal(p.events.length,33);
  assert.equal(p.events.at(-1).tick,3720);
  assert.ok(p.events.some(e=>e.velocity===38&&e.provenance.level==='ghost'));
  const s={lead,answer:null,drums};
  const receipt=await sessionReceipt(s);
  const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
  assert.equal(receipt.tabSha256,sha(sessionJson(s)));
  assert.equal(receipt.midiSha256,sha(sessionMidi(s)));
  assert.deepEqual(receipt.tracks,['Original','Haunted Drums']);
});
