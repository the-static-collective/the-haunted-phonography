import {BUILTIN_CARTRIDGES,blankInstrument,normalizeInstrument,normalizeCartridge,makeCartridge,editInstrument,resolveInstrument,
  instrumentJson,instrumentMidi,instrumentReceipt,translateInstrument,noteName} from '../src/instrument-foundry.mjs';
import {hashTabBytes,MAX_BARS,STEPS_PER_BAR} from '../src/tab.mjs';

export function initFoundry({play,audition,stop,download,attachExtra}){
  const $=id=>document.getElementById(id);
  const registry=new Map(BUILTIN_CARTRIDGES.map(c=>[c.id,c]));
  const drafts=new Map();
  let current=blankInstrument(BUILTIN_CARTRIDGES[0]),cursor=0,history=[],proposal=null;
  const msg=s=>{$('foundry-status').textContent=s;};
  const action=(id,fn,type='click')=>$(id).addEventListener(type,async e=>{
    try{await fn(e);}catch(err){msg(err.message??String(err));}
  });
  function clearProposal(){proposal=null;$('foundry-apply').hidden=true;$('foundry-proposal').textContent='';}
  function menu(){
    for(const id of ['foundry-instrument','foundry-target']){
      const select=$(id),selected=select.value;
      select.replaceChildren(...[...registry.values()].map(c=>new Option(c.name,c.id)));
      select.value=id==='foundry-instrument'?current.cartridge.id:(selected&&registry.has(selected)?selected:'kazoo-pitch');
    }
  }
  function switchTo(c){
    drafts.set(current.cartridge.id,current);
    current=drafts.get(c.id)??blankInstrument(c,current.tempoBpm,current.bars);
    cursor=0;history=[];stop();clearProposal();menu();paint(true);
  }
  function remember(next){
    if(JSON.stringify(next)===JSON.stringify(current))return;
    history=[...history.slice(-95),current];current=next;drafts.set(current.cartridge.id,current);clearProposal();paint();
  }
  function setPosition(position){
    const p=current.cartridge.positions.find(p=>p.id===position);
    remember(editInstrument(current,cursor,position,Number($('foundry-length').value)));
    if(p){audition(p.pitch).catch(err=>msg(err.message));msg(p.label+' · '+noteName(p.pitch));cursor=Math.min(current.bars*8-1,cursor+1);paintSteps();}
  }
  function paintSteps(){
    const byStep=new Map(current.notes.map(n=>[n.step,n])),positions=new Map(current.cartridge.positions.map(p=>[p.id,p]));
    $('foundry-steps').replaceChildren(...Array.from({length:current.bars*STEPS_PER_BAR},(_,step)=>{
      const b=document.createElement('button');b.type='button';b.className='foundry-step';b.dataset.foundryStep=step;
      const n=byStep.get(step),p=n&&positions.get(n.position);
      b.setAttribute('aria-pressed',String(step===cursor));b.setAttribute('aria-label','Step '+(step+1)+(p?' '+p.label:' rest'));
      b.textContent=(step+1)+' · '+(p?p.label:'—');
      b.addEventListener('click',()=>{cursor=step;if(n)$('foundry-length').value=String(n.length);paintSteps();});
      return b;
    }));
    $('foundry-count').textContent=current.notes.length+' notes · step '+(cursor+1)+' of '+current.bars*8;
  }
  function paint(resetGroup=false){
    $('foundry-tempo').value=current.tempoBpm;
    $('foundry-add-bar').disabled=current.bars>=MAX_BARS;
    $('foundry-undo').disabled=!history.length;
    const groups=[...new Set(current.cartridge.positions.map(p=>p.group))],select=$('foundry-group');
    if(resetGroup||!Array.from(select.options).some(o=>o.value===select.value)||!(select.value==='all'||groups.includes(select.value))){
      select.replaceChildren(new Option('All positions','all'),...groups.map(g=>new Option(g,g)));
      select.value=current.cartridge.positions.length>48?groups[0]:'all';
    }
    $('foundry-palette').replaceChildren(...current.cartridge.positions.filter(p=>select.value==='all'||p.group===select.value).map(p=>{
      const b=document.createElement('button');b.type='button';b.dataset.position=p.id;b.textContent=p.label;
      b.title=noteName(p.pitch);b.setAttribute('aria-label',p.label+' · '+noteName(p.pitch));b.addEventListener('click',()=>setPosition(p.id));return b;
    }));
    paintSteps();
  }
  function addCartridge(c){
    c=normalizeCartridge(c);
    if(registry.has(c.id)&&JSON.stringify(registry.get(c.id))!==JSON.stringify(c))throw Error('A different cartridge already uses that ID.');
    registry.set(c.id,c);return c;
  }
  function adoptScore(s){
    s=normalizeInstrument(s);addCartridge(s.cartridge);
    drafts.set(current.cartridge.id,current);const previous=drafts.get(s.cartridge.id);current=s;drafts.set(s.cartridge.id,s);cursor=0;history=previous?[previous]:[];stop();clearProposal();menu();paint(true);
  }
  action('foundry-instrument',()=>switchTo(registry.get($('foundry-instrument').value)),'change');
  action('foundry-group',()=>paint(false),'change');
  action('foundry-rest',()=>{remember(editInstrument(current,cursor,null));cursor=Math.min(current.bars*8-1,cursor+1);paintSteps();});
  action('foundry-undo',()=>{if(history.length){current=history.pop();drafts.set(current.cartridge.id,current);cursor=Math.min(cursor,current.bars*8-1);stop();clearProposal();paint();}});
  action('foundry-add-bar',()=>remember(normalizeInstrument({...current,bars:current.bars+1})));
  action('foundry-tempo',()=>{try{remember(normalizeInstrument({...current,tempoBpm:$('foundry-tempo').valueAsNumber}));}catch(e){$('foundry-tempo').value=current.tempoBpm;throw e;}},'change');
  action('foundry-length',()=>{const note=current.notes.find(n=>n.step===cursor);if(note)remember(editInstrument(current,cursor,note.position,+$('foundry-length').value));},'change');
  action('foundry-clear',()=>{remember(blankInstrument(current.cartridge,current.tempoBpm,current.bars));cursor=0;paint();msg('Cleared this draft. Undo restores it.');});
  action('foundry-play',async()=>{if(!current.notes.length)throw Error('Place a note first.');await play(resolveInstrument(current));msg('Playing '+current.cartridge.name+'.');});
  action('foundry-stop',()=>{stop();msg('Stopped.');});
  action('foundry-save',()=>download('instrument.score.json',instrumentJson(current),'application/json'));
  action('foundry-midi',()=>download('instrument.mid',instrumentMidi(current),'audio/midi'));
  action('foundry-receipt',async()=>download('instrument.receipt.json',JSON.stringify(await instrumentReceipt(current),null,2)+'\n','application/json'));
  action('foundry-cart-save',()=>download(current.cartridge.id+'.cartridge.json',JSON.stringify(current.cartridge,null,2)+'\n','application/json'));
  action('foundry-open',async e=>{
    const file=e.target.files[0];e.target.value='';if(!file)return;
    if(file.size>256*1024)throw Error('Instrument file is too large.');
    const value=JSON.parse(await file.text());
    if(value.schema==='haunted-phonograph/instrument-cartridge/v1'){const c=addCartridge(value);switchTo(c);msg('Cartridge loaded.');}
    else {adoptScore(value);msg('Instrument score loaded.');}
  },'change');
  action('foundry-target',clearProposal,'change');
  action('foundry-translate',()=>{
    if(!current.notes.length)throw Error('Write a melody first.');
    try{proposal=translateInstrument(current,registry.get($('foundry-target').value));}
    catch(e){clearProposal();throw e;}
    const options=proposal.choices.filter(c=>c.candidates.length>1),map=new Map(proposal.score.cartridge.positions.map(p=>[p.id,p.label]));
    $('foundry-proposal').textContent='Same pitches and rhythm. '+(options.length?
      options.length+' ambiguous positions proposed in cartridge order: '+options.slice(0,8).map(c=>'step '+(c.step+1)+' '+map.get(c.proposed)+' (also '+c.candidates.slice(1).map(id=>map.get(id)).join(', ')+')').join('; '):'Each pitch has one position.');
    $('foundry-apply').hidden=false;msg('Original draft unchanged until you choose Use notation.');
  });
  action('foundry-apply',()=>{if(proposal){const s=proposal.score;adoptScore(s);msg('Translated copy opened. Original stays in its own draft. Undo restores the prior target draft.');}});
  action('foundry-create',async()=>{
    const name=$('foundry-custom-name').value.trim();
    const lines=$('foundry-custom-positions').value.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
    const positions=lines.map((line,i)=>{
      const parts=line.split(',').map(s=>s.trim());
      if(parts.length!==2||!/^\d{1,3}$/.test(parts[1]))throw Error('Each line needs a label and MIDI pitch, e.g. low bell,60.');
      return {id:'pos'+(i+1),label:parts[0],group:'Custom',pitch:+parts[1]};
    });
    const id='custom-'+(await hashTabBytes(new TextEncoder().encode(JSON.stringify({name,positions})))).slice(0,16);
    const c=addCartridge(makeCartridge(id,name,positions));switchTo(c);msg('New cartridge ready. Save cartridge to reuse elsewhere.');
  });
  action('foundry-attach',()=>{attachExtra(current);msg('Attached this instrument score to the main song. Editing here is a draft until you attach again.');});
  menu();paint(true);
  return {loadScore:adoptScore};
}
