-- Vínculo de usuário com empresa só nasce no banco ou no servidor.
--
-- MEDIDO em produção em 29/11/2026: `memberships` tinha três políticas de INSERT que conferiam
-- apenas `auth.uid() = user_id`, e o papel `authenticated` tinha o privilégio de INSERT. Qualquer
-- conta logada podia se inscrever como "owner" de qualquer empresa pela API, e o id da empresa é
-- público (quiz publicado e widget). O cadastro de novas contas está aberto.
--
-- Quem cria vínculo continua funcionando: `get_or_create_company` e o convite são SECURITY DEFINER,
-- e as telas de equipe usam o servidor (service_role).
--
-- ORDEM: publicar primeiro o código que não faz mais INSERT pelo navegador; só então rodar isto.

begin;

drop policy if exists "Users can create their own membership" on public.memberships;
drop policy if exists "Users can create their own memberships" on public.memberships;
drop policy if exists "Users can insert memberships during onboarding" on public.memberships;

revoke insert, update, delete on public.memberships from authenticated, anon;

commit;
