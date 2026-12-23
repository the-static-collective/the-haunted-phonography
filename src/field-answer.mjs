// Synchronous Node compatibility adapter to the shared Field Answer program.
import {createHash} from 'node:crypto';
import {hashCanonical} from './provenance.mjs';
import {fieldAnswerProgram} from './field-answer-core.mjs';
export {canonicalFieldAnswer} from './field-answer-core.mjs';

export function buildFieldAnswer(request) {
  const program=fieldAnswerProgram(request,{decode:value=>Buffer.from(value,'base64'),encode:bytes=>Buffer.from(bytes).toString('base64')});
  let step=program.next();
  while(!step.done){
    const {kind,value}=step.value;
    if(kind!=='canonical'&&kind!=='text'&&kind!=='bytes')throw new TypeError('Unknown Field Answer hash request.');
    step=program.next(kind==='canonical'?hashCanonical(value):kind==='text'?createHash('sha256').update(value,'utf8').digest():
      createHash('sha256').update(value).digest('hex'));
  }
  return step.value;
}
