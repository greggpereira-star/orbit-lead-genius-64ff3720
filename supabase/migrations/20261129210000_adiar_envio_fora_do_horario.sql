-- Mensagem automática fora do horário passa a ESPERAR em vez de ser descartada.
--
-- MEDIDO em 29/11/2026: a ação voltava "pulada" e o job terminava; quem chegava à noite
-- nunca recebia a mensagem. Agora o job fica pendente com `run_after` na abertura da janela.
--
-- ORDEM: rodar isto ANTES de publicar o código (a coluna é nova; o código antigo a ignora).

begin;

alter table public.automation_jobs add column if not exists run_after timestamptz;

create or replace function public.reservar_jobs_de_automacao(p_limite integer default 25)
returns setof public.automation_jobs
language sql
security definer
set search_path to 'public'
as $$
  update public.automation_jobs j
     set status = 'running',
         attempts = j.attempts + 1,
         started_at = now()
   where j.id in (
     select id from public.automation_jobs
      where status = 'pending' and attempts < 4
        and (run_after is null or run_after <= now())
      order by created_at
      limit greatest(1, least(p_limite, 100))
      for update skip locked
   )
  returning j.*;
$$;

commit;
