import test from 'node:test';
import assert from 'node:assert/strict';
import {createRoom,roomInvitation,addRoomTake,compareRoom,proposeReunion,keepReunion,roomJson,openRoom,roomWitness} from '../src/tab-room.mjs';
import {demoTab,editTab,normalizeTab} from '../src/tab.mjs';
import {blankAnswer,normalizeSession,resolveSession,sessionReceipt,sessionMidi} from '../src/tab-session.mjs';
import {riffFragment,readRiff,songId} from '../src/tab-pass.mjs';
import {seedDrums} from '../src/tab-drums.mjs';
import {EventStore} from '../src/vendor/band-event-store.mjs';

async function fixture(){
  const base={lead:demoTab(),answer:null,drums:null};
  const room=await createRoom(base,'Two hands');
  const invite=readRiff(roomInvitation(room));
  const a={...invite.session,answer:editTab(blankAnswer(base.lead),{step:0,string:0,fret:7,length:2})};
  const b={...invite.session,drums:seedDrums({bars:2,hits:[]})};
  const link=(s,name,parent=room.base.id,mode='turn')=>riffFragment(s,{name,parent,mode});
  const joined=await addRoomTake(await addRoomTake(room,link(a,'Melody')),link(b,'Drummer'));
  return {base,room,invite,a,b,link,joined};
}

test('two original return links from the same frozen riff reunite on separate tracks',async()=>{
  const {base,room,invite,a,b,joined}=await fixture();
  assert.equal(await songId(invite.session),room.base.id);
  assert.deepEqual(compareRoom(joined).map(t=>t.choice),['base','a','b']);
  const before=roomJson(joined);
  const proposal=proposeReunion(joined);
  const s=normalizeSession(proposal.score);
  assert.deepEqual(s.lead,base.lead);
  assert.deepEqual(s.answer,a.answer);
  assert.deepEqual(s.drums,b.drums);
  assert.equal(resolveSession(s).events.length,12+1+33);
  assert.equal(roomJson(joined),before);
  const kept=await keepReunion(joined,proposal);
  assert.deepEqual(kept.reunion.receipt,await sessionReceipt(s));
  assert.deepEqual(kept.takes,joined.takes);
  assert.equal(roomJson(joined),before);
  const restored=await openRoom(JSON.parse(roomJson(kept)));
  assert.deepEqual(restored,kept);
  assert.deepEqual(sessionMidi(normalizeSession(restored.reunion.score)),sessionMidi(s));
  const events=roomWitness(restored);
  assert.deepEqual(events.map(e=>e.type),['session.opened','capture.recorded','handoff.recorded','return.recorded','handoff.recorded','return.recorded','capture.recorded']);
  assert.deepEqual(EventStore.deserialize(JSON.stringify(events)).getAll(),events);
  assert.ok(events.filter(e=>e.type==='return.recorded').every(e=>e.payload.relation.status==='CLAIMED'));
  assert.ok(events.filter(e=>e.type==='handoff.recorded').every(e=>e.payload.delivery.status==='UNKNOWN'));
});

test('reject wrong parent, listen-only return, unchanged and duplicate scores',async()=>{
  const {base,room,a,link}=await fixture();
  await assert.rejects(addRoomTake(room,link(a,'Wrong','a'.repeat(64))),/starting riff/);
  await assert.rejects(addRoomTake(room,link(a,'Listen',room.base.id,'listen')),/starting riff/);
  await assert.rejects(addRoomTake(room,link(base,'No change')),/already in the room/);
  const first=await addRoomTake(room,link(a,'One'));
  await assert.rejects(addRoomTake(first,link(a,'Different label')),/already in the room/);
});
test('same-track disagreement requires explicit choice; all three versions remain',async()=>{
  const {room,base,link}=await fixture();
  const a={...base,lead:editTab(base.lead,{step:0,string:3,fret:5,length:1})};
  const b={...base,lead:editTab(base.lead,{step:0,string:3,fret:8,length:1})};
  const joined=await addRoomTake(await addRoomTake(room,link(a,'A')),link(b,'B'));
  assert.equal(compareRoom(joined)[0].choice,null);
  assert.throws(()=>proposeReunion(joined),/Choose a version for Original/);
  for(const choice of ['base','a','b']){
    const proposal=proposeReunion(joined,{lead:choice});
    assert.deepEqual(normalizeSession(proposal.score).lead,({base,a,b})[choice].lead);
    const kept=await keepReunion(joined,proposal);
    assert.deepEqual(kept.takes,joined.takes);
    assert.deepEqual(await openRoom(JSON.parse(roomJson(kept))),kept);
  }
});
test('same edit plus other differing part merges shared change once',async()=>{
  const {room,a,b,link}=await fixture();
  const both={...b,answer:a.answer};
  const joined=await addRoomTake(await addRoomTake(room,link(a,'A')),link(both,'B'));
  assert.deepEqual(compareRoom(joined).map(t=>t.choice),['base','a','b']);
  assert.equal(normalizeSession(proposeReunion(joined).score).answer.notes.length,1);
});
test('retuned or re-tempoed takes may be heard but not silently reconciled',async()=>{
  const {room,base,a,link}=await fixture();
  const b={...base,lead:normalizeTab({...base.lead,tempoBpm:120})};
  const joined=await addRoomTake(await addRoomTake(room,link(a,'A')),link(b,'B'));
  assert.throws(()=>proposeReunion(joined),/different tuning, instrument or tempo/);
});
test('cold open refuses changed base, take ancestry, witness, reunion and receipt',async()=>{
  const {joined}=await fixture();
  const kept=await keepReunion(joined,proposeReunion(joined));
  const original=roomJson(kept);
  for(const tamper of [
    v=>{v.base.score.notes[0].fret=9;},
    v=>{v.takes[0].parent='b'.repeat(64);},
    v=>{v.takes[1].score.drums.hits[0].level='ghost';},
    v=>{v.reunion.receipt.midiSha256='fake';},
    v=>{v.witness[3].payload.relation.status='WITNESSED';}
  ]){
    const v=JSON.parse(original);tamper(v);
    await assert.rejects(openRoom(v));
  }
  const proposal=proposeReunion(joined);proposal.parents.reverse();
  await assert.rejects(keepReunion(joined,proposal),/no longer matches/);
  await assert.rejects(keepReunion(kept,proposeReunion(joined)),/already has a kept reunion/);
});
