// Bounded SMF Type 0/1 reader and explicit notation-grid proposal.
// Actual note pitches/ticks are file evidence; human instrument positions are proposals.
import {hashTabBytes,blankTab,normalizeTab,fingeringCandidates,MAX_BARS,STEPS_PER_BAR} from './tab.mjs';
import {blankInstrument,normalizeInstrument} from './instrument-foundry.mjs';
const fail=s=>{throw new Error(s);};
const decoder=new TextDecoder();
const STEP=240,PPQ=480;
export async function readMidi(bytes){
  if(!(bytes instanceof Uint8Array)||bytes.length<22||bytes.length>2*1024*1024)fail('Choose a Standard MIDI file of at most 2 MiB.');
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  let p=0,end=bytes.length;
  const check=n=>{if(p+n>end)fail('Truncated MIDI event or track.');};
  const u8=()=>{check(1);return bytes[p++];};
  const u16=()=>{check(2);const n=v.getUint16(p);p+=2;return n;};
  const u32=()=>{check(4);const n=v.getUint32(p);p+=4;return n;};
  const tag=()=>{check(4);const s=decoder.decode(bytes.subarray(p,p+4));p+=4;return s;};
  const vlq=()=>{let n=0;for(let i=0;i<4;i++){const b=u8();n=n*128+(b&127);if(!(b&128))return n;}fail('Invalid MIDI variable-length number.');};
  if(tag()!=='MThd'||u32()!==6)fail('Unsupported MIDI header.');
  const format=u16(),tracks=u16(),division=u16();
  if(![0,1].includes(format)||tracks<1||tracks>64||(format===0&&tracks!==1)||!division||division&0x8000)
    fail('This door supports metrical Type 0/1 MIDI only (no SMPTE or independent sequences).');
  const tempos=[],lanes=[],channelEffects=new Map();let total=0;
  const effect=(c,reason)=>{if(!channelEffects.has(c))channelEffects.set(c,new Set());channelEffects.get(c).add(reason);};
  for(let t=0;t<tracks;t++){
    end=bytes.length;if(tag()!=='MTrk')fail('Missing MIDI track chunk.');
    const size=u32();if(p+size>bytes.length)fail('Truncated MIDI track.');end=p+size;
    let tick=0,running=null,name='Track '+(t+1),ended=false;
    const channelMap=new Map(),active=new Map();
    const lane=c=>{if(!channelMap.has(c))channelMap.set(c,{id:t+':'+c,track:t,channel:c,name,notes:[],unsupported:[]});return channelMap.get(c);};
    while(p<end){
      tick+=vlq();if(!Number.isSafeInteger(tick)||tick>0x7fffffff)fail('MIDI timeline exceeds the bound.');
      let status=u8(),first=null;
      if(status<128){if(running===null)fail('Invalid running status.');first=status;status=running;}
      if(status===0xff){
        running=null;const kind=u8(),length=vlq();check(length);
        if(kind===0x03)name=decoder.decode(bytes.subarray(p,p+Math.min(length,96))).replace(/[\u0000-\u001f\u007f]/g,' ').trim()||name;
        if(kind===0x51){if(length!==3)fail('Invalid MIDI tempo.');const mpqn=bytes[p]*65536+bytes[p+1]*256+bytes[p+2];if(!mpqn)fail('Invalid MIDI tempo.');tempos.push({tick,mpqn});}
        p+=length;
        if(kind===0x2f){if(length!==0||p!==end)fail('Invalid end-of-track.');ended=true;break;}
        continue;
      }
      if(status===0xf0||status===0xf7){running=null;const len=vlq();check(len);p+=len;continue;}
      if(status<0x80||status>0xef)fail('Unsupported MIDI system event.');
      running=status;const kind=status>>4,c=status&15,L=lane(c);
      const a=first??u8(),b=[0xc,0xd].includes(kind)?null:u8();
      if(a>127||b>127)fail('Invalid MIDI data byte.');
      const key=c+':'+a;
      if(kind===9&&b>0){
        if(active.has(key))fail('Overlapping same-pitch note-ons cannot be paired unambiguously.');
        active.set(key,{tick,pitch:a,velocity:b});
      }else if(kind===8||(kind===9&&b===0)){
        const note=active.get(key);if(!note||tick<=note.tick)fail('Unpaired or zero-duration MIDI note.');
        active.delete(key);L.notes.push({...note,endTick:tick});if(++total>4096)fail('MIDI contains too many notes for this door.');
      }else if(kind===0xe&&(a!==0||b!==64))effect(c,'pitch bend');
      else if(kind===0xb&&(([64,66,69].includes(a)&&b!==0)||[120,123].includes(a)))effect(c,'sustain or channel note control');
    }
    if(!ended||active.size)fail('MIDI track has unresolved notes or no end marker.');
    for(const L of channelMap.values())if(L.notes.length){L.name=name;L.unsupported=[...new Set(L.unsupported)];L.notes.sort((a,b)=>a.tick-b.tick||a.pitch-b.pitch||a.endTick-b.endTick);lanes.push(L);}
  }
  if(p!==bytes.length)fail('Unexpected bytes after MIDI tracks.');
  if(!lanes.length)fail('No note events found.');
  for(const L of lanes)L.unsupported=[...(channelEffects.get(L.channel)??[])];
  const zero=[...new Set(tempos.filter(t=>t.tick===0).map(t=>t.mpqn))];
  const mpqn=zero[0]??500000;
  const variableTempo=zero.length>1||tempos.some(t=>t.mpqn!==mpqn);
  return {schema:'haunted-phonograph/midi-source/v1',sha256:'sha256:'+await hashTabBytes(bytes),
    format,division,tempoBpm:60000000/mpqn,mpqn,variableTempo,lanes};
}
function quantize(source,lane,tempoBpm){
  if(source.variableTempo)fail('Tempo changes need a future tempo-map editor. Source MIDI unchanged.');
  if(lane.channel===9)fail('GM percussion is not a pitched melody lane.');
  if(lane.unsupported.length)fail('This lane uses '+lane.unsupported.join(', ')+'. Import would lose its timing or pitch effects.');
  if(!Number.isInteger(tempoBpm)||tempoBpm<35||tempoBpm>300)fail('Grid tempo must be 35–300 BPM.');
  const secPerTick=source.mpqn/1e6/source.division,secPerStep=30/tempoBpm;
  const notes=lane.notes.map((n,i)=>{
    const start=n.tick*secPerTick,end=n.endTick*secPerTick;
    const step=Math.round(start/secPerStep),last=Math.max(step+1,Math.round(end/secPerStep)),length=last-step;
    if(length>8)fail('A note lasts longer than eight eighth-note steps. Choose a slower grid or shorter clip.');
    if(last>MAX_BARS*STEPS_PER_BAR)fail('This lane exceeds the 16-bar editor.');
    return {sourceIndex:i,sourceTick:n.tick,sourceEndTick:n.endTick,pitch:n.pitch,velocity:n.velocity,step,length,
      startErrorMs:Math.round((step*secPerStep-start)*1e6)/1000,endErrorMs:Math.round((last*secPerStep-end)*1e6)/1000};
  });
  return {notes,bars:Math.max(1,Math.ceil(Math.max(...notes.map(n=>n.step+n.length))/STEPS_PER_BAR))};
}
function tabPositions(notes,base){
  const options=notes.map(n=>fingeringCandidates(n.pitch,base.tuning).sort((a,b)=>a.fret-b.fret||a.string-b.string));
  if(options.some(p=>!p.length))fail('A pitch is outside this tuning and fret range.');
  const busy=base.tuning.map(()=>0),out=[];let attempts=0;
  function assign(i){
    if(i===notes.length)return true;
    if(++attempts>50000)fail('Too many fingering combinations. Try a shorter section.');
    const n=notes[i];
    for(const pos of options[i]){
      if(busy[pos.string]>n.step)continue;
      const old=busy[pos.string];busy[pos.string]=n.step+n.length;out.push({...pos,step:n.step,length:n.length});
      if(assign(i+1))return true;
      out.pop();busy[pos.string]=old;
    }
    return false;
  }
  if(!assign(0))fail('Overlapping notes do not fit distinct strings at this grid. Source unchanged.');
  return {positions:out,alternatives:options.map(o=>o.length)};
}
export function proposeMidiNotation(source,laneId,{tempoBpm,instrument='guitar',tuning=null,cartridge=null}={}){
  const lane=source?.lanes?.find(l=>l.id===laneId);if(!lane)fail('Choose a MIDI note lane.');
  const {notes,bars}=quantize(source,lane,tempoBpm);
  let score,choices,kind;
  if(cartridge){
    kind='instrument';
    for(let i=1;i<notes.length;i++){
      if(lane.notes[i].tick<lane.notes[i-1].endTick||notes[i].step<notes[i-1].step+notes[i-1].length)
        fail('This cartridge is monophonic. Overlapping notes cannot be imported without losing music.');
    }
    const base=blankInstrument(cartridge,tempoBpm,bars);
    choices=notes.map(n=>{
      const positions=base.cartridge.positions.filter(p=>p.pitch===n.pitch);
      if(!positions.length)fail('A pitch is unavailable in this cartridge (MIDI '+n.pitch+').');
      return {sourceIndex:n.sourceIndex,position:positions[0].id,alternatives:positions.map(p=>p.id)};
    });
    score=normalizeInstrument({...base,notes:notes.map((n,i)=>({step:n.step,position:choices[i].position,length:n.length,origin:'accepted-midi',midiRef:source.sha256}))});
  }else{
    kind='tab';
    const base=normalizeTab({...blankTab(instrument),tempoBpm,bars,...(tuning?{tuning}:{}),notes:[]});
    const assigned=tabPositions(notes,base);
    choices=assigned.positions.map((p,i)=>({sourceIndex:i,string:p.string,fret:p.fret,alternativeCount:assigned.alternatives[i]}));
    score=normalizeTab({...base,notes:assigned.positions.map(p=>({...p,origin:'accepted-midi',midiRef:source.sha256}))});
  }
  const maxErrorMs=Math.max(...notes.flatMap(n=>[Math.abs(n.startErrorMs),Math.abs(n.endErrorMs)]));
  const receipt={schema:'haunted-phonograph/midi-notation-proposal/v1',sourceSha256:source.sha256,
    lane:{id:lane.id,name:lane.name,channel:lane.channel},sourceDivision:source.division,sourceTempoBpm:source.tempoBpm,
    targetTempoBpm:tempoBpm,grid:'eighth-note',timingChanged:notes.some(n=>n.startErrorMs||n.endErrorMs),maxErrorMs,
    sourceVelocitiesRetainedInReceipt:true,notationVelocity:80,sourceNotes:notes,choices,positionAuthority:'proposal-not-observed-fingering'};
  return {kind,score,receipt};
}
