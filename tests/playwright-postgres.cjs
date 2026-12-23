'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
let webServer;
if(!process.env.AVALON_QA_URL){
  process.env.AVALON_QA_URL='http://127.0.0.1:4398';
  process.env.AVALON_QA_DADOS=fs.mkdtempSync(path.join(os.tmpdir(),'avalon-qa-pg-'));
  webServer={command:'node scripts/build-homologacao.cjs && node tests/servidor-postgres.cjs',cwd:path.resolve(__dirname,'..'),
    url:process.env.AVALON_QA_URL,reuseExistingServer:false,timeout:60000};
}
module.exports={testDir:__dirname,testMatch:'*.spec.cjs',workers:1,timeout:50000,webServer,
  use:{channel:process.env.AVALON_BROWSER||'chrome',viewport:{width:1440,height:980},actionTimeout:8000}};
