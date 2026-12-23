import test from 'node:test';
import assert from 'node:assert/strict';
import {demoTab,editTab,hashTabBytes} from '../src/tab.mjs';
import {blankAnswer,normalizeSession,sessionMidi,sessionReceipt} from '../src/tab-session.mjs';
import {seedDrums} from '../src/tab-drums.mjs';
import {stageSource,planStage,makeStagePackage} from '../src/tab-stage.mjs';
import {createRoom,addRoomTake,proposeReunion,keepReunion} from '../src/tab-room.mjs';
import {riffFragment} from '../src/tab-pass.mjs';
import {compileStageProjection} from '../src/vendor/static-live-compiler.mjs';
import {crc32} from '../src/tab-stage-zip.mjs';
const text=new TextDecoder();
const parse=(files,key)=>JSON.parse(text.decode(files.get(key)));
async function fixture(){
  const base={lead:demoTab(),answer:null,drums:null};
  let room=await createRoom(base,'Stage demo');
  const a={...base,answer:editTab(blankAnswer(base.lead),{step:0,string:0,fret:7,length:2})};
  const b={...base,drums:seedDrums({bars:2,hits:[]})};
  for(const [score,name] of [[a,'Melody'],[b,'Drums']])room=await addRoomTake(room,riffFragment(score,{mode:'turn',name,parent:room.base.id}));
  room=await keepReunion(room,proposeReunion(room));
  return await stageSource(normalizeSession(room.reunion.score),'Stage demo',room);
}
function wave(bytes){
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  assert.equal(text.decode(bytes.subarray(0,4)),'RIFF');
  assert.equal(text.decode(bytes.subarray(8,12)),'WAVE');
  assert.equal(v.getUint32(4,true),bytes.length-8);
  assert.equal(v.getUint16(20,true),1);assert.equal(v.getUint16(22,true),1);
  assert.equal(v.getUint32(24,true),44100);assert.equal(v.getUint16(34,true),16);
  assert.equal(v.getUint32(40,true),bytes.length-44);
  return Array.from({length:(bytes.length-44)/2},(_,i)=>v.getInt16(44+2*i,true));
}
test('real kept reunion crosses into the original Static Live stage compiler',async()=>{
  const source=await fixture();
  const a=await planStage(source,[]),b=await planStage(source,['drums']);
  assert.deepEqual(a.projection.enabledStems.map(s=>s.id),['lead-fallback','answer-fallback','drums-fallback']);
  assert.deepEqual(b.projection.enabledStems.map(s=>s.id),['lead-fallback','answer-fallback']);
  assert.deepEqual(b.projection.disabledFallbackStems.map(s=>s.id),['drums-fallback']);
  assert.equal(b.backing.events.length,13);assert.equal(a.backing.events.length,46);
  assert.deepEqual(b.projection,compileStageProjection(b.packet,b.configuration));
  assert.deepEqual(a.crossing.room.parents,source.room.reunion.parents);
  assert.equal(a.crossing.tabReceiptSha256,'sha256:'+await hashTabBytes(new TextEncoder().encode(JSON.stringify(source.receipt,null,2)+'\n')));
  assert.equal(b.crossing.performed,false);
  assert.deepEqual(await sessionReceipt(normalizeSession(source.score)),source.receipt);
});
test('actual drumless WAV equals pitched stems only; full backing adds exact drums; click stays separate',async()=>{
  const source=await fixture();
  const full=await makeStagePackage(source,[]),live=await makeStagePackage(source,['drums']);
  const allLive=await makeStagePackage(source,['lead','answer','drums']);
  const paths=['stems/lead.wav','stems/answer.wav','stems/drums.wav','CLICK-PRIVATE.wav'];
  for(const f of paths)assert.deepEqual(full.files.get(f),live.files.get(f));
  const [lead,answer,drums,click]=paths.map(f=>wave(full.files.get(f)));
  const mix=wave(full.files.get('BACKING.wav')),minus=wave(live.files.get('BACKING.wav'));
  const silence=wave(allLive.files.get('BACKING.wav'));
  assert.equal(mix.length,211680); // two bars at 100 BPM
  let drumChanged=false,clickAudible=false;
  for(let i=0;i<mix.length;i++){
    assert.equal(minus[i],lead[i]+answer[i]);
    assert.equal(mix[i],lead[i]+answer[i]+drums[i]);
    if(mix[i]!==minus[i])drumChanged=true;
    if(click[i])clickAudible=true;
    assert.equal(silence[i],0);
  }
  assert.ok(drumChanged&&clickAudible);
  assert.deepEqual(full.files.get('song.mid'),sessionMidi(normalizeSession(source.score)));
  assert.deepEqual(full.files.get('song.mid'),live.files.get('song.mid'));
  const manifest=parse(live.files,'manifest.json');
  for(const [path,meta] of Object.entries(manifest.files)){
    const bytes=live.files.get(path);assert.equal(bytes.length,meta.byteLength);assert.equal(meta.sha256,'sha256:'+await hashTabBytes(bytes));
  }
  assert.deepEqual(manifest.backingParts,['lead','answer']);
  assert.equal(live.files.has('rehearsal.json'),false);
  assert.equal(parse(live.files,'crossing.json').hardwareSoundcheck,false);
});
test('ZIP entries have valid local headers, offsets and CRC32',async()=>{
  const {zip,files}=await makeStagePackage(await fixture(),['drums']);
  const v=new DataView(zip.buffer);let at=0;
  for(const [path,bytes] of files){
    assert.equal(v.getUint32(at,true),0x04034b50);
    const size=v.getUint32(at+18,true),nameLen=v.getUint16(at+26,true);
    assert.equal(size,bytes.length);
    assert.equal(text.decode(zip.subarray(at+30,at+30+nameLen)),path);
    const body=zip.subarray(at+30+nameLen,at+30+nameLen+size);
    assert.deepEqual(body,bytes);assert.equal(v.getUint32(at+14,true),crc32(body));
    at+=30+nameLen+size;
  }
  assert.equal(v.getUint32(at,true),0x02014b50);
  assert.equal(v.getUint32(zip.length-22,true),0x06054b50);
  assert.equal(v.getUint32(zip.length-6,true),at);
});
test('reject altered score, altered receipt, altered room history, and unknown live roles',async()=>{
  const source=await fixture();
  for(const edit of [
    s=>s.score.lead.notes[0].fret=9,
    s=>s.receipt.midiSha256='fake',
    s=>s.room.reunion.parents.reverse(),
    s=>s.room.witness[2].payload.delivery.status='WITNESSED'
  ]){
    const copy=structuredClone(source);edit(copy);await assert.rejects(planStage(copy,[]));
  }
  await assert.rejects(planStage(source,['bass']),/Choose players/);
  await assert.rejects(planStage(source,['drums','drums']),/Choose players/);
});
test('original-only scores work; missing or silent tracks cannot become live parts',async()=>{
  const source=await stageSource({lead:demoTab(),answer:null},'Solo');
  const plan=await planStage(source,['lead']);
  assert.deepEqual(plan.packet.requiredCapabilities,['original.live']);
  assert.equal(plan.projection.enabledStems.length,0);
  await assert.rejects(planStage(source,['drums']),/Choose players/);
});
