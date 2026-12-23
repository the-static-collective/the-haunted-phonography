// The transport schedules only resolved events. It never reads the tablature.
export function createSound(mark, ended) {
  let context, bus, runner, timer, frame, revision=0;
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
    oscillator.connect(gain).connect(bus);
    oscillator.start(at);
    oscillator.stop(end+.03);
    const voice={oscillator,gain};
    voices.add(voice);
    oscillator.onended=()=>{ oscillator.disconnect();gain.disconnect();voices.delete(voice); };
  }
  function stop() {
    revision++;
    runner=null;
    clearInterval(timer);
    cancelAnimationFrame(frame);
    for (const {oscillator,gain} of voices) {
      gain.disconnect();
      oscillator.stop();
    }
    voices.clear();
    mark(null);
  }
  async function audition(note,answer=false) {
    const current=revision;
    const ctx=await awake();
    if (current===revision && !runner) pluck(note,68,ctx.currentTime+.005,.24,answer);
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
        if (when>=ctx.currentTime-.03)
          pluck(e.note,e.velocity,Math.max(when,ctx.currentTime),e.durationTicks*seconds,e.channel>=6);
        r.index++;
      }
    };
    const draw=()=>{
      if (!runner) return;
      const passed=Math.max(0,ctx.currentTime-runner.start);
      mark(Math.floor((passed%duration)/(seconds*performance.ppq/2)));
      frame=requestAnimationFrame(draw);
    };
    pump();
    timer=setInterval(pump,25);
    draw();
  }
  return {play,stop,audition};
}
