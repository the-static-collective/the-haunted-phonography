// Local arrangement lineage: a score hash is musical identity; an arrangement
// ID is a named edge in a particular family. Neither attests authorship.
import {normalizeSession,sessionFile} from './tab-session.mjs';
import {songId,readRiff,extractRiffFragment,riffFragment} from './tab-pass.mjs';
import {hashTabBytes} from './tab.mjs';

export const SONG_GROVE_SCHEMA='haunted-phonograph/song-grove/v1';
export const MAX_GROVE_NODES=64;
export const MAX_GROVE_BYTES=8*1024*1024;
const encoder=new TextEncoder();
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const fail=message=>{throw new Error(message);};
const nameOf=value=>typeof value==='string'
  ?value.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,96)||'Untitled arrangement'
  :'Untitled arrangement';
const validId=id=>typeof id==='string'&&/^[a-f0-9]{64}$/.test(id);
const exact=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)
  &&same(Object.keys(value).sort(),[...keys].sort());
function freeze(value){
  if(value&&typeof value==='object'&&!Object.isFrozen(value)){
    for(const child of Object.values(value))freeze(child);
    Object.freeze(value);
  }
  return value;
}
const canonical=session=>sessionFile(normalizeSession(sessionFile(session)));
async function nodeFromScore(parent,name,score){
  if(parent!==null&&!validId(parent))fail('Invalid arrangement parent.');
  const scoreId=await songId(normalizeSession(score));
  const label=nameOf(name);
  // Content hash is intentionally not the node ID: the same score can
  // appear in separate lineages, without claiming those edges are equivalent.
  const id=await hashTabBytes(encoder.encode(JSON.stringify([SONG_GROVE_SCHEMA,parent,label,scoreId])));
  return {id,parent,name:label,scoreId,score};
}
function checkedShape(grove){
  if(!exact(grove,['schema','nodes'])||grove.schema!==SONG_GROVE_SCHEMA||
    !Array.isArray(grove.nodes)||grove.nodes.length<1||grove.nodes.length>MAX_GROVE_NODES)
    fail('This is not a bounded Song Grove file.');
}
function nodeAt(grove,id){
  checkedShape(grove);
  const node=grove.nodes.find(n=>n.id===id);
  if(!node)fail('Choose an existing arrangement as the parent.');
  return node;
}
function bounded(grove){
  if(encoder.encode(JSON.stringify(grove,null,2)+'\n').length>MAX_GROVE_BYTES)
    fail('This Song Grove is too large. Start another family.');
  return grove;
}
export async function createSongGrove(session,name){
  const node=await nodeFromScore(null,name,canonical(session));
  return freeze(bounded({schema:SONG_GROVE_SCHEMA,nodes:[node]}));
}
export async function growArrangement(grove,parentNodeId,session,name){
  nodeAt(grove,parentNodeId);
  if(grove.nodes.length>=MAX_GROVE_NODES)fail('This Song Grove has 64 arrangements. Start another family.');
  const node=await nodeFromScore(parentNodeId,name,canonical(session));
  if(grove.nodes.some(n=>n.id===node.id))fail('That named arrangement already exists under this parent.');
  return freeze(bounded({schema:SONG_GROVE_SCHEMA,nodes:[...grove.nodes,node]}));
}
export function groveInvitation(grove,nodeId,mode='turn'){
  const node=nodeAt(grove,nodeId);
  return riffFragment(normalizeSession(node.score),{mode,name:node.name,parent:null});
}
export async function importGroveReturn(grove,parentNodeId,link){
  const parent=nodeAt(grove,parentNodeId);
  const incoming=readRiff(extractRiffFragment(link));
  if(incoming.mode!=='turn'||incoming.parent!==parent.scoreId)
    fail('That return does not name the selected parent score.');
  return growArrangement(grove,parentNodeId,incoming.session,incoming.name);
}
export function songGroveJson(grove){
  checkedShape(grove);bounded(grove);
  return JSON.stringify(grove,null,2)+'\n';
}
// Recompute every hash, reject unknown/future parents, extra nodes or
// foreign fields. This is validation of bytes and topology, not signatures.
export async function openSongGrove(value){
  checkedShape(value);bounded(value);
  const nodes=[],seen=new Set();
  for(const [i,node] of value.nodes.entries()){
    if(!exact(node,['id','parent','name','scoreId','score'])||
        !validId(node.id)||!validId(node.scoreId)||seen.has(node.id))
      fail('Song Grove has an invalid or duplicate arrangement ID.');
    if(i===0?node.parent!==null:!seen.has(node.parent))
      fail('Arrangement ancestry must point to an earlier node in this family.');
    const score=sessionFile(normalizeSession(node.score));
    if(!same(score,node.score))fail('Arrangement has noncanonical or changed score contents.');
    const rebuilt=await nodeFromScore(node.parent,node.name,score);
    if(node.id!==rebuilt.id||node.scoreId!==rebuilt.scoreId||node.name!==rebuilt.name)
      fail('Arrangement score or lineage hash did not match.');
    seen.add(node.id);nodes.push(rebuilt);
  }
  return freeze({schema:SONG_GROVE_SCHEMA,nodes});
}
