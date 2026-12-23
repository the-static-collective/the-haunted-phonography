import {canonicalStringify} from './provenance-core.mjs';
import {ringProgram} from './ring-core.mjs';

const encoder=new TextEncoder();
export async function webCanonicalHash(value) {
  const bytes=await crypto.subtle.digest('SHA-256',encoder.encode(canonicalStringify(value)));
  return 'sha256:'+Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
export async function propagateRingWeb(options) {
  const program=ringProgram(options);
  let step=program.next();
  while(!step.done){
    const {kind,value}=step.value;
    if(kind!=='canonical'&&kind!=='text')throw new TypeError('Unknown musical hash request.');
    step=program.next(kind==='canonical'?await webCanonicalHash(value):
      new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(value))));
  }
  return step.value;
}
