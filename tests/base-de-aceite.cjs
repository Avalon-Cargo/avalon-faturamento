'use strict';
// Gera uma instalação nova e isolada, sem ler planilhas ou o banco de trabalho.
const fs=require('node:fs'), os=require('node:os'), path=require('node:path');
const {open}=require('../piloto-banco.cjs');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'avalon-aceite-'));
const store=open(dir);
store.install(require('./carteira-ficticia.cjs')(),'Base fictícia de aceite');
store.db.close();
console.log(dir);
