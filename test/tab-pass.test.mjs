import {test} from 'node:test';
import assert from 'node:assert/strict';
import {demoTab,editTab} from '../src/tab.mjs';
import {seedDrums} from '../src/tab-drums.mjs';
import {blankAnswer,sessionJson,sessionMidi} from '../src/tab-session.mjs';
import {copyRiffText,extractRiffFragment,MAX_RIFF_LINK,readRiff,riffFragment,songId} from '../src/tab-pass.mjs';

const decode=fragment=>JSON.parse(Buffer.from(fragment.split('.')[1],'base64url'));
const encode=value=>'#riff=v1.'+Buffer.from(JSON.stringify(value)).toString('base64url');
const lead=demoTab('ukulele');
const answer=editTab(blankAnswer(lead),{step:3,string:0,fret:14,length:7,origin:'accepted-answer'});
const drums=seedDrums({bars:2,hits:[]});

test('link round-trips the exact song, but not in-memory editing state',async()=>{
  const session={lead,answer,drums};
  const opts={mode:'turn',name:'Séance 🌘',parent:await songId({lead,answer:null})};
  const fragment=riffFragment({...session,ignoredInternalState:'does not travel'},opts);
  assert.equal(fragment,riffFragment(session,opts));
  const receive=readRiff(fragment);
  assert.equal(receive.name,opts.name);
  assert.equal(receive.mode,'turn');
  assert.equal(receive.parent,opts.parent);
  assert.equal(sessionJson(receive.session),sessionJson(session));
  assert.deepEqual(sessionMidi(receive.session),sessionMidi(session));
  assert.equal(extractRiffFragment('https://anywhere.test/play'+fragment),fragment);
});

test('a drum turn preserves source bytes and names its immediate predecessor',async()=>{
  const before={lead,answer:null}, link=riffFragment(before,{mode:'turn',name:'First pass'});
  const hearing=readRiff(link);
  const after={...hearing.session,drums};
  const returnLink=riffFragment(after,{mode:'turn',name:'Second pass',parent:await songId(hearing.session)});
  assert.notEqual(returnLink,link);
  assert.deepEqual(readRiff(returnLink).session.lead,lead);
  assert.equal(readRiff(returnLink).parent,await songId(before));
  assert.equal(readRiff(link).session.drums,undefined);
});

test('listening links signal listening mode; malformed and oversize data refuse',()=>{
  const fragment=riffFragment({lead,answer,drums},{mode:'listen',name:'A riff'});
  assert.equal(readRiff(fragment).mode,'listen');
  const malformed=[
    data=>{data[0]=2;},data=>{data[1]='not an identifier';},data=>{data[3]=9;},
    data=>{data[6][1][0][2]=99;},data=>{data[7][1][0][4]=0;},data=>{data[8][1][0][1]='0';}
  ];
  for(const mutate of malformed){const data=decode(fragment);mutate(data);assert.throws(()=>readRiff(encode(data)));}
  assert.throws(()=>readRiff('#riff=v1.'+'A'.repeat(MAX_RIFF_LINK)));
  assert.throws(()=>extractRiffFragment('https://anywhere.test/'));
  const dense={...lead,bars:16,notes:Array.from({length:512},(_,i)=>({step:Math.floor(i/4),string:i%4,fret:15,length:1}))};
  assert.throws(()=>riffFragment({lead:dense,answer:dense},{mode:'turn',name:'Too big'}),/save tab/i);
});

test('copy reports success only if a clipboard route worked',async()=>{
  let written='';
  const link='https://example.test/#riff=v1.example';
  assert.equal(await copyRiffText(link,{copySelection:()=>true,writeText:async v=>{written=v;}}),true);
  assert.equal(written,'');
  assert.equal(await copyRiffText(link,{copySelection:()=>false,writeText:async v=>{written=v;}}),true);
  assert.equal(written,link);
  assert.equal(await copyRiffText(link,{copySelection:()=>{throw Error('unavailable');},
    writeText:async()=>{throw Error('permission');}}),false);
  assert.equal(await copyRiffText(link,{}),false);
});
