import assert from 'node:assert/strict';
import {test} from 'node:test';
import {blankTab} from '../src/tab.mjs';
import {normalizeSession,resolveSession,sessionMidi} from '../src/tab-session.mjs';
import {songId,riffFragment} from '../src/tab-pass.mjs';
import {createSongGrove,growArrangement,openSongGrove,songGroveJson,importGroveReturn,groveInvitation,MAX_GROVE_NODES} from '../src/tab-song-grove.mjs';

const make=(fret=0)=>({lead:{...blankTab(),notes:[{step:0,string:0,fret,length:1}]},answer:null,drums:null});
test('root, sibling arrangements, a grandchild, and identical score under a distinct lineage survive cold replay',async()=>{
  let grove=await createSongGrove(make(),'Root');
  const root=grove.nodes[0],first=await growArrangement(grove,root.id,make(2),'Acoustic');
  assert.equal(grove.nodes.length,1);
  const acoustic=first.nodes[1];
  grove=await growArrangement(first,root.id,make(4),'Electric');
  const electric=grove.nodes[2];
  grove=await growArrangement(grove,electric.id,make(2),'Clean again');
  const clean=grove.nodes[3];
  assert.equal(acoustic.scoreId,clean.scoreId);
  assert.notEqual(acoustic.id,clean.id);
  assert.equal(clean.parent,electric.id);
  const restored=await openSongGrove(JSON.parse(songGroveJson(grove)));
  assert.deepEqual(restored,grove);
  assert.deepEqual(restored.nodes.map(x=>x.parent),[null,root.id,root.id,electric.id]);
  const melodies=restored.nodes.map(x=>resolveSession(normalizeSession(x.score)).events[0].note);
  assert.deepEqual(melodies,[64,66,68,66]);
  for(const n of restored.nodes){
    assert.equal(n.scoreId,await songId(normalizeSession(n.score)));
    assert.ok(sessionMidi(normalizeSession(n.score)).length>20);
  }
});
test('returns bind to selected parent score and preserve unrelated branches',async()=>{
  let grove=await createSongGrove(make(),'Root');
  const root=grove.nodes[0];
  const turn=groveInvitation(grove,root.id);
  assert.ok(turn.startsWith('#riff=v1.'));
  const reply=riffFragment(make(3),{mode:'turn',name:'Remote acoustic',parent:root.scoreId});
  grove=await importGroveReturn(grove,root.id,reply);
  assert.equal(grove.nodes[1].parent,root.id);
  await assert.rejects(importGroveReturn(grove,grove.nodes[1].id,reply),/selected parent score/);
  await assert.rejects(importGroveReturn(grove,root.id,riffFragment(make(4),{mode:'listen',name:'Wrong',parent:root.scoreId})),/selected parent score/);
  assert.equal(grove.nodes.length,2);
});
test('unknown parents, changed score, altered lineage, duplicate identity and extra fields are refused',async()=>{
  const grove=await createSongGrove(make(),'Root');
  await assert.rejects(growArrangement(grove,'a'.repeat(64),make(2),'Missing'),/existing arrangement/);
  const grown=await growArrangement(grove,grove.nodes[0].id,make(2),'Child');
  await assert.rejects(growArrangement(grown,grown.nodes[0].id,make(2),'Child'),/already exists/);
  for(const tamper of [
    g=>g.nodes[1].score.notes[0].fret=5,
    g=>g.nodes[1].parent='f'.repeat(64),
    g=>g.nodes[1].name='Changed name',
    g=>g.nodes.push(g.nodes[1]),
    g=>g.nodes[1].extra='unhashed',
    g=>g.nodes.reverse()
  ]){
    const broken=JSON.parse(songGroveJson(grown));tamper(broken);
    await assert.rejects(openSongGrove(broken));
  }
});
test('bounded family allows 64 nodes and rejects growth beyond it',async()=>{
  let grove=await createSongGrove(make(),'Root');
  const root=grove.nodes[0].id;
  for(let i=1;i<MAX_GROVE_NODES;i++)grove=await growArrangement(grove,root,make(),'Version '+i);
  assert.equal(grove.nodes.length,MAX_GROVE_NODES);
  await assert.rejects(growArrangement(grove,root,make(),'Extra'),/64 arrangements/);
  assert.deepEqual(await openSongGrove(JSON.parse(songGroveJson(grove))),grove);
});
