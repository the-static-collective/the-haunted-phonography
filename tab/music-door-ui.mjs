import {readMidi,proposeMidiNotation} from '../src/music-door.mjs';
import {BUILTIN_CARTRIDGES,resolveInstrument} from '../src/instrument-foundry.mjs';
import {resolveTab,hashTabBytes} from '../src/tab.mjs';

export function initMusicDoor({play,stop,download,getSong,adoptFoundry,attachExtra,adoptTab}){
  const $=id=>document.getElementById(id);let source=null,sourceBytes=null,sourceContext=null,proposal=null,busy=false;
  const msg=s=>{$('door-status').textContent=s;};
  const clear=()=>{proposal=null;$('door-review').hidden=true;$('door-report').textContent='';};
  const action=(id,fn,type='click')=>$(id).addEventListener(type,async e=>{
    if(busy)return;busy=true;
    try{await fn(e);}catch(error){msg(error.message??String(error));}finally{busy=false;}
  });
  async function load(bytes,name='MIDI file',context=null){
    clear();const original=bytes.slice(),parsed=await readMidi(original);
    source=parsed;sourceBytes=original;sourceContext=context;
    $('music-door').open=true;$('door-active').hidden=false;
    $('door-source').textContent=name+' · '+source.lanes.length+' note lanes · '+source.tempoBpm.toFixed(2)+' file BPM'+(source.variableTempo?' · tempo map not yet supported':'');
    $('door-lane').replaceChildren(...source.lanes.map(l=>new Option(l.name+' · ch '+(l.channel+1)+' · '+l.notes.length+' notes',l.id)));
    $('door-tempo').value=getSong().lead.tempoBpm;
    msg('Choose a lane and instrument. The original MIDI stays untouched.');$('music-door').scrollIntoView({block:'start'});
  }
  action('door-open',async e=>{
    const f=e.target.files[0];e.target.value='';if(!f)return;
    if(f.size>2*1024*1024)throw Error('MIDI file exceeds 2 MiB.');
    await load(new Uint8Array(await f.arrayBuffer()),f.name);
  },'change');
  action('door-use-tempo',()=>{$('door-tempo').value=getSong().lead.tempoBpm;clear();});
  action('door-file-tempo',()=>{if(!source)return;const rounded=Math.round(source.tempoBpm);if(rounded<35||rounded>300)throw Error('File tempo is outside the current grid range. Choose 35–300 BPM.');$('door-tempo').value=rounded;clear();msg('Grid tempo set to '+rounded+' BPM'+(source.tempoBpm!==rounded?' (rounded from file tempo).':'.'));});
  for(const id of ['door-lane','door-target','door-tempo'])action(id,clear,'change');
  action('door-propose',()=>{
    if(!source)return;
    clear();
    const target=$('door-target').value,tempoBpm=$('door-tempo').valueAsNumber,song=getSong();
    const cartridge=BUILTIN_CARTRIDGES.find(c=>c.id===target);
    proposal=proposeMidiNotation(source,$('door-lane').value,{tempoBpm,instrument:cartridge?'guitar':target,cartridge,
      tuning:!cartridge&&(song.lead.instrument??'guitar')===target?song.lead.tuning:null});
    const r=proposal.receipt,ambiguous=r.choices.filter(c=>(c.alternatives?.length??c.alternativeCount)>1).length;
    $('door-report').textContent=r.sourceNotes.length+' notes retained · '+proposal.score.bars+' bars · '+(r.timingChanged?'Timing snapped to eighths; maximum endpoint change '+r.maxErrorMs+' ms.':'Exact timing on this grid.')+' · '+ambiguous+' notes had alternative positions · editor velocity 80 (original velocities in receipt).';
    $('door-review').hidden=false;$('door-attach').hidden=proposal.kind!=='instrument';
    $('door-apply').textContent=proposal.kind==='tab'?'Replace Original with notation':'Open in Instrument Foundry';
    msg('Proposal ready. Nothing has been replaced. Choose to adopt or hear it first.');
  });
  action('door-hear',async()=>{
    if(!proposal)return;
    await play(proposal.kind==='tab'?resolveTab(proposal.score):resolveInstrument(proposal.score));
    msg('Hearing the quantized notation proposal; original MIDI is unchanged.');
  });
  action('door-apply',()=>{
    if(!proposal)return;
    if(proposal.kind==='tab')adoptTab(proposal.score);else adoptFoundry(proposal.score);
    msg('Notation opened for editing. Source MIDI remains available.');
  });
  action('door-attach',()=>{
    if(proposal?.kind!=='instrument')return;
    attachExtra(proposal.score);adoptFoundry(proposal.score);
    msg('Extra track attached to the main song and opened for editing.');
  });
  action('door-receipt',async()=>{
    if(!proposal)return;
    const receipt={...proposal.receipt,originalContext:sourceContext,
      proposedScoreSha256:'sha256:'+await hashTabBytes(new TextEncoder().encode(JSON.stringify(proposal.score))),
      proposedScore:proposal.score};
    download('midi-notation.receipt.json',JSON.stringify(receipt,null,2)+'\n','application/json');
  });
  action('door-save-original',()=>{if(sourceBytes)download('source.mid',sourceBytes,'audio/midi');});
  return {load};
}
