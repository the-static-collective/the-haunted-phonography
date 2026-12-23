import {ringProgram} from './ring-core.mjs';
import {runNodeProgram} from './musical-hash-node.mjs';
export {RING_RELATIONS} from './ring-core.mjs';
export const propagateRing=options=>runNodeProgram(ringProgram(options));
