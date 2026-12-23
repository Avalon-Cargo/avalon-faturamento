# Homologação da Avalon Cargo

## Destinos

O proprietário dos três serviços é a Avalon. O GitHub é a organização `Avalon-Cargo`. O Supabase é a organização `wytczqjasfbifjcbnigb`. Verifique o proprietário do time Vercel antes de criar o projeto. Use um repositório privado dedicado, por exemplo `Avalon-Cargo/avalon-faturamento`, e um projeto de homologação dedicado, por exemplo `avalon-financeiro-hml`. O projeto Supabase pausado mostrado pelo cliente e o repositório comercial público são recursos separados.

## Banco e identidade

1. No projeto de homologação, aplique **db/homologacao.sql** com a conta administradora. O arquivo é transacional e pode ser reaplicado. Cria o esquema privado `avalon_hml`, o papel de grupo `avalon_hml_app`, as permissões e a base fictícia inicial. A API do navegador deve continuar sem acesso direto a esse esquema.
2. No gerenciador seguro da Avalon, gere uma senha exclusiva e crie um login PostgreSQL dedicado (por exemplo `avalon_hml_runtime`) com `LOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS`. Conceda `avalon_hml_app` a esse login. Use uma conexão TLS do pooler do próprio projeto e, se a cadeia precisar, o certificado CA fornecido pelo painel. No formato do pooler, substitua apenas o nome do papel e sua senha, preservando o sufixo da referência do projeto. Credenciais administrativas servem apenas para provisionamento.
3. No Supabase Auth, confira os três endereços e os UUIDs das contas de teste autorizadas pela Avalon. Anderson recebe o perfil financeiro. Fabrício e Wagner recebem o perfil operacional. Execute o comando abaixo com a conta administradora no projeto de homologação, após substituir os três marcadores pelos UUIDs conferidos. A operação busca os e-mails no Auth, exige contas distintas e confirmadas e preserva os vínculos existentes. Qualquer divergência cancela a operação inteira. Não coloque os dados de acesso no repositório. Entregue os acessos individualmente pelo canal acordado.

   ```sql
   SELECT avalon_hml.vincular_equipe(
     anderson => '<uuid do Anderson>'::uuid,
     fabricio => '<uuid do Fabrício>'::uuid,
     wagner   => '<uuid do Wagner>'::uuid
   );
   SELECT login, perfil FROM avalon_hml.membros ORDER BY login;
   ```

4. O servidor valida a senha via Auth e o UUID contra a associação privada. O token da sessão do aplicativo é individual, expira em oito horas e seu identificador é armazenado no banco. O desligamento de um usuário requer revogar também as sessões da aplicação. Viagens, lançamentos, fichas, anexos e feedbacks persistem no PostgreSQL. Os anexos desta revisão estão na tabela privada `avalon_hml.anexos`.
5. Valide que o login de runtime consegue ler uma base e operar seus eventos, que não pode alterar membros e que `anon` e `authenticated` não têm acesso às tabelas privadas. Execute os advisors do projeto e registre as pendências que se aplicam à homologação.

## Aplicação

Importe o repositório privado no time Vercel da Avalon. Use Node 22, preset **Other** e respeite o **vercel.json**. O build executa **scripts/build-homologacao.cjs**. O diretório público é **public-hml**. As telas com a base são entregues pela função **api/servidor.js** somente após o login. O ZIP Windows usa outro ponto de entrada.

Configure nos segredos do ambiente correspondente:

| Nome | Conteúdo |
|---|---|
| AVALON_ORIGEM | URL HTTPS fixa usada pelos três, sem caminho. As requisições conferem este host e esta origem. |
| AVALON_DATABASE_URL | Conexão TLS do projeto usando o login restrito de runtime. Remova parâmetros sslmode/sslcert da URL, pois a aplicação configura a validação TLS explicitamente. |
| AVALON_DATABASE_CA | Certificado CA do painel, se necessário para validar o certificado do servidor. |
| AVALON_SUPABASE_URL | URL HTTPS do projeto que contém as identidades. |
| AVALON_SUPABASE_PUBLISHABLE_KEY | Chave publicável do mesmo projeto. |

A URL PostgreSQL é segredo. Não coloque a chave de serviço ou a senha administrativa no frontend. A integração Git da Vercel pode exigir que o admin libere o novo repositório privado para o GitHub App. Caso a implantação peça mudança de plano ou gere cobrança, confirme com Wendel antes.

## Aceite

Use `npm ci`, `npm test`, `npm run build:homologacao` e `npm run test:homologacao` no checkout local ou na CI. O último comando sobe uma base temporária PostgreSQL pelo PGlite, um provedor de login fictício e três sessões de navegador. Para Chromium na CI use `npx playwright install --with-deps chromium` e `AVALON_BROWSER=chromium`. Os testes locais não acessam a Supabase nem a Vercel da Avalon.

Na suíte PostgreSQL, duas instâncias da aplicação recebem as requisições alternadamente. As duas usam o mesmo banco local. O teste de permissões confere o download de um anexo após nova autenticação e a recusa de acesso financeiro aos dois perfis operacionais. O teste de importação troca a base apenas em instalações descartáveis. Ao reenviar planilhas com os mesmos dados reconhecidos, inclusive com outro nome de arquivo, a aplicação reutiliza a base e preserva os registros. Mudanças nos dados criam uma base separada. Essa importação não mescla alterações externas com os lançamentos da equipe.

Na URL publicada, use apenas uma carteira de teste e três perfis separados. Confira a criação e o encerramento de duas viagens, custo tardio, ajuste e resposta, aprovação, envio simulado, complemento após envio e exportação de feedback. Baixe o mesmo anexo após novo login. Registre o booking de QA e abra a mesma fatura após um novo deploy, com o mesmo banco e a mesma origem. Antes de sugerir a retirada da planilha, Anderson precisa aprovar o fluxo em dados e condições representativos.

A homologação não deve emitir boletos reais nem enviar e-mails a clientes. Esta revisão está dimensionada para o piloto e sua API tem limite de tamanho por requisição. Valide a carga e os arquivos usados pela equipe no ambiente real; o acesso compartilhado remoto só está concluído depois do teste no endereço do cliente.
