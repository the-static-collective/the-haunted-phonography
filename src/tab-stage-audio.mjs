// The renderer receives resolved events, never tab fingering or inference.
// A lightweight offline synth; note timing and MIDI pitch are authoritative.
export const SAMPLE_RATE=44100;
const SR=SAMPLE_RATE,TAU=Math.PI*2;
const frame=(tick,p)=>Math.round(tick/p.ppq*60/p.tempoBpm*SR);
const bound=n=>Math.max(-32768,Math.min(32767,n));
const pcm=x=>bound(Math.round(x*32767));

function wav(samples){
  const data=new Uint8Array(44+samples.length*2),v=new DataView(data.buffer);
  const tag=(i,s)=>{for(let k=0;k<s.length;k++)data[i+k]=s.charCodeAt(k);};
  tag(0,'RIFF');v.setUint32(4,data.length-8,true);tag(8,'WAVE');tag(12,'fmt ');
  v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);
  v.setUint32(24,SR,true);v.setUint32(28,SR*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);
  tag(36,'data');v.setUint32(40,samples.length*2,true);
  for(let i=0;i<samples.length;i++)v.setInt16(44+i*2,pcm(samples[i]),true);
  return data;
}

function pitch(e){return 440*2**((e.note-69)/12);}
function pluck(samples,e,p,kind){
  const start=frame(e.tick,p),end=Math.min(samples.length,frame(e.tick+e.durationTicks,p));
  const n=end-start,amp=(kind==='answer'?.042:.05)*e.velocity/127,w=TAU*pitch(e)/SR;
  for(let i=0;i<n;i++){
    const envelope=Math.min(1,i/90,(n-1-i)/250)*Math.exp(-i/(SR*.48));
    const fundamental=Math.sin(w*i),harm=kind==='answer'?0.12*Math.sin(w*i*2):.25*Math.sin(w*i*2)+.10*Math.sin(w*i*3);
    samples[start+i]+=amp*envelope*(fundamental+harm);
  }
}

function drum(samples,e,p){
  const voice=e.provenance.voice,start=frame(e.tick,p),vel=e.velocity/127;
  const durations={kick:.22,snare:.14,hat:.058,tom:.24,bell:.26};
  const dur=durations[voice];
  if(!dur)throw Error('Unknown resolved drum voice.');
  const n=Math.min(Math.round(dur*SR),samples.length-start);
  let rng=(9318+e.tick+e.note)>>>0,previous=0,phase=0;
  for(let i=0;i<n;i++){
    const t=i/SR,env=Math.min(1,i/88)*Math.exp(-5*t/dur);
    rng=(Math.imul(rng,1664525)+1013904223)>>>0;
    const noise=rng/2147483648-1,high=(noise-previous)*.6;previous=noise;
    let signal=0;
    if(voice==='kick'){phase+=TAU*(42+118*Math.exp(-t/.035))/SR;signal=.19*Math.sin(phase);}
    if(voice==='snare')signal=.095*noise+.045*Math.sin(TAU*185*t);
    if(voice==='hat')signal=.048*high;
    if(voice==='tom'){phase+=TAU*(68+64*Math.exp(-t/.05))/SR;signal=.13*Math.sin(phase);}
    if(voice==='bell')signal=.045*(Math.sin(TAU*569*t)+.7*Math.sin(TAU*824*t));
    samples[start+i]+=signal*env*vel;
  }
}
export function renderStem(performance,part,frames){
  const samples=new Float32Array(frames);
  for(const event of performance.events)part==='drums'?drum(samples,event,performance):pluck(samples,event,performance,part);
  return wav(samples);
}
export function renderClick(performance,frames){
  const samples=new Float32Array(frames);
  for(let tick=0;tick<performance.endTick;tick+=performance.ppq){
    const start=frame(tick,performance),accent=tick%(4*performance.ppq)===0;
    const n=Math.min(Math.round(.055*SR),samples.length-start),freq=accent?1320:880;
    for(let i=0;i<n;i++)samples[start+i]=.18*Math.min(1,i/44)*Math.exp(-6*i/n)*Math.sin(TAU*freq*i/SR);
  }
  return wav(samples);
}
// Sum the actual quantized stem samples so the audience projection is
// exactly the selected source stems (and only those stems), not a rerender.
// No click enters this function. Conservative gains avoid clipping in ordinary scores.
export function combineStemWaves(stems,frames){
  const data=wav(new Float32Array(frames)),v=new DataView(data.buffer);
  const sources=stems.map(s=>{
    if(s.length!==data.length)throw Error('Unaligned stage stems.');
    return new DataView(s.buffer,s.byteOffset,s.byteLength);
  });
  for(let i=44;i<data.length;i+=2){
    let sum=0;for(const s of sources)sum+=s.getInt16(i,true);
    v.setInt16(i,bound(sum),true);
  }
  return data;
}
