// Bounded, conservative monophonic note suggestions from decoded local PCM.
// Audio remains evidence; a rounded MIDI pitch and segmented onset are proposals.
const PPQ=480,TEMPO=60,MAX_SECONDS=30,MIN_HZ=55,MAX_HZ=1200;
const HOP_MS=10,WINDOW_MS=64,MIN_SEGMENT_MS=50,MIN_RMS=.003;
const METHOD='bounded-yin-monophonic/v1';
const fail=m=>{throw new TypeError(m);};
const tickAt=seconds=>Math.round(seconds*PPQ);
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const round3=x=>Math.round(x*1000)/1000;
const rms=s=>{
  let sum=0,squares=0;
  for(const x of s){sum+=x;squares+=x*x;}
  return Math.sqrt(Math.max(0,squares/s.length-(sum/s.length)**2));
};
function normalizeInput(samples,sampleRate){
  const channels=samples instanceof Float32Array?[samples]:samples;
  if(!Number.isInteger(sampleRate)||sampleRate<8000||sampleRate>192000||
     !Array.isArray(channels)||channels.length<1||channels.length>2||
     channels.some(c=>!(c instanceof Float32Array)||c.length!==channels[0]?.length)||
     !channels[0].length||channels[0].length>sampleRate*MAX_SECONDS)
    fail('Choose 1–2 channels of decoded PCM, at most 30 seconds, 8–192 kHz sample rate.');
  for(const c of channels)for(const x of c)if(!Number.isFinite(x))fail('Decoded PCM must be finite.');
  const levels=channels.map(rms);
  const index=levels[1]>levels[0]?1:0;
  return {channel:channels[index],channelIndex:index,channelCount:channels.length,level:levels[index]};
}
function downsample(channel,sampleRate){
  // Bounded cost: simple boxcar lowpass before integer decimation.
  const factor=Math.max(1,Math.floor(sampleRate/8000)),rate=sampleRate/factor;
  const samples=new Float32Array(Math.ceil(channel.length/factor));
  for(let i=0;i<samples.length;i++){
    let sum=0,count=0;
    for(let j=i*factor;j<Math.min(channel.length,(i+1)*factor);j++){sum+=channel[j];count++;}
    samples[i]=sum/count;
  }
  return {samples,rate};
}
function amplitude(samples,start,end){
  start=Math.max(0,start);end=Math.min(samples.length,end);
  if(end<=start)return 0;
  let sum=0,sq=0;
  for(let i=start;i<end;i++){sum+=samples[i];sq+=samples[i]**2;}
  const n=end-start;
  return Math.sqrt(Math.max(0,sq/n-(sum/n)**2));
}
// Require substantial sinusoidal energy at the proposed fundamental. This
// intentionally rejects missing-fundamental coincidences (often chords), but
// harmonically related simultaneous voices cannot always be distinguished.
function fundamentalFraction(frame,weights,frequency,rate){
  const omega=2*Math.PI*frequency/rate;
  let weightSum=0,mean=0;
  for(let i=0;i<frame.length;i++){weightSum+=weights[i];mean+=weights[i]*frame[i];}
  mean/=weightSum;
  let re=0,im=0,energy=0;
  for(let i=0;i<frame.length;i++){
    const x=frame[i]-mean,w=weights[i];
    re+=w*x*Math.cos(omega*i);im+=w*x*Math.sin(omega*i);energy+=w*x*x;
  }
  return energy?2*(re*re+im*im)/(weightSum*energy):0;
}
// Shared YIN candidate before MIDI quantization. Tuning is measurement, not a note proposal.
function measurePeriod(frame,rate,minLag,maxLag,curve,weights){
  const compare=frame.length-maxLag;
  if(compare<=0)return null;
  let cumulative=0;
  curve[0]=1;
  for(let tau=1;tau<=maxLag;tau++){
    let sum=0;
    for(let i=0;i<compare;i++){const d=frame[i]-frame[i+tau];sum+=d*d;}
    cumulative+=sum;curve[tau]=cumulative>0?sum*tau/cumulative:1;
  }
  let lag=0;
  for(let t=minLag;t<maxLag;t++){
    if(curve[t]<.16){
      while(t+1<maxLag&&curve[t+1]<curve[t])t++;
      lag=t;break;
    }
  }
  if(!lag)return null;
  const a=curve[lag-1],b=curve[lag],c=curve[lag+1];
  const den=a-2*b+c;
  const adjusted=lag+(den===0?0:clamp(.5*(a-c)/den,-.5,.5));
  const frequency=rate/adjusted;
  return {frequency,b,fundamental:fundamentalFraction(frame,weights,frequency,rate)};
}

// Returns a continuous estimate on a bounded 96 ms PCM window, or no pitch.
export function estimateLivePitch(samples,sampleRate){
  if(!(samples instanceof Float32Array)||!Number.isInteger(sampleRate)||sampleRate<8000||sampleRate>192000||
     samples.length>sampleRate||samples.length<Math.ceil(sampleRate*.096))return {reason:'insufficient'};
  for(const x of samples)if(!Number.isFinite(x))return {reason:'ambiguous'};
  const {samples:ds,rate}=downsample(samples,sampleRate);
  const size=Math.round(rate*.096),frame=ds.subarray(ds.length-size);
  if(rms(frame)<MIN_RMS)return {reason:'silent'};
  const min=40,max=1500,minLag=Math.max(2,Math.floor(rate/max)),maxLag=Math.ceil(rate/min)+1;
  const weights=Float64Array.from(frame,(_,i)=>.5-.5*Math.cos(2*Math.PI*i/(size-1)));
  const m=measurePeriod(frame,rate,minLag,maxLag,new Float64Array(maxLag+1),weights);
  if(!m||m.frequency<min||m.frequency>max||m.fundamental<.15)return {reason:'ambiguous'};
  return {reason:'voiced',frequency:m.frequency,confidence:round3(clamp(1-m.b,0,1))};
}

function pitchTracker(samples,rate,gate){
  const hop=Math.max(1,Math.round(rate*HOP_MS/1000));
  const window=Math.round(rate*WINDOW_MS/1000);
  const minLag=Math.max(2,Math.floor(rate/MAX_HZ));
  const maxLag=Math.ceil(rate/MIN_HZ)+1;
  const frame=new Float32Array(window),curve=new Float64Array(maxLag+1);
  const weights=Float64Array.from(frame,(_,i)=>.5-.5*Math.cos(2*Math.PI*i/(window-1)));
  const observations=[];
  for(let offset=0;offset<samples.length;offset+=hop){
    const center=offset+Math.floor(hop/2),half=Math.floor(hop/2);
    const level=amplitude(samples,center-half,center+half);
    const time=offset/rate,end=(offset+hop)/rate;
    const rejected=reason=>observations.push({time,end,reason});
    if(level<gate){rejected('silent');continue;}
    const base=center-Math.floor(window/2);
    for(let i=0;i<window;i++)frame[i]=samples[base+i]??0;
    const m=measurePeriod(frame,rate,minLag,maxLag,curve,weights);
    if(!m){rejected('ambiguous');continue;}
    const {frequency,b,fundamental}=m;
    const exactMidi=69+12*Math.log2(frequency/440),note=Math.round(exactMidi);
    const cents=Math.abs(exactMidi-note)*100;
    if(frequency<MIN_HZ||frequency>MAX_HZ||note<0||note>127||cents>43||
       fundamental<.15){
      rejected('ambiguous');continue;
    }
    // Confidence indicates detector agreement, not calibrated probability.
    const confidence=round3(clamp((1-b)*(1-cents/200),0,1));
    observations.push({time,end,reason:'voiced',note,confidence});
  }
  return {observations,hopSeconds:hop/rate};
}
function segment(observations,duration,hopSeconds){
  const minFrames=Math.ceil(MIN_SEGMENT_MS/1000/hopSeconds);
  // Never fill true silence or invent a note across incompatible estimates.
  // One uncertain detector window between identical voiced proposals may be bridged.
  const frames=observations.map((f,i)=>{
    const before=observations[i-1],after=observations[i+1];
    return f.reason==='ambiguous'&&before?.reason==='voiced'&&after?.reason==='voiced'&&before.note===after.note?
      {...f,reason:'bridge',note:before.note,confidence:Math.min(before.confidence,after.confidence)*.8}:f;
  });
  const segments=[];let ignoredShortSegments=0;
  for(let i=0;i<frames.length;){
    if(frames[i].note===undefined){i++;continue;}
    const start=i,note=frames[i].note;
    while(i<frames.length&&frames[i].note===note)i++;
    if(i-start<minFrames){ignoredShortSegments++;continue;}
    const tick=tickAt(frames[start].time),end=tickAt(Math.min(duration,frames[i-1].end));
    if(end<=tick){ignoredShortSegments++;continue;}
    const confidence=round3(frames.slice(start,i).reduce((s,f)=>s+f.confidence,0)/(i-start));
    segments.push({id:'note-'+(segments.length+1),note,originalNote:note,tick,durationTicks:end-tick,
      confidence,excluded:false,review:'unreviewed'});
  }
  return {segments,ignoredShortSegments,bridgedFrames:frames.filter(f=>f.reason==='bridge').length};
}
function performanceFor(proposals,duration,sourceRef){
  return {schema:'haunted-phonograph/resolved-performance/v1',ppq:PPQ,tempoBpm:TEMPO,endTick:tickAt(duration),
    // Tempo merely provides a wall-clock grid. It is not an inferred BPM.
    sourceRef,mutation:{law:'monophonic-transcription-proposal/v1',stream:null,seed:null},
    retainedUncertaintyRefs:[],events:proposals.filter(p=>!p.excluded).map(p=>({
      tick:p.tick,durationTicks:p.durationTicks,note:p.note,velocity:80,channel:0,
      provenance:{kind:'local-audio-note-proposal',sourceRef,proposalId:p.id,sourceAuthority:'proposal',
        selectionAuthority:p.review==='corrected'?'human-correction':p.review==='confirmed'?'human-confirmation':'proposal-choice',
        detectorConfidence:p.confidence,originalProposedNote:p.originalNote}
    }))};
}
function makeResult(proposals,diagnostics,sourceRef){
  return {performance:performanceFor(proposals,diagnostics.durationSeconds,sourceRef),proposals,diagnostics,
    receipt:{schema:'haunted-phonograph/clip-transcription-proposal/v1',status:'proposal-not-source-transcription',
      method:METHOD,sourceRef,sourcePitchClaims:false,clock:{tempoBpm:TEMPO,ppq:PPQ,purpose:'wall-clock timing only'},
      diagnostics,proposals:proposals.map(p=>({...p})),eventCount:proposals.filter(p=>!p.excluded).length,
      reviewed:proposals.filter(p=>p.review!=='unreviewed').map(p=>({id:p.id,note:p.note,originalNote:p.originalNote,excluded:p.excluded,review:p.review})),
      laws:['AUDIO EVIDENCE != NOTE PROPOSAL','CONFIDENCE != CERTAINTY','TIMING PROPOSAL != TEMPO INFERENCE']}};
}
export function transcribeClip(samples,sampleRate,{sourceRef=null}={}){
  if(sourceRef!==null&&(typeof sourceRef!=='string'||!sourceRef.length||sourceRef.length>200||/[\x00-\x1f\x7f]/.test(sourceRef)))fail('Invalid recording source reference.');
  const {channel,channelIndex,channelCount,level}=normalizeInput(samples,sampleRate);
  const duration=channel.length/sampleRate;
  const ds=downsample(channel,sampleRate),gate=Math.max(MIN_RMS,level*.035);
  const {observations,hopSeconds}=pitchTracker(ds.samples,ds.rate,gate);
  const {segments,ignoredShortSegments,bridgedFrames}=segment(observations,duration,hopSeconds);
  const diagnostics={durationSeconds:duration,sampleRate,analysisSampleRate:ds.rate,
    sourceChannelCount:channelCount,analysisChannelIndex:channelIndex,
    voicedFrames:observations.filter(f=>f.reason==='voiced').length,
    silentFrames:observations.filter(f=>f.reason==='silent').length,
    ambiguousFrames:observations.filter(f=>f.reason==='ambiguous').length,
    frameCount:observations.length,bridgedFrames,ignoredShortSegments,
    detector:METHOD,hopMs:round3(hopSeconds*1000),windowMs:WINDOW_MS,
    minFrequencyHz:MIN_HZ,maxFrequencyHz:MAX_HZ,monophonicOnly:true};
  return makeResult(segments,diagnostics,sourceRef);
}
export function reviewTranscription(result,edits=[]){
  if(result?.receipt?.schema!=='haunted-phonograph/clip-transcription-proposal/v1'||
     !Array.isArray(result.proposals)||!result.diagnostics||!Array.isArray(edits))
    fail('Choose an existing transcription proposal before review.');
  const byId=new Map(result.proposals.map(p=>[p.id,p])),seen=new Set();
  const next=new Map();
  for(const edit of edits){
    if(!edit||!byId.has(edit.id)||seen.has(edit.id)||
      Object.keys(edit).some(k=>!['id','note','exclude'].includes(k))||
      (!Object.hasOwn(edit,'note')&&!Object.hasOwn(edit,'exclude'))||
      (Object.hasOwn(edit,'note')&&(!Number.isInteger(edit.note)||edit.note<0||edit.note>127))||
      (Object.hasOwn(edit,'exclude')&&typeof edit.exclude!=='boolean'))fail('Invalid note review edit.');
    seen.add(edit.id);
    const old=byId.get(edit.id),note=edit.note??old.note,excluded=edit.exclude??old.excluded;
    next.set(edit.id,{...old,note,excluded,review:excluded?'excluded':note!==old.originalNote?'corrected':'confirmed'});
  }
  return makeResult(result.proposals.map(p=>next.get(p.id)??{...p}),{...result.diagnostics},result.receipt.sourceRef);
}
