import test from 'node:test';
import assert from 'node:assert/strict';
import {captureClip,preserveClip,verifyClip} from '../src/clip-custody.mjs';
import {hashTabBytes} from '../src/tab.mjs';
test('one original stays unmodified, preservation never needs a decoder',async()=>{
 const bytes=Uint8Array.of(0x12,0xa3,0x33,0x09);
 const clip=await captureClip(bytes,{name:'C:/scratch/my riff.wav',mime:'audio/wav',source:'local-file'});
 assert.equal(clip.receipt.name,'my riff.wav');assert.equal(clip.receipt.sha256,'sha256:'+await hashTabBytes(bytes));
 bytes[0]=0;assert.equal(clip.bytes[0],0x12);
 assert.deepEqual(await verifyClip(clip),clip);
 const zip=await preserveClip(clip),v=new DataView(zip.buffer);
 assert.equal(v.getUint32(0,true),0x04034b50);const nameLen=v.getUint16(26,true),size=v.getUint32(18,true);
 assert.equal(new TextDecoder().decode(zip.subarray(30,30+nameLen)),'clip.wav');
 assert.deepEqual(zip.subarray(30+nameLen,30+nameLen+size),clip.bytes);
});
test('corrupt copies and altered receipt fields refuse preservation',async()=>{
 const c=await captureClip(Uint8Array.of(1,2),{name:'capture.webm',mime:'audio/webm;codecs=opus',source:'microphone-recording'});
 c.bytes[0]=3;await assert.rejects(preserveClip(c),/match/);
 c.bytes[0]=1;c.receipt.transcoded=true;await assert.rejects(preserveClip(c),/receipt/);
});
