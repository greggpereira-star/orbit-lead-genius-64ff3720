-- Onda 2 da auditoria de segurança, parte 2 (SEG-07). Aplicar DEPOIS do deploy:
-- o app antigo lê as tabelas direto e pararia de abrir os quizzes públicos.
--
-- Ficam as quatro colunas que as políticas de gravação do visitante consultam
-- (quiz_events e quiz_submissions conferem se o funil está publicado).
revoke select on public.quiz_funnels from anon;
grant select (id, company_id, status, published_version_id) on public.quiz_funnels to anon;
revoke select on public.quiz_versions from anon;

notify pgrst, 'reload schema';

-- Para desfazer:
--   grant select on public.quiz_funnels, public.quiz_versions to anon;
