import {normalizeTab,resolveTab,makeTabExport,hashTabBytes} from './tab.mjs';
import {encodeMidiBytes,encodeMidiTracks} from './midi.mjs';

import {DRUM_CHANNEL,normalizeDrums,resolveDrums} from './tab-drums.mjs';

const schema='haunted-phonograph/tab-session/v1';
const drumsSchema='haunted-phonograph/tab-session/v2';
export const blankAnswer=lead=>({...lead,notes:[]});

export function normalizeSession(value) {
  if(value?.schema!==schema&&value?.schema!==drumsSchema)
    return {lead:normalizeTab(value),answer:null};
  const lead=normalizeTab(value.lead);
  const answer=value.schema===drumsSchema&&value.answer===null?null:normalizeTab(value.answer);
  if(answer&&(lead.instrument!==answer.instrument || lead.tempoBpm!==answer.tempoBpm ||
    !lead.tuning.every((pitch,i)=>pitch===answer.tuning[i])))
    throw new TypeError('Original and Answer must share instrument, tuning and tempo.');
  return value.schema===drumsSchema?{lead,answer,drums:normalizeDrums(value.drums)}:{lead,answer};
}

export const sessionFile=({lead,answer,drums})=>drums?{schema:drumsSchema,lead,answer,drums}:answer?{schema,lead,answer}:lead;
export const sessionJson=session=>JSON.stringify(sessionFile(session),null,2)+'\n';

export function answerChannel(string) {
  const channel=string+6;
  return channel>=DRUM_CHANNEL?channel+1:channel;
}

export function resolveAnswerTrack(answer) {
  const performance=resolveTab(answer);
  return {...performance,events:performance.events.map(e=>({...e,channel:answerChannel(e.channel),
    provenance:{...e.provenance,track:'answer'}}))};
}

const drumPart=(drums,lead)=>resolveDrums(drums??{bars:lead.bars,hits:[]},lead);

function sessionTracks({lead,answer,drums}) {
  const parts=[{name:'Original',performance:resolveTab(lead)}];
  if(answer)parts.push({name:'Answer',performance:resolveAnswerTrack(answer)});
  if(drums)parts.push({name:'Haunted Drums',performance:drumPart(drums,lead)});
  return parts;
}

export function resolveSession({lead,answer,drums},track='both') {
  if(track==='lead') return resolveTab(lead);
  if(track==='answer') return resolveAnswerTrack(answer??blankAnswer(lead));
  if(track==='drums') return drumPart(drums,lead);
  const parts=sessionTracks({lead,answer,drums}).map(p=>p.performance);
  const original=parts[0];
  if(parts.length===1)return original;
  return {...original,endTick:Math.max(...parts.map(p=>p.endTick)),
    events:parts.flatMap(p=>p.events).sort((a,b)=>a.tick-b.tick||a.channel-b.channel)};
}

export function sessionMidi(session) {
  const tracks=sessionTracks(session);
  if(tracks.length===1) return encodeMidiBytes(tracks[0].performance);
  return encodeMidiTracks(tracks);
}

export async function sessionReceipt(session) {
  if(!session.answer&&!session.drums) return (await makeTabExport(session.lead)).receipt;
  const performance=resolveSession(session), utf8=new TextEncoder();
  const [tabSha256,performanceSha256,midiSha256]=await Promise.all([
    hashTabBytes(utf8.encode(sessionJson(session))),
    hashTabBytes(utf8.encode(JSON.stringify(performance))),
    hashTabBytes(sessionMidi(session))
  ]);
  return {schema:'haunted-phonograph/tab-receipt/v1',tabSha256,performanceSha256,midiSha256,
    eventCount:performance.events.length,projection:'smf-type-1',tracks:sessionTracks(session).map(p=>p.name)};
}
