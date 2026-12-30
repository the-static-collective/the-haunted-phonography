import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initTuner} from '../tab/tuner-ui.mjs';
import {frequencyOf} from '../src/tab-tuner.mjs';
class Element extends EventTarget{
 constructor(){super();this.textContent='';this.style={};this.dataset={};this.open=false;this.disabled=false;this.children=[];}
 replaceChildren(...items){this.children=items;}
 showModal(){this.open=true;}close(){this.open=false;this.dispatchEvent(new Event('close'));}
 click(){this.dispatchEvent(new Event('click'));}
}
class Track extends EventTarget{constructor(){super();this.stopped=0;}stop(){this.stopped++;}}
const delay=ms=>new Promise(r=>setTimeout(r,ms));
test('tuner opens from active tuning, tracks PCM locally, closes, denies, and cancels pending permission',async()=>{
 const els=new Map(),$=id=>{if(!els.has(id))els.set(id,new Element());return els.get(id);};
 const doc=new EventTarget();doc.getElementById=$;doc.hidden=false;
 globalThis.document=doc;globalThis.window=new EventTarget();globalThis.Option=class{constructor(text,value){this.text=text;this.value=value;}};
 let track=new Track(),requests=0,pending=null,mode='allow',closed=0;
 const getUserMedia=async()=>{requests++;if(mode==='deny')throw new Error('NotAllowed');if(mode==='pending')return new Promise(r=>pending=r);return {getTracks:()=>[track],getAudioTracks:()=>[track]};};
 Object.defineProperty(globalThis,'navigator',{value:{mediaDevices:{getUserMedia}},configurable:true});
 const freq=frequencyOf(36)*2**(-25/1200);
 const node=()=>({connect(){},disconnect(){}});
 class Audio{
  constructor(){this.sampleRate=48000;this.destination={};}
  resume(){return Promise.resolve();}
  close(){closed++;return Promise.resolve();}
  createMediaStreamSource(){return node();}
  createAnalyser(){return {...node(),getFloatTimeDomainData(b){for(let i=0;i<b.length;i++)b[i]=.4*Math.sin(2*Math.PI*freq*i/48000);}};}
  createGain(){return {...node(),gain:{value:1}};}
 }
 globalThis.AudioContext=Audio;
 const tuning=[60,55,52,48,43,36],original=JSON.stringify(tuning);
 initTuner({getTuning:()=>tuning,getString:()=>5,stopPlayback(){}});
 $('tuner-open').click();assert.equal(requests,0);assert.match($('tuner-goal').textContent,/C2/);
 $('tuner-start').click();await delay(370);
 assert.match($('tuner-cents').textContent,/-2[4-6] cents/);
 assert.match($('tuner-result').textContent,/Flat/);assert.match($('tuner-status').textContent,/No recording/);
 $('tuner-close').click();assert.equal(track.stopped,1);assert.equal(closed,1);assert.equal(JSON.stringify(tuning),original);
 mode='deny';$('tuner-open').click();$('tuner-start').click();await delay(10);
 assert.match($('tuner-status').textContent,/Microphone access not available/);assert.equal($('tuner-start').disabled,false);
 $('tuner-close').click();mode='pending';track=new Track();$('tuner-open').click();$('tuner-start').click();assert.ok(pending);
 $('tuner-close').click();pending({getTracks:()=>[track],getAudioTracks:()=>[track]});await delay(10);assert.equal(track.stopped,1);assert.equal($('tuner-dialog').open,false);
});
