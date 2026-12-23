import {createSongGrove,growArrangement,openSongGrove,songGroveJson,importGroveReturn,groveInvitation,MAX_GROVE_BYTES} from '../src/tab-song-grove.mjs';
import {normalizeSession,resolveSession} from '../src/tab-session.mjs';
import {copyRiffText} from '../src/tab-pass.mjs';

export function initSongGrove({snapshot,play,edit,stop,download}){
  const $=id=>document.getElementById(id);let grove=null,busy=false;
  const msg=s=>{$('grove-status').textContent=s;};
  const selected=()=>grove?.nodes.find(n=>n.id===$('grove-node').value);
  const on=(id,fn,type='click')=>$(id).addEventListener(type,async e=>{
    if(e.type==='submit')e.preventDefault();if(busy)return;
    busy=true;try{await fn(e);}catch(err){msg(err.message??String(err));}finally{busy=false;}
  });
  function showSelected(){
    const n=selected();if(!n)return;
    const parent=grove.nodes.find(p=>p.id===n.parent),s=normalizeSession(n.score);
    $('grove-detail').textContent=(parent?'From '+parent.name:'Root arrangement')+' · '+s.lead.notes.length+' original · '+(s.answer?.notes.length??0)+' answer · '+(s.drums?.hits.length??0)+' hits'+(s.extra?' · '+s.extra.notes.length+' extra':'')+' · '+s.lead.tempoBpm+' BPM';
    $('grove-invite').value='';
    $('grove-name').value=n.name+' variation';
  }
  function paint(id){
    $('grove-start').disabled=$('grove-open').disabled=Boolean(grove);
    $('grove-active').hidden=!grove;
    if(!grove)return;
    const depth=new Map();
    $('grove-node').replaceChildren(...grove.nodes.map(n=>{
      const d=n.parent===null?0:(depth.get(n.parent)??0)+1;depth.set(n.id,d);
      return new Option('↳ '.repeat(Math.min(d,6))+n.name,n.id);
    }));
    $('grove-node').value=id??grove.nodes.at(-1).id;
    $('grove-count').textContent=grove.nodes.length+' arrangements. No branches overwritten.';
    showSelected();
  }
  on('grove-start',async()=>{const s=snapshot();grove=await createSongGrove(s,s.name);paint();msg('Root frozen. Edit a copy or grow a child from the current editor.');});
  on('grove-node',showSelected,'change');
  on('grove-hear',async()=>{const n=selected();if(n){const p=resolveSession(normalizeSession(n.score));if(!p.events.length)throw Error('This arrangement is silent.');await play(p);msg('Hearing '+n.name+'. Current editor unchanged.');}});
  on('grove-stop',()=>stop());
  on('grove-edit',()=>{const n=selected();if(n){edit(normalizeSession(n.score),n.name);msg('Editing a copy from '+n.name+'. Grow a named child to preserve your changes.');}});
  on('grove-grow',async()=>{const parent=selected(),s=snapshot();grove=await growArrangement(grove,parent.id,s,$('grove-name').value);paint();msg('New descendant saved. Its siblings and parent are untouched.');});
  on('grove-share',async()=>{
    const n=selected(),fragment=groveInvitation(grove,n.id),el=$('grove-invite');el.value=fragment;el.focus();el.select();
    const copied=await copyRiffText(fragment,{copySelection:()=>document.execCommand('copy'),writeText:navigator.clipboard?v=>navigator.clipboard.writeText(v):null});
    msg(copied?'Starting turn copied. Share with the same editor.':'Starting turn selected. Copy it with your device.');
  });
  on('grove-import',async()=>{const parent=selected();grove=await importGroveReturn(grove,parent.id,$('grove-return').value);$('grove-return').value='';paint();msg('Returned arrangement added as a new branch from the selected parent.');},'submit');
  on('grove-save',()=>download('song-grove.json',songGroveJson(grove),'application/json'));
  on('grove-open',async e=>{
    const file=e.target.files[0];e.target.value='';if(!file)return;
    if(file.size>MAX_GROVE_BYTES)throw Error('Song Grove file exceeds 8 MiB.');
    grove=await openSongGrove(JSON.parse(await file.text()));paint(grove.nodes[0].id);msg('Song family restored. Every branch verified.');
  },'change');
  paint();
}
