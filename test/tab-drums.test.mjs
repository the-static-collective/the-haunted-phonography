import {test} from 'node:test';
import assert from 'node:assert/strict';
import {canFillDrums,editDrums,fillDrums,normalizeDrums,resolveDrums,seedDrums} from '../src/tab-drums.mjs';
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

test('an unedited Séance beat extends with a longer riff, without changing the first two bars',()=>{
  const two=seedDrums(empty),four=fillDrums(two,4,{presetOnly:true});
  assert.equal(four.hits.length,66);
  assert.deepEqual(four.hits.slice(0,33),two.hits);
  assert.deepEqual(four.hits.slice(33),two.hits.map(h=>({...h,step:h.step+32})));
  assert.deepEqual(four,seedDrums(empty,4));
  const oldFour={...two,bars:4};
  assert.equal(canFillDrums(oldFour,4),true);
  assert.deepEqual(fillDrums(oldFour,4),four);
  assert.equal(canFillDrums(four,4),false);
  assert.equal(resolveDrums(four,blankTab()).endTick,7680);
});

test('custom drum edits are not auto-expanded; explicit repeat preserves the source pattern',()=>{
  const beat=editDrums(seedDrums(empty),{step:1,voice:'tom',level:'accent'});
  assert.deepEqual(fillDrums(beat,5,{presetOnly:true}),beat);
  assert.equal(canFillDrums(beat,5),true);
  const full=fillDrums(beat,5);
  assert.equal(full.bars,5);
  assert.deepEqual(full.hits.slice(0,beat.hits.length),beat.hits);
  assert.deepEqual(full.hits.slice(beat.hits.length,2*beat.hits.length),
    beat.hits.map(h=>({...h,step:h.step+32})));
  assert.ok(full.hits.every(h=>h.step<80));
  assert.equal(canFillDrums({...beat,bars:5},5),false);
  assert.throws(()=>fillDrums(beat,17),/too many/iu);
});
