import {createHash} from 'node:crypto';
import {hashCanonical} from './provenance.mjs';

export function runNodeProgram(program) {
  let step=program.next();
  while(!step.done){
    const {kind,value}=step.value;
    if(kind!=='canonical'&&kind!=='text')throw new TypeError('Unknown musical hash request.');
    step=program.next(kind==='canonical'?hashCanonical(value):
      createHash('sha256').update(value,'utf8').digest());
  }
  return step.value;
}
