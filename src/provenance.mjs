import { createHash } from 'node:crypto';
import {fail,canonicalJson,validateClaim,realizationFromHash}
  from './provenance-core.mjs';
export {UNKNOWN,createEvidence,createUncertainty,createProposal,validateClaim,reclassifyClaim,canonicalStringify}
  from './provenance-core.mjs';

function hashNormalized(value) {
  return `sha256:${createHash('sha256').update(canonicalJson(value), 'utf8').digest('hex')}`;
}

export function recordRealization({ sourceClaim, value, resolver }) {
  try { validateClaim(sourceClaim); }
  catch(error) { fail('REALIZATION_SOURCE_INVALID', `realization source claim is invalid: ${error.message}`); }
  return realizationFromHash({sourceClaim,value,resolver,sourceClaimHash:hashNormalized(sourceClaim)});
}

export function hashCanonical(value) {
  return hashNormalized(value);
}
