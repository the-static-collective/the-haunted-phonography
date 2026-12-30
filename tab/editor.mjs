import {blankTab, demoTab, editTab, MAX_BARS, normalizeTab, pitchAt,
  retab, TUNING_PRESETS, UKULELE_TUNINGS, STEPS_PER_BAR} from '../src/tab.mjs';
import {answerChannel,blankAnswer,normalizeSession,resolveSession,sessionJson,sessionMidi,sessionReceipt}
  from '../src/tab-session.mjs';
import {boxCells, cellKey, clearCells, copyCells, pasteCells} from '../src/tab-regions.mjs';
import {draftAnswer, hearAnswer, keepAnswer} from '../src/tab-answer.mjs';
import {draftRing,hearRing,keepRing} from '../src/tab-ring.mjs';
import {createRoom,roomInvitation,addRoomTake,compareRoom,proposeReunion,keepReunion,openRoom,roomJson} from '../src/tab-room.mjs';
import {stageSource,planStage,makeStagePackage,stageParts} from '../src/tab-stage.mjs';
import {initMusicDoor} from './music-door-ui.mjs';
import {normalizeInstrument} from '../src/instrument-foundry.mjs';
import {initClipDoor} from './clip-ui.mjs';
import {initTuner} from './tuner-ui.mjs';
import {initBandmate} from './bandmate-ui.mjs';
import {initSongGrove} from './grove-ui.mjs';
import {initFoundry} from './foundry-ui.mjs';
import {createSound} from './audio.mjs';
import {copyRiffText,extractRiffFragment,readRiff,riffFragment,songId} from '../src/tab-pass.mjs';
import {DRUM_STEPS,KIT,canFillDrums,editDrums,fillDrums,normalizeDrums,seedDrums} from '../src/tab-drums.mjs';

const $=id=>document.getElementById(id);
const grid=$('grid');
const instrument=()=>state.tab.instrument??'guitar';
const tunings=()=>instrument()==='ukulele'?UKULELE_TUNINGS:TUNING_PRESETS;
const tuningLabels={
  standard:'Standard',dropD:'Drop D',dadgad:'DADGAD',cgcegc:'CGCEGC',cgcegd:'CGCEGD',cgcgce:'CGCGCE',
  highG:'High G · gCEA',lowG:'Low G · GCEA',baritone:'Baritone · DGBE'
};
const names=['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'];
const pitchName=n=>names[n%12]+(Math.floor(n/12)-1);
const state={lead:demoTab(),answer:null,drums:null,extra:null,track:'lead',name:'Demo riff',
  get tab(){return this.track==='lead'?this.lead:this.answer??blankAnswer(this.lead);}};
const answerTab=()=>state.answer??blankAnswer(state.lead);
const drums=()=>state.drums??{bars:state.lead.bars,hits:[]};
const musicBars=({lead,answer,extra}=state)=>Math.max(lead.bars,answer?.bars??0,extra?.bars??0);
let drumCursor={row:0,step:0};
const drafts=new Map();
const shareBase=document.querySelector('meta[name=riff-share-base]').content||
  (location.protocol==='http:'||location.protocol==='https:'?location.origin+location.pathname:'');
let incoming=null,locked=false,baseSong=null;
let here={string:0,step:0}, prior=[], next=[], cells=[], playing=null, pending=null;
let anchor=here, selected=[here], clipboard=[], drag=null, ignoreClick=false;
let reply=null,playOffset=0,ringRevision=0,lastRingReceipt=null,roomAudition=false;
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
const sound=createSound(step=>mark(step===null||roomAudition?null:
  state.track==='drums'?step:Math.floor(step/2)+playOffset),()=>message('Finished.'));

function clearReply() {
  roomAudition=false;
  ringRevision++;
  sound.stop();
  reply=null;
  playOffset=0;
}

function snapshot() {
  const {lead,answer,drums,extra,track,name}=state;
  return {lead,answer,drums,extra,track,name};
}
function commitSession(changes) {
  if(locked)return false;
  const old=snapshot(), updated={...old,...changes};
  if(updated.drums&&musicBars(updated)>musicBars(old)&&!Object.hasOwn(changes,'drums')&&
    canFillDrums(updated.drums,musicBars(updated)))
    updated.drums=fillDrums(updated.drums,musicBars(updated),{presetOnly:true});
  if(JSON.stringify(old)===JSON.stringify(updated)) return false;
  prior=[...prior.slice(-95),old];
  next=[];
  clearReply();
  Object.assign(state,updated);
  clearRiffOutput();
  paint();
  return true;
}
function commit(tab) {
  if(JSON.stringify(state.tab)===JSON.stringify(tab)) {showSelection();return false;}
  return commitSession({[state.track]:tab});
}
function history(redo=false) {
  if(locked)return;
  finish();
  const [from,to]=redo?[next,prior]:[prior,next];
  if (!from.length) return;
  clearReply();
  to.push(snapshot());
  const oldTrack=state.track;
  Object.assign(state,from.pop());
  clearRiffOutput();
  if(oldTrack!==state.track) resetSelection();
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
    sound.audition(pitch,state.track==='answer').catch(report);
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
function showSelection(focus=false,scroll=focus) {
  const keys=new Set(selected.map(cellKey));
  for (const [string,row] of cells.entries()) {
    for(const [step,cell] of row.entries()) {
      const active=string===here.string&&step===here.step;
      cell.tabIndex=active?0:-1;
      cell.setAttribute('aria-selected',String(keys.has(cellKey({string,step}))));
      cell.toggleAttribute('data-caret',active);
    }
  }
  const cell=cells[here.string][here.step];
  if(focus) cell.focus({preventScroll:true});
  if(scroll) cell.scrollIntoView({block:'nearest',inline:'nearest'});
  const note=noteHere();
  if(note) $('length').value=String(note.length);
  $('location').textContent=selected.length>1
    ? `${selected.length} CELLS · PASTE AT STRING ${here.string+1}, ${Math.floor(here.step/8)+1}.${here.step%8+1}`
    : `STRING ${here.string+1} · BAR ${Math.floor(here.step/8)+1} · ${here.step%8+1}/8`;
  const count=state.tab.notes.filter(n=>keys.has(cellKey(n))).length;
  $('copy').disabled=!count;
  $('delete').disabled=!count;
  $('paste').disabled=!clipboard.length;
}

function select(point,{extend=false,toggle=false,dragging=false}={}) {
  finish();
  here=point;
  if (extend) selected=boxCells(anchor,here);
  else if (toggle) {
    const key=cellKey(here);
    const existing=selected.some(c=>cellKey(c)===key);
    selected=existing?selected.filter(c=>cellKey(c)!==key):[...selected,here];
    if(!selected.length) selected=[here];
    anchor=here;
  } else {anchor=here;selected=[here];}
  showSelection(!dragging);
}

function copySelection() {
  finish();
  const notes=copyCells(state.tab,selected);
  if(!notes.length) {message('No fret notes selected to copy.');return;}
  clipboard=notes;
  showSelection(true);
  message(`Copied ${notes.length} ${notes.length===1?'note':'notes'}. Pick the top-left destination and paste.`);
}

function clearSelection() {
  finish();
  const cleared=clearCells(state.tab,selected);
  const count=state.tab.notes.length-cleared.notes.length;
  if(commit(cleared)) {
    showSelection(true);
    message(`Cleared ${count} ${count===1?'note':'notes'}. Undo brings them back.`);
  }
}

function pasteSelection() {
  finish();
  if(!clipboard.length) {message('Copy a selection first.');return;}
  const moved=pasteCells(state.tab,clipboard,here);
  const destination=clipboard.map(n=>({string:here.string+n.string,step:here.step+n.step}));
  const replaced=state.tab.notes.length+clipboard.length-moved.notes.length;
  commit(moved);
  selected=destination;
  anchor=here;
  showSelection(true);
  message(`Pasted ${clipboard.length} ${clipboard.length===1?'note':'notes'}${replaced?` · replaced ${replaced}`:''}.`);
}

function resetSelection() {
  here={string:0,step:0};
  anchor=here;
  selected=[here];
  $('extend').checked=false;
}

function showTuning() {
  const menu=$('tuning'),kind=instrument(),options=tunings();
  if(menu.dataset.instrument!==kind) {
    menu.replaceChildren(...Object.keys(options).map(key=>new Option(tuningLabels[key],key)),
      new Option('From file','custom'));
    menu.lastElementChild.disabled=true;
    menu.dataset.instrument=kind;
  }
  menu.value=Object.keys(options).find(k=>options[k].every((n,i)=>n===state.tab.tuning[i]))??'custom';
  $('instrument').value=kind;
  $('instrument-tag').textContent=kind==='ukulele'?'FOUR STRINGS. NO SETUP.':'SIX STRINGS. NO SETUP.';
}

function switchInstrument(kind) {
  if(locked||instrument()===kind) return;
  finish();
  clearReply();
  drafts.set(instrument(),{...snapshot(),prior,next,clipboard});
  const draft=drafts.get(kind)??{
    lead:demoTab(kind),answer:null,drums:null,extra:null,track:'lead',name:kind==='ukulele'?'Uke demo':'Demo riff',prior:[],next:[],clipboard:[]
  };
  const {lead,answer,drums,extra,track,name}=draft;
  Object.assign(state,{lead,answer,drums,extra:extra??null,track,name});
  clearRiffOutput();
  ({prior,next,clipboard}=draft);
  resetSelection();
  grid.parentElement.scrollLeft=0;
  paint();
}
function switchTrack(track) {
  if(state.track===track)return;
  finish();
  sound.stop();
  playOffset=0;
  state.track=track;
  if(track==='drums')drumCursor={row:0,step:0};
  resetSelection();
  paint();
}
function paint() {
  const drumView=state.track==='drums';
  grid.toggleAttribute('data-drums',drumView);
  for(const id of ['lead','answer','drums']) $('track-'+id).setAttribute('aria-pressed',String(id===state.track));
  for(const id of ['fret-tools','tab-selection','tab-answer','tuning-control','keep-pitch-control'])
    $(id).hidden=drumView||locked;
  for(const id of ['tempo-control','instrument-control','file-tools','riff-sharing','working-actions','rehearsal','stage','foundry','bandmate','song-grove','clip-door','music-door'])
    $(id).hidden=locked;
  grid.inert=locked;
  for(const hint of document.querySelectorAll('.tab-hint'))hint.hidden=drumView||locked;
  $('drum-tools').hidden=$('drum-hint').hidden=!drumView||locked;
  $('answer').disabled=$('ring').disabled=state.track!=='lead';
  $('ring-variation').disabled=state.track!=='lead';
  $('track-summary').textContent=reply?(reply.kind==='ring'?'RING preview · not saved':'Answer preview · not saved'):
    `${state.lead.notes.length} original · ${state.answer?.notes.length??0} answer · ${drums().hits.length} drum hits${state.extra?' · '+state.extra.notes.length+' extra ('+state.extra.cartridge.name+')':''}`;
  $('track-extra').hidden=!state.extra;
  $('remove-extra').hidden=locked||!state.extra;
  $('drum-fill').hidden=locked||!canFillDrums(state.drums,musicBars());
  $('reply-actions').hidden=!reply;
  $('ring-trace').hidden=!lastRingReceipt;
  $('answer').setAttribute('aria-expanded',String(Boolean(reply)));
  $('score-name').textContent=drumView?'HAUNTED DRUMS':state.name;
  $('tempo').value=state.lead.tempoBpm;
  showTuning();
  $('undo').disabled=!prior.length;$('redo').disabled=!next.length;
  $('bar').disabled=(drumView?drums():state.tab).bars>=MAX_BARS;
  const focused=grid.contains(document.activeElement);
  if(drumView){paintDrums(focused);return;}
  const tab=state.tab,ghostReply=state.track==='answer'?reply:null;
  const actualSteps=tab.bars*STEPS_PER_BAR,steps=(ghostReply?.bars??tab.bars)*STEPS_PER_BAR;
  grid.setAttribute('aria-label',state.track==='lead'?'Original tablature':'Answer tablature');
  grid.style.setProperty('--steps',steps);
  grid.setAttribute('aria-colcount',steps+1);
  grid.setAttribute('aria-rowcount',tab.tuning.length+1);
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
      'beat'+(i%8===0?' line':'')+(ghostReply&&i>=ghostReply.start&&i<ghostReply.start+16?' reply-beat':''),ruler,'columnheader');
  }
  const notes=new Map(tab.notes.map(n=>[cellKey(n),n]));
  const ghosts=new Map((ghostReply?.notes??[]).map(n=>[cellKey(n),n]));
  cells=tab.tuning.map((open,string)=>{
    const stringRow=row();
    span(pitchName(open),'label',stringRow,'rowheader');
    return Array.from({length:steps},(_,step)=>{
      const element=document.createElement('button');
      const key=cellKey({step,string}),n=notes.get(key),ghost=ghosts.get(key);
      element.type='button'; element.tabIndex=-1;
      element.className='cell'+(step%8===0?' line':'');
      element.dataset.string=string;element.dataset.step=step;
      if (n) element.dataset.note='';
      if(ghost) element.dataset.ghost='';
      if(step>=actualSteps) element.disabled=true;
      if (playing===step) element.dataset.playhead='';
      element.setAttribute('role','gridcell');element.setAttribute('aria-selected','false');
      element.setAttribute('aria-label',`String ${string+1}, ${pitchName(open)}, bar ${Math.floor(step/8)+1}, step ${step%8+1}, ${n?'fret '+n.fret:ghost?'proposed fret '+ghost.fret:'empty'}`);
      element.textContent=n?String(n.fret):ghost?String(ghost.fret):'–';
      stringRow.append(element);
      return element;
    });
  });
  grid.replaceChildren(frag);
  here={...here,step:Math.min(here.step,actualSteps-1)};
  anchor={...anchor,step:Math.min(anchor.step,actualSteps-1)};
  selected=selected.filter(c=>c.step<actualSteps);
  if(!selected.length) selected=[here];
  showSelection(focused,false);
}

function paintDrums(focus) {
  const part=drums(), steps=part.bars*DRUM_STEPS, frag=document.createDocumentFragment();
  drumCursor.step=Math.min(drumCursor.step,steps-1);
  grid.style.setProperty('--steps',steps);
  grid.setAttribute('aria-label','Haunted drum sequencer');
  grid.setAttribute('aria-colcount',steps+1);
  grid.setAttribute('aria-rowcount',KIT.length+1);
  function row(){
    const el=document.createElement('div');
    el.className='row';el.setAttribute('role','row');frag.append(el);
    return el;
  }
  const ruler=row();
  for(let i=-1;i<steps;i++){
    const el=document.createElement('span');
    el.className=i===-1?'label':i%16===0?'beat line':'beat';
    el.setAttribute('role','columnheader');
    el.textContent=i===-1?'TIME':i%16===0?`${i/16+1}.1`:i%4===0?String((i%16)/4+1):'·';
    ruler.append(el);
  }
  const hits=new Map(part.hits.map(h=>[`${h.voice}:${h.step}`,h]));
  cells=KIT.map((voice,r)=>{
    const line=row(), label=document.createElement('span'), pad=document.createElement('button');
    label.setAttribute('role','rowheader');
    label.className='label';
    pad.type='button';pad.className='drum-pad';pad.dataset.drumPad=voice.id;pad.textContent=voice.label;
    pad.setAttribute('aria-label',`Hear ${voice.label}`);
    label.append(pad);line.append(label);
    return Array.from({length:steps},(_,step)=>{
      const cell=document.createElement('button'),hit=hits.get(`${voice.id}:${step}`);
      cell.type='button';
      cell.className='cell drum-cell'+(step%16===0?' line':'');
      cell.dataset.drumRow=r;cell.dataset.drumStep=step;
      if(hit)cell.dataset.level=hit.level;
      cell.toggleAttribute('data-playhead',playing===step);
      cell.setAttribute('role','gridcell');
      cell.setAttribute('aria-label',`${voice.label}, bar ${Math.floor(step/16)+1}, step ${step%16+1}, ${hit?.level??'empty'}`);
      cell.textContent=hit?({accent:'●',hit:'•',ghost:'◌'}[hit.level]):'–';
      line.append(cell);
      return cell;
    });
  });
  grid.replaceChildren(frag);
  $('drum-seed').disabled=Boolean(part.hits.length);
  $('drum-clear').disabled=!part.hits.length;
  showDrumCursor(focus,false);
}

function showDrumCursor(focus=false,scroll=focus) {
  for(const [r,row] of cells.entries()) for(const [step,cell] of row.entries()){
    const active=drumCursor.row===r&&drumCursor.step===step;
    cell.tabIndex=active?0:-1;
    cell.setAttribute('aria-selected',String(active));
    cell.toggleAttribute('data-caret',active);
  }
  const cell=cells[drumCursor.row][drumCursor.step];
  if(focus)cell.focus({preventScroll:true});
  if(scroll)cell.scrollIntoView({block:'nearest',inline:'nearest'});
  $('location').textContent=`${KIT[drumCursor.row].label} · BAR ${Math.floor(drumCursor.step/16)+1} · ${drumCursor.step%16+1}/16`;
}

function drumTrigger(row,step,level) {
  drumCursor={row,step};
  const voice=KIT[row],part=drums();
  const prior=part.hits.find(h=>h.voice===voice.id&&h.step===step);
  const next=prior?.level===level?null:level;
  if(!prior&&!next)return;
  commitSession({drums:editDrums(part,{voice:voice.id,step,level:next})});
  showDrumCursor(true,false);
  if(next)sound.auditionDrum(voice.id,next).catch(report);
  message(next?`${voice.label} · ${next}`:`${voice.label} hit removed.`);
}

function pointFor(target) {
  const el=target?.closest('button[data-step]');
  return el&&!el.disabled&&grid.contains(el)?{string:Number(el.dataset.string),step:Number(el.dataset.step)}:null;
}

grid.addEventListener('pointerdown',e=>{
  if(locked||state.track==='drums')return;
  ignoreClick=false;
  drag=null;
  if(e.pointerType!=='mouse'||e.button!==0||e.shiftKey||e.ctrlKey||e.metaKey) return;
  const start=pointFor(e.target);
  if(start) drag={id:e.pointerId,start,started:false};
});
grid.addEventListener('pointermove',e=>{
  if(!drag||drag.id!==e.pointerId||!(e.buttons&1)) return;
  const end=pointFor(document.elementFromPoint(e.clientX,e.clientY));
  if(!end) return;
  if(!drag.started && cellKey(end)!==cellKey(drag.start)) {
    finish();
    anchor=drag.start;
    drag.started=true;
    grid.setPointerCapture(e.pointerId);
  }
  if(drag.started) {
    ignoreClick=true;
    select(end,{extend:true,dragging:true});
  }
});
function endDrag(e) {
  if(drag?.id!==e.pointerId) return;
  if(drag.started) showSelection(true,false);
  drag=null;
}
document.addEventListener('pointerup',endDrag);
document.addEventListener('pointercancel',endDrag);
grid.addEventListener('click',e=>{
  if(locked)return;
  if(state.track==='drums'){
    const pad=e.target.closest('[data-drum-pad]');
    if(pad){sound.auditionDrum(pad.dataset.drumPad,$('drum-level').value).catch(report);return;}
    const cell=e.target.closest('[data-drum-step]');
    if(cell)drumTrigger(Number(cell.dataset.drumRow),Number(cell.dataset.drumStep),
      e.shiftKey?'ghost':$('drum-level').value);
    return;
  }
  if(ignoreClick && e.detail!==0) {ignoreClick=false;return;}
  const point=pointFor(e.target);
  if(point) select(point,{extend:e.shiftKey||$('extend').checked,toggle:e.ctrlKey||e.metaKey});
});
grid.addEventListener('keydown',e=>{
  if(locked)return;
  if(state.track==='drums'){
    const cell=e.target.closest('[data-drum-step]');
    if(!cell||e.ctrlKey||e.metaKey||e.altKey)return;
    const row=Number(cell.dataset.drumRow),step=Number(cell.dataset.drumStep);
    const directions={ArrowLeft:[row,step-1],ArrowRight:[row,step+1],
      ArrowUp:[row-1,step],ArrowDown:[row+1,step]};
    if(Object.hasOwn(directions,e.key)){
      const [r,s]=directions[e.key];e.preventDefault();
      drumCursor={row:Math.max(0,Math.min(KIT.length-1,r)),
        step:Math.max(0,Math.min(drums().bars*DRUM_STEPS-1,s))};
      showDrumCursor(true);
    } else if(['Delete','Backspace','1','2','3'].includes(e.key)){
      e.preventDefault();
      if(!e.repeat)drumTrigger(row,step,({'1':'ghost','2':'hit','3':'accent'}[e.key]??null));
    }
    return;
  }
  const {key}=e, step=here.step,string=here.string,max=state.tab.bars*8-1;
  if(e.altKey) return;
  if(e.ctrlKey||e.metaKey) {
    const action=key.toLowerCase();
    if(!['a','c','v'].includes(action)) return;
    e.preventDefault();
    try {
      if(action==='c') copySelection();
      if(action==='v') pasteSelection();
      if(action==='a') {
        finish();anchor={string:0,step:0};
        selected=boxCells(anchor,{string:state.tab.tuning.length-1,step:max});
        showSelection(true,false);
      }
    } catch(err) {report(err);}
    return;
  }
  if (/^[0-9]$/.test(key)) { e.preventDefault(); if(!e.repeat) digit(key); return; }
  const moves={ArrowLeft:[string,step-1],ArrowRight:[string,step+1],
    ArrowUp:[string-1,step],ArrowDown:[string+1,step],' ':[string,step+1],
    Home:[string,Math.floor(step/8)*8],End:[string,Math.floor(step/8)*8+7]};
  if (Object.hasOwn(moves,key)) {
    e.preventDefault();
    const [s,p]=moves[key];
    select({string:Math.max(0,Math.min(state.tab.tuning.length-1,s)),step:Math.max(0,Math.min(max,p))},{extend:e.shiftKey});
  } else if (key==='Backspace'||key==='Delete') {
    e.preventDefault();clearSelection();
  } else if (key==='Enter') {
    e.preventDefault();finish();
    const n=noteHere();if(n) sound.audition(pitchAt(state.tab,n.string,n.fret),state.track==='answer').catch(report);
  } else if (key==='Escape') {
    if(pending) { clearTimeout(pending.id);pending=null;message('Fret entry canceled.'); }
    else { $('extend').checked=false;select(here);message('Selection collapsed.'); }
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
on('delete',clearSelection);
on('copy',copySelection);
on('paste',pasteSelection);
on('extend',()=>{ anchor=here; },'change');
on('undo',()=>history());
on('redo',()=>history(true));
on('track-lead',()=>switchTrack('lead'));
on('track-answer',()=>switchTrack('answer'));
on('track-drums',()=>switchTrack('drums'));
on('drum-seed',()=>{
  if(commitSession({drums:seedDrums(drums(),musicBars())}))
    message(`Séance beat loaded across ${drums().bars} bars. Press Play; Undo removes the beat.`);
});
on('drum-fill',()=>{
  finish();
  if(canFillDrums(state.drums,musicBars())&&commitSession({drums:fillDrums(state.drums,musicBars())}))
    message(`Drums now cover all ${drums().bars} bars. Undo restores the shorter beat.`);
});
on('drum-clear',()=>{
  if(commitSession({drums:{...drums(),hits:[]}}))
    message('Drum hits cleared. Undo brings them back.');
});
on('blank',()=>{finish();resetSelection();commitSession({lead:{...blankTab(instrument()),
  tuning:[...state.lead.tuning]},answer:null,drums:null,extra:null,track:'lead',name:'Untitled tab'});message('Blank tab ready.');});
on('demo',()=>{finish();resetSelection();commitSession({lead:demoTab(instrument()),answer:null,drums:null,extra:null,
  track:'lead',name:instrument()==='ukulele'?'Uke demo':'Demo riff'});message('Demo riff loaded.');});
on('bar',()=>{
  finish();
  if(state.track==='drums')commitSession({drums:normalizeDrums({...drums(),bars:drums().bars+1})});
  else commit(normalizeTab({...state.tab,bars:state.tab.bars+1}));
});
on('tempo',()=>{
  const value=$('tempo').valueAsNumber;finish();
  try{commitSession({lead:normalizeTab({...state.lead,tempoBpm:value}),
    answer:state.answer?normalizeTab({...state.answer,tempoBpm:value}):null,extra:state.extra?normalizeInstrument({...state.extra,tempoBpm:value}):null});}
  catch(e){$('tempo').value=state.tab.tempoBpm;throw e;}
},'change');
on('length',()=>{
  const value=Number($('length').value);
  finish();
  const n=noteHere();
  if(n) commit(editTab(state.tab,{...n,length:value}));
  $('length').value=String(value);
},'change');
on('instrument',()=>{
  const kind=$('instrument').value;
  switchInstrument(kind);
  message(kind==='ukulele'?'Ukulele draft ready.':'Guitar draft ready.');
},'change');
on('tuning',()=>{
  const tuning=tunings()[$('tuning').value];
  finish();
  if(!tuning) return;
  const keep=$('keep-pitches').checked;
  try {
    const change=tab=>keep?retab(tab,tuning):normalizeTab({...tab,tuning});
    if(commitSession({lead:change(state.lead),answer:state.answer?change(state.answer):null})) {
      message(keep?'Tuning switched. Same pitches and rhythm.':'Retuned. Fret numbers stayed the same; pitches may have changed.');
    }
  } catch(e) {
    showTuning();
    throw e;
  }
},'change');
async function replayReply() {
  roomAudition=false;
  if(!reply) return;
  const proposal=reply;
  const performance=proposal.kind==='ring'?hearRing(state.lead,proposal,answerTab()):hearAnswer(state.lead,proposal);
  playOffset=proposal.start;
  await sound.play({...performance,events:performance.events.map(e=>({...e,channel:answerChannel(e.channel)}))},()=>false);
  if(reply===proposal) message(proposal.kind==='ring'?
    `RING moved the phrase ${proposal.receipt.trace.finalState.selectedOffset>0?'+':''}${proposal.receipt.trace.finalState.selectedOffset} semitones, same rhythm. Not kept yet.`:
    `Hearing the reply in bars ${proposal.start/8+1}–${proposal.start/8+2}. Not in your tab yet.`);
}
on('answer',async ()=>{
  finish();
  const proposal=draftAnswer(state.lead,selected,answerTab());
  clearReply();
  reply=proposal;
  switchTrack('answer');
  paint();
  const first=proposal.notes[0];
  cells[first.string][first.step].scrollIntoView({block:'nearest',inline:'nearest'});
  await replayReply();
});
on('ring',async ()=>{
  if(locked||state.track!=='lead')return;
  finish();
  const source=state.lead,target=answerTab(),chosen=[...selected],variation=$('ring-variation').valueAsNumber;
  clearReply();
  paint();
  const ticket=ringRevision;
  try {
    const proposal=await draftRing(source,chosen,target,variation);
    if(ticket!==ringRevision||state.track!=='lead'||state.lead!==source||
       JSON.stringify(answerTab())!==JSON.stringify(target))return;
    reply=proposal;
    lastRingReceipt=proposal.receipt;
    switchTrack('answer');
    paint();
    const first=proposal.notes[0];
    cells[first.string][first.step].scrollIntoView({block:'nearest',inline:'nearest'});
    await replayReply();
  } catch(e) { if(ticket===ringRevision)report(e); }
});
on('ring-trace',()=>{
  if(lastRingReceipt)download('phonograph.ring-proposal.json',JSON.stringify(lastRingReceipt,null,2)+'\n','application/json');
});
on('hear-reply',replayReply);
on('keep-reply',()=>{
  if(!reply)return;
  const isRing=reply.kind==='ring';
  const nextTab=isRing?keepRing(state.lead,reply,answerTab()):keepAnswer(state.lead,reply,answerTab());
  const first=reply.notes[0];
  const oldHits=drums().hits.length;
  commitSession({answer:nextTab,track:'answer'});
  select({string:first.string,step:first.step});
  message(drums().hits.length>oldHits?'Reply kept; Séance beat now covers the whole song. Undo restores both.':
    isRing?'RING variation kept on track 2. One Undo takes it back out.':'Reply kept on track 2. One Undo takes it back out.');
});
on('discard-reply',()=>{
  clearReply();
  switchTrack('lead');
  paint();
  $('answer').focus({preventScroll:true});
  message('Reply discarded. Your tab is unchanged.');
});
on('play',async ()=>{
  roomAudition=false;
  finish();
  const scope=$('solo').checked?state.track:'both';
  const performance=resolveSession(state,scope);
  if(!performance.events.length){message('Add a note or drum hit before playing.');return;}
  playOffset=0;
  await sound.play(performance,()=>$('loop').checked);
  message(scope==='both'?(state.drums||state.extra?'Playing all tracks.':state.answer?'Playing both tracks.':'Playing Original.'):
    `Playing ${({lead:'Original',answer:'Answer',drums:'Haunted Drums'})[scope]} only.`);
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
  download('phonograph.tab.json',sessionJson(state),'application/json');
  message('Tab file saved.');
});
on('midi',()=>{
  finish();
  download('phonograph.mid',sessionMidi(state),'audio/midi');
  message('MIDI exported.');
});
on('receipt',async ()=>{
  finish();
  const receipt=await sessionReceipt(state);
  download('phonograph.receipt.json',JSON.stringify(receipt,null,2)+'\n','application/json');
  message('Receipt saved for this version of the tab.');
});
on('file',async e=>{
  const file=e.target.files[0];e.target.value='';
  if (!file) return;
  if(file.size>256*1024) throw new Error('Tab file exceeds the 256 KiB limit.');
  const session=normalizeSession(JSON.parse(await file.text()));
  incoming=null;
  baseSong=null;
  $('riff-incoming').hidden=true;
  $('make-turn-link').textContent='Make turn link';
  finish();
  switchInstrument(session.lead.instrument??'guitar');
  resetSelection();
  commitSession({...session,drums:session.drums??null,extra:session.extra??null,track:'lead',name:file.name.replace(/(?:\.tab)?\.json$/i,'')||'Opened tab'});
  $('riff-name').value=state.name;
  message('Tab opened.');
},'change');

const riffMessage=s=>{$('riff-feedback').textContent=s;};
function clearRiffOutput() {
  $('riff-result').hidden=true;
  $('riff-out').value='';
  $('riff-copy').textContent='Copy link';
}
function presentRiff() {
  if(!location.hash.startsWith('#riff=')) return;
  try {
    incoming=readRiff(location.hash);
    const session=incoming.session;
    Object.assign(state,{...session,drums:session.drums??null,extra:session.extra??null,track:'lead',name:incoming.name});
    baseSong=sessionJson(session);
    locked=true;
    $('riff-incoming').hidden=false;
    $('riff-lane').textContent=incoming.mode==='listen'?'LISTENING COPY':incoming.parent?'A RIFF CAME BACK':'YOUR TURN IS WAITING';
    $('riff-title').textContent=incoming.name;
    $('riff-lineage').textContent=incoming.mode==='listen'
      ?'Press Play to hear this fixed version.'
      :incoming.parent?`A new version from ${incoming.parent.slice(0,12)}. Hear it first, or make another turn.`
        :'Press Play to hear it. Start your own turn when you’re ready.';
    $('riff-turn').hidden=incoming.mode!=='turn';
  } catch {
    $('riff-incoming').hidden=false;
    $('riff-lane').textContent='LINK COULD NOT OPEN';
    $('riff-title').textContent='That riff link is incomplete or unreadable.';
    $('riff-lineage').textContent='Ask for the full link, or a .tab.json file. The demo below is not the shared riff.';
  }
}
on('riff-turn',()=>{
  if(!locked||incoming?.mode!=='turn')return;
  locked=false;
  $('riff-turn').hidden=true;
  $('riff-lane').textContent='YOUR TURN';
  $('riff-lineage').textContent='Edit this copy, then make a return link. The version you opened stays unchanged.';
  $('make-turn-link').textContent='Make return link';
  paint();
  $('track-drums').focus();
});
async function makeRiffLink(mode) {
  clearRiffOutput();
  if(locked)return;
  if(!shareBase){riffMessage('No web address is configured in this copy. Share a saved tab file instead.');return;}
  finish();
  const session=snapshot();
  const name=$('riff-name').value;
  if(!resolveSession(session).events.length){riffMessage('Add a note before making a link.');return;}
  if(mode==='turn'&&baseSong===sessionJson(session)){
    riffMessage('Make a musical change before you pass it back.');return;
  }
  const parent=incoming?.mode==='turn'?await songId(incoming.session):null;
  if(sessionJson(session)!==sessionJson(state)||name!==$('riff-name').value)return;
  let fragment;
  try{fragment=riffFragment(session,{mode,name,parent});}
  catch(e){riffMessage(e.message);return;}
  const link=new URL(shareBase);
  link.hash=fragment;
  $('riff-out').value=link.href;
  $('riff-out-label').textContent=mode==='listen'?'Listening link':parent?'Return link':'Turn link';
  $('riff-result').hidden=false;
  riffMessage('Link ready. Copy it and send it yourself.');
}
on('make-turn-link',()=>makeRiffLink('turn'));
on('make-listen-link',()=>makeRiffLink('listen'));
function selectRiffOutput() {
  const output=$('riff-out');
  output.focus();
  output.select();
  output.setSelectionRange(0,output.value.length);
  return output.value;
}
on('riff-select',()=>{
  selectRiffOutput();
  riffMessage('Full link selected. Use your device’s Copy command.');
});
on('riff-copy',async ()=>{
  const value=selectRiffOutput();
  if(!value)return;
  const copied=await copyRiffText(value,{
    copySelection:()=>document.execCommand('copy'),
    writeText:navigator.clipboard?v=>navigator.clipboard.writeText(v):null
  });
  if($('riff-out').value!==value)return;
  $('riff-copy').textContent=copied?'Copied ✓':'Copy link';
  if(!copied)selectRiffOutput();
  riffMessage(copied?'Copied. Paste the link where you want to send it.':
    'Automatic copy was blocked. Full link selected; use Ctrl+C, ⌘C or your device’s Copy command.');
});
on('riff-name',clearRiffOutput,'input');
on('riff-open',e=>{
  e.preventDefault();
  let fragment;
  try{fragment=extractRiffFragment($('riff-in').value);}
  catch{riffMessage('That riff link could not open. Check that you copied the whole link.');return;}
  const local=new URL(location.href);
  local.hash=fragment;
  window.open(local.href,'_blank','noopener');
  riffMessage('Opened a separate copy. This tab stayed unchanged.');
},'submit');

let room=null,roomPreview=null,roomBusy=false;
const roomMessage=text=>{$('room-feedback').textContent=text;};
const roomAction=fn=>async e=>{
  if(e?.type==='submit')e.preventDefault();
  if(roomBusy||locked)return;
  roomBusy=true;
  try{await fn(e);}catch(error){roomMessage(error.message??String(error));}
  finally{roomBusy=false;}
};
function countRoomScore(file) {
  const s=normalizeSession(file);
  return `${s.lead.notes.length} original · ${s.answer?.notes.length??0} answer · ${s.drums?.hits.length??0} drum hits`;
}
async function hearRoom(file,label){
  finish();sound.stop();roomAudition=true;
  const performance=resolveSession(normalizeSession(file));
  if(!performance.events.length){roomMessage(label+' is silent.');return;}
  await sound.play(performance,()=>false);
  roomMessage('Hearing '+label+'. The editor is unchanged.');
}
function editRoomCopy(file,label){
  finish();
  const s=normalizeSession(file);
  resetSelection();commitSession({...s,drums:s.drums??null,extra:s.extra??null,track:'lead',name:label});
  incoming=null;baseSong=null;$('riff-incoming').hidden=true;
  $('make-turn-link').textContent='Make turn link';$('riff-name').value=label;
  roomMessage('Editing a copy. Room history is unchanged; Undo restores the earlier editor.');
}
function paintRoom(){
  $('room-start').disabled=$('room-open').disabled=Boolean(room);
  $('room-active').hidden=!room;
  roomPreview=null;
  $('room-keep').disabled=true;
  if(!room)return;
  $('room-title').textContent=room.name;
  $('room-base').textContent='Starting riff · '+room.base.id.slice(0,12)+' · '+countRoomScore(room.base.score);
  try{$('room-invite').value=roomInvitation(room);$('room-copy').disabled=false;}
  catch(error){$('room-invite').value='Starting riff too large for a link';$('room-copy').disabled=true;roomMessage(error.message);}
  $('room-return').hidden=room.takes.length>=2;
  $('room-takes').replaceChildren(...room.takes.map((take,i)=>{
    const row=document.createElement('div');row.className='room-take';
    const name=document.createElement('strong');name.textContent=`Take ${i?'B':'A'} · ${take.name}`;
    const count=document.createElement('span');count.textContent=countRoomScore(take.score);
    const hear=document.createElement('button');hear.type='button';hear.textContent=`Hear take ${i?'B':'A'}`;
    hear.addEventListener('click',roomAction(()=>hearRoom(take.score,hear.textContent.slice(5))));
    const edit=document.createElement('button');edit.type='button';edit.textContent=`Edit copy of take ${i?'B':'A'}`;
    edit.addEventListener('click',roomAction(()=>editRoomCopy(take.score,take.name)));
    row.append(name,count,hear,edit);return row;
  }));
  $('room-compare').hidden=room.takes.length!==2||Boolean(room.reunion);
  $('room-hear-kept').hidden=$('room-edit-kept').hidden=$('room-stage').hidden=!room.reunion;
  $('room-choices').replaceChildren();
  if(room.takes.length!==2||room.reunion)return;
  try{
    $('room-preview').disabled=false;
    for(const row of compareRoom(room)){
      const line=document.createElement('div');line.className='room-choice';
      const label=document.createElement('strong');label.textContent=row.label;
      line.append(label);
      if(row.choice===null){
        const select=document.createElement('select');select.dataset.roomTrack=row.key;
        select.setAttribute('aria-label','Choose '+row.label+' take');
        select.append(new Option('Both changed · choose',''),new Option('Take A','a'),new Option('Take B','b'),new Option('Starting riff','base'));
        select.addEventListener('change',()=>{roomPreview=null;$('room-keep').disabled=true;});
        line.append(select);
      }else{
        const detail=document.createElement('span');
        detail.textContent=row.choice==='base'?'Unchanged':row.aChanged&&row.bChanged?'Same change in both':row.choice==='a'?'Take A':'Take B';
        line.append(detail);
      }
      $('room-choices').append(line);
    }
  }catch(error){$('room-choices').textContent=error.message;$('room-preview').disabled=true;}
}
on('room-start',roomAction(async ()=>{
  finish();
  room=await createRoom(snapshot(),state.name);
  paintRoom();roomMessage('Room started. Send the same starting turn to both writers.');
}));
on('room-copy',roomAction(async ()=>{
  const output=$('room-invite');output.focus();output.select();output.setSelectionRange(0,output.value.length);
  const copied=await copyRiffText(output.value,{copySelection:()=>document.execCommand('copy'),
    writeText:navigator.clipboard?v=>navigator.clipboard.writeText(v):null});
  roomMessage(copied?'Starting turn copied. Send this fragment with the editor.':'Starting turn selected. Copy it with your device.');
}));
on('room-return',roomAction(async ()=>{
  room=await addRoomTake(room,$('room-return-link').value);
  $('room-return-link').value='';
  paintRoom();roomMessage(room.takes.length===2?'Both takes are safe here. Hear the reunion or choose a conflicting track first.':'Take A added. Bring back a separate take from the same starting riff.');
}),'submit');
on('room-hear-base',roomAction(()=>hearRoom(room.base.score,'starting riff')));
on('room-hear-kept',roomAction(()=>hearRoom(room.reunion.score,'kept reunion')));
on('room-edit-base',roomAction(()=>editRoomCopy(room.base.score,room.name+' · Starting riff')));
on('room-edit-kept',roomAction(()=>editRoomCopy(room.reunion.score,room.name+' · Reunion')));
on('room-preview',roomAction(async ()=>{
  const choices=Object.fromEntries([...$('room-choices').querySelectorAll('select')].map(s=>[s.dataset.roomTrack,s.value||null]));
  const preview=proposeReunion(room,choices);
  roomPreview=preview;
  await hearRoom(preview.score,'reunion');
  $('room-keep').disabled=roomPreview!==preview;
}));
on('room-keep',roomAction(async ()=>{
  if(!roomPreview)return;
  finish();
  const current=sessionJson(state),selectedPreview=roomPreview;
  const adopted=await keepReunion(room,selectedPreview);
  if(roomPreview!==selectedPreview||sessionJson(state)!==current)throw Error('Editor or choices changed; preview again before keeping.');
  editRoomCopy(adopted.reunion.score,room.name+' · Reunion');
  room=adopted;paintRoom();roomMessage('Reunion kept. Starting riff and both takes are still in the room. Save the room to preserve them; Undo restores the earlier editor.');
}));
on('room-save',roomAction(()=>{
  download('phonograph.rehearsal.json',roomJson(room),'application/json');
  roomMessage('Room saved with all takes and witness history.');
}));
on('room-open',roomAction(async e=>{
  const file=e.target.files[0];e.target.value='';
  if(!file)return;
  if(file.size>1024*1024)throw Error('Room file exceeds 1 MiB.');
  room=await openRoom(JSON.parse(await file.text()));
  paintRoom();roomMessage('Room restored and verified. The editor is unchanged.');
}),'change');


let stage=null,stageBusy=false;
const stageMessage=text=>{$('stage-feedback').textContent=text;};
const stageRoles=()=>[...$('stage-players').querySelectorAll('input:checked')].map(el=>el.value);
const stageAction=fn=>async()=>{
  if(stageBusy||locked)return;
  stageBusy=true;
  for(const id of ['stage-current','room-stage','stage-hear','stage-export'])$(id).disabled=true;
  try{await fn();}catch(error){stageMessage(error.message??String(error));}
  finally{
    stageBusy=false;
    for(const id of ['stage-current','room-stage','stage-hear','stage-export'])$(id).disabled=false;
  }
};
function showStagePlan(){
  const live=stageRoles();
  const session=normalizeSession(stage.score),parts=stageParts(session).filter(p=>resolveSession(session,p.key).events.length);
  const backing=parts.filter(p=>!live.includes(p.key)).map(p=>p.label);
  $('stage-plan').textContent='Backing: '+(backing.join(' + ')||'none (all live)')+' · Private click only in the click WAV.';
}
async function selectStage(session,name,sourceRoom=null){
  finish();const candidate=await stageSource(session,name,sourceRoom);
  if(!resolveSession(normalizeSession(candidate.score)).events.length)throw Error('Add some music before taking it to the stage.');
  stage=candidate;
  $('stage').open=true;$('stage-active').hidden=false;
  $('stage-source').textContent='Frozen for this export: '+stage.name+' · '+stage.receipt.tabSha256.slice(0,12);
  $('stage-players').replaceChildren(...stageParts(normalizeSession(stage.score)).filter(p=>resolveSession(normalizeSession(stage.score),p.key).events.length).map(p=>{
    const label=document.createElement('label'),input=document.createElement('input');
    input.type='checkbox';input.value=p.key;
    input.addEventListener('change',()=>{showStagePlan();stageMessage('Selection changed. Export prepares a fresh package.');});
    label.append(input,document.createTextNode(p.role+' is here'));return label;
  }));
  showStagePlan();stageMessage('Choose the live musicians, then download the backing package.');
  $('stage').scrollIntoView({block:'start'});
}
on('stage-current',stageAction(()=>{finish();return selectStage(snapshot(),state.name);}));
on('room-stage',stageAction(()=>selectStage(normalizeSession(room.reunion.score),room.name+' · Reunion',room)));
on('stage-hear',stageAction(async()=>{
  if(!stage)return;
  const plan=await planStage(stage,stageRoles());
  if(!plan.backing.events.length){stageMessage('All parts are live. The backing mix is silent.');return;}
  sound.stop();roomAudition=true;
  await sound.play(plan.backing,()=>false);
  stageMessage('Hearing selected backing notes with the editor synth. No click in this preview.');
}));
on('stage-export',stageAction(async()=>{
  if(!stage)return;
  const selected=stageRoles();
  stageMessage('Rendering aligned WAVs and making a stage ZIP…');
  await new Promise(resolve=>setTimeout(resolve,20));
  const product=await makeStagePackage(stage,selected);
  download('phonograph-stage.zip',product.zip,'application/zip');
  stageMessage('Stage ZIP ready. Extract it; BACKING.wav goes to the audience and CLICK-PRIVATE.wav to headphones.');
}));

const initialRiffHash=location.hash;
window.addEventListener('hashchange',()=>{
  const changed=location.hash;
  $('riff-new-address').hidden=true;
  if(changed===initialRiffHash||!changed.startsWith('#riff='))return;
  const local=new URL(location.href);
  $('riff-separate').href=local.href;
  $('riff-new-address').hidden=false;
});
const sidePlay=async p=>{sound.stop();roomAudition=true;await sound.play(p,()=>false);};
function attachExtra(s){
  finish();s=normalizeInstrument(s);
  if(s.tempoBpm!==state.lead.tempoBpm)throw Error('Extra instrument tempo must match editor tempo ('+state.lead.tempoBpm+' BPM). Set the Foundry or Music Door tempo first.');
  commitSession({extra:s});
  message('Extra instrument attached. Play now includes it; Undo restores previous song.');
}
const foundry=initFoundry({play:sidePlay,audition:p=>sound.audition(p),stop:()=>sound.stop(),download,attachExtra});
on('track-extra',()=>{if(state.extra){foundry.loadScore(state.extra);$('foundry').open=true;$('foundry').scrollIntoView({block:'start'});}});
on('remove-extra',()=>{if(commitSession({extra:null}))message('Extra instrument removed. Undo restores it.');});
const musicDoor=initMusicDoor({play:sidePlay,stop:()=>sound.stop(),download,
  getSong:()=>{finish();return snapshot();},
  adoptFoundry:s=>{foundry.loadScore(s);$('foundry').open=true;$('foundry').scrollIntoView({block:'start'});},
  attachExtra,
  adoptTab:s=>{
    finish();s=normalizeTab(s);
    if((state.answer&&(state.answer.instrument!==s.instrument||state.answer.tempoBpm!==s.tempoBpm||JSON.stringify(state.answer.tuning)!==JSON.stringify(s.tuning)))||
       (state.extra&&state.extra.tempoBpm!==s.tempoBpm))
       throw Error('The proposed Original conflicts with the existing Answer or extra track setup. Use the same tempo/tuning or start a new song.');
    resetSelection();commitSession({lead:s,track:'lead'});
    message('MIDI notation adopted as Original. Undo restores the previous part.');
  }
});
initBandmate({play:sidePlay,stop:()=>sound.stop(),download});
initTuner({getTuning:()=>state.track==='drums'?state.lead.tuning:state.tab.tuning,getString:()=>state.track==='drums'?0:here.string,stopPlayback:()=>sound.stop()});
initClipDoor({play:sidePlay,stop:()=>sound.stop(),download,sendMidi:musicDoor.load});
initSongGrove({play:sidePlay,stop:()=>sound.stop(),download,snapshot:()=>{finish();return snapshot();},
  edit:(s,name)=>{finish();resetSelection();commitSession({...s,drums:s.drums??null,extra:s.extra??null,track:'lead',name});
    incoming=null;baseSong=null;$('riff-incoming').hidden=true;$('make-turn-link').textContent='Make turn link';$('riff-name').value=name;}});

presentRiff();
$('riff-name').value=state.name;
paint();
