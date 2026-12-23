// Authored Tab -> explicit Static Live intent -> native stage compiler.
// The tab receipt is verified as itself, never relabelled an older Phonograph receipt.
import {normalizeSession,sessionFile,sessionJson,sessionReceipt,sessionMidi,resolveSession} from './tab-session.mjs';
import {hashTabBytes} from './tab.mjs';
import {compileStageProjection} from './vendor/static-live-compiler.mjs';
import {renderSetlist,renderRouting} from './vendor/static-live-stage-aids.mjs';
import {openRoom,roomJson} from './tab-room.mjs';
import {renderStem,renderClick,combineStemWaves,SAMPLE_RATE} from './tab-stage-audio.mjs';
import {zipStored} from './tab-stage-zip.mjs';

const utf8=new TextEncoder();
const json=o=>utf8.encode(JSON.stringify(o,null,2)+'\n');
const sha=async b=>'sha256:'+await hashTabBytes(b);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export const STAGE_PARTS=[
  {key:'lead',label:'Original',role:'Original player',capability:'original.live'},
  {key:'answer',label:'Answer',role:'Answer player',capability:'answer.live'},
  {key:'drums',label:'Haunted Drums',role:'Drummer',capability:'drums.live'},
  {key:'extra',label:'Extra instrument',role:'Extra instrument player',capability:'extra.live'}
];
export function stageParts(session){return STAGE_PARTS.map(p=>p.key==='extra'&&session.extra?{...p,label:session.extra.cartridge.name,role:session.extra.cartridge.name+' player'}:p);}
const title=s=>typeof s==='string'?s.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,96)||'Untitled riff':'Untitled riff';
const fail=s=>{throw new Error(s);};

export async function stageSource(session,name,room=null) {
  const score=sessionFile(normalizeSession(sessionFile(session)));
  const s=normalizeSession(score);
  const receipt=await sessionReceipt(s);
  if(room){
    const checked=await openRoom(JSON.parse(roomJson(room)));
    if(!checked.reunion||!same(checked.reunion.score,score)||!same(checked.reunion.receipt,receipt))
      fail('A stage room source must be its verified kept reunion.');
    return {score,receipt,name:title(name),room:JSON.parse(roomJson(checked))};
  }
  return {score,receipt,name:title(name),room:null};
}

// This crossing only claims locally authored score/receipt consistency. No
// artist authentication, source observation, actual performer presence or live broadcast.
export async function planStage(source,liveRoles=[]) {
  const session=normalizeSession(source.score),receipt=await sessionReceipt(session);
  if(!same(receipt,source.receipt))fail('Tab receipt does not match the starting score, resolved performance and MIDI.');
  const performance=resolveSession(session);
  if(!performance.events.length)fail('Add at least one note or drum hit before preparing a stage package.');
  if(source.room!==null){
    const verified=await openRoom(source.room);
    if(!verified.reunion||!same(verified.reunion.score,sessionFile(session))||!same(verified.reunion.receipt,receipt))
      fail('Stage source does not match the kept reunion.');
  }
  const parts=stageParts(session).map(part=>({...part,performance:resolveSession(session,part.key)}))
    .filter(part=>part.performance.events.length);
  if(!Array.isArray(liveRoles)||new Set(liveRoles).size!==liveRoles.length||
    liveRoles.some(key=>!parts.some(p=>p.key===key)))fail('Choose players only for tracks that contain music.');
  const intent={version:'static-live.live-intent/v0.1',
    song:{id:'tab-'+receipt.tabSha256.slice(0,16),title:title(source.name)},meter:'4/4',
    landmarks:Array.from({length:Math.ceil(performance.endTick/(performance.ppq*4))},(_,i)=>'Bar '+(i+1)),
    requiredCapabilities:parts.map(p=>p.capability),
    stems:parts.map(p=>({id:p.key+'-fallback',kind:'fallback',coversCapability:p.capability,
      path:'stems/'+p.key+'.wav',output:'foh'})),
    cues:{click:'CLICK-PRIVATE.wav',voice:null}
  };
  const receiptHash=await sha(json(receipt));
  const packet={version:'static-live.performance-packet/v0.1',
    song:{...intent.song,sourceReceipt:'tab-receipt:'+receiptHash},
    tempo:{bpm:performance.tempoBpm,meter:intent.meter},landmarks:intent.landmarks,
    requiredCapabilities:intent.requiredCapabilities,stems:intent.stems,cues:intent.cues};
  const configuration={id:'tab-'+(liveRoles.length?parts.filter(p=>liveRoles.includes(p.key)).map(p=>p.key).join('-'):'all-backing'),
    label:liveRoles.length?'Selected live players':'All backing',
    performers:parts.filter(p=>liveRoles.includes(p.key)).map(p=>({id:'live-'+p.key,label:p.role,capabilities:[p.capability]}))};
  const projection=compileStageProjection(packet,configuration);
  const enabled=new Set(projection.enabledStems.map(s=>s.id));
  const backingParts=parts.filter(p=>enabled.has(p.key+'-fallback'));
  const backing={...performance,events:backingParts.flatMap(p=>p.performance.events)
    .sort((a,b)=>a.tick-b.tick||a.channel-b.channel)};
  const crossing={schema:'haunted-phonograph/tab-static-live-crossing/v1',status:'verified-local-projection',
    adapter:'tab-stage/v1',compiler:'static-live@38e67b2930cea09c3e01a05447a6e92a67c2468f',
    tabReceiptSha256:receiptHash,sourceTabSha256:'sha256:'+receipt.tabSha256,
    resolvedPerformanceSha256:'sha256:'+receipt.performanceSha256,midiSha256:'sha256:'+receipt.midiSha256,
    room:source.room?{base:source.room.base.id,parents:source.room.reunion.parents,reunion:source.room.reunion.id}:null,
    liveIntentSha256:await sha(json(intent)),packetSha256:await sha(json(packet)),configurationSha256:await sha(json(configuration)),
    projectionSha256:await sha(json(projection)),selectedLiveRoles:parts.filter(p=>liveRoles.includes(p.key)).map(p=>p.key),
    authenticatedPerformers:false,performed:false,broadcast:false,hardwareSoundcheck:false};
  return {session,receipt,performance,parts,backingParts,backing,intent,packet,configuration,projection,crossing};
}

export async function makeStagePackage(source,roles=[]) {
  const p=await planStage(source,roles);
  if(!p.projection.playable)fail('An unresolved stage part has no backing stem.');
  const musicFrames=Math.round(p.performance.endTick/p.performance.ppq*60/p.performance.tempoBpm*SAMPLE_RATE);
  const stems=new Map(p.parts.map(part=>[part.key,renderStem(part.performance,part.key,musicFrames)]));
  const backing=combineStemWaves(p.backingParts.map(part=>stems.get(part.key)),musicFrames);
  const click=renderClick(p.performance,musicFrames);
  const included=p.backingParts.map(part=>part.label).join(', ')||'None (all live; backing WAV is silent)';
  const files=new Map([
    ['START-HERE.txt',utf8.encode('STATIC LIVE / TAB PHONOGRAPH — STAGE PACKAGE\n\n'+p.packet.song.title+'\n'+p.performance.tempoBpm+' BPM · 4/4 · '+musicFrames+' frames @ '+SAMPLE_RATE+' Hz\n\nPLAY TO AUDIENCE: BACKING.wav — '+included+'\nHEADPHONES / IN-EARS ONLY: CLICK-PRIVATE.wav (never mix into audience).\nStart both files at the same sample, no count-in. Individual synthesized stems are in stems/ for rehearsing or rearranging; do not play them on top of BACKING.wav.\nAll audio is mono PCM16, same duration. Synthesizer sounds are not sampled instruments. MIDI and tab preserve the full kept score, including live parts. Private sibling takes are not in this package; save the room separately.\nRead routing.md and setlist.md. Check gains, routing and timing at soundcheck; this package does not connect gear, start OBS, broadcast or publish anything.\n')],
    ['BACKING.wav',backing],['CLICK-PRIVATE.wav',click],
    ...[...stems].map(([key,bytes])=>['stems/'+key+'.wav',bytes]),
    ['tab.json',utf8.encode(sessionJson(p.session))],['song.mid',sessionMidi(p.session)],
    ['tab-receipt.json',json(p.receipt)],['performance.json',json(p.performance)],
    ['live-intent.json',json(p.intent)],['packet.json',json(p.packet)],['configuration.json',json(p.configuration)],
    ['projection.json',json(p.projection)],['crossing.json',json(p.crossing)],
    ['setlist.md',utf8.encode(renderSetlist(p.projection))],['routing.md',utf8.encode(renderRouting(p.projection))]
  ]);
  const hashes={};
  for(const [path,bytes] of files)hashes[path]={byteLength:bytes.length,sha256:await sha(bytes)};
  files.set('manifest.json',json({schema:'haunted-phonograph/stage-package/v1',
    status:'rendered-local-not-soundchecked',frames:musicFrames,sampleRate:SAMPLE_RATE,channels:1,bitDepth:16,
    backingParts:p.backingParts.map(part=>part.key),files:hashes}));
  return {files,plan:p,zip:zipStored(files)};
}
