-- Auditoria de 06/12/2026, onda 1 (banco): SEG-04, SEG-05, SEG-15, SEG-19, SEG-20.
--
-- Tudo aqui só ESTREITA o que já existia: nenhuma política nova concede acesso
-- que antes não houvesse. Quem a tela já deixava fazer (dono e administrador)
-- continua fazendo; o que muda é o que qualquer membro, o visitante do chat e
-- qualquer usuário logado conseguiam fazer por fora da tela.

-- ---------------------------------------------------------------------------
-- SEG-04 · Alterar a empresa é de dono e administrador.
--
-- A política antiga usava `check_membership(id)`: qualquer vínculo, inclusive de
-- visualizador, trocava `subdomain`, `chat_allowed_domains`, `conversion_dry_run`
-- (que corta o envio de conversões) e `branding`.
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Owners can update their companies" ON public.companies;
DROP POLICY IF EXISTS "so_dono_e_admin_alteram_a_empresa" ON public.companies;
CREATE POLICY "so_dono_e_admin_alteram_a_empresa" ON public.companies
  FOR UPDATE TO authenticated
  USING (public.eh_admin_da_empresa(id))
  WITH CHECK (public.eh_admin_da_empresa(id));

-- ---------------------------------------------------------------------------
-- SEG-19 · Empresa nova só pela função do servidor.
--
-- Três políticas deixavam qualquer usuário logado inserir direto em `companies`
-- (`true` e `auth.uid() IS NOT NULL`). O app cria a empresa por
-- `get_or_create_company`, que é SECURITY DEFINER e grava o vínculo de dono;
-- a inserção direta só servia para quem quisesse empresas sem dono.
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Users can create companies during onboarding" ON public.companies;
DROP POLICY IF EXISTS "Users can create their own companies" ON public.companies;
DROP POLICY IF EXISTS "Users can insert companies during onboarding" ON public.companies;

-- ---------------------------------------------------------------------------
-- SEG-05 · Integrações, credenciais, webhooks e roteamento: escrever é de dono
-- e administrador.
--
-- As políticas permissivas dessas tabelas liberam tudo (`FOR ALL`) a qualquer
-- membro, e a restritiva existente só barra o visualizador. Soma-se uma
-- restritiva por comando, no mesmo modelo de `leitura_apenas_*`: ela é
-- combinada com E, então só barra. A LEITURA não muda aqui.
-- ---------------------------------------------------------------------------
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'integrations', 'oauth_connections', 'integration_webhooks', 'cvcrm_integrations',
    'routing_configs', 'routing_members'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'so_admin_escreve_insert', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'so_admin_escreve_update', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'so_admin_escreve_delete', t);
    EXECUTE format(
      'CREATE POLICY so_admin_escreve_insert ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated
         WITH CHECK (public.eh_admin_da_empresa(company_id))', t);
    EXECUTE format(
      'CREATE POLICY so_admin_escreve_update ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated
         USING (public.eh_admin_da_empresa(company_id))
         WITH CHECK (public.eh_admin_da_empresa(company_id))', t);
    EXECUTE format(
      'CREATE POLICY so_admin_escreve_delete ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated
         USING (public.eh_admin_da_empresa(company_id))', t);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- SEG-19 · Registros de log e de rastreio só no escopo de quem grava.
--
-- As políticas eram `WITH CHECK (true)`: qualquer usuário logado enchia a
-- tabela de qualquer empresa. Agora a linha tem de ser de uma empresa da qual
-- ele é membro (e, nos logs, em nome dele mesmo). O servidor (chave de serviço)
-- não passa pela segurança por linha e segue gravando.
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "System can insert error logs" ON public.error_logs;
DROP POLICY IF EXISTS "membro_registra_erro_da_propria_empresa" ON public.error_logs;
CREATE POLICY "membro_registra_erro_da_propria_empresa" ON public.error_logs
  FOR INSERT TO authenticated
  WITH CHECK (
    (company_id IS NULL OR public.check_membership(company_id))
    AND (user_id IS NULL OR user_id = auth.uid())
  );

DROP POLICY IF EXISTS "System can insert logs" ON public.system_logs;
DROP POLICY IF EXISTS "membro_registra_log_da_propria_empresa" ON public.system_logs;
CREATE POLICY "membro_registra_log_da_propria_empresa" ON public.system_logs
  FOR INSERT TO authenticated
  WITH CHECK (
    (company_id IS NULL OR public.check_membership(company_id))
    AND (user_id IS NULL OR user_id = auth.uid())
  );

DROP POLICY IF EXISTS "Public can insert form events via SDK" ON public.form_events;
DROP POLICY IF EXISTS "membro_registra_evento_do_formulario" ON public.form_events;
CREATE POLICY "membro_registra_evento_do_formulario" ON public.form_events
  FOR INSERT TO authenticated
  WITH CHECK (public.check_membership(tenant_id));

DROP POLICY IF EXISTS "Public submissions insert" ON public.form_submissions;
DROP POLICY IF EXISTS "membro_registra_resposta_do_formulario" ON public.form_submissions;
CREATE POLICY "membro_registra_resposta_do_formulario" ON public.form_submissions
  FOR INSERT TO authenticated
  WITH CHECK (public.check_membership(company_id));

DROP POLICY IF EXISTS "Allow public session insertion" ON public.sessions;
DROP POLICY IF EXISTS "membro_registra_sessao_da_empresa" ON public.sessions;
CREATE POLICY "membro_registra_sessao_da_empresa" ON public.sessions
  FOR INSERT TO authenticated
  WITH CHECK (public.check_membership(company_id));

-- `page_views` não tem empresa própria: vale a da sessão. A consulta à sessão
-- fica numa função para não depender de o usuário poder LER `sessions`.
CREATE OR REPLACE FUNCTION public.sessao_e_da_minha_empresa(p_session_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.sessions s
     WHERE s.id = p_session_id
       AND public.check_membership(s.company_id)
  );
$$;
REVOKE ALL ON FUNCTION public.sessao_e_da_minha_empresa(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sessao_e_da_minha_empresa(uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS "Allow public page_view insertion" ON public.page_views;
DROP POLICY IF EXISTS "membro_registra_visita_da_propria_sessao" ON public.page_views;
CREATE POLICY "membro_registra_visita_da_propria_sessao" ON public.page_views
  FOR INSERT TO authenticated
  WITH CHECK (public.sessao_e_da_minha_empresa(session_id));

-- ---------------------------------------------------------------------------
-- SEG-15 · O visitante do chat mexe só no que o chat lhe pede.
--
-- O papel `anon` tinha UPDATE e INSERT em TODAS as colunas da conversa e a
-- política só conferia o `visitor_id`: o visitante podia trocar `status`,
-- `assigned_to`, `department_id`, `lead_id`, `metadata`, zerar contadores.
-- Fica o que a página do chat realmente grava:
--   INSERT: os dados de quem abre a conversa;
--   UPDATE: a avaliação (nota, comentário, data) e o contador do lado dele.
--
-- O gatilho que atualiza `last_message_at`, `unread_agent` e `updated_at` a
-- cada mensagem rodava COM o papel do visitante, e é por isso que o UPDATE era
-- largo. Passa a rodar com o dono da função (SECURITY DEFINER); ele só mexe na
-- conversa da mensagem que acabou de ser aceita pela política de `chat_messages`.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.chat_bump_conversation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  UPDATE public.chat_conversations
     SET last_message_at = NEW.created_at,
         unread_agent = CASE WHEN NEW.sender_type = 'visitor' THEN unread_agent + 1 ELSE unread_agent END,
         unread_visitor = CASE WHEN NEW.sender_type = 'agent' THEN unread_visitor + 1 ELSE unread_visitor END,
         updated_at = now()
   WHERE id = NEW.conversation_id;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.chat_bump_conversation() FROM PUBLIC, anon, authenticated;

REVOKE UPDATE ON public.chat_conversations FROM anon;
GRANT UPDATE (rating, rating_comment, rated_at, unread_visitor) ON public.chat_conversations TO anon;

REVOKE INSERT ON public.chat_conversations FROM anon;
GRANT INSERT (company_id, visitor_id, visitor_name, visitor_email, visitor_phone, page_url, referrer, tracking)
  ON public.chat_conversations TO anon;

-- ---------------------------------------------------------------------------
-- SEG-20 · Funções que respondiam sem conferir a empresa de quem chama.
-- ---------------------------------------------------------------------------

-- (a) `save_form_options_batch_v1` fazia upsert por `id` e, no conflito,
-- regravava `company_id` e `form_id` com os do chamador: mandar o UUID de uma
-- opção de OUTRA empresa a sequestrava para o formulário dele. Agora um `id`
-- que já existe em outra empresa ou outro formulário vira opção nova, e o
-- conflito só atualiza linha do mesmo formulário e da mesma empresa.
CREATE OR REPLACE FUNCTION public.save_form_options_batch_v1(p_form_id uuid, p_company_id uuid, p_options_by_field jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_user_id uuid := auth.uid();
    v_field jsonb;
    v_field_id uuid;
    v_upserted integer := 0;
    v_deleted integer := 0;
    v_field_count integer := 0;
    v_rows integer := 0;
BEGIN
    IF v_user_id IS NULL OR NOT EXISTS (
        SELECT 1
        FROM public.memberships
        WHERE user_id = v_user_id
          AND company_id = p_company_id AND role IN ('owner', 'admin', 'member')
    ) THEN
        RAISE EXCEPTION 'Acesso negado' USING ERRCODE = '42501';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.forms
        WHERE id = p_form_id
          AND company_id = p_company_id
    ) THEN
        RAISE EXCEPTION 'Formulário não encontrado para esta empresa' USING ERRCODE = 'P0002';
    END IF;

    IF p_options_by_field IS NULL OR jsonb_array_length(p_options_by_field) = 0 THEN
        RETURN jsonb_build_object('status', 'success', 'fields', 0, 'deleted', 0, 'upserted', 0);
    END IF;

    FOR v_field IN SELECT * FROM jsonb_array_elements(p_options_by_field)
    LOOP
        IF NOT ((v_field->>'field_id') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') THEN
            CONTINUE;
        END IF;

        v_field_id := (v_field->>'field_id')::uuid;

        IF NOT EXISTS (
            SELECT 1
            FROM public.form_fields
            WHERE id = v_field_id
              AND form_id = p_form_id
              AND company_id = p_company_id
        ) THEN
            CONTINUE;
        END IF;

        DELETE FROM public.form_field_options
        WHERE form_id = p_form_id
          AND company_id = p_company_id
          AND field_id = v_field_id;
        GET DIAGNOSTICS v_rows = ROW_COUNT;
        v_deleted := v_deleted + v_rows;

        IF COALESCE(jsonb_array_length(v_field->'options'), 0) > 0 THEN
            INSERT INTO public.form_field_options (
                id,
                company_id,
                form_id,
                field_id,
                label,
                value,
                score,
                tag,
                sort_order,
                metadata,
                updated_at
            )
            SELECT
                CASE
                    WHEN (opt->>'id') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                     AND NOT EXISTS (
                        SELECT 1 FROM public.form_field_options x
                         WHERE x.id = (opt->>'id')::uuid
                           AND (x.company_id <> p_company_id OR x.form_id <> p_form_id)
                     )
                    THEN (opt->>'id')::uuid
                    ELSE gen_random_uuid()
                END,
                p_company_id,
                p_form_id,
                v_field_id,
                COALESCE(NULLIF(opt->>'label', ''), 'Opção'),
                COALESCE(NULLIF(opt->>'value', ''), lower(regexp_replace(COALESCE(NULLIF(opt->>'label', ''), 'opcao'), '[^a-zA-Z0-9]+', '_', 'g'))),
                COALESCE((opt->>'score')::integer, 0),
                NULLIF(opt->>'tag', ''),
                COALESCE((opt->>'sort_order')::integer, ordinality - 1),
                COALESCE(opt->'metadata', '{}'::jsonb),
                now()
            FROM jsonb_array_elements(v_field->'options') WITH ORDINALITY AS input(opt, ordinality)
            ON CONFLICT (id) DO UPDATE SET
                field_id = EXCLUDED.field_id,
                label = EXCLUDED.label,
                value = EXCLUDED.value,
                score = EXCLUDED.score,
                tag = EXCLUDED.tag,
                sort_order = EXCLUDED.sort_order,
                metadata = EXCLUDED.metadata,
                updated_at = now()
            WHERE public.form_field_options.company_id = p_company_id
              AND public.form_field_options.form_id = p_form_id;
            GET DIAGNOSTICS v_rows = ROW_COUNT;
            v_upserted := v_upserted + v_rows;
        END IF;

        UPDATE public.form_fields
        SET options = COALESCE(v_field->'options', '[]'::jsonb),
            updated_at = now()
        WHERE id = v_field_id
          AND form_id = p_form_id
          AND company_id = p_company_id;

        v_field_count := v_field_count + 1;
    END LOOP;

    RETURN jsonb_build_object(
        'status', 'success',
        'fields', v_field_count,
        'deleted', v_deleted,
        'upserted', v_upserted
    );
END;
$function$;
REVOKE ALL ON FUNCTION public.save_form_options_batch_v1(uuid, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_form_options_batch_v1(uuid, uuid, jsonb) TO authenticated, service_role;

-- (b) `profundidade_maxima_do_lead` respondia, para qualquer visitante anônimo
-- e para qualquer empresa, até onde um lead chegou no funil. Passa a responder
-- só ao servidor e a membros da empresa do lead (NULL para os demais; o app já
-- trata resposta não numérica como "sem profundidade").
CREATE OR REPLACE FUNCTION public.profundidade_maxima_do_lead(p_lead_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT greatest(
    -- Histórico: só os degraus abertos por onde passou. `to_stage_kind` pode
    -- ser nulo em linhas gravadas antes desta migração, então cai para a etapa
    -- ainda existente — e se ela sumiu, a linha simplesmente não conta.
    coalesce((
      SELECT max(h.to_order_index) FROM public.lead_stage_history h
        LEFT JOIN public.stages s ON s.id = h.to_stage_id
       WHERE h.lead_id = p_lead_id
         AND coalesce(h.to_stage_kind, s.kind) = 'open'
    ), -1),
    -- E onde ele está agora, se ainda for um degrau aberto.
    coalesce((
      SELECT s.order_index FROM public.leads l
        JOIN public.stages s ON s.id = l.stage_id
       WHERE l.id = p_lead_id AND s.kind = 'open'
    ), -1)
  )
  WHERE public.chamada_de_servidor()
     OR EXISTS (
       SELECT 1 FROM public.leads l
        WHERE l.id = p_lead_id
          AND public.check_membership(l.company_id)
     );
$$;
REVOKE ALL ON FUNCTION public.profundidade_maxima_do_lead(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.profundidade_maxima_do_lead(uuid) TO authenticated, service_role;

-- (c) `tem_recurso` diz o que o plano de QUALQUER empresa libera. Só o servidor
-- (chave de serviço) a chama; as funções do banco que a usam rodam como dono.
REVOKE ALL ON FUNCTION public.tem_recurso(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tem_recurso(uuid, text) TO service_role;

-- Fora desta migration, de propósito:
--   · `resolve_entry_stage` e `pontuar_formulario`: o formulário público e o quiz
--     (visitante anônimo) passam por elas dentro de funções do banco; conferir
--     usuário ali quebraria a captura. Devolvem só o id de uma etapa e uma nota.
--   · Validar o domínio permitido do chat no servidor: o chat roda dentro de um
--     iframe da própria aplicação, então o cabeçalho de origem nunca é o site do
--     cliente; a conferência continua no navegador.
