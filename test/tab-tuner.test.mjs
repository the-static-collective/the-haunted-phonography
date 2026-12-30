import {test} from 'node:test';
import assert from 'node:assert/strict';
import {frequencyOf,noteName,tunerTargets,listen,describeTuning} from '../src/tab-tuner.mjs';
import {TUNING_PRESETS,UKULELE_TUNINGS} from '../src/tab.mjs';
const signal=(note,cents=0,rate=48000,amp=.4)=>Float32Array.from({length:Math.ceil(rate*.16)},(_,i)=>{
 const phase=2*Math.PI*frequencyOf(note)*2**(cents/1200)*i/rate;return amp*(Math.sin(phase)+.45*Math.sin(phase*2)+.23*Math.sin(phase*3));});
test('all existing instrument presets, alternate low C and both uke G octaves preserve actual string order',()=>{
 for(const p of [...Object.values(TUNING_PRESETS),...Object.values(UKULELE_TUNINGS)])assert.deepEqual(tunerTargets(p).map(t=>t.midi),p);
 assert.equal(tunerTargets(TUNING_PRESETS.cgcegc).at(-1).name,'C2');
 assert.equal(tunerTargets(UKULELE_TUNINGS.highG).at(-1).name,'G4');
 assert.equal(tunerTargets(UKULELE_TUNINGS.lowG).at(-1).name,'G3');
 assert.equal(tunerTargets([60,55,52,48,43,24]).at(-1).supported,false);
});
test('continuous unrounded pitch across guitar and uke at 44.1, 48 and 16 kHz',()=>{
 for(const rate of [44100,48000,16000])for(const note of new Set([...Object.values(TUNING_PRESETS).flat(),...Object.values(UKULELE_TUNINGS).flat()]))for(const cents of [-70,-49,-25,0,25,49,70]){
   const r=listen(signal(note,cents,rate),rate,note);
   assert.ok('frequency' in r,`${rate} ${note} ${cents} rejected`);
   assert.ok(Math.abs(r.cents-cents)<3.5,`${rate} ${note} ${cents} got ${r.cents}`);
   assert.equal(r.status,cents<0?'flat':cents>0?'sharp':'in-tune');
 }
});
test('chromatic chooses nearest semitone but selected string retains signed pitch offset',()=>{
 const f=frequencyOf(36)*2**(70/1200);
 assert.equal(describeTuning(f).target,37);
 assert.equal(describeTuning(f,36).status,'sharp');
 assert.ok(Math.abs(describeTuning(f,36).cents-70)<1e-9);
});
test('octave mismatch is never called in tune; high and low G remain distinct',()=>{
 for(const [played,selected] of [[55,67],[67,55]]){
   const r=listen(signal(played),48000,selected);
   assert.equal(r.status,'different-pitch');assert.equal(r.nearest,played);
   assert.ok(Math.abs(Math.abs(r.cents)-1200)<3.5);
 }
});
test('silence, weak signal, too short, invalid or ambiguous harmonic input never report a false pitch',()=>{
 assert.equal(listen(new Float32Array(8192),48000,36).status,'silent');
 assert.equal(listen(signal(36,0,48000,.0001),48000,36).status,'silent');
 assert.equal(listen(new Float32Array(10),48000,36).status,'insufficient');
 const bad=signal(36);bad[0]=Infinity;assert.equal(listen(bad,48000,36).status,'ambiguous');
 const noFund=Float32Array.from({length:8192},(_,i)=>.3*Math.sin(4*Math.PI*frequencyOf(36)*i/48000)+.3*Math.sin(6*Math.PI*frequencyOf(36)*i/48000));
 assert.notEqual(listen(noFund,48000,36).status,'in-tune');
});
test('custom tuning targets use note values, not preset names',()=>{
 assert.deepEqual(tunerTargets([63,59,53,49,44,37]).map(x=>x.name),['D♯4','B3','F3','C♯3','G♯2','C♯2']);
 assert.equal(noteName(69),'A4');assert.equal(frequencyOf(69),440);
 assert.throws(()=>tunerTargets([64,59]));
});
