import {captureClip,preserveClip,MAX_CLIP_BYTES,MAX_CLIP_SECONDS,verifyClip} from '../src/clip-custody.mjs';
import {transcribeClip,reviewTranscription} from '../src/clip-transcription.mjs';
import {encodeMidiBytes} from '../src/midi.mjs';
import {hashTabBytes} from '../src/tab.mjs';

export function initClipDoor({play,stop,download,sendMidi}){
  const $=id=>document.getElementById(id);
  let clip=null,recorder=null,stream=null,previewUrl=null,busy=false,recording=false,result=null,timer=null;
  let started=0,chunks=[],chunkBytes=0,recordingError=null;
  const msg=s=>{$('clip-status').textContent=s;};
  const player=$('clip-player');
  const refresh=()=>{
    $('clip-record').disabled=busy||recording||Boolean(clip);
    $('clip-open').disabled=busy||recording||Boolean(clip);
    $('clip-stop-record').disabled=!recording;
    $('clip-actions').hidden=!clip;
    $('clip-clear').disabled=busy||recording||!clip;
    for(const id of ['clip-preserve','clip-original','clip-translate'])$(id).disabled=busy||!clip;
    const hasNotes=Boolean(result?.proposals?.length);
    for(const id of ['clip-hear-midi','clip-midi','clip-midi-receipt','clip-to-door'])$(id).disabled=busy||!hasNotes;
    $('clip-review').hidden=!result;
  };
  const on=(id,fn,type='click')=>$(id).addEventListener(type,async e=>{
    if(busy||recording)return;busy=true;refresh();
    try{await fn(e);}catch(err){msg(err.message??String(err));}
    finally{busy=false;refresh();}
  });
  function release(){
    clearInterval(timer);timer=null;
    if(stream){for(const track of stream.getTracks())track.stop();stream=null;}
    recorder=null;recording=false;
  }
  function clearPreview(){
    player.pause();player.removeAttribute('src');player.load();
    if(previewUrl){URL.revokeObjectURL(previewUrl);previewUrl=null;}
  }
  function removeClip(){
    clearPreview();clip=null;result=null;$('clip-summary').textContent='';
    $('clip-proposals').replaceChildren();$('clip-diagnostics').textContent='';refresh();
  }
  async function installClip(bytes,metadata){
    const captured=await captureClip(bytes,metadata);
    clearPreview();clip=captured;result=null;
    previewUrl=URL.createObjectURL(new Blob([clip.bytes],{type:clip.receipt.declaredMime||'application/octet-stream'}));
    player.src=previewUrl;
    $('clip-summary').textContent=clip.receipt.name+' · '+Math.round(clip.bytes.length/1024)+' KiB · '+clip.receipt.sha256.slice(0,19);
    $('clip-proposals').replaceChildren();$('clip-diagnostics').textContent='';
    msg('Clip ready. Preserve the exact recording, translate to MIDI, or do both.');refresh();
  }
  function stopRecording(){
    if(!recording||!recorder)return;
    if(recorder.state!=='inactive'){msg('Finishing recording…');recorder.stop();}
  }
  $('clip-stop-record').addEventListener('click',stopRecording);
  on('clip-record',async()=>{
    if(clip)throw Error('Preserve or discard the current clip before starting another.');
    if(!navigator.mediaDevices?.getUserMedia||!globalThis.MediaRecorder)
      throw Error('Microphone recording is not available in this browser. Record locally, then choose your audio file.');
    msg('Waiting for your microphone permission…');stop();player.pause();
    try{stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false},video:false});}
    catch{throw Error("Microphone access was not granted. Record locally and choose the file, or allow microphone access and try again.");}
    try{
      const supported=['audio/webm;codecs=opus','audio/ogg;codecs=opus','audio/mp4'].find(t=>MediaRecorder.isTypeSupported(t));
      recorder=supported?new MediaRecorder(stream,{mimeType:supported}):new MediaRecorder(stream);
      const active=recorder;chunks=[];chunkBytes=0;recordingError=null;
      active.addEventListener('dataavailable',e=>{
        if(e.data.size){chunks.push(e.data);chunkBytes+=e.data.size;}
        if(chunkBytes>MAX_CLIP_BYTES){recordingError=Error('Clip exceeded 24 MiB. Record a shorter clip.');stopRecording();}
      });
      active.addEventListener('error',e=>{recordingError=e.error??Error('Recording failed.');release();msg(recordingError.message);refresh();});
      active.addEventListener('stop',async()=>{
        const mime=active.mimeType||chunks.find(c=>c.type)?.type||'';
        const problem=recordingError;
        release();busy=true;refresh();
        try{
          if(problem)throw problem;
          const blob=new Blob(chunks,{type:mime});chunks=[];
          if(!blob.size)throw Error('The microphone did not return any audio.');
          await installClip(new Uint8Array(await blob.arrayBuffer()),{name:'Microphone recording',mime,source:'microphone-recording'});
        }catch(err){msg(err.message??String(err));}
        finally{busy=false;refresh();}
      });
      active.start(200);recording=true;started=performance.now();
      msg('Recording microphone · 0 s. Press Stop recording when ready.');
      timer=setInterval(()=>{
        const elapsed=(performance.now()-started)/1000,seconds=Math.floor(elapsed);
        if(elapsed>=MAX_CLIP_SECONDS-.5)stopRecording();
        else if(active.state==='recording')msg('Recording microphone · '+seconds+' s. Press Stop recording when ready.');
      },200);
    }catch(err){release();throw err;}
  });
  on('clip-open',async e=>{
    const file=e.target.files[0];e.target.value='';if(!file)return;
    if(clip)throw Error('Preserve or discard the current clip before choosing another.');
    if(file.size>MAX_CLIP_BYTES)throw Error('Choose audio at most 24 MiB.');
    await installClip(new Uint8Array(await file.arrayBuffer()),{name:file.name,mime:file.type,source:'local-file'});
  },'change');
  on('clip-clear',()=>{stop();removeClip();msg('Local clip discarded. Any files you saved are unchanged.');});
  on('clip-preserve',async()=>{
    const zip=await preserveClip(clip);download('preserved-clip.zip',zip,'application/zip');
    msg('Original bytes and receipt packaged. MIDI translation was not required.');
  });
  on('clip-original',async()=>{
    const checked=await verifyClip(clip);download(checked.receipt.fileName,checked.bytes,checked.receipt.declaredMime||'application/octet-stream');
    msg('Original audio downloaded without conversion.');
  });

  async function decode(value){
    const Offline=globalThis.OfflineAudioContext??globalThis.webkitOfflineAudioContext;
    if(!Offline)throw Error('Audio decoding is unavailable in this browser. Preserve still works.');
    const context=new Offline(1,1,16000);
    let decoded;
    try{decoded=await context.decodeAudioData(value.slice().buffer);}catch{
      throw Error('This browser could not decode the recording. Preserve the original; try a short WAV for MIDI.');
    }
    if(decoded.duration>MAX_CLIP_SECONDS)throw Error('MIDI translation is limited to 30 seconds. Preserve the whole clip or choose a shorter recording.');
    // Browser PCM is analysis input; never replace the captured bytes.
    // Mono and stereo are accepted; a multi-channel file must be prepared separately.
    if(decoded.numberOfChannels>2)throw Error('MIDI translation supports mono or stereo clips; preserve the original.');
    return {samples:Array.from({length:decoded.numberOfChannels},(_,i)=>decoded.getChannelData(i)),rate:decoded.sampleRate,duration:decoded.duration};
  }
  const noteName=n=>['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B'][n%12]+(Math.floor(n/12)-1);
  function renderReview(){
    $('clip-proposals').replaceChildren(...result.proposals.map((proposal,i)=>{
      const row=document.createElement('div');row.className='clip-proposal';row.dataset.proposalId=proposal.id;
      const label=document.createElement('span');label.textContent='Note '+(i+1);
      const timing=document.createElement('span');
      const event=result.performance.events[i];timing.textContent=event?(event.tick/480).toFixed(2)+'s · '+(event.durationTicks/480).toFixed(2)+'s':'';
      const pitch=document.createElement('input');pitch.type='number';pitch.min='0';pitch.max='127';pitch.value=proposal.note??event?.note;
      pitch.dataset.clipPitch='';pitch.setAttribute('aria-label','MIDI pitch note '+(i+1));
      const note=document.createElement('span');note.textContent=noteName(+pitch.value);
      pitch.addEventListener('input',()=>{note.textContent=Number.isInteger(pitch.valueAsNumber)&&pitch.valueAsNumber>=0&&pitch.valueAsNumber<=127?noteName(pitch.valueAsNumber):'0–127';});
      const keep=document.createElement('label'),checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.checked=true;
      checkbox.dataset.clipKeep='';checkbox.setAttribute('aria-label','Include note '+(i+1));keep.append(checkbox,document.createTextNode(' Include'));
      const agreement=document.createElement('span');agreement.textContent='Detector agreement '+Math.round(proposal.confidence*100)+'%';
      row.append(label,timing,pitch,note,agreement,keep);return row;
    }));
    const n=result.proposals.length,d=result.diagnostics;
    $('clip-diagnostics').textContent=n? n+' proposed notes · '+d.ambiguousFrames+' ambiguous analysis windows · '+d.silentFrames+' silent windows. Review pitch or uncheck anything that does not belong. Agreement is not certainty.':'No stable monophonic notes detected. Original audio is still available.';
    refresh();
  }
  on('clip-translate',async()=>{
    if(!clip)return;stop();player.pause();result=null;refresh();
    const checked=await verifyClip(clip);
    if(Number.isFinite(player.duration)&&player.duration>MAX_CLIP_SECONDS)throw Error('MIDI translation is limited to 30 seconds. Preserve this full clip or choose a shorter recording.');
    msg('Decoding locally and estimating one pitch at a time…');
    const d=await decode(checked.bytes);
    result=transcribeClip(d.samples.length===1?d.samples[0]:d.samples,d.rate,{sourceRef:checked.receipt.sha256});
    renderReview();msg('MIDI proposal ready. It is a reading of this audio, not a replacement for it.');
  });
  function reviewed(){
    if(!result)throw Error('Translate a clip first.');
    const edits=[...$('clip-proposals').querySelectorAll('[data-proposal-id]')].map(row=>{
      const id=row.dataset.proposalId;
      if(!row.querySelector('[data-clip-keep]').checked)return {id,exclude:true};
      const note=row.querySelector('[data-clip-pitch]').valueAsNumber;
      if(!Number.isInteger(note)||note<0||note>127)throw Error('Enter MIDI pitches from 0 to 127 or exclude the note.');
      return {id,note};
    });
    return reviewTranscription(result,edits);
  }
  on('clip-hear-midi',async()=>{
    const r=reviewed();if(!r.performance.events.length)throw Error('No included MIDI notes.');
    player.pause();await play(r.performance);msg('Hearing the reviewed MIDI proposal.');
  });
  on('clip-to-door',async()=>{
    const r=reviewed();if(!r.performance.events.length)throw Error('No included MIDI notes.');
    await sendMidi(encodeMidiBytes(r.performance),'Reviewed clip melody',{clipSha256:clip.receipt.sha256});
    msg('Reviewed MIDI sent to the Music Door. Original clip unchanged.');
  });
  on('clip-midi',()=>{
    const r=reviewed();if(!r.performance.events.length)throw Error('No included MIDI notes.');
    download('translated-clip.mid',encodeMidiBytes(r.performance),'audio/midi');
    msg('MIDI saved with approximate note starts and lengths on the original time axis.');
  });
  on('clip-midi-receipt',async()=>{
    const r=reviewed(),midi=encodeMidiBytes(r.performance);
    download('clip-midi.receipt.json',JSON.stringify({
      schema:'haunted-phonograph/clip-midi-receipt/v1',originalClip:clip.receipt,transcription:r.receipt,
      performance:r.performance,midiSha256:'sha256:'+await hashTabBytes(midi),pitchStatus:'local-monophonic-proposal'},null,2)+'\n','application/json');
    msg('MIDI receipt saved separately from the original recording.');
  });
  player.addEventListener('play',stop);
  window.addEventListener('pagehide',()=>{if(recording&&recorder?.state!=='inactive')try{recorder.stop();}catch{}release();clearPreview();});
  refresh();
}
