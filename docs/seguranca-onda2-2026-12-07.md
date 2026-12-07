# Auditoria de segurança, onda 2: correções (07/12/2026)

Estado: **publicado em produção em 07/12 (commit `0495410`).** Backup em `/root/backups-altleadflow/onda2-20261207/` (banco e as duas configurações do nginx).

Conferido em produção: os 2 quizzes publicados carregam (o da Sossae também no subdomínio); cabeçalhos em `/login` e `/f/`; `/login` no subdomínio responde 302; o visitante não lê `settings` nem `quiz_versions`; gravação anônima de evento e resposta funciona (testada e desfeita); `server: nginx` sem versão; painel abre logado em `/quizzes`; nenhum erro no log do app nos 10 min seguintes.
Origem: [auditoria-seguranca-2026-12-06.md](auditoria-seguranca-2026-12-06.md), onda 2 (SEG-01, 02, 07, 11).

## O que mudou

| Achado | Antes | Agora |
|---|---|---|
| SEG-01/02 HTML do autor | `customHtml` entrava cru na página, no endereço do painel | iframe `sandbox` sem `allow-same-origin`, no player e no editor |
| SEG-01/02 scripts do autor | "Script customizado" e "Script no clique" rodavam no endereço do painel | rodam **só** no subdomínio da empresa; no domínio principal são ignorados |
| Sessão no subdomínio | era possível entrar no painel por `empresa.altleadflow.com.br` | o painel redireciona ao domínio principal e nenhum login é guardado no subdomínio |
| SEG-07 leitura anônima | visitante lia todas as colunas dos quizzes publicados | recebe pela função `quiz_publico`, só com o que a página mostra |
| SEG-11 cabeçalhos | nenhum | HSTS, nosniff, Referrer-Policy, CSP (`object-src`, `base-uri`) e bloqueio de iframe no painel |

Achados fora do relatório, corrigidos junto:

- Endereço de vídeo `javascript:` ou `data:` virava `<iframe src>` na página.
- `redirect_url` do formulário, link da marca, cards com link e redes sociais aceitavam qualquer esquema.
- ID de pixel ia para o endereço do script sem conferência de formato.
- **O link do quiz no subdomínio não abre para visitante hoje** (medido em produção, só leitura: no domínio principal o título carrega; em `sossae.altleadflow.com.br` sai o título genérico). A função nova resolve.

## Como foi testado

- 2.736 testes passam; 1 falha anterior (`/whatsapp`, `renderizacao.test.tsx`). `tsc` sem erros.
- Banco local com o esquema real: [e2e-seguranca-onda2.sh](../scripts/ensaio-local/e2e-seguranca-onda2.sh), 14/14. Roteiro da onda 1 segue 55/55.
- App compilado (`node-server`, como na VPS) contra o banco local:
  - cabeçalhos conferidos em `/login`, `/q/` e `/f/`;
  - `/login` no subdomínio responde 302 para o domínio principal;
  - script do autor presente só no subdomínio da própria empresa;
  - script dentro do HTML do autor não alcançou a página;
  - visitante concluiu o quiz (eventos e resposta gravados); `?preview=1` sem login mostra o publicado.

**Não testado:** o "Script no clique" executando num subdomínio dentro do navegador (a regra é coberta por teste de unidade); formulário com redirecionamento no navegador; chat e formulários incorporados em site de terceiro.

## O que muda para quem usa

- Medido em 07/12: nenhum quiz publicado usa script, HTML próprio ou webhook.
- Quem quiser script personalizado precisa de subdomínio e do link do subdomínio. O código de incorporação continua apontando para o domínio principal, onde script não roda. Pixel do Meta e Google Ads por ID seguem funcionando nos dois.
- Quem hoje entra no painel por um subdomínio vai ser levado a `altleadflow.com.br` e fazer login lá.
- HTML próprio não herda mais o CSS nem as fontes da página; links dele abrem em nova aba.

## Fora desta onda

- CSP de `script-src`: pixels e GTM exigem desenho próprio; não incluído.
- Os cabeçalhos valem para as páginas do app. Arquivos estáticos e `supabase-api` não passam por eles.
- Qualquer membro ainda edita os scripts. Com o subdomínio sem login, o script não alcança sessão do painel (conclusão).
- Certificado coringa dos subdomínios vence em 19/01/2027; não conferi se renova sozinho.

## Roteiro usado na publicação

Ordem obrigatória:

1. Backup do banco.
2. Migração `20261207100000_onda2_quiz_publico.sql` (só acrescenta a função).
3. Deploy do app.
4. Conferir que o quiz publicado abre.
5. Migração `20261207100100_onda2_fecha_leitura_anonima.sql` (fecha a leitura; antes do deploy ela derrubaria os quizzes).
6. nginx: `server_tokens off;` só nos blocos do altleadflow, com `nginx -t` antes de recarregar.

**Como desfazer:** `grant select on public.quiz_funnels, public.quiz_versions to anon;` e voltar o build anterior.
