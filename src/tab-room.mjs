// Rehearsal Room v1: local, content-addressed sibling takes. A parent hash is
// ancestry evidence, not a signature, account, delivery receipt or license.
import {normalizeSession,sessionFile,sessionJson,sessionReceipt} from './tab-session.mjs';
import {songId,readRiff,extractRiffFragment,riffFragment} from './tab-pass.mjs';
import {EventStore} from './vendor/band-event-store.mjs';

const schema='haunted-phonograph/rehearsal-room/v1';
export const ROOM_TRACKS=['lead','answer','drums'];
export const ROOM_LABELS={lead:'Original',answer:'Answer',drums:'Haunted Drums'};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const canonical=value=>sessionFile(normalizeSession(value));
const score=value=>normalizeSession(value);
const title=value=>typeof value==='string'?value.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,72)||'Untitled riff':'Untitled riff';
const fail=message=>{throw new Error(message);};
const setup=s=>[s.lead.instrument??'guitar',s.lead.tuning,s.lead.tempoBpm];
const track=(s,key)=>s[key]??null;

export async function createRoom(value,name) {
  const base=canonical(sessionFile(value));
  return {schema,name:title(name),base:{id:await songId(score(base)),score:base},takes:[],reunion:null};
}
export function roomInvitation(room) {
  return riffFragment(score(room.base.score),{mode:'turn',name:room.name,parent:null});
}
export async function addRoomTake(room,link) {
  if(room.takes.length>=2||room.reunion)fail('This room already has two takes. Save it and start another room for more.');
  const incoming=readRiff(extractRiffFragment(link));
  if(incoming.mode!=='turn'||incoming.parent!==room.base.id)
    fail('That return does not name this room’s starting riff. Ask for a return from the starting link.');
  const snapshot=canonical(sessionFile(incoming.session)),id=await songId(score(snapshot));
  if(id===room.base.id||room.takes.some(t=>t.id===id))fail('That musical version is already in the room.');
  return {...room,takes:[...room.takes,{id,parent:incoming.parent,name:incoming.name,score:snapshot}]};
}

// Whole-track three-way reconciliation. No hidden note-level or rhythm
// inference. Conflicts are explicit choices, not last-writer-wins edits.
export function compareRoom(room) {
  if(room.takes.length!==2)fail('Bring back two independent takes first.');
  const base=score(room.base.score),[a,b]=room.takes.map(t=>score(t.score));
  if(base.extra||a.extra||b.extra)fail('Extra instrument arrangements use full song files; two-take reunion cannot merge them yet.');
  if(!same(setup(base),setup(a))||!same(setup(base),setup(b)))
    fail('The takes use different tuning, instrument or tempo. Hear each separately; reunion needs the original setup.');
  return ROOM_TRACKS.map(key=>{
    const root=track(base,key),left=track(a,key),right=track(b,key);
    const ac=!same(root,left),bc=!same(root,right);
    const chosen=!ac&&!bc?'base':ac&&!bc?'a':!ac&&bc?'b':same(left,right)?'a':null;
    return {key,label:ROOM_LABELS[key],aChanged:ac,bChanged:bc,choice:chosen};
  });
}

export function proposeReunion(room,choices={}) {
  const comparisons=compareRoom(room);
  if(Object.keys(choices).some(k=>!ROOM_TRACKS.includes(k)))fail('Unknown reunion track.');
  const sources={base:score(room.base.score),a:score(room.takes[0].score),b:score(room.takes[1].score)};
  const decisions={},combined={};
  for(const row of comparisons){
    const selection=choices[row.key]??row.choice;
    if(!['base','a','b'].includes(selection))fail('Choose a version for '+row.label+' before previewing.');
    if(row.choice!==null&&selection!==row.choice)fail('Only conflicting tracks need a choice.');
    decisions[row.key]=selection;
    combined[row.key]=track(sources[selection],row.key);
  }
  return {score:canonical(sessionFile(combined)),choices:decisions,parents:room.takes.map(t=>t.id)};
}

export async function keepReunion(room,proposal) {
  if(room.reunion)fail('This room already has a kept reunion.');
  const checked=proposeReunion(room,proposal.choices);
  if(!same(checked,proposal))fail('The reunion preview no longer matches these takes.');
  const resolved=score(checked.score);
  return {...room,reunion:{...checked,id:await songId(resolved),receipt:await sessionReceipt(resolved)}};
}

// Native EventStore, replayed on open. These are local observations only;
// no authenticated person or network delivery is inferred from a URL.
export function roomWitness(room) {
  const ledger=new EventStore(),sessionId='tab-room:'+room.base.id;
  const append=(id,type,payload)=>ledger.append({id,type,sessionId,timestamp:ledger.getAll().length,payload});
  const capture=(id,hash,description,parentCaptureId)=>append(id,'capture.recorded',{
    actorId:'local-editor',material:{kind:'file',artifactRef:'tab:'+hash,sha256:'sha256:'+hash},
    intent:description,localObservedAt:null,parentCaptureId});
  append('room','session.opened',{sessionId});
  capture('base',room.base.id,'Frozen starting riff',null);
  room.takes.forEach((take,i)=>{
    const n=i+1,h='handoff-'+n;
    append(h,'handoff.recorded',{actorId:'local-editor',sourceCaptureIds:['base'],
      destination:'unverified-return-link',outbound:{completeness:'EXACT',sha256:'sha256:'+room.base.id},
      delivery:{status:'UNKNOWN',evidence:[],reason:'No network delivery observed'}});
    append('return-'+n,'return.recorded',{actorId:'local-editor',provider:'Pass the Riff',providerArtifactId:null,
      observed:{artifactRef:'tab:'+take.id},relation:{handoffId:h,status:'CLAIMED',
        evidence:['parent-content-hash:'+room.base.id],reason:'Link declares matching parent; sender is not authenticated'}});
  });
  if(room.reunion)capture('reunion',room.reunion.id,'Locally kept reunion of '+room.reunion.parents.join(' and '),'base');
  return EventStore.deserialize(ledger.serialize()).getAll();
}

export function roomJson(room) {
  return JSON.stringify({...room,witness:roomWitness(room)},null,2)+'\n';
}

// Recompute every content id, parent and kept MIDI receipt before restoring.
// The file is an unsigned portable record; a valid file is not proof of identity.
export async function openRoom(value) {
  if(value?.schema!==schema||!Array.isArray(value.takes)||value.takes.length>2)
    fail('This is not a Rehearsal Room file.');
  let room=await createRoom(score(value.base?.score),value.name);
  if(!same(room.base,value.base))fail('Starting riff contents or ID changed.');
  for(const take of value.takes){
    const snapshot=canonical(take.score);
    if(take.parent!==room.base.id||take.id!==await songId(score(snapshot))||
      take.id===room.base.id||room.takes.some(t=>t.id===take.id)||
      !same(take,{id:take.id,parent:room.base.id,name:title(take.name),score:snapshot}))
      fail('A saved take has invalid ancestry or changed contents.');
    room={...room,takes:[...room.takes,take]};
  }
  if(value.reunion!==null){
    const proposal=proposeReunion(room,value.reunion?.choices);
    room=await keepReunion(room,proposal);
    if(!same(room.reunion,value.reunion))fail('Kept reunion does not match its tracks or receipt.');
  }
  if(!same(roomWitness(room),value.witness))fail('Room witness history did not replay.');
  return room;
}
