import {listen,tunerTargets,frequencyOf,noteName,describeTuning} from '../src/tab-tuner.mjs';

// No recording, file, audio submission or score mutation. Only a transient waveform.
export function initTuner({getTuning,getString,stopPlayback}){
  const $=id=>document.getElementById(id),dialog=$('tuner-dialog'),select=$('tuner-target');
  let stream=null,context=null,source=null,analyser=null,interval=null,epoch=0,starting=false,reference=null;
  let targets=[],lastMidi=69,recent=[];
  const status=text=>{$('tuner-status').textContent=text;};
  const resetReadout=(text='Pluck one string.',clearHistory=true)=>{
    if(clearHistory)recent=[];
    $('tuner-note').textContent='–';$('tuner-cents').textContent='';$('tuner-needle').style.left='50%';
    $('tuner-meter').dataset.state='quiet';$('tuner-result').textContent=text;
  };
  const refresh=()=>{
    $('tuner-start').disabled=starting||!!stream;
    $('tuner-stop').disabled=!starting&&!stream;
    $('tuner-reference').disabled=false;
  };
  function cleanup(){
    ++epoch;starting=false;clearInterval(interval);interval=null;
    try{source?.disconnect();analyser?.disconnect();}catch{}
    source=null;analyser=null;
    if(stream){for(const track of stream.getTracks())track.stop();stream=null;}
    if(context){context.close().catch(()=>{});context=null;}
    refresh();
  }
  function stopReference(){
    if(reference){const r=reference;reference=null;try{r.osc.stop();}catch{}r.ctx.close().catch(()=>{});}
  }
  function stopAll(){
    cleanup();stopReference();resetReadout();
  }
  function setTarget(){
    const target=select.value==='chromatic'?null:targets[Number(select.value)];
    $('tuner-goal').textContent=target?target.name+' · '+target.frequency.toFixed(2)+' Hz · string '+(target.index+1):'Chromatic · nearest note';
    $('tuner-reference').textContent=target?'Play '+target.name:'Play '+noteName(lastMidi);
    resetReadout(target&&!target.supported?'This custom note is outside the microphone frequency range. Reference tone available.':'Pluck one string.');
    return target;
  }
  function read(buffer,rate){
    const target=select.value==='chromatic'?null:targets[Number(select.value)];
    if(target&&!target.supported){resetReadout('Outside microphone range. Use the reference tone.');return;}
    const measured=listen(buffer,rate,target?.midi??null);
    if(!Object.hasOwn(measured,'frequency')){resetReadout(measured.status==='silent'?'Waiting for a pluck…':'No clear single pitch. Try one string.');return;}
    recent=[...recent.slice(-2),measured.frequency];
    if(recent.length<3||1200*Math.log2(Math.max(...recent)/Math.min(...recent))>9){
      resetReadout('Settling…',false);return;
    }
    const mid=[...recent].sort((a,b)=>a-b)[1];
    const result=describeTuning(mid,target?.midi??null);
    lastMidi=result.nearest;$('tuner-note').textContent=result.nearestName;
    $('tuner-cents').textContent=(result.cents>=0?'+':'')+Math.round(result.cents)+' cents · '+result.frequency.toFixed(1)+' Hz';
    $('tuner-meter').dataset.state=result.status;
    $('tuner-needle').style.left=(50+Math.max(-50,Math.min(50,result.cents)))+'%';
    $('tuner-result').textContent=result.status==='in-tune'?'In tune':result.status==='different-pitch'?'Different note or octave — target '+result.targetName:result.status==='flat'?'Flat · tighten slightly':'Sharp · loosen slightly';
    if(!target)$('tuner-reference').textContent='Play '+noteName(lastMidi);
  }
  async function start(){
    if(starting||stream)return;
    stopReference();stopPlayback();resetReadout();
    if(!navigator.mediaDevices?.getUserMedia||!globalThis.AudioContext&&!globalThis.webkitAudioContext){
      status('Microphone unavailable here. Open from localhost or a trusted secure context. Reference tones still work.');return;
    }
    starting=true;const token=++epoch;refresh();status('Allow microphone access to listen locally.');
    let acquired=null,ctx=null;
    try{
      acquired=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false},video:false});
      if(token!==epoch||!dialog.open){for(const t of acquired.getTracks())t.stop();return;}
      stream=acquired;
      const Audio=globalThis.AudioContext??globalThis.webkitAudioContext;ctx=new Audio();context=ctx;await ctx.resume();
      if(token!==epoch||!dialog.open){for(const t of acquired.getTracks())t.stop();try{await ctx.close();}catch{}return;}
      source=ctx.createMediaStreamSource(stream);analyser=ctx.createAnalyser();
      analyser.fftSize=Math.min(32768,2**Math.ceil(Math.log2(ctx.sampleRate*.11)));source.connect(analyser);
      // Connect through a zero-gain node: keep the input graph running, never feed back sound.
      const mute=ctx.createGain();mute.gain.value=0;analyser.connect(mute);mute.connect(ctx.destination);
      const buffer=new Float32Array(analyser.fftSize);
      for(const track of stream.getAudioTracks())track.addEventListener('ended',()=>{if(token===epoch){cleanup();resetReadout();status('Microphone disconnected. Reference tones still work.');}},{once:true});
      starting=false;refresh();status('Listening on this device only. No recording is saved.');
      interval=setInterval(()=>{
        if(token!==epoch||!dialog.open)return;
        analyser.getFloatTimeDomainData(buffer);read(buffer,ctx.sampleRate);
      },100);
    }catch(err){
      if(acquired)for(const t of acquired.getTracks())t.stop();
      if(token===epoch){cleanup();resetReadout();status('Microphone access not available. Try again or use a reference tone.');}
    }
  }
  async function playReference(){
    stopAll();stopPlayback();
    const target=select.value==='chromatic'?null:targets[Number(select.value)];
    const midi=target?.midi??lastMidi;
    const Audio=globalThis.AudioContext??globalThis.webkitAudioContext;
    if(!Audio){status('Reference audio is unavailable here.');return;}
    const ctx=new Audio();const osc=ctx.createOscillator(),gain=ctx.createGain();
    const active={ctx,osc};reference=active;
    try{
      await ctx.resume();if(reference!==active||!dialog.open)return;
      osc.type='sine';osc.frequency.value=frequencyOf(midi);gain.gain.setValueAtTime(0,ctx.currentTime);
      gain.gain.linearRampToValueAtTime(.12,ctx.currentTime+.04);
      gain.gain.setValueAtTime(.12,ctx.currentTime+.7);gain.gain.linearRampToValueAtTime(0,ctx.currentTime+.9);
      osc.connect(gain);gain.connect(ctx.destination);osc.start();osc.stop(ctx.currentTime+1);
      osc.onended=()=>{if(reference===active){reference=null;ctx.close().catch(()=>{});status('Reference played. Start listening when ready.');}};
      status('Playing '+noteName(midi)+' · microphone off.');
    }catch{stopReference();status('Reference audio not available.');}
  }
  $('tuner-open').addEventListener('click',()=>{
    stopPlayback();stopAll();targets=tunerTargets(getTuning());
    select.replaceChildren(new Option('Chromatic','chromatic'),...targets.map(t=>new Option('String '+(t.index+1)+' · '+t.name,String(t.index))));
    select.value=String(Math.min(Math.max(getString()??0,0),targets.length-1));setTarget();
    status('Tap Start listening, or play a reference tone.');dialog.showModal();
  });
  $('tuner-close').addEventListener('click',()=>{stopAll();dialog.close();});
  $('tuner-start').addEventListener('click',start);
  $('tuner-stop').addEventListener('click',()=>{stopAll();status('Microphone off.');});
  $('tuner-reference').addEventListener('click',playReference);
  select.addEventListener('change',()=>{stopReference();setTarget();});
  dialog.addEventListener('cancel',stopAll);
  dialog.addEventListener('close',stopAll);
  window.addEventListener('pagehide',stopAll);
  document.addEventListener('visibilitychange',()=>{if(document.hidden){stopAll();status('Microphone off while hidden.');}});
  refresh();
}
