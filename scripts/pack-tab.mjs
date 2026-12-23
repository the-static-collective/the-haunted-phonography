// The authoring page has no dependencies. esbuild is used only to turn
// its existing modules into a single file that opens without a local server.
import {execFileSync} from 'node:child_process';
import {readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';

const [out,bundler='esbuild',shareBase='']=process.argv.slice(2);
const shareUrl=shareBase?new URL(shareBase):null;
if(shareUrl&&(shareUrl.protocol!=='https:'||shareUrl.username||shareUrl.password||shareUrl.search||shareUrl.hash||
  !/^[a-zA-Z0-9./:_-]+$/.test(shareUrl.href))) throw new Error('Use a plain HTTPS URL for sharing.');
if(!out) throw new Error('Use: node scripts/pack-tab.mjs OUTPUT.html [path-to-esbuild]');
const root=fileURLToPath(new URL('../',import.meta.url));
const script=execFileSync(bundler,[
  'tab/editor.mjs','--bundle','--platform=browser','--format=iife','--target=es2023','--legal-comments=none'
],{cwd:root,encoding:'utf8'});
const [template,css]=await Promise.all(['index.html','tab.css'].map(n=>
  readFile(new URL('../tab/'+n,import.meta.url),'utf8')));
const styleTag='<link rel="stylesheet" href="./tab.css">';
const scriptTag='<script type="module" src="./editor.mjs"></script>';
if(!template.includes(styleTag)||!template.includes(scriptTag)||/<\/(?:script|style)/i.test(css+script)) {
  throw new Error('Tab template no longer has the expected inline boundaries.');
}
const html=template.replace('name="riff-share-base" content=""',()=>`name="riff-share-base" content="${shareUrl?.href??''}"`)
  .replace(styleTag,()=>`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; media-src blob:">\n<style>${css}</style>`)
  .replace(scriptTag,()=>`<script>${script}</script>`);
await writeFile(out,html,{flag:'wx'});
