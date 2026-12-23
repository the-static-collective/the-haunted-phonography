import {normalizeTab,resolveTab,makeTabExport,hashTabBytes} from './tab.mjs';
import {encodeMidiBytes,encodeMidiDuet} from './midi.mjs';

const schema='haunted-phonograph/tab-session/v1';
export const blankAnswer=lead=>({...lead,notes:[]});

export function normalizeSession(value) {
  if(value?.schema!==schema) return {lead:normalizeTab(value),answer:null};
  const lead=normalizeTab(value.lead),answer=normalizeTab(value.answer);
  if(lead.instrument!==answer.instrument || lead.tempoBpm!==answer.tempoBpm ||
    !lead.tuning.every((pitch,i)=>pitch===answer.tuning[i]))
    throw new TypeError('Original and Answer must share instrument, tuning and tempo.');
  return {lead,answer};
}

export const sessionFile=({lead,answer})=>answer?{schema,lead,answer}:lead;
export const sessionJson=session=>JSON.stringify(sessionFile(session),null,2)+'\n';

export function resolveAnswerTrack(answer) {
  const performance=resolveTab(answer);
  return {...performance,events:performance.events.map(e=>({...e,channel:e.channel+6,
    provenance:{...e.provenance,track:'answer'}}))};
}

export function resolveSession({lead,answer},track='both') {
  if(track==='lead'||!answer&&track==='both') return resolveTab(lead);
  const reply=resolveAnswerTrack(answer??blankAnswer(lead));
  if(track==='answer') return reply;
  const original=resolveTab(lead);
  return {...original,endTick:Math.max(original.endTick,reply.endTick),
    events:[...original.events,...reply.events].sort((a,b)=>a.tick-b.tick||a.channel-b.channel)};
}

export function sessionMidi({lead,answer}) {
  if(!answer) return encodeMidiBytes(resolveTab(lead));
  return encodeMidiDuet(resolveTab(lead),resolveAnswerTrack(answer));
}

export async function sessionReceipt(session) {
  if(!session.answer) return (await makeTabExport(session.lead)).receipt;
  const performance=resolveSession(session), utf8=new TextEncoder();
  const [tabSha256,performanceSha256,midiSha256]=await Promise.all([
    hashTabBytes(utf8.encode(sessionJson(session))),
    hashTabBytes(utf8.encode(JSON.stringify(performance))),
    hashTabBytes(sessionMidi(session))
  ]);
  return {schema:'haunted-phonograph/tab-receipt/v1',tabSha256,performanceSha256,midiSha256,
    eventCount:performance.events.length,projection:'smf-type-1',tracks:['Original','Answer']};
}
