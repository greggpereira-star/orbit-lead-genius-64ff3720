-- Onda 2 da auditoria de segurança, parte 1 (SEG-07). Aplicar ANTES do deploy.
-- Só acrescenta: o app atual continua funcionando depois dela.
--
-- O visitante passa a receber o quiz por esta função, que devolve apenas o que a
-- página mostra. Chaves de `settings` fora da lista (webhook_url, score_tiers
-- com os textos de WhatsApp, default_stage_id, custom_domain) não saem.
create or replace function public.quiz_publico(p_slug text, p_subdominio text default null)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'quiz', jsonb_build_object(
      'id', q.id,
      'company_id', q.company_id,
      'name', q.name,
      'slug', q.slug,
      'status', q.status,
      'published_version_id', q.published_version_id,
      'settings', coalesce((
        select jsonb_object_agg(s.chave, s.valor)
          from jsonb_each(case when jsonb_typeof(q.settings) = 'object' then q.settings else '{}'::jsonb end)
               as s(chave, valor)
         where s.chave in (
           'seo_title', 'seo_description', 'seo_og_image', 'custom_head_script',
           'accessRules', 'meta_pixel_id', 'google_conversion_id', 'google_lead_label',
           'google_complete_label', 'urgency_bar', 'social_proof', 'mostrar_assinatura'
         )
      ), '{}'::jsonb)
    ),
    'schema', coalesce(v.schema, '{}'::jsonb)
  )
  from quiz_funnels q
  left join quiz_versions v on v.id = q.published_version_id and v.quiz_id = q.id
  where q.slug = p_slug
    and q.status = 'published'
    and (
      p_subdominio is null
      or q.company_id = (select c.id from companies c where c.subdomain = p_subdominio)
    )
  limit 1
$$;

revoke all on function public.quiz_publico(text, text) from public;
grant execute on function public.quiz_publico(text, text) to anon, authenticated, service_role;

notify pgrst, 'reload schema';
