import {hashCanonical} from './provenance.mjs';
import {buildHauntCapsuleBody,validateHauntCapsuleShape,deepFreeze} from './haunt-capsule-core.mjs';
export {HAUNT_CAPSULE_SCHEMA} from './haunt-capsule-core.mjs';

export function hashHauntCapsule(capsule) {
  if(capsule===null||typeof capsule!=='object'||Array.isArray(capsule)||
    ![Object.prototype,null].includes(Object.getPrototypeOf(capsule))){
    const error=new TypeError('capsule must be an object');error.code='HAUNT_INVALID_CAPSULE';throw error;
  }
  const {capsuleId,...body}=capsule;
  return hashCanonical(body);
}
export function validateHauntCapsule(capsule) {
  validateHauntCapsuleShape(capsule);
  if(capsule.capsuleId!==hashHauntCapsule(capsule)){
    const error=new TypeError('capsuleId does not match canonical capsule content');
    error.code='HAUNT_IDENTITY_MISMATCH';throw error;
  }
  return true;
}
export function createHauntCapsule(value) {
  const body=buildHauntCapsuleBody(value);
  const capsule={...body,capsuleId:hashCanonical(body)};
  validateHauntCapsule(capsule);
  return deepFreeze(capsule);
}
