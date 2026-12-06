import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { consumirEstado } from "../meta-oauth.functions";

const ler = (p: string) => readFileSync(p, "utf8");
const sql = ler("supabase/migrations/20261206100000_onda1_seguranca.sql").replace(/--.*$/gm, "");

describe("SEG-04 e SEG-19 · empresa", () => {
  it("alterar a empresa exige dono ou administrador, na leitura e na gravação", () => {
    expect(sql).toContain('DROP POLICY IF EXISTS "Owners can update their companies" ON public.companies');
    expect(sql).toMatch(/ON public\.companies\s+FOR UPDATE TO authenticated\s+USING \(public\.eh_admin_da_empresa\(id\)\)\s+WITH CHECK \(public\.eh_admin_da_empresa\(id\)\)/);
  });
  it("as três políticas que deixavam inserir empresa direto saem e nenhuma entra no lugar", () => {
    for (const nome of [
      "Users can create companies during onboarding",
      "Users can create their own companies",
      "Users can insert companies during onboarding",
    ])
      expect(sql).toContain(`DROP POLICY IF EXISTS "${nome}" ON public.companies`);
    expect(sql).not.toMatch(/CREATE POLICY[^;]+ON public\.companies\s+FOR INSERT/);
  });
  it("o app cria a empresa pela função do servidor", () => {
    expect(ler("src/core/auth/services/WorkspaceOrchestrator.ts")).toContain("rpc('get_or_create_company'");
  });
});

describe("SEG-05 · integrações e roteamento", () => {
  it("política RESTRITIVA de dono e administrador nos três comandos, nas seis tabelas", () => {
    for (const t of ["integrations", "oauth_connections", "integration_webhooks", "cvcrm_integrations", "routing_configs", "routing_members"])
      expect(sql, t).toContain(`'${t}'`);
    for (const cmd of ["INSERT", "UPDATE", "DELETE"])
      expect(sql).toContain(`AS RESTRICTIVE FOR ${cmd} TO authenticated`);
    expect(sql).toContain("public.eh_admin_da_empresa(company_id)");
  });
  it("as políticas desta migration só restringem, nunca concedem", () => {
    const antesDosRegistros = sql.slice(0, sql.indexOf("SEG-19 · Registros"));
    expect(antesDosRegistros).not.toMatch(/AS PERMISSIVE/);
  });
});

describe("SEG-19 · registros", () => {
  it("cada tabela exige empresa da qual o usuário é membro", () => {
    for (const [t, cond] of [
      ["error_logs", "public.check_membership(company_id)"],
      ["system_logs", "public.check_membership(company_id)"],
      ["form_events", "public.check_membership(tenant_id)"],
      ["form_submissions", "public.check_membership(company_id)"],
      ["sessions", "public.check_membership(company_id)"],
      ["page_views", "public.sessao_e_da_minha_empresa(session_id)"],
    ] as const) {
      const i = sql.indexOf(`ON public.${t}\n  FOR INSERT TO authenticated`);
      expect(i, t).toBeGreaterThan(-1);
      expect(sql.slice(i, i + 400), t).toContain(cond);
    }
  });
  it("nenhuma política antiga com `true` fica de pé", () => {
    for (const nome of [
      "System can insert error logs", "System can insert logs", "Public can insert form events via SDK",
      "Public submissions insert", "Allow public session insertion", "Allow public page_view insertion",
    ])
      expect(sql).toContain(`DROP POLICY IF EXISTS "${nome}"`);
    expect(sql).not.toMatch(/WITH CHECK \(true\)/);
  });
});

describe("SEG-15 · chat", () => {
  it("o visitante só atualiza a avaliação e o contador dele", () => {
    expect(sql).toContain("REVOKE UPDATE ON public.chat_conversations FROM anon");
    expect(sql).toContain("GRANT UPDATE (rating, rating_comment, rated_at, unread_visitor) ON public.chat_conversations TO anon");
  });
  it("e só insere os dados de quem abre a conversa", () => {
    expect(sql).toContain("REVOKE INSERT ON public.chat_conversations FROM anon");
    const g = sql.slice(sql.indexOf("GRANT INSERT (company_id"), sql.indexOf("TO anon;", sql.indexOf("GRANT INSERT (company_id")));
    for (const proibida of ["status", "assigned_to", "lead_id", "department_id", "unread_agent", "metadata"])
      expect(g, proibida).not.toContain(proibida);
  });
  it("o gatilho que atualiza a conversa deixa de depender do papel do visitante", () => {
    const f = sql.slice(sql.indexOf("FUNCTION public.chat_bump_conversation"), sql.indexOf("REVOKE ALL ON FUNCTION public.chat_bump_conversation"));
    expect(f).toContain("SECURITY DEFINER");
    expect(f).toContain("SET search_path TO 'public'");
  });
  it("o chat só atualiza, no navegador, as colunas liberadas", () => {
    const s = ler("src/modules/chat/services/chatService.ts");
    // a avaliação é o único UPDATE feito com o cliente do visitante
    expect(s).toContain("pick(client)\n      .from(CONV)\n      .update({ rating, rating_comment");
  });
});

describe("SEG-20 · funções", () => {
  it("o upsert de opções não toma opção de outra empresa", () => {
    const f = sql.slice(sql.indexOf("FUNCTION public.save_form_options_batch_v1"), sql.indexOf("FUNCTION public.profundidade_maxima_do_lead"));
    expect(f).toContain("x.company_id <> p_company_id OR x.form_id <> p_form_id");
    expect(f).toContain("WHERE public.form_field_options.company_id = p_company_id");
    expect(f).not.toMatch(/DO UPDATE SET\s+company_id/);
  });
  it("profundidade do lead e plano deixam de responder a anônimo e a outra empresa", () => {
    expect(sql).toContain("REVOKE ALL ON FUNCTION public.profundidade_maxima_do_lead(uuid) FROM PUBLIC, anon");
    expect(sql).toContain("public.check_membership(l.company_id)");
    expect(sql).toContain("REVOKE ALL ON FUNCTION public.tem_recurso(uuid, text) FROM PUBLIC, anon, authenticated");
  });
  it("quem chama tem_recurso do app é o servidor", () => {
    expect(ler("src/lib/planos.server.ts")).toContain('admin.rpc("tem_recurso"');
  });
});

describe("SEG-06 · retorno da Meta", () => {
  const f = ler("src/lib/meta-oauth.functions.ts");
  const completar = f.slice(f.indexOf("export const completeMetaOAuth"), f.indexOf("// --------- LIST CONNECTION STATE"));
  it("exige sessão e que quem volta seja quem começou", () => {
    expect(completar).toContain(".middleware([requireSupabaseAuth])");
    expect(completar).toContain("userId !== context.userId");
    // a conferência vem antes de qualquer gravação
    expect(completar.indexOf("userId !== context.userId")).toBeLessThan(completar.indexOf("supabaseAdmin"));
  });
  it("o state é de uso único", () => {
    const n = "nonce-do-teste";
    expect(consumirEstado(n, 1_000)).toBe(true);
    expect(consumirEstado(n, 2_000)).toBe(false);
    // depois da validade, a entrada some e não vaza memória
    expect(consumirEstado(n, 1_000 + 11 * 60 * 1000)).toBe(true);
  });
});

describe("SEG-13 · webhook do quiz", () => {
  const r = ler("src/routes/api/public/quiz-completed.ts");
  it("resolve o nome do host antes de disparar e antes de reclamar a entrega", () => {
    expect(r).toContain("validarDestinoDeWebhook(url)");
    expect(r.indexOf("validarDestinoDeWebhook(url)")).toBeLessThan(r.indexOf(".is(`tracking->>"));
  });
});

describe("SEG-14 · texto do WhatsApp", () => {
  const r = ler("src/routes/api/public/quiz-completed.ts");
  it("nome e variáveis saem do lead gravado, não do corpo da requisição", () => {
    expect(r).not.toMatch(/body\.nome|body\.variaveis|body\.telefone/);
    expect(r).toContain("textoSeguroParaMensagem(leadDoQuiz?.name)");
    expect(r).toContain("variaveisDoLead(");
  });
  it("o navegador não precisa mais mandar texto para a mensagem", () => {
    const p = ler("src/modules/quiz/components/QuizPlayer.tsx");
    const corpo = p.slice(p.indexOf("fetch('/api/public/quiz-completed'"), p.indexOf("trackComplete({ email, phone }"));
    expect(corpo).not.toContain("nome: name");
    expect(corpo).not.toContain("variaveis:");
    expect(corpo).not.toContain("telefone:");
  });
});

describe("SEG-21 · whatsapp-click", () => {
  const r = ler("src/routes/api/public/whatsapp-click.ts");
  it("a resposta pública não diz se o e-mail já é lead nem se o Pixel está ligado", () => {
    expect(r).not.toMatch(/JSON\.stringify\(\{[^}]*leadId/);
    expect(r).not.toMatch(/JSON\.stringify\(\{[^}]*capi:/);
  });
});

describe("SEG-23 · mapeamento de formulário", () => {
  it("confere o que o mapeamento aponta antes de gravar", () => {
    const f = ler("src/lib/meta-forms.functions.ts");
    const salvar = f.slice(f.indexOf("export const saveMetaFormMapping"), f.indexOf("// bulkSetMetaFormStage"));
    expect(salvar).toContain("conferirMapeamentoDaEmpresa(supabaseAdmin, companyId, data)");
    expect(salvar.indexOf("conferirMapeamentoDaEmpresa")).toBeLessThan(salvar.indexOf(".upsert("));
  });
});
