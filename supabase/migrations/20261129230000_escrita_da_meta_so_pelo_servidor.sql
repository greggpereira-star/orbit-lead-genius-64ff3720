-- Configuração da captação da Meta só muda pelo servidor, que confere o papel.
--
-- MEDIDO em 29/11/2026: o papel `authenticated` tinha INSERT/UPDATE/DELETE em
-- `meta_form_mappings` e `meta_lead_import_jobs`, e UPDATE em `meta_lead_forms`. A RLS só barrava
-- o usuário de leitura: um membro comum apontava o webhook externo pela API, sem passar pela
-- conferência de dono/administrador. A tela só LÊ essas tabelas; quem grava é o servidor.

begin;

revoke insert, update, delete on public.meta_form_mappings from authenticated, anon;
revoke insert, update, delete on public.meta_lead_import_jobs from authenticated, anon;
revoke insert, update, delete on public.meta_lead_forms from authenticated, anon;

commit;
