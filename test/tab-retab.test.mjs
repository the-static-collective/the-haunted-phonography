import {test} from 'node:test';
import assert from 'node:assert/strict';
import {blankTab, editTab, normalizeTab, resolveTab, retab, TUNING_PRESETS} from '../src/tab.mjs';

const order=(a,b)=>a.tick-b.tick || a.note-b.note || a.durationTicks-b.durationTicks;
const timing=s=>resolveTab(s).events.map(({note,tick,durationTicks})=>({note,tick,durationTicks})).sort(order);
const make=(tuning,notes)=>normalizeTab({...blankTab(),tuning,notes});

test('Lu’s three presets are in the right octaves, with the highest string first',()=>{
  assert.deepEqual(TUNING_PRESETS.cgcegc,[60,55,52,48,43,36]);
  assert.deepEqual(TUNING_PRESETS.cgcegd,[62,55,52,48,43,36]);
  assert.deepEqual(TUNING_PRESETS.cgcgce,[64,60,55,48,43,36]);
});

test('all six switches among the C tunings preserve the pitches, chords and timing',()=>{
  const keys=['cgcegc','cgcegd','cgcgce'];
  for(const from of keys)for(const to of keys)if(from!==to){
    const t=make(TUNING_PRESETS[from],[
      {string:5,fret:0,step:0,length:8},{string:2,fret:0,step:0,length:3},
      {string:3,fret:0,step:2,length:5},{string:5,fret:7,step:4,length:2},
      {string:0,fret:3,step:8,length:2},{string:1,fret:7,step:8,length:2}
    ]);
    const before=JSON.stringify(t);
    const changed=retab(t,TUNING_PRESETS[to]);
    assert.deepEqual(changed.tuning,TUNING_PRESETS[to]);
    assert.deepEqual(timing(changed),timing(t),from+' -> '+to);
    assert.deepEqual(retab(t,TUNING_PRESETS[to]),changed);
    assert.equal(JSON.stringify(t),before);
  }
});

test('the switch can move an earlier sustained note to leave room for a later note',()=>{
  const t=make([64,60,55,50,45,40],[
    {string:0,fret:2,step:0,length:4},{string:1,fret:21,step:1,length:1}
  ]);
  // MIDI 66 fits strings 0/1/2; MIDI 81 only fits string 0 after the switch.
  const changed=retab(t,TUNING_PRESETS.cgcegc);
  assert.deepEqual(changed.notes.map(n=>[n.string,n.fret]),[[1,11],[0,21]]);
  assert.deepEqual(timing(changed),timing(t));
});

test('unreachable notes and competing unisons are refused without modifying the riff',()=>{
  const low=editTab(blankTab(),{string:5,fret:0,step:0,length:1});
  const playable=retab(low,TUNING_PRESETS.cgcegc);
  assert.deepEqual(timing(playable),timing(low));
  const drop=make(TUNING_PRESETS.cgcegc,[{string:5,fret:0,step:0,length:1}]);
  assert.throws(()=>retab(drop,TUNING_PRESETS.standard),/pitch 36.*bar 1/i);
  const clash=make([64,60,55,48,48,36],[
    {string:3,fret:0,step:0,length:3},{string:4,fret:0,step:1,length:1}
  ]);
  const before=JSON.stringify(clash);
  assert.throws(()=>retab(clash,[64,60,55,51,50,36]),/overlapping notes/i);
  assert.equal(JSON.stringify(clash),before);
});
