#!/usr/bin/env bash
#
# Ensaio da onda 2 (SEG-07), SÓ no banco local do ensaio (127.0.0.1:54329).
# Exige as migrações 20261207100000 e 20261207100100 aplicadas.
#
#   ./scripts/ensaio-local/e2e-seguranca-onda2.sh
#
set -uo pipefail
export LC_ALL=en_US.UTF-8
PGB="$(brew --prefix postgresql@16)/bin"
DB="${ENSAIO_DB:-leadflow_ensaio}"
sql() { "$PGB/psql" -h 127.0.0.1 -p "${PGPORT:-54329}" -U postgres -d "$DB" -At -v ON_ERROR_STOP=1 "$@"; }

A=aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa; B=bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb
Q=0e000000-0000-0000-0000-0000000000a1; V=0e000000-0000-0000-0000-0000000000b1
R=0e000000-0000-0000-0000-0000000000a2

sql -q <<SQL >/dev/null || { echo "semente falhou"; exit 2; }
insert into companies(id,name,slug) values ('$A','Empresa A','empresa-a-ensaio'),('$B','Empresa B','empresa-b-ensaio') on conflict do nothing;
update companies set subdomain='ensaio-a' where id='$A';
update companies set subdomain='ensaio-b' where id='$B';
insert into quiz_funnels(id,company_id,name,slug,status) values ('$Q','$A','Quiz de ensaio','quiz-onda2','draft'),('$R','$A','Rascunho','rascunho-onda2','draft') on conflict do nothing;
insert into quiz_versions(id,quiz_id,company_id,version,schema) values ('$V','$Q','$A',1,'{"blocks":[{"id":"b1","type":"custom","title":"Olá","customHtml":"<h2>HTML do autor</h2><script>try{parent.localStorage.length;document.title=1}catch(e){document.body.insertAdjacentHTML(\"beforeend\",\"<p>isolado</p>\")}</script>"}],"results":[]}') on conflict do nothing;
update quiz_funnels set status='published', published_version_id='$V', settings='{"seo_title":"Título","custom_head_script":"window.__doCliente=1","webhook_url":"https://segredo.invalid/x","score_tiers":[{"id":"t","label":"x","minPercent":0,"whatsappTemplate":"texto interno"}],"default_stage_id":""}' where id='$Q';
SQL

ok=0; falhou=0
confere() { # nome esperado obtido
  if [ "$2" = "$3" ]; then ok=$((ok+1)); echo "ok    $1"; else falhou=$((falhou+1)); echo "FALHA $1 (esperado: $2 · obtido: $3)"; fi
}
anon() { sql -q -c "begin; set local role anon; $1; rollback;" 2>&1 | tail -1; }
negado() { case "$(anon "$1")" in *"permission denied"*|*"row-level security"*|*"LINE"*|*"^"*) echo negado;; *) echo permitido;; esac; }

confere "anon não lê settings do funil"        negado "$(negado "select settings from quiz_funnels")"
confere "anon não lê o funil inteiro"          negado "$(negado "select * from quiz_funnels")"
confere "anon não lê o nome do funil"          negado "$(negado "select name from quiz_funnels")"
confere "anon não lê versões"                  negado "$(negado "select schema from quiz_versions")"
confere "função entrega o quiz publicado"      "Quiz de ensaio" "$(anon "select quiz_publico('quiz-onda2')->'quiz'->>'name'")"
confere "função entrega os blocos"             "1" "$(anon "select jsonb_array_length(quiz_publico('quiz-onda2')->'schema'->'blocks')")"
confere "settings só com chaves exibíveis"     "custom_head_script,seo_title" "$(anon "select string_agg(k, ',' order by k) from jsonb_object_keys(quiz_publico('quiz-onda2')->'quiz'->'settings') k")"
confere "rascunho não sai"                     "" "$(anon "select quiz_publico('rascunho-onda2')")"
confere "subdomínio da própria empresa"        "Quiz de ensaio" "$(anon "select quiz_publico('quiz-onda2','ensaio-a')->'quiz'->>'name'")"
confere "subdomínio de OUTRA empresa não serve" "" "$(anon "select quiz_publico('quiz-onda2','ensaio-b')")"
confere "subdomínio inexistente não serve"     "" "$(anon "select quiz_publico('quiz-onda2','nao-existe')")"
confere "visitante ainda grava evento"         permitido "$(negado "insert into quiz_events(quiz_id,company_id,event_type) values ('$Q','$A','step_view')")"
confere "visitante ainda grava resposta"       permitido "$(negado "insert into quiz_submissions(quiz_id,company_id,answers) values ('$Q','$A','{}')")"
confere "evento em rascunho continua negado"   negado "$(negado "insert into quiz_events(quiz_id,company_id,event_type) values ('$R','$A','step_view')")"

echo "---- $ok certos, $falhou falhas"
[ $falhou -eq 0 ]
