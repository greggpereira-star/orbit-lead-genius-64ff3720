# Auditoria de segurança, falhas e login (06/12/2026)

Project: altleadflow (ALT Leadflow)
Date: 2026-12-06
Modo: somente leitura. Nada no código, no banco ou no servidor foi alterado.

## 1. Como ler

Selos de evidência: **PROD** (medido em produção, só leitura), **CÓDIGO** (lido no repositório), **LEITURA** (lido em migração ou configuração), **TESTE** (executado localmente), **SUSPEITA** (não confirmado; diz o que falta). Esforço: **P** (horas), **M** (1 a 3 dias), **G** (mais de 3 dias).

Cobertura: 99 funções de servidor, 21 rotas públicas, rotas de login e convite, 116 tabelas do banco (políticas RLS), infraestrutura da VPS, navegador (XSS, armazenamento), segredos e histórico git (2.112 commits), dependências.

Não coberto: edge functions do Supabase (as do CV CRM não estão instaladas no servidor, ver 6.4; as demais não foram lidas), teste ativo de cadastro por telefone (para não criar usuário em produção), celular em aparelho real, e o código de `send-cvcrm-lead`.

## 2. Resumo

| Severidade | Quantidade |
|---|---|
| Crítico | 1 |
| Alto | 8 (6 confirmados por leitura ou medição; SEG-09 e SEG-10 têm o núcleo em SUSPEITA) |
| Médio | 14 |
| Baixo | cerca de 20, agrupados na seção 6 (não numerados um a um) |

Resultado do risco geral: **ALTO**. O que mais pesa é o item SEG-01: qualquer empresa cadastrada executa código no mesmo endereço do painel (confirmado). Que isso permita roubar a sessão de quem abrir o link é conclusão, não executada.

Dos achados da auditoria de 29/11 (S1 a S18), continuam abertos S3 (colunas de token legíveis por qualquer membro) e S17 (página de erro com diagnóstico), S14 (rota `whatsapp-click` sem autenticação, complementado por SEG-21) e S12 (`meta-retry` não autentica, ver 6.4).

Hipótese descartada: o segredo padrão dos crons que está no repositório **não** vale em produção. **PROD**: `CRON_SECRET` está definido (64 caracteres) no `.env` e no processo em execução, e `autorizarCron` recusa o padrão antigo quando ele existe. Resíduo: seção 6.5.

## 3. Crítico

### SEG-01 · Script e HTML do quiz rodam no domínio do painel e roubam a sessão de outra empresa
- **Onde:** `src/routes/q.$slug.tsx:26,57-58` (`custom_head_script` vira `<script dangerouslySetInnerHTML>`); `QuizPlayer.tsx:3463` e `QuizPreview.tsx:1660` (`customHtml` cru); `QuizPlayer.tsx:3696` (`new Function(onClickScript)`). A sessão do Supabase fica em `localStorage`, chave `enterprise-auth-v1` (`integrations/supabase/client.ts:24`).
- **Medido:** **PROD** os dois quizzes publicados abrem em `altleadflow.com.br/q/<slug>` (HTTP 200), isto é, na origem do painel. **PROD** a página não envia nenhum cabeçalho de segurança (CSP, HSTS, X-Frame-Options: 0 de 3). **PROD** `DISABLE_SIGNUP=false`: o cadastro é aberto. **CÓDIGO** os links de quiz são montados com `window.location.origin`.
- **Abuso (conclusão, não executada):** o atacante se cadastra, cria um quiz com um script que lê o `localStorage` e o envia para fora, publica e manda o link a um administrador de outra empresa ou da ALT. Quem abrir logado entrega o token de acesso e o de renovação. O mesmo script lê respostas parciais de visitantes salvas no navegador (`partialSubmissionService.ts:50`, `progressoSalvo.ts:50`).
- **SEG-02 · variante dentro da empresa (CÓDIGO; a política de escrita em `quiz_versions` não foi relida, só a regra do visualizador em `20261026160000`):** um atendente (`member`) grava `<img onerror>` num bloco "custom" (pode escrever em `quiz_versions`). Roda no editor e na prévia (iframe sem `sandbox`, mesma origem) quando o dono ou administrador abre, e o atendente assume a sessão dele.
- **Certeza:** CONFIRMADO: execução na origem do painel (leitura e medição). Roubo de sessão: conclusão, não executada.
- **Correção:** servir `/q/*` e `/f/*` só em origem separada (domínio próprio ou subdomínio da empresa) e recusar `/q/` no host do painel; rodar script e HTML do cliente em iframe `sandbox="allow-scripts"` sem `allow-same-origin`; sanitizar `customHtml`; limitar o campo de script a dono e administrador, no servidor; acrescentar CSP.
- **Esforço:** M/G.

## 4. Alto

### SEG-03 · Firewall inativo e serviços internos abertos à internet
- **PROD:** ufw inativo, iptables INPUT em ACCEPT, fail2ban inativo. Conexão TCP do Mac funcionou em: 6539 e 6544 (pooler do Postgres), 3010 (app Node, HTTP 200 sem TLS), 8010 e 8446 (Kong, 401 sem chave), 2377 e 7946 (Docker Swarm), 3000 (EasyPanel), 18789 (openclaw), 3040, 3041, 3050, 3051 (outros projetos). SSH só por chave.
- **Impacto (conclusão):** o banco fica exposto a tentativa de senha, e o app e o Kong ficam alcançáveis sem passar pelo nginx (sem TLS, sem cabeçalhos). A VPS é compartilhada com outros projetos, então a regra de firewall precisa ser desenhada com cuidado.
- **Correção:** ufw liberando só 22, 80 e 443 (e as portas que outros projetos realmente exigem de fora); serviços em 127.0.0.1; fail2ban.
- **Esforço:** M (pela VPS compartilhada). Exige autorização e janela, e não pode apagar nada na VPS.

### SEG-04 · Qualquer membro, inclusive visualizador, altera a empresa
- **PROD:** política "Owners can update their companies" usa `check_membership(id)`, sem checar papel. `companies` não tem política restritiva e ficou de fora da regra do visualizador (`20261026160000`, de propósito). Colunas: `name, slug, branding, chat_allowed_domains, subdomain, conversion_dry_run`.
- **Abuso:** ligar `conversion_dry_run` (corta o envio de conversões), trocar `subdomain` (quebra links públicos), pôr domínio em `chat_allowed_domains`.
- **Esforço:** P. UPDATE só para dono e administrador.

### SEG-05 · Atendente altera integrações, credenciais do CV CRM, webhooks e roteamento
- **LEITURA:** `integrations`, `oauth_connections`, `integration_webhooks`, `cvcrm_integrations` com `FOR ALL USING check_membership`; `routing_configs` e `routing_members` igual. A política restritiva barra só o visualizador. `cvcrmService.saveConfig` faz isso do navegador.
- **Abuso:** trocar `base_url` e token do CV CRM, redirecionar o roteamento. Que a sincronização siga o `base_url` gravado é SUSPEITA (edge function não lida).
- **Esforço:** P. Escrita só para dono e administrador; credenciais só por servidor.

### SEG-06 · OAuth da Meta sem sessão (CSRF)
- **CÓDIGO:** `meta-oauth.functions.ts:136-221` (`completeMetaOAuth`) não exige login; `userId` e `companyId` saem do `state`, que não é de uso único. O administrador da empresa A manda o link a uma vítima; o token dela é gravado na empresa A, que passa a receber os leads das páginas dela.
- **Esforço:** P. Exigir sessão e `context.userId === state.userId`, nonce de uso único.

### SEG-07 · O papel `anon` lê todas as colunas de todos os quizzes publicados
- **LEITURA:** `GRANT SELECT ... TO anon` (`20260715173326`) e política só com `status='published'`. **PROD** anônimo vê 2 funis publicados. `settings.webhook_url` (URL de Zapier/Make funciona como segredo), `custom_head_script`, IDs de pixel e `company_id` ficam legíveis. Hoje nenhum funil tem `webhook_url` (medido).
- **Esforço:** M. Revogar SELECT do `anon` e servir por RPC com colunas exibíveis.

### SEG-08 · Envenenamento de conversões (Meta CAPI e Google Ads)
- **CÓDIGO:** `api/public/pixel-event.ts:54-76,135-197`: sem autenticação, sem limite, aceita funil não publicado; a checagem de captura só observa. Cada chamada vira `Lead` no pixel e conversão no Google Ads da empresa, corrompendo a otimização e gastando verba.
- **Esforço:** M. Token assinado na captura, limite por IP e funil, só funil publicado.

### SEG-09 · Personificação de visitante no chat
- **CÓDIGO/LEITURA:** o acesso anônimo à conversa depende só do cabeçalho `x-visitor-id`; o canal `presence_visitors_<companyId>` não é privado e publica `visitor_id`, nome e página (`chat-embed.$companyId.tsx:110-120`). Quem entra no canal coleta ids e lê conversas. SUSPEITA se o Realtime autohospedado aceita canal público para `anon`.
- **PROD relacionado:** as políticas anônimas do chat não restringem `company_id`, o que permite spam.
- **Esforço:** M. Canal privado com RLS em `realtime.messages`, token assinado em vez de id cru.

### SEG-10 · Cadastro por telefone pula a confirmação de e-mail
- **PROD:** `EXTERNAL_PHONE_ENABLED=true`, `SMS_AUTOCONFIRM=true`, `MAILER_AUTOCONFIRM=false`, signup aberto. **SUSPEITA** de contornar a confirmação de e-mail; não testado, para não criar usuário. Sem limite de taxa no nginx para `auth` e nenhuma variável de rate limit do GoTrue (**PROD**).
- **Esforço:** P. Desligar o provedor de telefone se não é usado; ligar limites.

## 5. Médio

| ID | Achado | Evidência | Esf. |
|---|---|---|---|
| SEG-11 | Nenhum cabeçalho de segurança (CSP, HSTS, X-Frame-Options, Referrer-Policy, nosniff); `server: nginx/1.24.0` exposto | PROD | P |
| SEG-12 | Filtro anti-SSRF contornável com IPv6: `[::ffff:127.0.0.1]`, `[::ffff:169.254.169.254]`, `[::127.0.0.1]`, `[64:ff9b::a9fe:a9fe]` passaram em `validarDestinoDeWebhook`; porta não restrita (`redeSegura.server.ts:34-47`) | TESTE | M |
| SEG-13 | Webhook do quiz não resolve DNS (`127.0.0.1.nip.io` passa) e é disparado por anônimo (`webhookDoQuiz.ts:18-37`) | CÓDIGO | P |
| SEG-14 | Texto do atacante sai pelo WhatsApp da empresa: `nome` e `variaveis` vêm do corpo e entram no modelo (`quiz-completed.ts:157,310-352`) | CÓDIGO | P |
| SEG-15 | Visitante altera qualquer coluna da própria conversa (`GRANT UPDATE ... TO anon` + política só por `visitor_id`); domínio permitido do chat só valida no navegador | LEITURA | P |
| SEG-16 | Webhook da Evolution com segredo global na query string, sem teto de corpo nem dedupe (`whatsapp-webhook.ts:80-121`); o mesmo segredo vai na URL em `whatsapp.functions.ts:149` | CÓDIGO | M |
| SEG-17 | Corpo sem teto ou com teto contornável por envio em partes: `meta-webhook`, `whatsapp-webhook`, `pixel-event`, `whatsapp-click`, `quiz-completed`, `quiz-video-answer` | CÓDIGO | P |
| SEG-18 | Sem limite de taxa nas rotas anônimas; `quiz-video-answer` aceita 20 MB por envio sem cota; `/ir/$slug` grava um clique por acesso | CÓDIGO | M |
| SEG-19 | Qualquer usuário logado insere em `companies`, `error_logs`, `system_logs`, `form_events`, `form_submissions`, `page_views`, `sessions` (políticas `true` ou só `auth.uid() IS NOT NULL`) | PROD | P |
| SEG-20 | Funções sem checagem de empresa e upsert `save_form_options_batch_v1` que sobrescreve opção alheia por UUID | PROD/LEITURA | P |
| SEG-21 | `whatsapp-click` confirma que um e-mail é lead da empresa e devolve `leadId` (complementa S14) | CÓDIGO | P |
| SEG-22 | Empresa ativa decidida de forma fixa ou sem ordem para quem está em duas empresas (`papeis.ts:23-37`, `acessoPorEmpresa.ts:38-55`) | CÓDIGO | M |
| SEG-23 | `saveMetaFormMapping` aceita `assigned_to` e `pipeline_id` de outra empresa (`meta-forms.functions.ts:191-262`) | CÓDIGO | P |
| SEG-24 | Dependências: `npm audit` com 11 altos e 1 moderado. Em produção: `seroval@1.6.8` (injeção de script na serialização SSR), `undici@7.28.0`; `nitro` beta fixa; dois lockfiles (`bun.lock` e `package-lock.json`) | TESTE | M |

Médios com **SUSPEITA** a confirmar: `getWhatsAppStatus` devolve as últimas 20 mensagens sem respeitar "só as minhas" (`whatsapp.functions.ts:58-63`); `send-cvcrm-lead` e `test-cvcrm-connection` chamáveis direto por qualquer papel (edge functions não lidas); avisos da Meta filtrados em memória a partir de 300 eventos de todas as empresas (`avisos.ts:56-70`).

## 6. Baixo e latente

### 6.1 Servidor
- `.env` do Supabase em modo 644, legível por qualquer usuário local (**PROD**). Corrigir com 600, P.
- Serviço do app roda como root, sem endurecimento (**PROD**). M.
- Reinício pendente do servidor (**PROD**).
- Sem limite de taxa no nginx para `supabase-api` e `auth` (**PROD**).

### 6.2 Banco (latente)
- Cerca de 50 tabelas sem política restritiva de visualizador (automation_rules, wa_*, custom_field_defs, chat_operators, profiles e outras). **PROD** hoje só há 2 memberships, ambos dono, então o impacto é latente; passa a valer quando houver visualizadores. Políticas de escrita medidas: as tabelas de WhatsApp e de LGPD não têm escrita para usuário logado (correto).
- Colunas de token legíveis por qualquer membro (S3 aberto).

### 6.3 Código
- Página de erro insere o diagnóstico sem escapar (`error-page.ts:25-28`, amplia S17).
- `sdk.js` aceita `postMessage` de qualquer origem; `whatsapp-widget.js:43` e `sdk.js:247` usam `innerHTML` com atributo (self-XSS).
- Comparações de token da Meta e do `state` do OAuth sem tempo constante; `state` sem uso único; `http://localhost:8080` aceito como origem do OAuth em produção.
- Callbacks mostram `error_description` da URL; cadastro revela se o e-mail existe; política de senha só no cliente e a troca de senha não pede a senha atual; `customerId` do Google sem formato.
- Código do cliente admin (`client.server`) empacotado no navegador, sem a chave (`ir.$slug.tsx:29`).
- `.omc/state/**` versionado, 26 arquivos, um deles servido em `/brand/.omc/` (sem dado sensível). Telefone em log (`whatsapp-webhook.ts:269`). Token da CAPI na URL (`meta-capi.server.ts:159`).
- Chaves `anon` de dois projetos antigos do Supabase Cloud no histórico do `.env`; visibilidade do repositório no GitHub não confirmada.

### 6.4 Falhas funcionais encontradas (não são de segurança)
- (S12 de 29/11, ainda aberto) `cron/meta-retry.ts:37` chama `importMetaFormLeads`, que exige login: sem usuário sempre falha, e nenhum job é reprocessado.
- Funções do CV CRM não estão instaladas no servidor e a tela de configuração grava colunas inexistentes (já registrado em 01/12).
- Teste que falha desde antes: `renderizacao.test.tsx` ("a página /whatsapp").

### 6.5 Resíduo do segredo dos crons (resíduo)
O valor padrão continua no código e em três migrações e o modo legado volta se `CRON_SECRET` for removido. Remover o modo legado de `cron.server.ts` e o segredo das três migrações (`20261004210000`, `20261002170000`, `20260724220000`), e atualizar o comentário de `cron.server.ts:9`, que ainda diz que `CRON_SECRET` não está definido. `CRON_ESTRITO=1` só importa se o segredo for removido. P.

## 7. O que está correto (verificado)
- Segredos: nenhum real no repositório nem no histórico; `.env` versionado só tem chaves públicas (`anon`), e a chave não usa o segredo JWT padrão.
- Servidor (**PROD**): certificados válidos, SSH só por chave; PostgREST recusa anônimo nas tabelas sem concessão; visitante lê 0 linhas de leads, memberships, chat e submissões.
- Convites: token de 32 bytes com só o hash guardado, 7 dias, uso único, e-mail precisa coincidir, `owner` nunca convidável, limite de 20 por hora.
- `memberships` e a captação da Meta sem escrita pelo navegador; `get_or_create_company` confere o `auth.uid()`; visualizador barrado em 35 tabelas.
- HMAC da Meta e do `wa-webhook` com tempo constante e falha fechada; API v1 com chave de 256 bits em hash, limite de 120/min e filtro por empresa; webhooks de saída sem redirecionamento e com revalidação.
- Sem open redirect no login; reset de senha descarta a sessão anterior; React bloqueia `javascript:`; `/ir` só redireciona para `wa.me`.
- Cron: 0 erros 502 em 24,5 h após o ajuste do Kong.

## 8. Plano por ondas

| Onda | Conteúdo | Motivo |
|---|---|---|
| **1** | SEG-04, SEG-05, SEG-06, SEG-13, SEG-14, SEG-15, SEG-19, SEG-20, SEG-21, SEG-23 (banco e funções, esforço P) | fecha escrita indevida sem mexer na aparência |
| **2** | SEG-01/02 (origem separada, sandbox, CSP), SEG-07, SEG-11 | corta o roubo de sessão e a leitura anônima |
| **3** | SEG-03 e itens de 6.1 (firewall, `.env` 600, serviço sem root), SEG-10, limites de taxa (SEG-18) | exige janela e cuidado na VPS compartilhada |
| **4** | SEG-08, SEG-09, SEG-12, SEG-16, SEG-17, SEG-24, itens baixos | refino |

Cada onda segue o padrão de sempre: ensaio local, relatório, "pode publicar", migração antes do deploy.

## 9. Dimensões AI-first (pedidas pela skill usada)

| Dimensão | Nota | Evidência |
|---|---|---|
| Project Structure | YELLOW | git ativo; relatórios em `docs/`; sem `CLAUDE.md` próprio no projeto |
| Agent Architecture | GREEN | nenhuma chamada a modelo de linguagem em `src/` e `supabase/functions/` |
| Skill Usage | YELLOW | sem `.claude/skills` no projeto; ensaio e publicação vivem em scripts e anotações |
| Scope & Complexity | YELLOW | muitos módulos, partes mortas (CV CRM, caminho antigo do WhatsApp) |
| Context Hygiene | YELLOW | procedimento de teste e publicação não está num `CLAUDE.md`; `.omc/` versionado |
| Safety | RED | SEG-01, SEG-03, SEG-04 a SEG-10 |
| Workflow Design | YELLOW | 2.678 testes e script de publicação; sem integração contínua; um teste falha desde antes |

Prioridades:
- **[HIGH]** Corrigir SEG-01 (origem separada para quizzes e formulários) e as políticas de SEG-04 e SEG-05.
- **[HIGH]** Fechar o firewall da VPS (SEG-03), com janela e autorização.
- **[MEDIUM]** Criar `CLAUDE.md` com teste, ensaio e publicação; rodar os testes a cada envio ao GitHub.
- **[LOW]** Tirar `.omc/` do git e manter um só lockfile.

## 10. AI-Firstify Assessment Report (formato exigido pelo validador)

### Overall Score
1 GREEN, 5 YELLOW, 1 RED. A nota vermelha é a de Safety.

### Priority Recommendations
Ver a lista **[HIGH]**, **[MEDIUM]** e **[LOW]** na seção 9.

### Detailed Findings
Seções 3 a 6 deste documento (SEG-01 a SEG-24; os médios com suspeita e os itens baixos não têm número, e o resíduo dos crons é o 6.5).

### Recommended Next Steps
Aprovar as ondas da seção 8, começando pela onda 1. Nenhuma correção foi aplicada.
