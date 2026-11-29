-- Lead da Meta que falhou passa a ser repetido, com espera crescente e limite de tentativas.
--
-- A rota de reprocessamento nunca foi agendada: o que falhava ficava parado até alguém
-- apertar o botão. A repetição agora roda no agendador de automação, que já existe.
--
-- ORDEM: rodar ANTES de publicar o código (colunas novas; o código antigo as ignora).

begin;

alter table public.meta_lead_events add column if not exists attempts integer not null default 0;
alter table public.meta_lead_events add column if not exists next_attempt_at timestamptz;

commit;
