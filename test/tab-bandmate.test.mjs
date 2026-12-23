import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {buildFieldAnswer} from '../src/field-answer.mjs';
import {validateHauntCapsule} from '../src/haunt-capsule.mjs';
import {draftBandmate,keepBandmate,openBandmateMemory,canonicalBandmateWav} from '../src/tab-bandmate.mjs';

const SAMPLE_RATE=44100,frames=4410;
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
function wav(channels=2,rising=true){
  const bytes=Buffer.alloc(44+frames*2*channels);
  bytes.write('RIFF',0);bytes.writeUInt32LE(bytes.length-8,4);bytes.write('WAVEfmt ',8);
  bytes.writeUInt32LE(16,16);bytes.writeUInt16LE(1,20);bytes.writeUInt16LE(channels,22);
  bytes.writeUInt32LE(SAMPLE_RATE,24);bytes.writeUInt32LE(SAMPLE_RATE*channels*2,28);
  bytes.writeUInt16LE(channels*2,32);bytes.writeUInt16LE(16,34);bytes.write('data',36);bytes.writeUInt32LE(bytes.length-44,40);
  for(let i=0;i<frames;i++){
    const amplitude=rising?0.04+0.6*i/frames:0.65-0.6*i/frames;
    const n=Math.round(Math.sin(i/9)*amplitude*32767);
    for(let c=0;c<channels;c++)bytes.writeInt16LE(n,44+i*channels*2+c*2);
  }
  return bytes;
}
function request(source,seed){
  const normalized=canonicalBandmateWav(source),audioSha=sha(normalized.bytes);
  return {schema:'haunted-phonograph/field-answer-request/v0',seed,window:{
    window_id:'autodisco-audio-window-v0:tab:'+audioSha,audio_sha256:audioSha,source_sha256:sha(source),
    requested_bounds:{start_ms:0,end_ms:100},duration_ms:100,media_type:'audio/wav',base64:Buffer.from(normalized.bytes).toString('base64')}};
}

test('browser Field Answer replays same canonical Node performance, receipt, MIDI and WAV',async()=>{
  for(const channels of [1,2]){
    const source=wav(channels),draft=await draftBandmate(source,{variation:2});
    const native=buildFieldAnswer(request(source,'tab-bandmate/v1:2'));
    assert.deepEqual(draft.result,native);
    // Golden specimen independently captured from commit e7de31f before
    // extracting the shared native/browser program.
    if(channels===2){
      assert.equal(draft.result.receipt.receipt_hash,'sha256:57ac126efcca9de27ee0ee4dabc9c8ced7881ba5b65399cdc828d5a7933aca34');
      assert.equal(draft.result.midi.sha256,'sha256:7d9b2a0f18eb498bab68d897c022e07910777097b875a5ac86c596c0e20c7683');
      assert.equal(draft.result.audition.sha256,'sha256:24e811b3c58dc0db6d10537dfd361f7372cf492f095be3289cc031ab80845f5c');
    }
    assert.equal(Buffer.from(draft.midiBytes).toString('base64'),native.midi.base64);
    assert.equal(Buffer.from(draft.auditionBytes).toString('base64'),native.audition.base64);
    assert.equal(draft.receipt.sourceSha256,'sha256:'+sha(source));
    assert.equal(draft.receipt.conversion,channels===1?'mono-duplicated-to-stereo':'none');
    assert.equal(draft.performance.endTick,Math.max(...native.performance.events.map(e=>e.tick+e.durationTicks)));
    assert.equal(draft.result.proposal.authority,'proposal');
    assert.equal(draft.result.evidence.signal_profile.authority,'evidence');
    assert.equal(draft.receipt.sourcePitchInferred,false);
  }
});

test('mono source bytes are not relabelled as stereo; each sample is duplicated exactly',()=>{
  const source=wav(1),canonical=canonicalBandmateWav(source);
  assert.notEqual(sha(source),sha(canonical.bytes));
  const view=new DataView(canonical.bytes.buffer);
  for(let i=0;i<frames;i++){
    const orig=source.readInt16LE(44+i*2);
    assert.equal(view.getInt16(44+i*4,true),orig);
    assert.equal(view.getInt16(46+i*4,true),orig);
  }
});
test('keep emits native verified influence-only memory; subsequent attempt uses it and retains ancestry',async()=>{
  const source=wav();
  const first=await draftBandmate(source),mem=await keepBandmate(first);
  assert.equal(validateHauntCapsule(mem),true);
  assert.equal(mem.provenance.authority,'influence-only');
  const opened=await openBandmateMemory(JSON.stringify(mem));
  const second=await draftBandmate(source,{memory:opened});
  assert.equal(second.memoryId,mem.capsuleId);
  assert.notEqual(second.result.receipt.seed,first.result.receipt.seed);
  assert.deepEqual(second.result.evidence,first.result.evidence);
  assert.deepEqual(second.result,buildFieldAnswer(request(source,second.result.receipt.seed)));
  assert.deepEqual((await keepBandmate(second)).lineage.influenceOnlyRefs,[mem.capsuleId]);
  assert.equal((await draftBandmate(source,{memory:opened})).receipt.receiptHash,second.receipt.receiptHash);
  const tampered=structuredClone(mem);tampered.relations[0].strength=0;
  await assert.rejects(openBandmateMemory(tampered),/content hash/);
  await assert.rejects(keepBandmate({...first}),/live native/);
});

test('reject unsupported audio formats and bad dimensions before composing',async()=>{
  const sample=wav();
  for(const alter of [b=>b.writeUInt32LE(48000,24),b=>b.writeUInt16LE(3,20),b=>b.writeUInt32LE(1,4),b=>b.writeUInt16LE(1,32)]){
    const bad=Buffer.from(sample);alter(bad);await assert.rejects(draftBandmate(bad),/Choose 44.1/);
  }
  await assert.rejects(draftBandmate(new Uint8Array(10)),/Choose 44.1/);
  await assert.rejects(draftBandmate(sample,{variation:100}),/variation/);
});
