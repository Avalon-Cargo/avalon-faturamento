'use strict';
const CentroModelo = (() => {
  const campos = ['DATA','CLIENTE','RESERVA','FATURA','OPERACIONAL','QDADE CNTRS','COMERCIAL','TIPO CNTR','VALOR CNTR','VENC.','COMISSÃO OPERACIONAL','G. RISCO','CUSTO OPERAÇÃO','PROFIT','NF ($)','ANTECIPAÇÃO','IMPOSTO','SEGURO','SEGURO CNTR','FRETE MOTORISTA','FRETE EMPRESA','CTE ($)','LUCRO OP.','LUCRO (%)','RECEBIDO? X','PRAZO','STATUS'];
  const custos = ['FRETE MOTORISTA','CUSTO OPERAÇÃO','SEGURO','SEGURO CNTR','IMPOSTO','COMISSÃO OPERACIONAL','G. RISCO','PROFIT','ANTECIPAÇÃO'];
  const nomes = ['Data de início','Cliente','Booking / DUIMP','Fatura','Operacional','Contêineres','Comercial','Tipo de contêiner','Valor do contêiner','Vencimento','Comissão operacional','Gerenciamento de risco','Custo da operação','Repasse ao parceiro','Valor da NF','Antecipação','Imposto','Seguro da mercadoria','Seguro do contêiner','Frete de motorista','Frete empresa','Valor do CT-e','Lucro operacional','Retorno sobre custo','Recebido','Prazo','Situação na origem'];
  const nome = campo => nomes[campos.indexOf(campo)] || campo;
  function dataISO(valor, sistema1904, xlsx) {
    const d=Number.isFinite(valor) && xlsx.SSF.parse_date_code(valor,{date1904:sistema1904});
    return d && d.y && d.d>0 ? [d.y,String(d.m).padStart(2,'0'),String(d.d).padStart(2,'0')].join('-') : null;
  }
  function importar(livro,xlsx) {
    const linhas=[];
    for(const aba of livro.SheetNames.filter(n=>/^\d{4}$/.test(n))){
      const valores=xlsx.utils.sheet_to_json(livro.Sheets[aba],{header:1,range:0,raw:true,blankrows:true,defval:null});
      const cab=valores.findIndex(r=>['FATURA','FRETE MOTORISTA','DATA','CLIENTE'].every(c=>r.includes(c)));
      if(cab<0)continue;
      const indices=campos.map(c=>valores[cab].indexOf(c));
      for(let i=cab+1;i<valores.length;i++){
        const v=indices.map(j=>j<0?null:valores[i][j]??null);
        if(v[3]==null||v[3]===''||!v[1])continue;
        for(const j of [0,9])v[j]=dataISO(v[j],!!livro.Workbook?.WBProps?.date1904,xlsx);
        if(!v[0])continue;
        linhas.push({aba,linha:i+1,v});
      }
    }
    if(!linhas.length)throw Error('O arquivo precisa de uma aba anual com data, cliente, fatura e frete de motorista.');
    return linhas;
  }
  function ler(linha,campo){return linha.v[campos.indexOf(campo)]}
  function total(linhas,campo){
    const valores=linhas.map(l=>ler(l,campo)).filter(Number.isFinite);
    return {valor:valores.length?valores.reduce((a,b)=>a+b,0):null,quantidade:valores.length};
  }
  function viagens(livro,xlsx){
    const saida=[];
    for(const aba of livro.SheetNames.filter(n=>/^(JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ)$/i.test(n.trim()))){
      const rows=xlsx.utils.sheet_to_json(livro.Sheets[aba],{header:1,range:0,raw:true,blankrows:true,defval:null});
      let head=null;
      rows.forEach((row,i)=>{
        if(row.includes('BOOKING')&&row.includes('STATUS')){head=row.map(v=>String(v??'').trim().toUpperCase());return}
        if(!head)return;
        const get=k=>row[head.indexOf(k)];
        const status=String(get('STATUS')??'').trim().toUpperCase();
        const retirada=get('RETIRADA')??get('DIA RETIRADA')??get('DIA');
        const client=String(get('CLIENTE')??'').trim(),booking=String(get('BOOKING')??'').trim(),date=dataISO(retirada,!!livro.Workbook?.WBProps?.date1904,xlsx);
        if(!client||(!booking&&!date&&!get('MOTORISTA')))return;
        const number=k=>Number.isFinite(get(k))?get(k):null;
        const destino=String(get('TERM. DOVOLUÇÃO')??get('TERM. DEVOLUÇÃO')??'').trim();
        const ref=[aba,i+1,date||'',booking,client].join('|');
        saida.push({id:ref,aba,linha:i+1,client,booking,date:date||'',status:status||'A PROGRAMAR',container:String(get('Nº CONTAINER')??'').trim(),driver:String(get('MOTORISTA')??'').trim(),freight:number('FRETE'),advance:number('ADTO'),balance:number('SALDO'),obs:Boolean(String(get('OBS')??'').trim()),route:[get('TERM. RETIRADA'),get('CIDADE')].filter(Boolean).join(' → '),destino});
      });
    }
    return saida;
  }
  function agendamentos(livro,xlsx){return viagens(livro,xlsx).filter(r=>r.status==='FINALIZADO'&&r.date&&r.booking)}
  return {campos,custos,nome,importar,viagens,agendamentos,ler,total};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=CentroModelo;
