import {estimateLivePitch} from './clip-transcription.mjs';
const NAMES=['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'];
export const frequencyOf=m=>440*2**((m-69)/12);
export const noteName=m=>NAMES[(m%12+12)%12]+(Math.floor(m/12)-1);
export const MIC_RANGE=Object.freeze([40,1500]);
export function describeTuning(frequency,targetMidi=null){
  if(!Number.isFinite(frequency)||frequency<=0)return {status:'quiet'};
  const exact=69+12*Math.log2(frequency/440),nearest=Math.round(exact);
  const target=targetMidi??nearest;
  const cents=1200*Math.log2(frequency/frequencyOf(target));
  const status=Math.abs(cents)<=3?'in-tune':Math.abs(cents)>300?'different-pitch':cents<0?'flat':'sharp';
  return {status,frequency,nearest,nearestName:noteName(nearest),target,targetName:noteName(target),targetFrequency:frequencyOf(target),cents};
}
export function listen(samples,rate,targetMidi=null){
  const result=estimateLivePitch(samples,rate);
  if(result.reason!=='voiced')return {status:result.reason};
  return {...describeTuning(result.frequency,targetMidi),confidence:result.confidence};
}
export function tunerTargets(tuning){
  if(!Array.isArray(tuning)||![4,6].includes(tuning.length)||tuning.some(n=>!Number.isInteger(n)||n<0||n>103))throw new TypeError('Invalid open strings');
  return tuning.map((midi,index)=>({index,midi,name:noteName(midi),frequency:frequencyOf(midi),supported:frequencyOf(midi)>=MIC_RANGE[0]&&frequencyOf(midi)<=MIC_RANGE[1]}));
}
