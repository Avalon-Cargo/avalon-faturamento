# Homologação da Avalon Cargo

## Destinos

O código da homologação está no repositório privado `Avalon-Cargo/avalon-faturamento`. O projeto [avalon-financeiro-hml](https://supabase.com/dashboard/project/ryvaqjpngvjnpkovncbs) fica na organização Avalon Cargo, em São Paulo. A instalação usa o esquema privado `avalon_hml`. Mantenha o projeto antigo da Avalon separado. A hospedagem da aplicação deve ficar no time da Avalon.

## Banco e identidade

1. No projeto de homologação, aplique **db/homologacao.sql** com a conta administradora. O arquivo é transacional e pode ser reaplicado. Cria o esquema privado `avalon_hml`, o papel de grupo `avalon_hml_app`, as permissões e a base fictícia inicial. A API do navegador deve continuar sem acesso direto a esse esquema.
2. Aplique **db/servidor-supabase.sql** no mesmo projeto com o Vault ativo. O script cria três índices e gera uma credencial aleatória para o login PostgreSQL `avalon_hml_runtime`, que herda os privilégios do grupo `avalon_hml_app`. A senha fica no Vault sob o nome `avalon_hml_runtime_password`. O servidor recebe a conexão por variável protegida e não lê o Vault. Use a conexão TLS do pooler do projeto e a CA fornecida pelo painel. Preserve o sufixo da referência do projeto no nome do login do pooler. A conexão direta requer acesso IPv6.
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

## Contas de homologação

As três contas fictícias do Auth têm senhas independentes no Vault, com prefixo `avalon_hml_teste_` seguido do login. Use apenas dados fictícios. A conta de banco é exclusiva do servidor. Compartilhe apenas a senha individual de cada participante por canal privado. Para trocar uma identidade, encerre as sessões daquele login, desative a conta de teste e revise o vínculo com a nova identidade verificada. A função de vínculo recusa substituições automáticas. Não use essas contas em produção.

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

Em 23/12/2026 o servidor HTTP local usou PostgreSQL e Auth do projeto de homologação, com dados fictícios. Os quatro testes de navegador cobriram a operação entre três sessões, o fechamento e a exportação, as permissões e os anexos, além do lote simulado. Um novo processo consultou a ficha, os onze eventos e o feedback após a parada do servidor. O teste de importação executou o leitor das três planilhas no servidor e comprovou a reutilização da base com uma cópia renomeada. As duas bases temporárias foram removidas, as sessões da aplicação foram encerradas e a demonstração inicial voltou a ser a base ativa.

O endereço HTTPS compartilhado requer validação própria após o deploy. Refaça o fluxo de forma manual na primeira publicação. Confira o cookie seguro, a origem, o limite dos arquivos e a persistência ao substituir uma instância. As contas de teste devem permanecer restritas à homologação.

Use `npm ci`, `npm test`, `npm run build:homologacao` e `npm run test:homologacao` no checkout local ou na CI. O último comando sobe uma base temporária PostgreSQL pelo PGlite, um provedor de login fictício e três sessões de navegador. Para Chromium na CI use `npx playwright install --with-deps chromium` e `AVALON_BROWSER=chromium`. Os testes locais não acessam a Supabase nem a Vercel da Avalon.

Na suíte PostgreSQL, duas instâncias da aplicação recebem as requisições alternadamente. As duas usam o mesmo banco local. O teste de permissões confere o download de um anexo após nova autenticação e a recusa de acesso financeiro aos dois perfis operacionais. O teste de importação troca a base apenas em instalações descartáveis. Ao reenviar planilhas com os mesmos dados reconhecidos, inclusive com outro nome de arquivo, a aplicação reutiliza a base e preserva os registros. Mudanças nos dados criam uma base separada. Essa importação não mescla alterações externas com os lançamentos da equipe.

Na URL publicada, use apenas uma carteira de teste e três perfis separados. Confira a criação e o encerramento de duas viagens, custo tardio, ajuste e resposta, aprovação, envio simulado, complemento após envio e exportação de feedback. Baixe o mesmo anexo após novo login. Registre o booking de QA e abra a mesma fatura após um novo deploy, com o mesmo banco e a mesma origem. Antes de sugerir a retirada da planilha, Anderson precisa aprovar o fluxo em dados e condições representativos.

A homologação não deve emitir boletos reais nem enviar e-mails a clientes. Esta revisão está dimensionada para o piloto e sua API tem limite de tamanho por requisição. Valide a carga e os arquivos usados pela equipe no ambiente real; o acesso compartilhado remoto só está concluído depois do teste no endereço do cliente.
