# Avalon · Faturamento e Centro de Custo

O piloto usa uma instalação Windows compartilhada. Fabrício e Wagner acessam a agenda com contas individuais. Anderson acessa agenda, faturamento, Centro de Custo, contas a receber, indicadores e feedbacks. O servidor grava em SQLite e mantém os anexos na base da instalação.

## Abrir o piloto

Extraia **Avalon - Piloto unificado.zip** e abra **Iniciar Avalon.cmd**. Na primeira execução, o responsável encontra os acessos na pasta de dados indicada no terminal. Para atualizar, feche o servidor anterior e inicie a revisão no mesmo computador, com o mesmo usuário e pasta de dados. A distribuição traz exemplos. Anderson pode importar as planilhas em **Base do piloto**. A configuração para usar uma única instalação por HTTPS em vários aparelhos está em **Piloto unificado.txt**.

## Fluxo de aceite

1. O operacional cria o booking com o frete e o adiantamento de cada viagem, registra ocorrências e finaliza os contêineres liberados. Anderson escolhe as viagens que quer incluir na mesma fatura.
2. A ficha identifica cada lançamento adicional por tipo, viagem, autor, data e observação. O Centro de Custo calcula o resultado com o custo total, inclusive o imposto previsto. Mostra a margem sobre o faturamento e o retorno sobre o custo.
3. Um adicional lançado após a preparação exige conferência. Anderson pode devolver uma pergunta ao operacional. Wagner ou Fabrício responde com sua própria conta.
4. A aprovação libera a simulação de duplicata, boleto e e-mail. O lote preserva destinatário, modelo e anexos de cada cobrança. Um custo após o envio atualiza o resultado interno e preserva a cobrança enviada. A decisão comercial sobre um eventual repasse complementar cabe ao financeiro.
5. Em **Fechamento**, consulte todos os meses. **Faturadas sem referência** lista as marcações históricas que ainda precisam de confirmação. A confirmação permite consultar a viagem pela fatura e a fatura pela viagem.
6. O operacional registra feedback ao final da agenda. O financeiro usa **Dar feedback** e **Baixar feedback** para encaminhar os comentários dos três participantes.

## Código e testes

Use Node.js 22.23 ou compatível. O sistema em execução usa módulos nativos do Node. O Playwright é uma dependência exclusiva dos testes.

```sh
npm ci
npm run build
npm start
```

O servidor inicia em http://127.0.0.1:4317. Para gerar a distribuição Windows x64, execute **empacotar-piloto.ps1** no PowerShell. A geração sem planilhas inclui apenas o cenário de demonstração.

```sh
npm test
npm run test:aceite
```

O aceite de navegador usa Chrome instalado e prepara uma base fictícia nova no diretório temporário, na porta 4396. Para usar o Chromium do Playwright, instale-o com `npx playwright install chromium` e defina `AVALON_BROWSER=chromium`. Para testar uma instalação de QA existente, defina `AVALON_QA_URL` e `AVALON_QA_DADOS`; esses testes gravam operações simuladas. O fluxo de integração contínua usa somente a base fictícia.

| Arquivo | Responsabilidade |
|---|---|
| agenda-rapida.js | Cadastro, fretes por viagem, encerramento, custos e respostas do operacional |
| fluxo-faturamento.js | Composição do custo, resultado e aplicação dos eventos que alteram uma ficha |
| centro-modelo.js e centro-custo.js | Importação das planilhas, composição da ficha, consulta e vínculo com faturas |
| gestao-modelo.js e indicadores.js | Regras e consultas dos indicadores |
| piloto-servidor.cjs e piloto-sessao.js | Sessões individuais, API local, sincronização e anexos |
| piloto-banco.cjs | SQLite, transações, versões e persistência dos eventos e dados financeiros |
| avalon-faturamento.html | Interface financeira, modelos, envio simulado e parte das regras de aprovação |
| preparar.cjs | Montagem dos modelos de interface |

## Escopo da instalação

A agenda compartilhada usa gravação assíncrona. Parte da interface e das gravações financeiras permanece no código legado, com controle de versão. As APIs da Bsoft, Bradesco e do provedor de e-mail aguardam integração. Para a homologação na conta da Avalon, o repositório inclui a função HTTP para Vercel, o banco PostgreSQL e a autenticação por senha do Supabase. A agenda e o financeiro compartilham transações, sessões e anexos no servidor. Consulte [Homologação da Avalon](docs/homologacao.md) para provisionar e testar esses recursos. O aceite local do caminho PostgreSQL usa PGlite e um provedor de identidade de teste.

Planilhas, credenciais, instalações, anexos e relatórios com dados reais ficam fora do repositório. O diretório **privado** destina-se aos artefatos internos.
