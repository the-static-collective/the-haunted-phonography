import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {blankTab,demoTab,editTab,resolveTab} from '../src/tab.mjs';
import {draftAnswer,keepAnswer} from '../src/tab-answer.mjs';
import {boxCells} from '../src/tab-regions.mjs';
import {encodeMidiBytes} from '../src/midi.mjs';
import {blankAnswer,normalizeSession,resolveSession,sessionJson,sessionMidi,sessionReceipt} from '../src/tab-session.mjs';

const firstBar=tab=>boxCells({step:0,string:0},{step:7,string:tab.tuning.length-1});
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');

function readMidi(bytes) {
  const b=Buffer.from(bytes);
  assert.equal(b.toString('ascii',0,4),'MThd');
  const count=b.readUInt16BE(10), tracks=[];
  let p=14;
  const vlq=()=>{
    let n=0, byte;
    do {byte=b[p++];n=(n<<7)|(byte&127);} while(byte&128);
    return n;
  };
  while(p<b.length) {
    assert.equal(b.toString('ascii',p,p+4),'MTrk');
    const end=p+8+b.readUInt32BE(p+4);
    p+=8;
    const events=[];
    let tick=0,tempo=0,name,done=false;
    while(p<end) {
      assert.equal(done,false);
      tick+=vlq();
      const type=b[p++];
      if(type===255) {
        const kind=b[p++],size=vlq();
        if(kind===3)name=b.toString('ascii',p,p+size);
        if(kind===81)tempo++;
        if(kind===47)done=true;
        p+=size;
      } else {events.push({tick,type,note:b[p++],velocity:b[p++]});}
    }
    assert.equal(p,end);
    assert.equal(done,true);
    tracks.push({events,tempo,name});
  }
  assert.equal(tracks.length,count);
  return {format:b.readUInt16BE(8),tracks};
}

test('second track answers immediately after selection even while original has notes there',()=>{
  const lead=demoTab(), destination=blankAnswer(lead), session={lead,answer:null};
  const before=sessionJson(session), midi=sessionMidi(session);
  const proposal=draftAnswer(lead,firstBar(lead),destination);
  assert.equal(proposal.start,8);
  assert.equal(sessionJson(session),before);
  assert.deepEqual(sessionMidi(session),midi);
  const answer=keepAnswer(lead,proposal,destination);
  assert.deepEqual(lead,demoTab());
  assert.ok(answer.notes.every(n=>n.origin==='accepted-answer'));
  assert.equal(resolveTab(lead).events.length,lead.notes.length);
  assert.throws(()=>keepAnswer(lead,proposal,editTab(destination,{step:8,string:0,fret:3,length:1})),/Answer track changed/);
});

test('answered part protects earlier answers and notes ringing past their last bar',()=>{
  const lead=demoTab(), dest={...blankAnswer(lead),bars:1,notes:[{step:7,string:0,fret:0,length:8}]};
  const proposal=draftAnswer(lead,firstBar(lead),dest);
  assert.equal(proposal.start,16);
  const answer=keepAnswer(lead,proposal,dest);
  assert.deepEqual(answer.notes[0],dest.notes[0]);
});

test('two real MIDI tracks retain tick, pitch, timing and independent channels for unisons',()=>{
  const lead=editTab(blankTab(),{step:0,string:0,fret:5,length:3});
  const answer=editTab(blankTab(),{step:0,string:0,fret:5,length:1});
  const session={lead,answer};
  const {format,tracks}=readMidi(sessionMidi(session));
  assert.equal(format,1);
  assert.deepEqual(tracks.map(t=>[t.name,t.tempo]),[['Original',1],['Answer',0]]);
  assert.deepEqual(tracks[0].events,[
    {tick:0,type:0x90,note:69,velocity:80},{tick:720,type:0x80,note:69,velocity:0}
  ]);
  assert.deepEqual(tracks[1].events,[
    {tick:0,type:0x96,note:69,velocity:80},{tick:240,type:0x86,note:69,velocity:0}
  ]);
  assert.equal(resolveSession(session).events.length,2);
  assert.equal(resolveSession(session,'lead').events[0].channel,0);
  assert.equal(resolveSession(session,'answer').events[0].channel,6);
});

test('uke two-track file reopens exactly and receipt matches exported bytes',async()=>{
  const lead=demoTab('ukulele'), dest=blankAnswer(lead);
  const answer=keepAnswer(lead,draftAnswer(lead,firstBar(lead),dest),dest);
  const session={lead,answer};
  assert.deepEqual(normalizeSession(JSON.parse(sessionJson(session))),session);
  const receipt=await sessionReceipt(session);
  assert.equal(receipt.tabSha256,digest(sessionJson(session)));
  assert.equal(receipt.midiSha256,digest(sessionMidi(session)));
  assert.equal(receipt.projection,'smf-type-1');
  assert.throws(()=>normalizeSession({...JSON.parse(sessionJson(session)),answer:{...answer,tempoBpm:100}}),/share/);
  const old=normalizeSession(lead);
  assert.equal(old.answer,null);
  assert.deepEqual(sessionMidi(old),encodeMidiBytes(resolveTab(lead)));
});

test('Haunted Drums shares the clock without taking a melodic channel',()=>{
  const lead=editTab(blankTab(),{step:1,string:3,fret:5,length:3});
  const answer=editTab(blankTab(),{step:1,string:3,fret:5,length:1});
  const drums={bars:2,hits:[
    {step:1,voice:'snare',level:'ghost'},
    {step:2,voice:'kick',level:'accent'},
    {step:2,voice:'bell',level:'hit'}
  ]};
  const session={lead,answer,drums};
  const {format,tracks}=readMidi(sessionMidi(session));
  assert.equal(format,1);
  assert.deepEqual(tracks.map(t=>[t.name,t.tempo]),[['Original',1],['Answer',0],['Haunted Drums',0]]);
  assert.deepEqual(tracks[0].events[0],{tick:240,type:0x93,note:55,velocity:80});
  assert.equal(tracks[1].events[0].type&15,10);
  assert.deepEqual(tracks[2].events.filter(e=>e.velocity),[
    {tick:120,type:0x99,note:38,velocity:38},
    {tick:240,type:0x99,note:36,velocity:120},
    {tick:240,type:0x99,note:56,velocity:92}
  ]);
  assert.equal(readMidi(sessionMidi({...session,answer:null})).tracks.length,2);
  assert.deepEqual(resolveSession(session).events.map(e=>e.tick),[120,240,240,240,240]);
  assert.deepEqual(resolveSession(session,'drums').events.map(e=>e.provenance.voice),['snare','kick','bell']);
  assert.deepEqual(normalizeSession(JSON.parse(sessionJson(session))),session);
});
