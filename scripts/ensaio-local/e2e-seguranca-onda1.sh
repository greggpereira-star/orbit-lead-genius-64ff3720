#!/usr/bin/env bash
#
# Ensaio da onda 1 da auditoria de segurança (06/12/2026), SÓ no banco local do
# ensaio (127.0.0.1:54329). Cada caso roda numa transação que termina em
# ROLLBACK, com o papel e o usuário certos, e diz se a operação foi permitida
# ou negada. Compara com o esperado DEPOIS da migração
# `20261206100000_onda1_seguranca.sql`.
#
#   ./scripts/ensaio-local/e2e-seguranca-onda1.sh            # confere o esperado de depois
#   ./scripts/ensaio-local/e2e-seguranca-onda1.sh --antes    # mostra o que a base antiga permitia
#
set -uo pipefail
export LC_ALL=en_US.UTF-8
PGB="$(brew --prefix postgresql@16)/bin"
DB="${ENSAIO_DB:-leadflow_ensaio}"
ps() { "$PGB/psql" -h 127.0.0.1 -p "${PGPORT:-54329}" -U postgres -d "$DB" -At -v ON_ERROR_STOP=1 "$@"; }
MODO="depois"; [ "${1:-}" = "--antes" ] && MODO="antes"

A=aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa; B=bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb
DONO=a0000000-0000-0000-0000-000000000001; ADM=a0000000-0000-0000-0000-000000000002
ATEND=a0000000-0000-0000-0000-000000000003; VIS=a0000000-0000-0000-0000-000000000004
DONOB=b0000000-0000-0000-0000-000000000001
LEADA=1ead000a-0000-0000-0000-000000000001; LEADB=1ead000b-0000-0000-0000-000000000001
FORMA=f0a00000-0000-0000-0000-000000000001; FORMB=f0b00000-0000-0000-0000-000000000001
CAMPOA=ca0a0000-0000-0000-0000-000000000001; CAMPOB=ca0b0000-0000-0000-0000-000000000001
OPCAOB=0b0b0000-0000-0000-0000-000000000001
SESSA=5e55000a-0000-0000-0000-000000000001; SESSB=5e55000b-0000-0000-0000-000000000001
CONVA=c0a00000-0000-0000-0000-000000000001

# --- semente (idempotente; é um banco descartável) ---
ps -q <<SQL >/dev/null
insert into auth.users(id) values ('$DONO'),('$ADM'),('$ATEND'),('$VIS'),('$DONOB') on conflict do nothing;
-- form_events.tenant_id aponta para profiles (a tabela não tem uso no app); sem estas linhas o teste bateria na chave estrangeira, não na política.
insert into auth.users(id) values ('$A'),('$B') on conflict do nothing;
insert into profiles(id,email) values ('$A','empresa-a@ensaio.invalid'),('$B','empresa-b@ensaio.invalid') on conflict do nothing;
insert into companies(id,name,slug) values ('$A','Empresa A','empresa-a-ensaio'),('$B','Empresa B','empresa-b-ensaio') on conflict do nothing;
insert into memberships(company_id,user_id,role) select '$A','$DONO','owner' where not exists (select 1 from memberships where company_id='$A' and user_id='$DONO');
insert into memberships(company_id,user_id,role) select '$A','$ADM','admin' where not exists (select 1 from memberships where company_id='$A' and user_id='$ADM');
insert into memberships(company_id,user_id,role) select '$A','$ATEND','member' where not exists (select 1 from memberships where company_id='$A' and user_id='$ATEND');
insert into memberships(company_id,user_id,role) select '$A','$VIS','viewer' where not exists (select 1 from memberships where company_id='$A' and user_id='$VIS');
insert into memberships(company_id,user_id,role) select '$B','$DONOB','owner' where not exists (select 1 from memberships where company_id='$B' and user_id='$DONOB');
insert into leads(id,company_id,name) values ('$LEADA','$A','Lead A'),('$LEADB','$B','Lead B') on conflict do nothing;
insert into forms(id,company_id,name,slug) values ('$FORMA','$A','Form A','form-a-ensaio'),('$FORMB','$B','Form B','form-b-ensaio') on conflict do nothing;
insert into form_fields(id,form_id,company_id,label,name,type) values ('$CAMPOA','$FORMA','$A','Campo A','campo_a','select'),('$CAMPOB','$FORMB','$B','Campo B','campo_b','select') on conflict do nothing;
insert into form_field_options(id,company_id,form_id,field_id,label,value,sort_order) values ('$OPCAOB','$B','$FORMB','$CAMPOB','Original da B','original_b',0) on conflict do nothing;
update form_field_options set label='Original da B', company_id='$B', form_id='$FORMB', field_id='$CAMPOB' where id='$OPCAOB';
insert into sessions(id,company_id,visitor_id) values ('$SESSA','$A','v-a'),('$SESSB','$B','v-b') on conflict do nothing;
insert into routing_configs(id,company_id) values ('c0f10000-0000-0000-0000-00000000000a','$A') on conflict do nothing;
insert into routing_members(id,config_id,company_id,user_id) values ('c0f20000-0000-0000-0000-00000000000a','c0f10000-0000-0000-0000-00000000000a','$A','$ATEND') on conflict do nothing;
insert into integrations(id,company_id,provider) values ('10100000-0000-0000-0000-00000000000a','$A','meta') on conflict do nothing;
insert into integration_webhooks(id,company_id,provider) values ('10200000-0000-0000-0000-00000000000a','$A','teste') on conflict do nothing;
insert into oauth_connections(id,company_id,provider,access_token) values ('10300000-0000-0000-0000-00000000000a','$A','meta','x') on conflict do nothing;
insert into cvcrm_integrations(id,company_id,cvcrm_base_url,api_user,api_token) values ('10400000-0000-0000-0000-00000000000a','$A','https://x.invalid','u','t') on conflict do nothing;
insert into chat_conversations(id,company_id,visitor_id) values ('$CONVA','$A','vis-semente') on conflict do nothing;
SQL
[ $? -eq 0 ] || { echo "semente falhou"; exit 2; }

ok=0; falhou=0
# caso <nome> <papel> <usuario|-> <esperado: permitido|negado> <sql que devolve contagem de linhas>
caso() {
  local nome="$1" papel="$2" quem="$3" esperado="$4" sql="$5"
  local pre="set local role $papel;"
  [ "$quem" != "-" ] && pre="$pre select set_config('request.jwt.claim.sub','$quem',true), set_config('request.jwt.claim.role','$papel',true);"
  [ "$papel" = "anon" ] && pre="$pre select set_config('request.headers','{\"x-visitor-id\":\"vis-1\"}',true);"
  local saida; saida="$(ps -q -c "begin; $pre $sql; rollback;" 2>&1 | grep -v '^$' | tail -1)"
  local real="negado"
  [[ "$saida" =~ ^[0-9]+$ ]] && [ "$saida" -gt 0 ] && real="permitido"
  local alvo="$esperado"
  if [ "$MODO" = "antes" ]; then printf '%-72s %s\n' "$nome" "$real"; return; fi
  if [ "$real" = "$alvo" ]; then ok=$((ok+1)); printf '  ok   %s\n' "$nome"
  else falhou=$((falhou+1)); printf '  FALHA %s (esperado %s, deu %s) %s\n' "$nome" "$alvo" "$real" "$saida"; fi
}
conta() { echo "with r as ($1 returning 1) select count(*) from r"; }

echo "== SEG-04 · alterar a empresa"
U="update companies set conversion_dry_run = conversion_dry_run where id='$A'"
caso "atendente altera a empresa"                authenticated $ATEND negado     "$(conta "$U")"
caso "visualizador altera a empresa"             authenticated $VIS   negado     "$(conta "$U")"
caso "administrador altera a empresa"            authenticated $ADM   permitido  "$(conta "$U")"
caso "dono altera a empresa"                     authenticated $DONO  permitido  "$(conta "$U")"
caso "dono de OUTRA empresa altera a empresa"    authenticated $DONOB negado     "$(conta "$U")"

echo "== SEG-19 · empresa nova só pela função"
caso "logado insere empresa direto"              authenticated $DONOB negado "$(conta "insert into companies(name,slug) values ('Lixo','lixo-ensaio-1')")"
caso "get_or_create_company segue criando"       authenticated $DONOB permitido "select count(*) from get_or_create_company('Nova','nova-ensaio-1','$DONOB')"

echo "== SEG-05 · escrita de integrações e roteamento só para dono e administrador"
for par in \
  "integrations|update integrations set provider = provider where company_id='$A'" \
  "oauth_connections|update oauth_connections set provider = provider where company_id='$A'" \
  "integration_webhooks|update integration_webhooks set provider = provider where company_id='$A'" \
  "cvcrm_integrations|update cvcrm_integrations set api_user = api_user where company_id='$A'" \
  "routing_configs|update routing_configs set is_active = is_active where company_id='$A'" \
  "routing_members|update routing_members set user_id = user_id where company_id='$A'"; do
  t="${par%%|*}"; s="${par#*|}"
  caso "atendente altera $t"      authenticated $ATEND negado    "$(conta "$s")"
  caso "administrador altera $t"  authenticated $ADM   permitido "$(conta "$s")"
done
caso "atendente cria integração"   authenticated $ATEND negado    "$(conta "insert into integrations(company_id,provider) values ('$A','google')")"
caso "administrador cria integração" authenticated $ADM  permitido "$(conta "insert into integrations(company_id,provider) values ('$A','google')")"
caso "atendente apaga webhook"     authenticated $ATEND negado    "$(conta "delete from integration_webhooks where company_id='$A'")"
caso "atendente ainda LÊ integrações" authenticated $ATEND permitido "select count(*) from integrations where company_id='$A'"

echo "== SEG-19 · logs e rastreio no escopo de quem grava"
caso "logs: erro de outra empresa"          authenticated $ATEND negado    "$(conta "insert into error_logs(company_id,error_message) values ('$B','x')")"
caso "logs: erro da própria empresa"        authenticated $ATEND permitido "$(conta "insert into error_logs(company_id,user_id,error_message) values ('$A','$ATEND','x')")"
caso "logs: erro em nome de outro usuário"  authenticated $ATEND negado    "$(conta "insert into error_logs(company_id,user_id,error_message) values ('$A','$DONO','x')")"
caso "logs: log de sistema de outra empresa" authenticated $ATEND negado   "$(conta "insert into system_logs(company_id,level,message) values ('$B','error','x')")"
caso "logs: log de sistema da própria"      authenticated $ATEND permitido "$(conta "insert into system_logs(company_id,level,message) values ('$A','error','x')")"
caso "evento de formulário de outra empresa" authenticated $ATEND negado   "$(conta "insert into form_events(tenant_id,event_name) values ('$B','view')")"
caso "evento de formulário da própria"      authenticated $ATEND permitido "$(conta "insert into form_events(tenant_id,event_name) values ('$A','view')")"
caso "resposta de formulário de outra empresa" authenticated $ATEND negado "$(conta "insert into form_submissions(company_id,form_id,answers) values ('$B','$FORMB','{}')")"
caso "resposta de formulário da própria"    authenticated $ATEND permitido "$(conta "insert into form_submissions(company_id,form_id,answers) values ('$A','$FORMA','{}')")"
caso "sessão de outra empresa"              authenticated $ATEND negado    "$(conta "insert into sessions(company_id,visitor_id) values ('$B','x')")"
caso "sessão da própria empresa"            authenticated $ATEND permitido "$(conta "insert into sessions(company_id,visitor_id) values ('$A','x')")"
caso "visita em sessão de outra empresa"    authenticated $ATEND negado    "$(conta "insert into page_views(session_id,url) values ('$SESSB','/x')")"
caso "visita em sessão da própria empresa"  authenticated $ATEND permitido "$(conta "insert into page_views(session_id,url) values ('$SESSA','/x')")"

echo "== SEG-15 · visitante do chat"
V="vis-1"
caso "visitante abre conversa"                       anon - permitido "$(conta "insert into chat_conversations(company_id,visitor_id,visitor_name,page_url) values ('$A','$V','Ana','/p')")"
caso "visitante abre conversa já como 'closed'"      anon - negado    "$(conta "insert into chat_conversations(company_id,visitor_id,status) values ('$A','$V','closed')")"
caso "visitante abre conversa com responsável"       anon - negado    "$(conta "insert into chat_conversations(company_id,visitor_id,assigned_to) values ('$A','$V','$ATEND')")"
caso "visitante abre conversa em nome de outro visitante" anon - negado "$(conta "insert into chat_conversations(company_id,visitor_id) values ('$A','outro-visitante')")"
ps -q -c "update chat_conversations set visitor_id='vis-1' where id='$CONVA'" >/dev/null
caso "visitante encerra a própria conversa"          anon - negado    "$(conta "update chat_conversations set status='closed' where id='$CONVA'")"
caso "visitante troca o responsável"                 anon - negado    "$(conta "update chat_conversations set assigned_to='$ATEND' where id='$CONVA'")"
caso "visitante troca o lead da conversa"            anon - negado    "$(conta "update chat_conversations set lead_id='$LEADB' where id='$CONVA'")"
caso "visitante zera o contador do atendente"        anon - negado    "$(conta "update chat_conversations set unread_agent=0 where id='$CONVA'")"
caso "visitante avalia a conversa"                   anon - permitido "$(conta "update chat_conversations set rating=5, rating_comment='ótimo', rated_at=now() where id='$CONVA'")"
caso "visitante manda mensagem" anon - permitido "$(conta "insert into chat_messages(conversation_id,company_id,sender_type,content) values ('$CONVA','$A','visitor','oi')")"
ps -q -c "update chat_conversations set unread_agent=0, last_message_at='2000-01-01' where id='$CONVA'" >/dev/null
caso "mensagem do visitante soma ao contador do atendente" anon - permitido "insert into chat_messages(conversation_id,company_id,sender_type,content) values ('$CONVA','$A','visitor','oi'); select count(*) from chat_conversations c where c.id='$CONVA' and c.unread_agent = 1 and c.last_message_at > '2001-01-01'"
caso "atendente ainda atribui e encerra"             authenticated $ATEND permitido "$(conta "update chat_conversations set assigned_to='$ATEND', status='pending' where id='$CONVA'")"

echo "== SEG-20 · funções"
# a opção da empresa B não pode ser tomada por quem manda o id dela
OPT="[{\"field_id\":\"$CAMPOA\",\"options\":[{\"id\":\"$OPCAOB\",\"label\":\"Sequestrada\",\"value\":\"x\"}]}]"
ps -q -c "begin; set local role authenticated; select set_config('request.jwt.claim.sub','$ATEND',true); select save_form_options_batch_v1('$FORMA','$A','$OPT'::jsonb); commit;" >/dev/null 2>&1
caso "opção da empresa B continua da B, com o texto original" postgres - permitido "select count(*) from form_field_options where id='$OPCAOB' and company_id='$B' and form_id='$FORMB' and label='Original da B'"
caso "a empresa A ganhou a opção como linha nova"             postgres - permitido "select count(*) from form_field_options where company_id='$A' and form_id='$FORMA' and label='Sequestrada'"
ps -q -c "delete from form_field_options where company_id='$A' and form_id='$FORMA'" >/dev/null
caso "anônimo consulta a profundidade de um lead"       anon - negado "select count(*) from (select profundidade_maxima_do_lead('$LEADA') as p) x where p is not null"
caso "membro consulta a profundidade do lead da própria empresa" authenticated $ATEND permitido "select count(*) from (select profundidade_maxima_do_lead('$LEADA') as p) x where p is not null"
caso "membro consulta a profundidade do lead de OUTRA empresa"   authenticated $ATEND negado    "select count(*) from (select profundidade_maxima_do_lead('$LEADB') as p) x where p is not null"
caso "logado consulta o plano de uma empresa (tem_recurso)"      authenticated $ATEND negado    "select count(*) from (select tem_recurso('$B','leads') as p) x where p is not null"
caso "servidor (service_role) consulta tem_recurso"              service_role - permitido "select count(*) from (select tem_recurso('$A','leads') as p) x where p is not null"

if [ "$MODO" = "depois" ]; then echo; echo "resultado: $ok ok · $falhou com falha"; [ "$falhou" -eq 0 ]; fi
