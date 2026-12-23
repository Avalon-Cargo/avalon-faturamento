'use strict';
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
let webServer;
if(!process.env.AVALON_QA_URL){
  const data=execFileSync(process.execPath,[path.join(__dirname,'base-de-aceite.cjs')],{encoding:'utf8'}).trim();
  process.env.AVALON_QA_DADOS=data;
  process.env.AVALON_QA_URL='http://127.0.0.1:4396';
  webServer={command:'node preparar.cjs && node piloto-servidor.cjs',cwd:root,url:process.env.AVALON_QA_URL,
    env:{AVALON_DADOS:data,AVALON_PORTA:'4396'},reuseExistingServer:false,timeout:30000};
}
module.exports={testDir:__dirname,testMatch:'*.spec.cjs',workers:1,timeout:45000,webServer,
  use:{channel:process.env.AVALON_BROWSER||'chrome',viewport:{width:1440,height:980},actionTimeout:8000}};
