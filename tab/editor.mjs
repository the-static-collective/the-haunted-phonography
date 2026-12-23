import {blankTab, demoTab, editTab, makeTabExport, MAX_BARS, normalizeTab, pitchAt,
  resolveTab, retab, TUNING_PRESETS, STEPS_PER_BAR} from '../src/tab.mjs';
import {encodeMidiBytes} from '../src/midi.mjs';
import {createSound} from './audio.mjs';

const $=id=>document.getElementById(id);
const grid=$('grid');
const tunings=TUNING_PRESETS;
const names=['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'];
const pitchName=n=>names[n%12]+(Math.floor(n/12)-1);
const state={tab:demoTab(),name:'Demo riff'};
let here={string:0,step:0}, prior=[], next=[], cells=[], playing=null, pending=null;
const message=s=>{$('status').textContent=s;};
const report=e=>message(e instanceof Error?e.message:String(e));

function mark(step) {
  if (playing===step) return;
  for (const row of cells) {
    row[playing]?.removeAttribute('data-playhead');
    if (step!==null) row[step]?.setAttribute('data-playhead','');
  }
  playing=step;
}
const sound=createSound(mark,()=>message('Finished.'));

function snapshot() {return {tab:state.tab,name:state.name};}
function commit(tab,name=state.name) {
  if (JSON.stringify(state.tab)===JSON.stringify(tab) && state.name===name) return false;
  prior=[...prior.slice(-95),snapshot()];
  next=[];
  sound.stop();
  Object.assign(state,{tab,name});
  paint();
  return true;
}
function history(redo=false) {
  finish();
  const [from,to]=redo?[next,prior]:[prior,next];
  if (!from.length) return;
  sound.stop();
  to.push(snapshot());
  Object.assign(state,from.pop());
  paint();
}
function noteHere() {
  return state.tab.notes.find(n=>n.string===here.string && n.step===here.step);
}
function setFret(fret) {
  const changed=commit(editTab(state.tab,{...here,fret,length:Number($('length').value)}));
  if (changed) cells[here.string][here.step].focus({preventScroll:true});
  if (fret!==null) {
    const pitch=pitchAt(state.tab,here.string,fret);
    message(`${pitchName(pitch)} · string ${here.string+1}, fret ${fret}`);
    sound.audition(pitch).catch(report);
  } else if (changed) message('Fret erased.');
}
function finish() {
  if (!pending) return;
  const {digit,id}=pending;
  pending=null;
  clearTimeout(id);
  setFret(Number(digit));
}
function digit(key) {
  if (pending) {
    const number=Number(pending.digit+key);
    if (number<=24) {
      clearTimeout(pending.id);
      pending=null;
      setFret(number);
      return;
    }
    finish();
  }
  if (key==='1'||key==='2') {
    message(`Fret ${key}…`);
    pending={digit:key,id:setTimeout(finish,420)};
  } else setFret(Number(key));
}
function select(string,step,focus=true) {
  finish();
  const old=cells[here.string]?.[here.step];
  old?.setAttribute('aria-selected','false');
  if (old) old.tabIndex=-1;
  here={string,step};
  const selected=cells[string][step];
  selected.tabIndex=0;
  selected.setAttribute('aria-selected','true');
  if (focus) {
    selected.focus({preventScroll:true});
    selected.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  const note=noteHere();
  if(note) $('length').value=String(note.length);
  $('location').textContent=`STRING ${string+1} · BAR ${Math.floor(step/8)+1} · ${step%8+1}/8`;
}
function showTuning() {
  $('tuning').value=Object.keys(tunings).find(k=>tunings[k].every((n,i)=>n===state.tab.tuning[i]))??'custom';
}
function paint() {
  const tab=state.tab,steps=tab.bars*STEPS_PER_BAR;
  const focused=grid.contains(document.activeElement);
  grid.style.setProperty('--steps',steps);
  grid.setAttribute('aria-colcount',steps+1);
  grid.setAttribute('aria-rowcount',7);
  const frag=document.createDocumentFragment();
  function row() {
    const el=document.createElement('div');
    el.className='row';el.setAttribute('role','row');
    frag.append(el);
    return el;
  }
  function span(text,cls,parent,role) {
    const el=document.createElement('span');
    el.textContent=text;el.className=cls;
    el.setAttribute('role',role);parent.append(el);
  }
  const ruler=row();
  span('TIME','label',ruler,'columnheader');
  for(let i=0;i<steps;i++) {
    span(i%8===0?`${i/8+1}.1`:i%2===0?String((i%8)/2+1):'·',
      'beat'+(i%8===0?' line':''),ruler,'columnheader');
  }
  const notes=new Map(tab.notes.map(n=>[n.step*6+n.string,n]));
  cells=tab.tuning.map((open,string)=>{
    const stringRow=row();
    span(pitchName(open),'label',stringRow,'rowheader');
    return Array.from({length:steps},(_,step)=>{
      const element=document.createElement('button');
      const n=notes.get(step*6+string);
      element.type='button'; element.tabIndex=-1;
      element.className='cell'+(step%8===0?' line':'');
      element.dataset.string=string;element.dataset.step=step;
      if (n) element.dataset.note='';
      if (playing===step) element.dataset.playhead='';
      element.setAttribute('role','gridcell');element.setAttribute('aria-selected','false');
      element.setAttribute('aria-label',`String ${string+1}, ${pitchName(open)}, bar ${Math.floor(step/8)+1}, step ${step%8+1}, ${n?'fret '+n.fret:'empty'}`);
      element.textContent=n?String(n.fret):'–';
      stringRow.append(element);
      return element;
    });
  });
  grid.replaceChildren(frag);
  select(here.string,Math.min(here.step,steps-1),focused);
  $('score-name').textContent=state.name;
  $('tempo').value=tab.tempoBpm;
  showTuning();
  $('undo').disabled=!prior.length;$('redo').disabled=!next.length;
  $('bar').disabled=tab.bars>=MAX_BARS;
}

grid.addEventListener('click',e=>{
  const cell=e.target.closest('button[data-step]');
  if (cell) select(Number(cell.dataset.string),Number(cell.dataset.step));
});
grid.addEventListener('keydown',e=>{
  if ((e.ctrlKey||e.metaKey||e.altKey)) return;
  const {key}=e, step=here.step,string=here.string,max=state.tab.bars*8-1;
  if (/^[0-9]$/.test(key)) { e.preventDefault(); if(!e.repeat) digit(key); return; }
  const moves={ArrowLeft:[string,step-1],ArrowRight:[string,step+1],
    ArrowUp:[string-1,step],ArrowDown:[string+1,step],' ':[string,step+1],
    Home:[string,Math.floor(step/8)*8],End:[string,Math.floor(step/8)*8+7]};
  if (Object.hasOwn(moves,key)) {
    e.preventDefault();
    const [s,p]=moves[key];
    select(Math.max(0,Math.min(5,s)),Math.max(0,Math.min(max,p)));
  } else if (key==='Backspace'||key==='Delete') {
    e.preventDefault();finish();setFret(null);
  } else if (key==='Enter') {
    e.preventDefault();finish();
    const n=noteHere();if(n) sound.audition(pitchAt(state.tab,n.string,n.fret)).catch(report);
  } else if (key==='Escape' && pending) {
    clearTimeout(pending.id);pending=null;message('Fret entry canceled.');
  }
});
document.addEventListener('keydown',e=>{
  if ((e.ctrlKey||e.metaKey)&&!e.altKey&&!e.target.matches('input,select')
      && ['z','y'].includes(e.key.toLowerCase())) {
    e.preventDefault();
    history(e.shiftKey||e.key.toLowerCase()==='y');
  }
});
function on(id,handler,type='click') {
  $(id).addEventListener(type,async e=>{try{await handler(e);}catch(err){report(err);}});
}
on('entry',e=>{e.preventDefault();finish();setFret(Number($('fret').value));$('fret').value='';},'submit');
on('delete',()=>{finish();setFret(null);});
on('undo',()=>history());
on('redo',()=>history(true));
on('blank',()=>{finish();commit({...blankTab(),tuning:[...state.tab.tuning]},'Untitled tab');message('Blank tab ready.');});
on('demo',()=>{finish();commit(demoTab(),'Demo riff');message('Demo riff loaded.');});
on('bar',()=>{finish();commit(normalizeTab({...state.tab,bars:state.tab.bars+1}));});
on('tempo',()=>{
  const value=$('tempo').valueAsNumber;finish();
  try{commit(normalizeTab({...state.tab,tempoBpm:value}));}
  catch(e){$('tempo').value=state.tab.tempoBpm;throw e;}
},'change');
on('length',()=>{
  const value=Number($('length').value);
  finish();
  const n=noteHere();
  if(n) commit(editTab(state.tab,{...n,length:value}));
  $('length').value=String(value);
},'change');
on('tuning',()=>{
  const tuning=tunings[$('tuning').value];
  finish();
  if(!tuning) return;
  const keep=$('keep-pitches').checked;
  try {
    if(commit(keep?retab(state.tab,tuning):normalizeTab({...state.tab,tuning}))) {
      message(keep?'Tuning switched. Same pitches and rhythm.':'Retuned. Fret numbers stayed the same; pitches may have changed.');
    }
  } catch(e) {
    showTuning();
    throw e;
  }
},'change');
on('play',async ()=>{
  finish();
  const performance=resolveTab(state.tab);
  if(!performance.events.length){message('Put a fret in the grid before playing.');return;}
  await sound.play(performance,()=>$('loop').checked); message('Playing.');
});
on('stop',()=>{sound.stop();message('Stopped.');});

function download(name,data,type) {
  const link=document.createElement('a');
  const url=URL.createObjectURL(new Blob([data],{type}));
  link.href=url;link.download=name;
  link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
on('save',()=>{
  finish();
  download('phonograph.tab.json',JSON.stringify(normalizeTab(state.tab),null,2)+'\n','application/json');
  message('Tab file saved.');
});
on('midi',()=>{
  finish();
  download('phonograph.mid',encodeMidiBytes(resolveTab(state.tab)),'audio/midi');
  message('MIDI exported.');
});
on('receipt',async ()=>{
  finish();
  const {receipt}=await makeTabExport(state.tab);
  download('phonograph.receipt.json',JSON.stringify(receipt,null,2)+'\n','application/json');
  message('Receipt saved for this version of the tab.');
});
on('file',async e=>{
  const file=e.target.files[0];e.target.value='';
  if (!file) return;
  if(file.size>256*1024) throw new Error('Tab file exceeds the 256 KiB limit.');
  const tab=normalizeTab(JSON.parse(await file.text()));
  finish();
  commit(tab,file.name.replace(/(?:\.tab)?\.json$/i,'')||'Opened tab');
  message('Tab opened.');
},'change');
paint();
