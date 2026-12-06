/**
 * Meta Lead Ads — Form sync + form-mapping server functions.
 * Client-safe module: server-only imports live inside `.handler()` bodies.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { empresaQueAdministra } from "@/lib/acessoPorEmpresa";

/**
 * Resolve the caller's company id via memberships.
 * Uses the admin client for a stable, RLS-independent lookup after auth.
 */
async function resolveCompanyId(admin: unknown, userId: string): Promise<string> {
  const client = admin as {
    from: (t: string) => {
      select: (c: string) => {
        eq: (a: string, b: unknown) => {
          limit: (n: number) => {
            maybeSingle: () => Promise<{ data: { company_id: string } | null }>;
          };
        };
      };
    };
  };
  const { data } = await client
    .from("memberships")
    .select("company_id")
    .eq("user_id", userId)
    .limit(1)
    .maybeSingle();
  if (!data?.company_id) throw new Error("Usuário sem empresa vinculada.");
  return data.company_id;
}

function newTraceId(): string {
  return `mt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

// -------------------------------------------------------------
// syncMetaLeadForms — busca /v25.0/{page_id}/leadgen_forms
// -------------------------------------------------------------

export const syncMetaLeadForms = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw: unknown) => z.object({ pageId: z.string().min(1) }).parse(raw))
  .handler(async ({ data, context }) => {
    const trace_id = newTraceId();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const companyId = await empresaQueAdministra(supabaseAdmin, context.userId);

    const { data: page } = await supabaseAdmin
      .from("meta_lead_pages")
      .select("page_access_token, page_name")
      .eq("company_id", companyId)
      .eq("page_id", data.pageId)
      .maybeSingle();

    if (!page?.page_access_token) {
      throw new Error(
        "Página não encontrada ou sem access token. Reconecte a integração Meta.",
      );
    }

    const { listPageLeadForms, MetaGraphError } = await import("@/lib/meta-graph.server");
    let forms: Array<{
      id: string;
      name: string;
      status?: string;
      leads_count?: number;
      questions?: Array<{ key: string; label: string; type: string }>;
    }> = [];
    try {
      forms = (await listPageLeadForms(data.pageId, page.page_access_token)) as typeof forms;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const status = err instanceof MetaGraphError ? err.status : undefined;
      const code = err instanceof MetaGraphError ? err.graph?.code : undefined;

      if (status === 401 || code === 190) {
        // Registra a morte do token ANTES de subir o erro. Sem isto a tela
        // continuava anunciando "Ativo" enquanto toda chamada falhava.
        const { marcarConexaoRevogada, motivoDaRevogacao } = await import("@/lib/meta-token-state.server");
        await marcarConexaoRevogada(supabaseAdmin, companyId, err);
        throw new Error(
          `${motivoDaRevogacao(err)} Reconecte a integração Meta.`,
        );
      }
      if (status === 403 || code === 200 || code === 10) {
        throw new Error(
          "Não foi possível listar formulários. A permissão leads_retrieval ou pages_manage_metadata pode estar ausente no token atual.",
        );
      }
      throw new Error(`Falha ao consultar Meta Graph API: ${message}`);
    }

    const now = new Date().toISOString();
    for (const f of forms) {
      await supabaseAdmin.from("meta_lead_forms").upsert(
        {
          company_id: companyId,
          page_id: data.pageId,
          page_name: page.page_name,
          form_id: f.id,
          form_name: f.name,
          status: f.status ?? null,
          questions: f.questions ?? [],
          leads_count: f.leads_count ?? 0,
          raw_payload: f as never,
          last_synced_at: now,
        },
        { onConflict: "company_id,form_id" },
      );
    }

    const { conferirInscricao } = await import("@/lib/meta-inscricao.server");
    await conferirInscricao(supabaseAdmin, { companyId, pageId: data.pageId, pageAccessToken: page.page_access_token });

    console.info("[meta-forms] sync ok", {
      trace_id,
      companyId,
      pageId: data.pageId,
      count: forms.length,
    });

    return {
      success: true,
      page_id: data.pageId,
      forms_synced: forms.length,
      forms: forms.map((f) => ({
        form_id: f.id,
        name: f.name,
        status: f.status ?? null,
        leads_count: f.leads_count ?? 0,
      })),
      trace_id,
    };
  });

// -------------------------------------------------------------
// listMetaForms — leitura dos formulários salvos + mapeamento
// -------------------------------------------------------------

export const listMetaForms = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const companyId = await resolveCompanyId(supabaseAdmin, context.userId);

    const [formsRes, mappingsRes] = await Promise.all([
      supabaseAdmin
        .from("meta_lead_forms")
        .select(
          "id, page_id, page_name, form_id, form_name, status, questions, last_synced_at, is_active",
        )
        .eq("company_id", companyId)
        .order("page_name", { ascending: true }),
      supabaseAdmin
        .from("meta_form_mappings")
        .select(
          "id, form_id, page_id, is_active, pipeline_id, stage_id, assigned_to, default_tags, default_score, default_temperature, external_crm_enabled, external_crm_provider, updated_at",
        )
        .eq("company_id", companyId),
    ]);

    const mapByFormId = new Map<string, unknown>();
    for (const m of mappingsRes.data ?? []) {
      mapByFormId.set((m as { form_id: string }).form_id, m);
    }

    const { contarLeadsPorFormulario } = await import("@/lib/meta-contagem.server");
    const leadsPorForm = await contarLeadsPorFormulario(
      supabaseAdmin,
      companyId,
      (formsRes.data ?? []).map((f) => (f as { form_id: string }).form_id),
    );

    return {
      forms: (formsRes.data ?? []).map((f) => ({
        ...f,
        leads_no_sistema: leadsPorForm.get((f as { form_id: string }).form_id) ?? null,
        mapping: mapByFormId.get((f as { form_id: string }).form_id) ?? null,
      })),
    };
  });

// -------------------------------------------------------------
// saveMetaFormMapping — upsert do mapeamento
// -------------------------------------------------------------

const mappingSchema = z.object({
  id: z.string().uuid().optional(),
  page_id: z.string().min(1),
  page_name: z.string().optional().nullable(),
  form_id: z.string().min(1),
  form_name: z.string().optional().nullable(),
  is_active: z.boolean().default(true),

  source: z.string().default("facebook"),
  channel: z.string().default("meta_lead_ads"),
  medium: z.string().default("lead_ads"),

  default_utm_source: z.string().optional().nullable(),
  default_utm_medium: z.string().optional().nullable(),
  default_utm_campaign: z.string().optional().nullable(),

  pipeline_id: z.string().uuid().optional().nullable(),
  stage_id: z.string().uuid().optional().nullable(),
  assigned_to: z.string().uuid().optional().nullable(),

  default_tags: z.array(z.string()).default([]),
  default_score: z.number().int().default(0),
  default_temperature: z.enum(["cold", "warm", "hot"]).optional().nullable(),

  qualification_rules: z
    .array(
      z.object({
        field: z.string(),
        op: z.enum(["eq", "neq", "contains", "exists", "gt", "lt", "gte", "lte", "in"]),
        value: z.unknown().optional(),
        action: z.enum(["add_tag", "add_score", "set_temperature", "set_assigned_to", "set_stage"]),
        param: z.unknown().optional(),
      }),
    )
    .default([]),

  external_crm_enabled: z.boolean().default(false),
  external_crm_provider: z.string().optional().nullable(),
  external_crm_config: z.record(z.unknown()).default({}),
  external_crm_conditions: z.record(z.unknown()).default({}),
});

export const saveMetaFormMapping = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw: unknown) => mappingSchema.parse(raw))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const companyId = await empresaQueAdministra(supabaseAdmin, context.userId);

    // O servidor vai chamar este endereço com os dados do lead: nada de rede interna.
    const destino = data.external_crm_config?.webhook_url;
    if (typeof destino === "string" && destino.trim()) {
      const { validarDestinoDeWebhook } = await import("@/lib/redeSegura.server");
      const conferido = await validarDestinoDeWebhook(destino.trim());
      if (!conferido.ok) throw new Error(`Webhook do CRM recusado: ${conferido.motivo}.`);
    }

    const { conferirMapeamentoDaEmpresa } = await import("@/lib/mapeamentoDaEmpresa.server");
    await conferirMapeamentoDaEmpresa(supabaseAdmin, companyId, data);

    const row = {
      company_id: companyId,
      created_by: context.userId,
      ...data,
    };

    const { data: saved, error } = await supabaseAdmin
      .from("meta_form_mappings")
      .upsert(row as never, { onConflict: "company_id,form_id" })
      .select("id, form_id")
      .single();

    if (error) throw new Error(`Erro ao salvar mapeamento: ${error.message}`);
    return { ok: true, id: saved.id, form_id: saved.form_id };
  });

// -------------------------------------------------------------
// bulkSetMetaFormStage — etapa de entrada de vários formulários
// -------------------------------------------------------------

/**
 * Define a etapa de entrada de N formulários de uma vez.
 *
 * Existe separado de `saveMetaFormMapping` de propósito: aquele é um upsert do
 * mapeamento INTEIRO, com defaults do Zod. Chamá-lo só com a etapa zeraria
 * tags, score, regras de qualificação e responsável de cada formulário. Aqui só
 * a coluna `stage_id` é tocada.
 *
 * Formulário que ainda não tem mapeamento ganha um: sem linha, não há onde
 * guardar a etapa, e o lead cairia na etapa padrão do funil sem o usuário
 * entender por quê.
 */
export const bulkSetMetaFormStage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw: unknown) =>
    z
      .object({
        forms: z.array(z.object({ form_id: z.string(), page_id: z.string() })).min(1),
        stage_id: z.string().uuid().nullable(),
      })
      .parse(raw),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const companyId = await empresaQueAdministra(supabaseAdmin, context.userId);

    // A etapa precisa ser da própria empresa: um id de outro tenant deixaria o
    // lead apontando pra uma coluna que este board nunca mostra.
    if (data.stage_id) {
      const { data: owned } = await supabaseAdmin
        .from("stages")
        .select("id")
        .eq("company_id", companyId)
        .eq("id", data.stage_id)
        .maybeSingle();
      if (!owned) throw new Error("Etapa não pertence a esta empresa.");
    }

    // Só estas colunas entram no upsert, então o ON CONFLICT atualiza só elas —
    // o resto do mapeamento fica como estava.
    const rows = data.forms.map((f) => ({
      company_id: companyId,
      page_id: f.page_id,
      form_id: f.form_id,
      stage_id: data.stage_id,
    }));

    const { error } = await supabaseAdmin
      .from("meta_form_mappings")
      .upsert(rows as never, { onConflict: "company_id,form_id" });

    if (error) throw new Error(`Erro ao definir etapa: ${error.message}`);
    return { ok: true, count: rows.length };
  });

// -------------------------------------------------------------
// deleteMetaFormMapping
// -------------------------------------------------------------

export const deleteMetaFormMapping = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw: unknown) => z.object({ id: z.string().uuid() }).parse(raw))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const companyId = await empresaQueAdministra(supabaseAdmin, context.userId);

    const { error } = await supabaseAdmin
      .from("meta_form_mappings")
      .delete()
      .eq("id", data.id)
      .eq("company_id", companyId);

    if (error) throw new Error(error.message);
    return { ok: true };
  });

// -------------------------------------------------------------
// deactivateMetaForm — marca is_active = false
// -------------------------------------------------------------

export const deactivateMetaForm = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw: unknown) => z.object({ formId: z.string().min(1) }).parse(raw))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const companyId = await empresaQueAdministra(supabaseAdmin, context.userId);

    const { error } = await supabaseAdmin
      .from("meta_lead_forms")
      .update({ is_active: false })
      .eq("form_id", data.formId)
      .eq("company_id", companyId);

    if (error) throw new Error(error.message);
    return { ok: true };
  });

// -------------------------------------------------------------
// bulkDeactivateMetaForms — desativa múltiplos formulários
// -------------------------------------------------------------

export const bulkDeactivateMetaForms = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw: unknown) => z.object({ formIds: z.array(z.string()) }).parse(raw))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const companyId = await empresaQueAdministra(supabaseAdmin, context.userId);

    const { error } = await supabaseAdmin
      .from("meta_lead_forms")
      .update({ is_active: false })
      .in("form_id", data.formIds)
      .eq("company_id", companyId);

    if (error) throw new Error(error.message);
    return { ok: true, count: data.formIds.length };
  });

// -------------------------------------------------------------
// reactivateMetaForm — marca is_active = true
// -------------------------------------------------------------

export const reactivateMetaForm = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw: unknown) => z.object({ formId: z.string().min(1) }).parse(raw))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const companyId = await empresaQueAdministra(supabaseAdmin, context.userId);

    const { error } = await supabaseAdmin
      .from("meta_lead_forms")
      .update({ is_active: true })
      .eq("form_id", data.formId)
      .eq("company_id", companyId);

    if (error) throw new Error(error.message);
    return { ok: true };
  });

// -------------------------------------------------------------
// bulkReactivateMetaForms — reativa múltiplos formulários (útil para undo em massa)
// -------------------------------------------------------------

export const bulkReactivateMetaForms = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw: unknown) => z.object({ formIds: z.array(z.string()) }).parse(raw))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const companyId = await empresaQueAdministra(supabaseAdmin, context.userId);

    const { error } = await supabaseAdmin
      .from("meta_lead_forms")
      .update({ is_active: true })
      .in("form_id", data.formIds)
      .eq("company_id", companyId);

    if (error) throw new Error(error.message);
    return { ok: true };
  });


// -------------------------------------------------------------
// listMetaMappingOptions — stages + members for drawer selects
// -------------------------------------------------------------

export const listMetaMappingOptions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const companyId = await resolveCompanyId(supabaseAdmin, context.userId);

    const [stagesRes, membersRes] = await Promise.all([
      supabaseAdmin
        .from("stages")
        .select("id, name, order_index")
        .eq("company_id", companyId)
        .order("order_index", { ascending: true }),
      supabaseAdmin
        .from("memberships")
        .select("user_id, role")
        .eq("company_id", companyId),
    ]);

    return {
      stages: stagesRes.data ?? [],
      members: membersRes.data ?? [],
    };
  });

// -------------------------------------------------------------
// importMetaFormLeads — importação retroativa paginada de leads
// -------------------------------------------------------------

const importSchema = z.object({
  formId: z.string().min(1),
  since: z.string().optional().nullable(),
  until: z.string().optional().nullable(),
  limit: z.number().int().min(1).max(500).default(200),
});

function normalizeDateBoundary(value: string | null | undefined, endOfDay: boolean): string | null {
  if (!value) return null;
  if (value.includes("T")) return new Date(value).toISOString();
  return new Date(`${value}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}Z`).toISOString();
}

export const importMetaFormLeads = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw: unknown) => importSchema.parse(raw))
  .handler(async ({ data, context }) => {
    const trace_id = newTraceId();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const companyId = await empresaQueAdministra(supabaseAdmin, context.userId);
    const since = normalizeDateBoundary(data.since, false);
    const until = normalizeDateBoundary(data.until, true);

    const { data: form, error: formError } = await supabaseAdmin
      .from("meta_lead_forms")
      .select("form_id, form_name, page_id")
      .eq("company_id", companyId)
      .eq("form_id", data.formId)
      .maybeSingle();

    if (formError) throw new Error(`Erro ao carregar formulário Meta: ${formError.message}`);
    if (!form) throw new Error("Formulário não encontrado. Sincronize os formulários antes de importar leads.");

    const { data: page, error: pageError } = await supabaseAdmin
      .from("meta_lead_pages")
      .select("page_access_token")
      .eq("company_id", companyId)
      .eq("page_id", form.page_id)
      .maybeSingle();

    if (pageError) throw new Error(`Erro ao carregar página Meta: ${pageError.message}`);
    if (!page?.page_access_token) {
      throw new Error("Página sem token ativo. Reconecte a integração Meta antes da importação.");
    }

    const { data: job, error: jobError } = await supabaseAdmin
      .from("meta_lead_import_jobs")
      .insert({
        company_id: companyId,
        form_id: form.form_id,
        page_id: form.page_id,
        status: "processing",
        since,
        until,
        started_at: new Date().toISOString(),
        trace_id,
        created_by: context.userId,
      })
      .select("id")
      .single();

    if (jobError || !job) {
      throw new Error(`Erro ao criar job de importação: ${jobError?.message ?? "job vazio"}`);
    }

    try {
      const { listFormLeads } = await import("@/lib/meta-graph.server");
      const { processMetaLeadEvent } = await import("@/lib/meta-lead-processor.server");
      const leads = await listFormLeads({
        formId: form.form_id,
        pageAccessToken: page.page_access_token,
        since: since ?? undefined,
        until: until ?? undefined,
        limit: data.limit,
      });

      let imported = 0;
      let duplicates = 0;
      let failed = 0;

      for (const lead of leads) {
        const result = await processMetaLeadEvent(supabaseAdmin as never, {
          leadgenId: lead.id,
          pageId: form.page_id,
          formId: form.form_id,
          adId: lead.ad_id,
          createdTime: lead.created_time,
          hydratedLead: lead,
          permitirFormularioInativo: true,
          rawPayload: {
            source: "manual_meta_import",
            job_id: job.id,
            lead,
          },
        });

        if (result.status === "processed") imported += 1;
        else if (result.status === "skipped") duplicates += 1;
        else failed += 1;
      }

      const { error: updateError } = await supabaseAdmin
        .from("meta_lead_import_jobs")
        .update({
          status: failed > 0 ? "completed_with_errors" : "completed",
          finished_at: new Date().toISOString(),
          total_found: leads.length,
          total_imported: imported,
          total_duplicates: duplicates,
          total_failed: failed,
        })
        .eq("id", job.id)
        .eq("company_id", companyId);

      if (updateError) throw new Error(`Erro ao finalizar job: ${updateError.message}`);

      console.info("[meta-import] completed", {
        trace_id,
        companyId,
        formId: form.form_id,
        found: leads.length,
        imported,
        duplicates,
        failed,
      });

      return {
        ok: true,
        job_id: job.id,
        trace_id,
        total_found: leads.length,
        total_imported: imported,
        total_duplicates: duplicates,
        total_failed: failed,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const { tokenMorreu, motivoDaRevogacao, marcarConexaoRevogada } = await import(
        "@/lib/meta-token-state.server"
      );
      let safeMessage = message;
      if (tokenMorreu(err)) {
        await marcarConexaoRevogada(supabaseAdmin, companyId, err);
        safeMessage = `${motivoDaRevogacao(err)} Reconecte a integração Meta.`;
      }

      await supabaseAdmin
        .from("meta_lead_import_jobs")
        .update({
          status: "failed",
          finished_at: new Date().toISOString(),
          error_message: safeMessage,
        })
        .eq("id", job.id)
        .eq("company_id", companyId);

      throw new Error(safeMessage);
    }
  });

export const listMetaImportJobs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const companyId = await resolveCompanyId(supabaseAdmin, context.userId);

    const { data: jobs, error } = await supabaseAdmin
      .from("meta_lead_import_jobs")
      .select("id, form_id, page_id, status, since, until, started_at, finished_at, total_found, total_imported, total_duplicates, total_failed, error_message, trace_id, created_at")
      .eq("company_id", companyId)
      .order("created_at", { ascending: false })
      .limit(10);

    if (error) throw new Error(`Erro ao listar importações: ${error.message}`);

    return { jobs: jobs ?? [] };
  });

// -------------------------------------------------------------
// retryMetaImportJob — reexecuta job com falha usando os mesmos parâmetros
// -------------------------------------------------------------

export const retryMetaImportJob = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw: unknown) => z.object({ jobId: z.string().uuid() }).parse(raw))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const companyId = await empresaQueAdministra(supabaseAdmin, context.userId);

    const { data: job, error: jobError } = await supabaseAdmin
      .from("meta_lead_import_jobs")
      .select("id, form_id, since, until")
      .eq("id", data.jobId)
      .eq("company_id", companyId)
      .maybeSingle();

    if (jobError) throw new Error(`Erro ao carregar job: ${jobError.message}`);
    if (!job) throw new Error("Job de importação não encontrado.");

    return {
      ok: true,
      retry_of: job.id,
      form_id: job.form_id,
      since: job.since,
      until: job.until,
    };
  });


// --------- REPROCESSAR EVENTOS FALHADOS ---------

/**
 * Reprocessa os leads do webhook que falharam.
 *
 * A tela dizia que eles "serão reprocessados automaticamente". Não eram: o
 * único cron de retry cuida de `meta_lead_import_jobs` — importações manuais —
 * e nunca olhou para `meta_lead_events`. Dezesseis leads ficaram parados cinco
 * dias esperando algo que não existia, enquanto a interface afirmava que estava
 * resolvido.
 *
 * A causa mais comum é o token ter caído: enquanto ele está morto todo lead que
 * chega falha, e depois de reconectar não há nada que os traga de volta. Daí
 * fazer sentido ser um botão e não um cron — quem reconectou sabe a hora, e um
 * cron de dez em dez minutos ficaria batendo à toa contra um token quebrado.
 *
 * Reprocessar é seguro: `processMetaLeadEvent` verifica idempotência pelo
 * `leadgen_id` e devolve `skipped` se o lead já entrou. Rodar duas vezes não
 * duplica ninguém.
 */
export const reprocessarLeadsFalhados = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const companyId = await empresaQueAdministra(supabaseAdmin, context.userId);

    const { data: eventos, error } = await supabaseAdmin
      .from("meta_lead_events")
      .select("id, leadgen_id, page_id, form_id, ad_id, raw_payload, received_at")
      .eq("company_id", companyId)
      .eq("status", "failed")
      .order("received_at", { ascending: true })
      // Teto por execução: o Graph tem limite de chamadas, e travar o pedido do
      // navegador por centenas de leads daria timeout no meio. Quem tiver mais
      // que isso clica de novo — o contador na tela mostra o que sobrou.
      .limit(100);

    if (error) throw new Error(`Não foi possível ler os eventos com falha: ${error.message}`);
    if (!eventos?.length) {
      return { total: 0, recuperados: 0, ignorados: 0, falharam: 0, erros: [] as string[] };
    }

    const { processMetaLeadEvent } = await import("@/lib/meta-lead-processor.server");
    const { dataDoPreenchimento } = await import("@/lib/meta-data-do-preenchimento");

    let recuperados = 0;
    let ignorados = 0;
    let falharam = 0;
    const erros: string[] = [];

    for (const ev of eventos as Array<{
      id: string; leadgen_id: string; page_id: string;
      form_id: string | null; ad_id: string | null; raw_payload: unknown; received_at: string;
    }>) {
      try {
        const r = await processMetaLeadEvent(supabaseAdmin, {
          leadgenId: ev.leadgen_id,
          pageId: ev.page_id,
          formId: ev.form_id ?? undefined,
          adId: ev.ad_id ?? undefined,
          createdTime: dataDoPreenchimento(ev.raw_payload, ev.received_at),
          rawPayload: ev.raw_payload,
        });
        if (r.status === "processed") recuperados += 1;
        else if (r.status === "skipped") ignorados += 1;
        else {
          falharam += 1;
          if (r.error && erros.length < 3) erros.push(r.error);
        }
      } catch (err) {
        falharam += 1;
        const msg = err instanceof Error ? err.message : String(err);
        // Só as três primeiras mensagens sobem para a tela. Dezesseis falhas
        // pela mesma causa são uma causa, não dezesseis — e a lista inteira
        // esconderia isso.
        if (erros.length < 3) erros.push(msg);
      }
    }

    console.info(
      JSON.stringify({
        scope: "meta-reprocess",
        company_id: companyId,
        total: eventos.length,
        recuperados,
        ignorados,
        falharam,
      }),
    );

    return { total: eventos.length, recuperados, ignorados, falharam, erros };
  });
