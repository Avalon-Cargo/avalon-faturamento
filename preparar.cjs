// node preparar.cjs [caminho da cópia do Centro de Custo.xlsx]
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const modelo=require('./centro-modelo.js');
const {createHash}=require('node:crypto');
const root=__dirname;
const ler=nome=>fs.readFileSync(path.join(root,nome),'utf8');
const planilha=process.argv[2];
let html=ler('avalon-faturamento.html');
const dados={nome:'',linhas:[]};
if(planilha){
  const script=html.match(/<script[^>]*>(\/\*! xlsx\.js[\s\S]*?)<\/script>/);
  if(!script)throw Error('Leitor de planilhas indisponível.');
  const ctx={};vm.runInNewContext(script[1],ctx);
  if(process.argv[3]){
    const arquivo=fs.readFileSync(process.argv[3]);
    dados.agendaId=createHash('sha256').update(arquivo).digest('hex').slice(0,16);
    dados.viagens=modelo.viagens(ctx.XLSX.read(arquivo,{type:'buffer'}),ctx.XLSX);
  }
  dados.nome=path.basename(planilha);
  if(process.argv[4])dados.nota=process.argv[4];
  dados.linhas=modelo.importar(ctx.XLSX.read(fs.readFileSync(planilha),{type:'buffer'}),ctx.XLSX);
  if(process.argv[5]){
    const nomeAba='Fluxo de Caixa';
    const livro=ctx.XLSX.read(fs.readFileSync(process.argv[5]),{type:'buffer',sheets:[nomeAba]});
    const rows=ctx.XLSX.utils.sheet_to_json(livro.Sheets[nomeAba],{header:1,range:0});
    const year=String(rows[0]?.[0]).match(/\b20\d{2}\b/)?.[0];
    const fixed=rows.find(r=>String(r[0]).trim().toUpperCase()==='TOTAL CUSTOS FIXOS');
    if(!fixed||!year)throw Error('Confira o ano e a linha TOTAL CUSTOS FIXOS do Fluxo de Caixa.');
    dados.cashMonths={};
    for(let i=1;i<=12;i++)if(Number.isFinite(fixed[i]))dados.cashMonths[year+'-'+String(i).padStart(2,'0')]={fixed:fixed[i]};
  }
}
html=html.replace('<script id="base-avalon" type="application/json">{}</script>',()=>'<script id="base-avalon" type="application/json">'+JSON.stringify(dados).replace(/</g,'\\u003c')+'</script>');
for(const nome of ['fluxo-faturamento.js','centro-modelo.js','gestao-modelo.js','agenda-rapida.js','indicadores.js','centro-custo.js']){
  html=html.replace('<script src="'+nome+'"></script>',()=>'<script>\n'+ler(nome)+'\n</script>');
}
html=html.replace('<link rel="stylesheet" href="centro-custo.css">',()=>'<style>'+ler('centro-custo.css')+'</style>');
html=html.replace('<link rel="stylesheet" href="gestao.css">',()=>'<style>'+ler('gestao.css')+'</style>');
const pasta=path.join(root,planilha?'privado':'dist');
fs.mkdirSync(pasta,{recursive:true});
const destino=path.join(pasta,planilha?'Avalon - Centro de Custo.html':'index.html');
fs.writeFileSync(destino,html);console.log(destino+' · '+dados.linhas.length+' operações históricas');
const logo=html.match(/<img class="brand-logo"[^>]+>/)[0];
const pacoteOps=JSON.stringify({id:dados.agendaId,rows:dados.viagens}).replace(/</g,'\\u003c');
const operacional='<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Agenda operacional · Avalon</title><style>'+ler('gestao.css')+'</style></head><body class="op-only"><header class="op-top">'+logo+'<span>Operacional · piloto local</span></header><main id="opOnly" class="g-app"></main><script id="viagens" type="application/json">'+pacoteOps+'</script><script>'+ler('gestao-modelo.js')+'</script><script>'+ler('agenda-rapida.js')+'</script><script>const pack=JSON.parse(document.getElementById("viagens").textContent);AgendaRapida.mount(document.getElementById("opOnly"),pack.rows||AgendaRapida.demo(),{base:pack.id}).render()</script></body></html>';
fs.writeFileSync(path.join(pasta,planilha?'Avalon - Agenda operacional.html':'agenda.html'),operacional);
