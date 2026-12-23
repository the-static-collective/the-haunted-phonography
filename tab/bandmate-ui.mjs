import {draftBandmate,keepBandmate,openBandmateMemory} from '../src/tab-bandmate.mjs';

export function initBandmate({play,stop,download}){
  const $=id=>document.getElementById(id);let audio=null,audioName='',draft=null,memory=null,busy=false;
  const msg=s=>{$('bandmate-status').textContent=s;};
  const refresh=()=>{
    $('bandmate-build').disabled=busy||!audio;
    for(const id of ['bandmate-hear','bandmate-keep','bandmate-midi','bandmate-wav','bandmate-receipt'])$(id).disabled=busy||!draft;
    $('bandmate-memory-save').disabled=busy||!memory;
    $('bandmate-memory-clear').disabled=busy||!memory;
    $('bandmate-memory-label').textContent=memory?'HAUNT memory · '+memory.capsuleId.slice(0,19)+' · influences next proposal only':'No kept memory yet.';
  };
  const discard=()=>{draft=null;refresh();};
  const on=(id,fn,type='click')=>$(id).addEventListener(type,async e=>{
    if(busy)return;busy=true;refresh();
    try{await fn(e);}catch(err){msg(err.message??String(err));}
    finally{busy=false;refresh();}
  });
  on('bandmate-audio',async e=>{
    const file=e.target.files[0];e.target.value='';if(!file)return;
    if(file.size>12*1024*1024)throw Error('Choose a short PCM WAV (up to 12 MiB).');
    audio=new Uint8Array(await file.arrayBuffer());audioName=file.name;discard();
    $('bandmate-source').textContent='Local recording: '+audioName;msg('Ready for a Field Answer. Nothing uploaded.');
  },'change');
  on('bandmate-variation',()=>{discard();msg('Variation changed; make a new proposal.');},'change');
  on('bandmate-build',async()=>{
    if(!audio)return;discard();msg('Listening to signal contour…');
    await new Promise(r=>setTimeout(r,10));
    draft=await draftBandmate(audio,{variation:$('bandmate-variation').valueAsNumber,memory});
    msg('Response proposed · '+draft.performance.events.length+' notes. This is an answer to signal features, not a transcription of your playing.');
  });
  on('bandmate-hear',async()=>{if(draft){await play(draft.performance);msg('Hearing the proposed answer.');}});
  on('bandmate-stop',()=>{stop();msg('Stopped.');});
  on('bandmate-keep',async()=>{
    if(!draft)return;
    memory=await keepBandmate(draft);
    msg('Kept as HAUNT memory. Next Field Answer uses this capsule as a mutation-seed influence; save it for later.');
  });
  on('bandmate-midi',()=>download('field-answer.mid',draft.midiBytes,'audio/midi'));
  on('bandmate-wav',()=>download('field-answer.wav',draft.auditionBytes,'audio/wav'));
  on('bandmate-receipt',()=>download('field-answer.proposal.json',JSON.stringify(draft.receipt,null,2)+'\n','application/json'));
  on('bandmate-memory-save',()=>download('bandmate.haunt.json',JSON.stringify(memory,null,2)+'\n','application/json'));
  on('bandmate-memory-open',async e=>{
    const file=e.target.files[0];e.target.value='';if(!file)return;
    if(file.size>256*1024)throw Error('HAUNT file too large.');
    memory=await openBandmateMemory(await file.text());discard();msg('Memory verified. Next answer will use it as an influence.');
  },'change');
  on('bandmate-memory-clear',()=>{memory=null;discard();msg('Memory removed from this session. Saved files are unchanged.');});
  refresh();
}
