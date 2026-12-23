// Browser-only local bridge to native Field Answer. No audio is sent anywhere.
// Memory is a human-kept influence-only mutation-path invitation, not training.
import {fieldAnswerProgram} from './field-answer-core.mjs';
import {webCanonicalHash} from './ring-web.mjs';
import {buildHauntCapsuleBody,validateHauntCapsuleShape,deepFreeze} from './haunt-capsule-core.mjs';

const SAMPLE_RATE=44100,MAX_AUDIO=12*1024*1024;
const encoder=new TextEncoder();
const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
const digest=async bytes=>new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
const hash=async bytes=>hex(await digest(bytes));
const text=(bytes,at,len)=>String.fromCharCode(...bytes.subarray(at,at+len));
const encode64=bytes=>{
  let str='';
  for(let i=0;i<bytes.length;i+=32768)str+=String.fromCharCode(...bytes.subarray(i,i+32768));
  return btoa(str);
};
const decode64=str=>Uint8Array.from(atob(str),x=>x.charCodeAt(0));
const unsupported=()=>new TypeError('Choose 44.1 kHz 16-bit PCM WAV, mono or stereo (at most 12 MiB canonical stereo).');
const issued=new WeakSet();

export function canonicalBandmateWav(value) {
  if(!(value instanceof Uint8Array)&&!(value instanceof ArrayBuffer))throw unsupported();
  if(value.byteLength>MAX_AUDIO)throw unsupported();
  const bytes=Uint8Array.from(value instanceof Uint8Array?value:new Uint8Array(value));
  if(bytes.length<44||bytes.length>MAX_AUDIO||text(bytes,0,4)!=='RIFF'||text(bytes,8,4)!=='WAVE')throw unsupported();
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(view.getUint32(4,true)+8!==bytes.length)throw unsupported();
  let offset=12,fmt=null,data=null;
  while(offset<bytes.length){
    if(offset+8>bytes.length)throw unsupported();
    const len=view.getUint32(offset+4,true),chunk=text(bytes,offset,4),start=offset+8;
    if(start+len+(len%2)>bytes.length)throw unsupported();
    if(chunk==='fmt '){
      if(fmt||len<16)throw unsupported();
      fmt={format:view.getUint16(start,true),channels:view.getUint16(start+2,true),
        rate:view.getUint32(start+4,true),byteRate:view.getUint32(start+8,true),
        align:view.getUint16(start+12,true),bits:view.getUint16(start+14,true)};
    }
    if(chunk==='data'){if(data)throw unsupported();data=bytes.subarray(start,start+len);}
    offset=start+len+(len%2);
  }
  if(!fmt||!data||!data.length||fmt.format!==1||fmt.rate!==SAMPLE_RATE||fmt.bits!==16||
    ![1,2].includes(fmt.channels)||fmt.align!==2*fmt.channels||fmt.byteRate!==SAMPLE_RATE*fmt.align||
    data.length%fmt.align!==0)throw unsupported();
  const frames=data.length/fmt.align;
  if(fmt.channels===2)return {bytes,frames,conversion:'none',original:bytes};
  const canonical=new Uint8Array(44+frames*4);
  if(canonical.length>MAX_AUDIO)throw unsupported();
  const v=new DataView(canonical.buffer),tag=(at,str)=>canonical.set(Uint8Array.from(str,c=>c.charCodeAt(0)),at);
  tag(0,'RIFF');v.setUint32(4,canonical.length-8,true);tag(8,'WAVE');tag(12,'fmt ');
  v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,2,true);
  v.setUint32(24,SAMPLE_RATE,true);v.setUint32(28,SAMPLE_RATE*4,true);v.setUint16(32,4,true);v.setUint16(34,16,true);
  tag(36,'data');v.setUint32(40,frames*4,true);
  for(let i=0;i<frames;i++){
    canonical[44+i*4]=canonical[46+i*4]=data[i*2];
    canonical[45+i*4]=canonical[47+i*4]=data[i*2+1];
  }
  return {bytes:canonical,frames,conversion:'mono-duplicated-to-stereo',original:bytes};
}

async function runFieldAnswer(request) {
  const program=fieldAnswerProgram(request);
  let step=program.next();
  while(!step.done){
    const {kind,value}=step.value;
    let answer;
    if(kind==='canonical')answer=await webCanonicalHash(value);
    else if(kind==='text')answer=await digest(encoder.encode(value));
    else if(kind==='bytes')answer=await hash(value);
    else throw new TypeError('Unknown Field Answer hash request.');
    step=program.next(answer);
  }
  return step.value;
}

export async function openBandmateMemory(value) {
  const capsule=structuredClone(typeof value==='string'?JSON.parse(value):value);
  validateHauntCapsuleShape(capsule);
  const {capsuleId,...body}=capsule;
  if(await webCanonicalHash(body)!==capsuleId)throw new TypeError('HAUNT capsule content hash does not match.');
  if(capsule.origin.appliance!=='haunted-phonograph'||
    capsule.origin.policy!=='tab-bandmate-keep/v1'||
    !capsule.invitations.some(inv=>inv.pressure==='field-answer-return'&&inv.strength===1))
    throw new TypeError('This valid HAUNT capsule has no Bandmate return invitation.');
  return deepFreeze(capsule);
}

export async function draftBandmate(wavBytes,{variation=1,memory=null}={}) {
  if(!Number.isInteger(variation)||variation<1||variation>99)throw new RangeError('Choose a variation number from 1 to 99.');
  const canonical=canonicalBandmateWav(wavBytes);
  const audioSha256=await hash(canonical.bytes),sourceSha256=await hash(canonical.original);
  const verified=memory?await openBandmateMemory(memory):null;
  const memoryId=verified?.capsuleId??null;
  // This capsule invitation can alter only the digest-seeded proposal path.
  const seed='tab-bandmate/v1:'+variation+(memoryId?':haunt:'+memoryId:'');
  const duration_ms=canonical.frames*1000/SAMPLE_RATE;
  const request={schema:'haunted-phonograph/field-answer-request/v0',seed,window:{
    window_id:'autodisco-audio-window-v0:tab:'+audioSha256,
    audio_sha256:audioSha256,source_sha256:sourceSha256,
    requested_bounds:{start_ms:0,end_ms:duration_ms},duration_ms,media_type:'audio/wav',
    base64:encode64(canonical.bytes)
  }};
  const result=deepFreeze(await runFieldAnswer(request));
  // End tick is a transport padding field only; retain the native receipt's exact performance.
  const performance=deepFreeze({...result.performance,
    endTick:Math.max(...result.performance.events.map(e=>e.tick+e.durationTicks))});
  const adapterBody={schema:'haunted-phonograph/tab-bandmate-proposal/v1',status:'proposed',
    sourceSha256:'sha256:'+sourceSha256,canonicalAudioSha256:'sha256:'+audioSha256,
    conversion:canonical.conversion,variation,memoryId,fieldAnswerReceipt:result.receipt,
    memoryAuthority:'influence-only',sourcePitchInferred:false};
  const receipt=deepFreeze({...adapterBody,receiptHash:await webCanonicalHash(adapterBody)});
  const draft=Object.freeze({performance,receipt,result,memoryId,midiBytes:decode64(result.midi.base64),
    auditionBytes:decode64(result.audition.base64)});
  issued.add(draft);
  return draft;
}

export async function keepBandmate(draft) {
  if(!issued.has(draft))throw new TypeError('Keep only a live native Field Answer proposal.');
  const encounterRef=draft.receipt.receiptHash;
  const body=buildHauntCapsuleBody({
    sourceRef:draft.receipt.sourceSha256,encounterRef,
    origin:{appliance:'haunted-phonograph',receiptRef:encounterRef,policy:'tab-bandmate-keep/v1'},
    relations:[{relation:'human-kept-field-answer',direction:'positive',strength:1,evidenceRefs:[encounterRef]}],
    invitations:[{pressure:'field-answer-return',strength:1,allowedSurfaces:['mutation-path']}],
    lineage:{parentRefs:[],influenceOnlyRefs:draft.memoryId?[draft.memoryId]:[],refusedRefs:[]},
    derivedFrom:[encounterRef,draft.result.receipt.receipt_hash]
  });
  const capsule={...body,capsuleId:await webCanonicalHash(body)};
  return openBandmateMemory(capsule);
}
