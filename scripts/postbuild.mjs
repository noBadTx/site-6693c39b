// Use Node's environment API so the same build works on Windows and Linux.
import {spawnSync} from 'node:child_process';
for (const [script,args,environment] of [
  ['prepare-media-assets.mjs',[],{MEDIA_OUTPUT:'dist'}],
  ['flatten-rsc-payloads.mjs',[],{}],
  ['generate-csp-manifest.mjs',[],{}],
  ['check-desk.mjs',['--export'],{}],
]) {
  const result=spawnSync(process.execPath,[`scripts/${script}`,...args],{
    stdio:'inherit',env:{...process.env,...environment},
  });
  if(result.error)throw result.error;
  if(result.status!==0)process.exit(result.status??1);
}
