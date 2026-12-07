# Auditoria de segurança, onda 1: correções (06/12/2026)

Estado: **publicado em produção (commit `27ae043`)**, depois de testado no ambiente local. Não conferidos em produção: chat do site, conexão da Meta e aviso de permissão para atendente.
Origem: [auditoria-seguranca-2026-12-06.md](auditoria-seguranca-2026-12-06.md), onda 1 (SEG-04, 05, 06, 13, 14, 15, 19, 20, 21, 23).

## Como foi testado

- **Banco:** base local com o esquema real da produção (só estrutura, copiado em leitura), migração aplicada em cima. Roteiro: [e2e-seguranca-onda1.sh](../scripts/ensaio-local/e2e-seguranca-onda1.sh). Cada caso roda numa transação com ROLLBACK, com o papel e o usuário certos.
  - **Antes da migração** (`--antes`): as brechas da auditoria se reproduziram (tabela abaixo).
  - **Depois:** 55 casos, 55 corretos, 0 falhas.
- **Chat pelo caminho real:** PostgREST local recebendo as mesmas chamadas que o widget faz (abrir conversa, mandar mensagem, avaliar) e as três tentativas de ataque.
- **Código:** testes novos em `src/lib/seguranca/onda1.test.ts`, `src/lib/mapeamentoDaEmpresa.test.ts` e `src/modules/quiz/lib/textoDaMensagem.test.ts`.

## O que mudou, por achado

| Achado | Antes (medido no banco local com o esquema real) | Agora |
|---|---|---|
| SEG-04 alterar a empresa | atendente e visualizador alteravam `companies` | só dono e administrador (política `so_dono_e_admin_alteram_a_empresa`) |
| SEG-19 empresa nova | qualquer logado inseria em `companies` | só pela função `get_or_create_company` (continua criando) |
| SEG-05 integrações e roteamento | atendente alterava, criava e apagava em `integrations`, `oauth_connections`, `integration_webhooks`, `cvcrm_integrations`, `routing_configs`, `routing_members` | escrita só de dono e administrador (política RESTRITIVA); atendente continua lendo |
| SEG-19 registros | logado gravava erro, log, resposta de formulário, sessão e visita em nome de **outra empresa**, e erro em nome de outro usuário | só da própria empresa (e em nome de si mesmo) |
| SEG-15 chat | visitante mudava `status`, `assigned_to`, `lead_id`, contadores; abria conversa já encerrada ou com responsável | visitante só abre a conversa com os próprios dados e só atualiza avaliação e o contador dele; mensagem continua subindo a conversa |
| SEG-20 opções de formulário | UUID de opção da empresa B mandado pela empresa A **sequestrava a opção** (mudava `company_id` e `form_id`) | vira opção nova na A; a da B fica intacta |
| SEG-20 profundidade do lead | anônimo consultava a profundidade de qualquer lead | só servidor e membros da empresa do lead (NULL para os demais) |
| SEG-20 `tem_recurso` | qualquer logado consultava o plano de qualquer empresa | só o servidor |
| SEG-06 retorno da Meta | `completeMetaOAuth` sem login | exige sessão, exige que quem volta seja quem começou, `state` de uso único |
| SEG-13 webhook do quiz | `127.0.0.1.nip.io` passava | o nome do host é resolvido e qualquer endereço interno recusa o disparo |
| SEG-14 texto do WhatsApp | `nome` e `variaveis` vinham do corpo da requisição | saem do lead gravado e do schema publicado; sem links nem quebras de linha |
| SEG-21 `whatsapp-click` | a resposta devolvia `leadId` e o status do Pixel | a resposta só tem o link do WhatsApp, `traceId` e `eventId` |
| SEG-23 mapeamento de formulário | aceitava etapa, responsável e funil de outra empresa | confere tudo contra a empresa antes de gravar (inclusive as regras de qualificação) |

## Decisões e o que ficou de fora

1. **`resolve_entry_stage` e `pontuar_formulario` não foram fechadas.** O formulário público e o quiz (visitante anônimo) passam por elas dentro de funções do banco; conferir usuário ali quebraria a captura. Devolvem só o id de uma etapa e uma nota.
2. **Domínio permitido do chat (parte do SEG-15) continua só no navegador.** O chat roda num iframe da própria aplicação, então o cabeçalho de origem nunca é o site do cliente; não dá para conferir no servidor por esse caminho.
3. **SEG-14 reduz, não zera.** O texto que o respondente digitou no próprio quiz ainda entra na mensagem dele (agora sem links). Quem completar o quiz com o telefone de outra pessoa ainda recebe a mensagem da faixa naquele número; isso é limite do desenho (não há confirmação do telefone) e pertence à onda 4 (limite de taxa e verificação).
4. **SEG-13 herda a lacuna do SEG-12 (IPv6 mapeado, onda 4).** A resolução de DNS usa o mesmo filtro de `redeSegura.server.ts`, que ainda deixa passar `[::ffff:127.0.0.1]`.
5. **SEG-06: `state` de uso único fica na memória do processo.** Um reinício do app esvazia a lista; o código do Facebook também só troca uma vez, então o risco restante é pequeno.
6. **Atendente e visualizador continuam vendo as telas de configuração.** Ao salvar, recebem o aviso de permissão. Onde o banco só ignora a gravação sem dar erro (empresa), a tela agora confere se alguma linha mudou e avisa (modo de ensaio e domínios do chat). Esconder as telas por papel é melhoria de interface, fora da onda.
7. **`form_events.tenant_id` aponta para `profiles`, não para `companies`**, e a tabela não tem uso no app (0 linhas). A política nova (`check_membership(tenant_id)`) segue a política de leitura que já existia.

## Roteiro usado na publicação

1. Backup do banco antes (`/root/backups-altleadflow`).
2. Aplicar a migração `20261206100000_onda1_seguranca.sql` (ela é transacional e só estreita acesso).
3. Deploy do app (`altflow-deploy`).
4. Conferir em produção, só leitura: o app abre; `get_or_create_company` segue funcionando; um membro `member` recebe aviso ao salvar integração; o chat do site abre conversa e recebe a avaliação.

**Como desfazer:** a migração só remove políticas permissivas de inserção e soma políticas restritivas. Para voltar, apagar as políticas `so_admin_escreve_*`, `so_dono_e_admin_alteram_a_empresa` e `membro_registra_*`, recriar as antigas (nomes e definições estão em [auditoria-seguranca-2026-12-06.md](auditoria-seguranca-2026-12-06.md) e no esquema de produção) e devolver as concessões de coluna ao papel `anon` em `chat_conversations`.

## Risco para quem usa hoje

- Hoje só há 2 vínculos de empresa em produção, ambos de dono (medido em 06/12), então nenhum atendente perde acesso no dia da publicação.
- Quem for adicionado como atendente depois não altera mais integrações, CV CRM, webhooks nem roteamento: precisa de um administrador. É a intenção do achado.
