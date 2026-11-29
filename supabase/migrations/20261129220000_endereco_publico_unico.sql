-- O endereço público (/q/… e /f/…) passa a ser de uma empresa só.
--
-- Os índices eram únicos por empresa. No domínio principal, dois quizzes publicados com o
-- mesmo nome derrubavam os dois links, e `form_publico`/`form_submit_publico` escolhiam um
-- formulário qualquer (`limit 1`) — o lead podia cair na empresa errada. Em 29/11/2026 não
-- havia repetição em produção.
--
--   quiz: se o nome já é de outra empresa, ganha sufixo (a tela de ajustes já promete isso);
--   formulário: recusa, porque o construtor continua mostrando o que a pessoa digitou;
--   nos dois: endereço com formato de id é recusado, pois `form_publico` também casa por id.

begin;

create or replace function public.endereco_publico_unico()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_base text := new.slug;
  v_slug text := new.slug;
  v_n int := 1;
begin
  if tg_op = 'UPDATE' and new.slug is not distinct from old.slug then
    return new;
  end if;

  if lower(btrim(new.slug)) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception 'Este endereço é reservado. Escolha outro.' using errcode = '23514';
  end if;

  -- Duas gravações simultâneas do mesmo nome entram em fila.
  perform pg_advisory_xact_lock(hashtextextended('endereco:' || tg_table_name || ':' || v_base, 0));

  if tg_table_name = 'forms' then
    if exists (select 1 from forms f where f.slug = new.slug and f.company_id <> new.company_id and f.id <> new.id) then
      raise exception 'Este slug já está em uso. Por favor, escolha outro.' using errcode = '23505';
    end if;
  else
    -- Repetição dentro da própria empresa continua barrada pelo índice que já existia.
    while exists (
      select 1 from quiz_funnels q
       where q.slug = v_slug and q.id <> new.id
         and (q.company_id <> new.company_id or v_slug <> v_base)
    ) loop
      v_n := v_n + 1;
      v_slug := v_base || '-' || v_n;
    end loop;
    new.slug := v_slug;
  end if;

  return new;
end;
$$;

revoke all on function public.endereco_publico_unico() from public, anon, authenticated;

drop trigger if exists forms_endereco_publico on public.forms;
create trigger forms_endereco_publico
  before insert or update of slug on public.forms
  for each row execute function public.endereco_publico_unico();

drop trigger if exists quiz_endereco_publico on public.quiz_funnels;
create trigger quiz_endereco_publico
  before insert or update of slug on public.quiz_funnels
  for each row execute function public.endereco_publico_unico();

-- A garantia final, independente do gatilho.
create unique index if not exists forms_slug_unico on public.forms (slug);
create unique index if not exists quiz_funnels_slug_unico on public.quiz_funnels (slug);

commit;
