import assert from 'node:assert/strict';
import test from 'node:test';
import {transcribeClip,reviewTranscription} from '../src/clip-transcription.mjs';
import {encodeMidiBytes} from '../src/midi.mjs';
const SR=16000,TAU=2*Math.PI;
function make(duration,fn,rate=SR){
  return Float32Array.from({length:Math.round(duration*rate)},(_,i)=>fn(i/rate,i));
}
const sourceRef='sha256:'+'1'.repeat(64);
const close=(value,target,tolerance=24)=>assert.ok(Math.abs(value-target)<=tolerance,`${value} not near ${target}`);
function readMidiTimeline(bytes){
  // Independent SMF0 reader for this native export's explicit note status bytes.
  let index=22,tick=0,endTick=null;const notes=[];
  function vlq(){let n=0,b;do{b=bytes[index++];n=(n<<7)|(b&127);}while(b&128);return n;}
  while(index<bytes.length){
    tick+=vlq();const status=bytes[index++];
    if(status===0xff){const type=bytes[index++],length=vlq();index+=length;if(type===0x2f){endTick=tick;break;}}
    else {const pitch=bytes[index++],velocity=bytes[index++];notes.push({tick,status,pitch,velocity});}
  }
  return {notes,endTick};
}

test('sustained sine melody yields distinct pitched proposals and preserves real interval and silence',()=>{
  // A4 from .1-.4 s, gap .4-.55, C5 .55-.9, trailing .9-1.0 silence.
  const mono=make(1,t=>t<.1||t>=.9||t>=.4&&t<.55?0:
    .45*Math.sin(TAU*(t<.4?440:523.2511306)*t));
  const result=transcribeClip(mono,SR,{sourceRef});
  const {performance,proposals,diagnostics}=result;
  assert.equal(performance.schema,'haunted-phonograph/resolved-performance/v1');
  assert.equal(performance.tempoBpm,60);assert.equal(performance.ppq,480);assert.equal(performance.endTick,480);
  assert.deepEqual(proposals.map(p=>p.note),[69,72]);
  close(proposals[0].tick,48);close(proposals[0].durationTicks,144);
  close(proposals[1].tick,264);close(proposals[1].durationTicks,168);
  assert.ok(proposals[1].tick>proposals[0].tick+proposals[0].durationTicks);
  assert.ok(diagnostics.silentFrames>25);
  assert.ok(proposals.every(p=>p.confidence>.8));
  assert.equal(result.receipt.sourceRef,sourceRef);
  assert.equal(result.receipt.sourcePitchClaims,false);
  assert.ok(performance.events.every(e=>e.provenance.sourceAuthority==='proposal'));
  // Native MIDI encoder receives exact proposed note, timing and source duration.
  const bytes=Buffer.from(encodeMidiBytes(performance));
  assert.equal(bytes.toString('ascii',0,4),'MThd');
  assert.equal(bytes.toString('ascii',14,18),'MTrk');
  assert.equal(bytes.readUInt16BE(12),480);
  assert.ok(bytes.includes(Buffer.from([0x90,69,80])));
  assert.ok(bytes.includes(Buffer.from([0x90,72,80])));
  const timeline=readMidiTimeline(bytes);
  assert.deepEqual(timeline.notes,performance.events.flatMap(e=>[
    {tick:e.tick,status:0x90,pitch:e.note,velocity:80},
    {tick:e.tick+e.durationTicks,status:0x80,pitch:e.note,velocity:0}
  ]));
  assert.equal(timeline.endTick,performance.endTick);
  assert.deepEqual(result,transcribeClip(mono,SR,{sourceRef}));
});

test('detector refuses silence, broadband noise, simultaneous fifth without fundamental, and short blips',()=>{
  let rng=1;
  const sources=[
    make(.5,()=>0),
    make(.5,()=>{rng=Math.imul(rng,1664525)+1013904223|0;return rng/2147483648*.35;}),
    make(.5,t=>.35*(Math.sin(TAU*440*t)+Math.sin(TAU*659.255*t))),
    make(.5,t=>t>=.15&&t<.175?.5*Math.sin(TAU*440*t):0)
  ];
  for(const source of sources)assert.deepEqual(transcribeClip(source,SR).performance.events,[]);
  assert.ok(transcribeClip(sources[0],SR).diagnostics.silentFrames>=48);
  assert.ok(transcribeClip(sources[1],SR).diagnostics.ambiguousFrames>=48);
  assert.ok(transcribeClip(sources[3],SR).diagnostics.ignoredShortSegments>=1);
});

test('harmonic-rich monophonic note stays an estimate of its fundamental at 44.1kHz',()=>{
  const mono=make(.6,t=>.3*Math.sin(TAU*196*t)+.12*Math.sin(TAU*392*t)+.07*Math.sin(TAU*588*t),44100);
  const r=transcribeClip(mono,44100);
  assert.deepEqual(r.proposals.map(p=>p.note),[55]);
  close(r.proposals[0].durationTicks,288);
});

test('review changes pitch/excludes only selected identified proposals; timestamps and audio ancestry stay',()=>{
  const source=make(.9,t=>t<.3?.5*Math.sin(TAU*440*t):t<.45?0:.4*Math.sin(TAU*523.2511*t));
  const r=transcribeClip(source,SR,{sourceRef});
  const reviewed=reviewTranscription(r,[{id:'note-1',note:68},{id:'note-2',exclude:true}]);
  assert.deepEqual(reviewed.performance.events.map(e=>e.note),[68]);
  assert.equal(reviewed.performance.events[0].tick,r.performance.events[0].tick);
  assert.equal(reviewed.performance.events[0].durationTicks,r.performance.events[0].durationTicks);
  assert.equal(reviewed.performance.events[0].provenance.selectionAuthority,'human-correction');
  assert.equal(reviewed.performance.endTick,r.performance.endTick);
  assert.equal(reviewed.receipt.sourceRef,sourceRef);
  assert.equal(reviewed.proposals[0].originalNote,69);
  assert.equal(reviewed.proposals[1].excluded,true);
  assert.equal(r.proposals[1].excluded,false);
  const restored=reviewTranscription(reviewed,[{id:'note-2',exclude:false}]);
  assert.deepEqual(restored.performance.events.map(e=>e.note),[68,72]);
  assert.throws(()=>reviewTranscription(r,[{id:'note-1',tick:999}]),/Invalid note/);
  assert.throws(()=>reviewTranscription(r,[{id:'unknown',note:60}]),/Invalid note/);
  assert.throws(()=>reviewTranscription(r,[{id:'note-1',note:128}]),/Invalid note/);
});

test('bounded inputs reject nonfinite, invalid lengths/rates and identify loud channel without inventing stereo transcription',()=>{
  const quiet=make(.4,t=>.02*Math.sin(TAU*440*t));
  const loud=make(.4,t=>.5*Math.sin(TAU*523.2511*t));
  const r=transcribeClip([quiet,loud],SR);
  assert.equal(r.diagnostics.analysisChannelIndex,1);
  assert.deepEqual(r.proposals.map(p=>p.note),[72]);
  assert.throws(()=>transcribeClip(new Float32Array(SR*31),SR),/30 seconds/);
  assert.throws(()=>transcribeClip(new Float32Array([NaN]),SR),/finite/);
  assert.throws(()=>transcribeClip(new Float32Array(20),10),/sample rate/);
  assert.throws(()=>transcribeClip([quiet,loud.subarray(0,5)],SR),/decoded PCM/);
});
