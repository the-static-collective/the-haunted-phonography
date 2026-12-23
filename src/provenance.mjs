import { createHash } from 'node:crypto';
import {fail,normalizeJson,requireVersionedIdentity,isUnknown,canonicalJson,deepFreeze,validateClaim}
  from './provenance-core.mjs';
export {UNKNOWN,createEvidence,createUncertainty,createProposal,validateClaim,reclassifyClaim,canonicalStringify}
  from './provenance-core.mjs';

function hashNormalized(value) {
  return `sha256:${createHash('sha256').update(canonicalJson(value), 'utf8').digest('hex')}`;
}

export function recordRealization({ sourceClaim, value, resolver }) {
  try {
    validateClaim(sourceClaim);
  } catch (error) {
    fail('REALIZATION_SOURCE_INVALID', `realization source claim is invalid: ${error.message}`);
  }

  const normalizedResolver = normalizeJson(resolver, '$.resolver');
  requireVersionedIdentity(normalizedResolver, 'resolver');

  const normalizedValue = normalizeJson(value, '$.value');
  if (isUnknown(normalizedValue)) {
    fail('INVALID_PROVENANCE', 'realization value must be concrete');
  }

  const isDirectEvidence = sourceClaim.authority === 'evidence'
    && canonicalJson(sourceClaim.value) === canonicalJson(normalizedValue);

  const record = {
    schema: 'haunted-phonograph/realization-provenance/v1',
    sourceClaimHash: hashNormalized(sourceClaim),
    sourceAuthority: sourceClaim.authority,
    selectionAuthority: isDirectEvidence ? 'direct-evidence' : 'proposal-choice',
    value: normalizedValue,
    resolver: normalizedResolver,
  };

  return deepFreeze(record);
}

export function hashCanonical(value) {
  return hashNormalized(value);
}
