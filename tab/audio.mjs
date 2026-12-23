// The transport schedules only resolved events. It never reads the tablature.
export function createSound(mark, ended) {
  let context, bus, noiseBuffer, runner, timer, frame, revision=0;
  const voices=new Set();
  async function awake() {
    if (!context) {
      const Audio=globalThis.AudioContext??globalThis.webkitAudioContext;
      if (!Audio) throw new Error('Preview audio is not available in this browser.');
      context=new Audio();
      bus=context.createDynamicsCompressor();
      bus.connect(context.destination);
    }
    await context.resume();
    return context;
  }
  function pluck(note,velocity,at,duration,answer=false) {
    const oscillator=context.createOscillator(), gain=context.createGain();
    oscillator.type=answer?'sine':'triangle';
    oscillator.frequency.value=440 * 2**((note-69)/12);
    const volume=(answer ? .13 : .17)*velocity/127;
    const end=at+duration;
    gain.gain.setValueAtTime(.0001,at);
    gain.gain.exponentialRampToValueAtTime(volume,at+Math.min(.01,duration/4));
    gain.gain.exponentialRampToValueAtTime(.0001,end+.025);
    oscillator.connect(gain);
    launch(oscillator,gain,at,end+.03);
  }
  function launch(source,gain,at,end,filter) {
    gain.connect(bus);
    source.start(at);
    source.stop(end);
    const voice={source,gain};
    voices.add(voice);
    source.onended=()=>{source.disconnect();filter?.disconnect();gain.disconnect();voices.delete(voice);};
  }
  function signal(source,at,duration,volume,filter) {
    const gain=context.createGain();
    const end=at+duration;
    gain.gain.setValueAtTime(.0001,at);
    gain.gain.exponentialRampToValueAtTime(volume,at+.003);
    gain.gain.exponentialRampToValueAtTime(.0001,end);
    if(filter)source.connect(filter).connect(gain);
    else source.connect(gain);
    launch(source,gain,at,end+.005,filter);
  }
  function tone(at,from,to,duration,volume,type='sine') {
    const osc=context.createOscillator();
    osc.type=type;
    osc.frequency.setValueAtTime(from,at);
    osc.frequency.exponentialRampToValueAtTime(to,at+duration*.7);
    signal(osc,at,duration,volume);
  }
  function noise(at,duration,volume,type,freq) {
    if(!noiseBuffer) {
      noiseBuffer=context.createBuffer(1,Math.ceil(context.sampleRate*.25),context.sampleRate);
      const data=noiseBuffer.getChannelData(0);
      let seed=9318;
      for(let i=0;i<data.length;i++) {
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        data[i]=(seed/0x100000000)*2-1;
      }
    }
    const source=context.createBufferSource(),filter=context.createBiquadFilter();
    source.buffer=noiseBuffer;
    filter.type=type;
    filter.frequency.value=freq;
    signal(source,at,duration,volume,filter);
  }
  function drum(voice,velocity,at) {
    const strength=velocity/127;
    switch(voice) {
      case 'kick': tone(at,160,42,.22,.65*strength); break;
      case 'snare':
        noise(at,.14,.46*strength,'bandpass',2100);
        tone(at,185,113,.08,.18*strength,'triangle'); break;
      case 'hat': noise(at,.058,.24*strength,'highpass',5700); break;
      case 'tom': tone(at,132,68,.24,.29*strength,'triangle'); break;
      case 'bell':
        tone(at,569,531,.19,.18*strength);
        tone(at,824,811,.14,.09*strength);
        tone(at+.09,564,537,.16,.042*strength); break;
    }
  }
  function stop() {
    revision++;
    runner=null;
    clearInterval(timer);
    cancelAnimationFrame(frame);
    for (const {source,gain} of voices) {
      gain.disconnect();
      source.stop();
    }
    voices.clear();
    mark(null);
  }
  async function audition(note,answer=false) {
    const current=revision;
    const ctx=await awake();
    if (current===revision && !runner) pluck(note,68,ctx.currentTime+.005,.24,answer);
  }
  async function auditionDrum(voice,level) {
    const current=revision;
    const ctx=await awake();
    if(current===revision&&!runner) drum(voice,{ghost:38,hit:92,accent:120}[level],ctx.currentTime+.005);
  }
  async function play(performance,shouldLoop) {
    stop();
    const current=revision;
    const ctx=await awake();
    if (current!==revision) return;
    const seconds=60/(performance.tempoBpm*performance.ppq);
    const duration=performance.endTick*seconds;
    runner={start:ctx.currentTime+.055,index:0,cycle:0,lastCycle:0};
    const events=performance.events;
    const pump=()=>{
      const r=runner;
      if (!r) return;
      const currentCycle=Math.max(0,Math.floor((ctx.currentTime-r.start)/duration));
      if (shouldLoop()) r.lastCycle=currentCycle+1;
      else r.lastCycle=Math.min(r.lastCycle,currentCycle);
      if (ctx.currentTime>=r.start+(r.lastCycle+1)*duration) { stop(); ended(); return; }
      if (r.cycle<currentCycle-1) { r.cycle=currentCycle-1; r.index=0; }
      while (r.cycle<=r.lastCycle) {
        const start=r.start+r.cycle*duration;
        if (r.index>=events.length) {
          if (!events.length || start+duration>ctx.currentTime+.12 || r.cycle===r.lastCycle) break;
          r.cycle++; r.index=0; continue;
        }
        const e=events[r.index], when=start+e.tick*seconds;
        if (when>ctx.currentTime+.12) break;
        if (when>=ctx.currentTime-.03) {
          const at=Math.max(when,ctx.currentTime);
          if(e.provenance?.track==='drums') drum(e.provenance.voice,e.velocity,at);
          else pluck(e.note,e.velocity,at,e.durationTicks*seconds,e.channel>=6);
        }
        r.index++;
      }
    };
    const draw=()=>{
      if (!runner) return;
      const passed=Math.max(0,ctx.currentTime-runner.start);
      mark(Math.floor((passed%duration)/(seconds*performance.ppq/4)));
      frame=requestAnimationFrame(draw);
    };
    pump();
    timer=setInterval(pump,25);
    draw();
  }
  return {play,stop,audition,auditionDrum};
}
