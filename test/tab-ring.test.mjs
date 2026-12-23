import {test} from 'node:test';
import assert from 'node:assert/strict';
import {draftRing,hearRing,keepRing} from '../src/tab-ring.mjs';
import {propagateRing} from '../src/ring.mjs';
import {propagateRingWeb} from '../src/ring-web.mjs';
import {setupRingFixture} from './helpers/ring-fixture.mjs';
import {demoTab,blankTab,editTab,resolveTab,retab,TUNING_PRESETS} from '../src/tab.mjs';
import {boxCells,copyCells,pasteCells} from '../src/tab-regions.mjs';
import {blankAnswer,sessionJson,sessionMidi} from '../src/tab-session.mjs';
import {riffFragment,readRiff} from '../src/tab-pass.mjs';
import {validateClaim} from '../src/provenance.mjs';

const firstFour=boxCells({string:0,step:0},{string:5,step:3});

test('WebCrypto and Node share native RING, preserving prior exact fixture hashes both routes', async()=>{
  const {score,seed,hauntInfluencePlan}=setupRingFixture();
  for(const [plan,expected] of [[null,'sha256:261318d15da51aeffcc5d38de4db218cc7807642bcb536e4a8dcff20b85df954'],
   [hauntInfluencePlan,'sha256:5edce15f88a62dc7d5b5ab012c0c95de35f2c70092ebe8e3a3261053f06a89b9']]){
    const options={score,seed,hauntInfluencePlan:plan};
    const native=propagateRing(options),web=await propagateRingWeb(options);
    assert.equal(web.traceHash,expected);
    assert.deepEqual(web,native);
  }
});

test('Haunt is native RING, authored input not observed, and preview/keep preserves native pitch and timing',async()=>{
  const lead=demoTab(),target=blankAnswer(lead),session={lead,answer:null};
  const before=sessionJson(session),midi=sessionMidi(session);
  const draft=await draftRing(lead,firstFour,target,1);
  const {score,trace}=draft.receipt;
  assert.equal(validateClaim(score.material.motif),true);
  assert.equal(score.material.motif.authority,'proposal');
  assert.deepEqual(score.observationRefs,{});
  assert.deepEqual(trace,propagateRing({score,seed:trace.seed}));
  assert.deepEqual(trace.steps.map(s=>s.relation),['interval-displacement']);
  assert.deepEqual(draft,await draftRing(lead,firstFour,target,1));
  const preview=hearRing(lead,draft,target);
  assert.deepEqual(preview.events.map(e=>e.note),trace.finalState.pitches);
  assert.deepEqual(preview.events.map(e=>e.durationTicks/480),trace.finalState.durationsQuarter);
  assert.ok(preview.events.every(e=>e.provenance.kind==='proposed-ring'&&e.velocity===88));
  assert.deepEqual(sessionMidi(session),midi);
  assert.equal(sessionJson(session),before);
  const answer=keepRing(lead,draft,target);
  assert.ok(answer.notes.every(n=>n.origin==='accepted-ring'&&n.ringRef===trace.traceHash));
  const actual=resolveTab(answer);
  assert.deepEqual(actual.events.map(e=>[e.note,e.durationTicks,e.velocity]),preview.events.map(e=>[e.note,e.durationTicks,e.velocity]));
  const link=riffFragment({...session,answer},{mode:'turn',name:'RING'});
  assert.deepEqual(readRiff(link).session,{lead,answer});
  const changed=retab(answer,TUNING_PRESETS.dropD);
  assert.ok(changed.notes.every(n=>n.ringRef===trace.traceHash));
  const copied=copyCells(answer,draft.notes);
  assert.equal(pasteCells({...target,bars:4},copied,{string:0,step:0}).notes[0].ringRef,trace.traceHash);
  assert.throws(()=>keepRing(lead,draft,editTab(target,{step:1,string:0,fret:7,length:1})),/changed/);
});

test('Haunt refuses chords, gaps, too many notes and out of room instead of silently quantizing',async()=>{
  const lead=demoTab(),target=blankAnswer(lead);
  await assert.rejects(draftRing(lead,boxCells({string:0,step:0},{string:5,step:7}),target),/exactly four/);
  const make=steps=>({...blankTab(),notes:steps.map((step,i)=>({step,string:0,fret:i,length:1}))});
  const gap=make([0,1,3,4]);
  await assert.rejects(draftRing(gap,boxCells({string:0,step:0},{string:0,step:4}),target),/without gaps/);
  const chord=make([0,1,2,3]);chord.notes[1]={step:0,string:1,fret:2,length:1};
  await assert.rejects(draftRing(chord,firstFour,target),/non-overlapping/);
  const final={...make([124,125,126,127]),bars:16};
  await assert.rejects(draftRing(final,boxCells({string:0,step:124},{string:0,step:127}),target),/No room/);
});
