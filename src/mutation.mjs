import {mutationProgram} from './mutation-core.mjs';
import {runNodeProgram} from './musical-hash-node.mjs';
export const mutateScore=options=>runNodeProgram(mutationProgram(options));
