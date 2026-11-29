import { MENSAGEM_SEM_PERMISSAO } from '@/lib/erroDePermissao';
import { supabase } from '@/lib/supabase';
import type { Database, Json } from '@/integrations/supabase/types';

export type LeadRow = Database['public']['Tables']['leads']['Row'];
export type LeadInsert = Database['public']['Tables']['leads']['Insert'];
export type LeadEventRow = Database['public']['Tables']['lead_events']['Row'];

export type LeadTemperature = 'hot' | 'warm' | 'cold';

export interface LeadFilters {
  search?: string;
  status?: string;
  /** Etapa do funil (`stages.id`). Substitui o filtro por `status`. */
  stageId?: string;
  temperature?: LeadTemperature | 'all';
  includeArchived?: boolean;
  assignment?: 'all' | 'mine' | 'unassigned';
  currentUserId?: string | null;
  metaFormId?: string | 'all';
}

export interface MetaFormOption {
  form_id: string;
  form_name: string;
}


export interface CreateLeadInput {
  companyId: string;
  name: string;
  email?: string;
  phone?: string;
  companyName?: string;
  source?: string;
}

export interface UpdateLeadStatusInput {
  leadId: string;
  companyId: string;
  status: string;
}

export interface ArchiveLeadInput {
  leadId: string;
  companyId: string;
}

export interface LeadPageView {
  id: string;
  title: string | null;
  url: string;
  created_at: string | null;
}

export interface LeadDetails {
  lead: LeadRow;
  events: LeadEventRow[];
  tracking: LeadPageView[];
  analysis: Record<string, Json> | null;
}

const EMPTY_METADATA: Record<string, Json> = {};

import { validarTelefone } from "@/modules/quiz/lib/telefone";
import { validarEmail } from "@/modules/quiz/lib/email";
import {
  acharDuplicado,
  padraoDeBuscaDoFim,
  normalizarEmail,
} from "@/modules/crm/lib/identidadeDoLead";

/** Mensagem de erro para e-mail/telefone digitados à mão, ou `null` se servem. */
function validarContatoManual(email: string | null | undefined, phone: string | null | undefined): string | null {
  const e = email?.trim();
  if (e) {
    const erro = validarEmail(e);
    if (erro) return erro;
  }
  const t = phone?.trim();
  if (t) {
    const erro = validarTelefone(t);
    if (erro) return erro;
  }
  return null;
}

function normalizeText(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function sanitizeSearchTerm(value: string): string {
  return value.trim().replace(/[,%()]/g, ' ').replace(/\s+/g, ' ');
}

function isJsonRecord(value: Json | null | undefined): value is Record<string, Json> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function getRecordString(record: Record<string, Json>, key: string): string | null {
  const value = record[key];
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function createTemperature(score: number): LeadTemperature {
  if (score >= 75) return 'hot';
  if (score >= 40) return 'warm';
  return 'cold';
}

export function getLeadMetadata(lead: LeadRow): Record<string, Json> {
  return isJsonRecord(lead.metadata) ? lead.metadata : EMPTY_METADATA;
}

export function getLeadScore(lead: LeadRow): number {
  return Math.max(0, Math.min(100, lead.score ?? lead.lead_score ?? 0));
}

export function getLeadTemperature(lead: LeadRow): LeadTemperature {
  const value = lead.temperature ?? lead.lead_temperature;
  if (value === 'hot' || value === 'warm' || value === 'cold') return value;
  return createTemperature(getLeadScore(lead));
}

export function getLeadDisplayName(lead: LeadRow): string {
  return lead.name?.trim() || lead.email?.trim() || lead.phone?.trim() || 'Lead sem nome';
}

export function getLeadCompanyName(lead: LeadRow): string | null {
  const metadata = getLeadMetadata(lead);
  return getRecordString(metadata, 'company_name') ?? getRecordString(metadata, 'company');
}

export function getLeadVisitorId(lead: LeadRow): string | null {
  const metadata = getLeadMetadata(lead);
  return getRecordString(metadata, 'visitor_id') ?? lead.external_id ?? null;
}

/** Teto de linhas por resposta do banco (PGRST_DB_MAX_ROWS na produção). */
export const LINHAS_POR_PEDIDO = 1000;

/** Todos os leads que combinam com o filtro, pedidos em blocos: uma consulta só era cortada em 1.000 sem aviso. */
export async function listLeads(companyId: string, filters: LeadFilters = {}): Promise<LeadRow[]> {
  const todos: LeadRow[] = [];
  for (let de = 0; ; de += LINHAS_POR_PEDIDO) {
    const { data, error } = await consultaDeLeads(companyId, filters).range(de, de + LINHAS_POR_PEDIDO - 1);
    if (error) throw error;
    todos.push(...((data ?? []) as LeadRow[]));
    if ((data?.length ?? 0) < LINHAS_POR_PEDIDO) return todos;
  }
}

function consultaDeLeads(companyId: string, filters: LeadFilters) {
  let request = supabase
    .from('leads')
    .select('*')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false })
    // Desempate fixo: sem ele, dois leads do mesmo instante podem trocar de bloco e um sumir.
    .order('id', { ascending: false });

  if (!filters.includeArchived) {
    request = request.neq('status', 'archived');
  }

  if (filters.status && filters.status !== 'all') {
    request = request.eq('status', filters.status);
  }

  // Filtra pela etapa real do funil. O filtro antigo era por `status`, que
  // agora é grosso (novo / em atendimento / ganho / perdido) — escolher
  // "Qualificado" ali não traria ninguém.
  if (filters.stageId && filters.stageId !== 'all') {
    request = request.eq('stage_id', filters.stageId);
  }

  if (filters.temperature && filters.temperature !== 'all') {
    request = request.or(`temperature.eq.${filters.temperature},lead_temperature.eq.${filters.temperature}`);
  }

  if (filters.assignment === 'mine' && filters.currentUserId) {
    request = request.eq('assigned_to', filters.currentUserId);
  } else if (filters.assignment === 'unassigned') {
    request = request.is('assigned_to', null);
  }

  if (filters.metaFormId && filters.metaFormId !== 'all') {
    // Só o id do formulário: a origem gravada varia (`facebook`, `meta_leadads`…) conforme o mapeamento.
    request = request.filter('metadata->>meta_form_id', 'eq', filters.metaFormId);
  }

  const searchTerm = filters.search ? sanitizeSearchTerm(filters.search) : '';
  if (searchTerm.length >= 2) {
    /* O telefone fica gravado só com dígitos na quase totalidade dos leads
       (567 de 571 na base em 15/10), e quem busca digita "(27) 99999-8888".
       Com a máscara no termo nada casava. Quando o termo é um número, procura
       também pelos dígitos. */
    const digitos = searchTerm.replace(/\D/g, '');
    const pareceNumero = digitos.length >= 4 && /^[\d\s()+\-.]+$/.test(searchTerm);
    const clausulas = [
      `name.ilike.%${searchTerm}%`,
      `email.ilike.%${searchTerm}%`,
      `phone.ilike.%${searchTerm}%`,
    ];
    if (pareceNumero && digitos !== searchTerm) clausulas.push(`phone.ilike.%${digitos}%`);
    request = request.or(clausulas.join(','));
  }

  return request;
}

export async function listMetaFormsForCompany(companyId: string): Promise<MetaFormOption[]> {
  const { data, error } = await supabase
    .from('meta_lead_forms')
    .select('form_id, form_name')
    .eq('company_id', companyId)
    .order('form_name', { ascending: true });
  if (error) return [];
  return (data ?? []) as MetaFormOption[];
}


/**
 * Lead que já existe com o mesmo contato, na mesma empresa.
 *
 * A busca no banco é LARGA e a conferência é ESTREITA, de propósito: o telefone
 * fica gravado como foi digitado, com máscara, então procurar pela forma
 * normalizada não acharia nada. Busca-se pelo fim do número e confirma-se com
 * `mesmaPessoa`, que compara já normalizado. Assim nenhum palpite vira fusão.
 */
export async function acharLeadComMesmoContato(
  companyId: string,
  contato: { email?: string; phone?: string },
): Promise<Pick<LeadRow, "id" | "name" | "email" | "phone"> | null> {
  const email = normalizarEmail(contato.email);
  const padrao = padraoDeBuscaDoFim(contato.phone);
  if (!email && !padrao) return null;

  const filtros: string[] = [];
  if (email) filtros.push(`email.ilike.${email}`);
  if (padrao) filtros.push(`phone.like.${padrao}`);

  const { data, error } = await supabase
    .from("leads")
    .select("id, name, email, phone")
    .eq("company_id", companyId)
    .or(filtros.join(","))
    .limit(25);

  /* Falha de consulta não pode impedir a criação: o pior caso de não achar o
     duplicado é um lead a mais, e o pior caso de barrar é perder o lead. */
  if (error) return null;

  const candidatos = (data ?? []) as Pick<LeadRow, "id" | "name" | "email" | "phone">[];
  return acharDuplicado({ email: contato.email, phone: contato.phone }, candidatos);
}

/** Criação barrada porque o contato já existe. Carrega para ONDE ir. */
export class LeadDuplicadoError extends Error {
  constructor(public readonly leadExistente: { id: string; name: string | null }) {
    super(
      `Já existe um lead com este contato: ${leadExistente.name?.trim() || "sem nome"}. Abra o lead existente em vez de criar outro.`,
    );
    this.name = "LeadDuplicadoError";
  }
}

export async function createLead(input: CreateLeadInput): Promise<LeadRow> {
  /* Medido na base em 13/10: 28 linhas excedentes em 560 leads, 5% do CRM.
     Duplicata não é ruído de contagem — é o vendedor ligando para quem outro
     vendedor já ligou, e a mesma pessoa recebendo a automação duas vezes.

     Aqui BARRA em vez de fundir: numa criação manual quem está na tela sabe o
     que quer, e fundir sem perguntar tiraria dele a escolha. */
  /* Mesmas regras do quiz. Sem elas, o CRM aceitava "2121121221212" como
     telefone e "abc" como e-mail, e o lead nascia impossível de contatar. */
  const erroDeContato = validarContatoManual(input.email, input.phone);
  if (erroDeContato) throw new Error(erroDeContato);

  const duplicado = await acharLeadComMesmoContato(input.companyId, {
    email: input.email,
    phone: input.phone,
  });
  if (duplicado) throw new LeadDuplicadoError(duplicado);

  const metadata: Record<string, Json> = {
    created_manually: true,
    created_from: 'lead_list',
  };

  const companyName = normalizeText(input.companyName);
  if (companyName) metadata.company_name = companyName;

  const payload: LeadInsert = {
    company_id: input.companyId,
    name: normalizeText(input.name),
    email: normalizeText(input.email),
    phone: normalizeText(input.phone),
    source: normalizeText(input.source) ?? 'manual',
    status: 'new',
    lead_score: 0,
    score: 0,
    lead_temperature: 'cold',
    temperature: 'cold',
    metadata,
  };

  const { data, error } = await supabase.from('leads').insert(payload).select('*').single();
  if (error) throw error;

  const lead = data as LeadRow;
  await createLeadEvent(lead.id, 'lead_created', 'Lead criado manualmente.', { source: 'lead_list' });
  return lead;
}

/** Um lead só, da própria empresa; `null` quando não existe. */
export async function getLead(leadId: string, companyId: string): Promise<LeadRow | null> {
  const { data, error } = await supabase
    .from('leads')
    .select('*')
    .eq('id', leadId)
    .eq('company_id', companyId)
    .maybeSingle();
  if (error) throw error;
  return (data as LeadRow | null) ?? null;
}

export async function getLeadDetails(leadId: string, companyId: string): Promise<LeadDetails | null> {
  const { data, error } = await supabase
    .from('leads')
    .select('*')
    .eq('id', leadId)
    .eq('company_id', companyId)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  const lead = data as LeadRow;
  const [events, tracking, analysis] = await Promise.all([
    fetchLeadEvents(lead.id),
    fetchLeadTracking(lead),
    fetchLatestAnalysis(lead.id),
  ]);

  return { lead, events, tracking, analysis };
}

export async function updateLeadStatus(input: UpdateLeadStatusInput): Promise<LeadRow> {
  const { data, error } = await supabase
    .from('leads')
    .update({ status: input.status, updated_at: new Date().toISOString() })
    .eq('id', input.leadId)
    .eq('company_id', input.companyId)
    .select('*')
    .single();

  if (error) throw error;

  await createLeadEvent(input.leadId, 'status_changed', `Status alterado para ${input.status}.`, {
    status: input.status,
  });

  return data as LeadRow;
}

/** Campos do lead que o usuário edita à mão na ficha. */
export interface EditableLeadFields {
  name: string | null;
  email: string | null;
  phone: string | null;
  city: string | null;
}

/**
 * Corrige os dados de contato de um lead.
 *
 * Só estes quatro campos: o resto da ficha é rastro de origem (UTMs, id do
 * anúncio, respostas do formulário) e reescrever isso à mão transformaria o
 * histórico de captação em ficção.
 *
 * `company_id` no filtro além do id: sem ele, um id vazado editaria lead de
 * outra empresa mesmo com o RLS ativo, caso a policy afrouxe um dia.
 */
export async function updateLead(input: {
  leadId: string;
  companyId: string;
  patch: Partial<EditableLeadFields>;
}): Promise<LeadRow> {
  const patch: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input.patch)) {
    // String vazia vira NULL: "—" na ficha é honesto, "" é um campo que
    // parece preenchido e não está.
    const trimmed = typeof value === 'string' ? value.trim() : value;
    patch[key] = trimmed === '' ? null : trimmed;
  }
  if (!Object.keys(patch).length) throw new Error('Nada para salvar.');
  const erroDeContato = validarContatoManual(
    typeof patch.email === 'string' ? patch.email : null,
    typeof patch.phone === 'string' ? patch.phone : null,
  );
  if (erroDeContato) throw new Error(erroDeContato);
  patch.updated_at = new Date().toISOString();

  const { data, error } = await supabase
    .from('leads')
    .update(patch as never)
    .eq('id', input.leadId)
    .eq('company_id', input.companyId)
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  return data as LeadRow;
}

export const SEM_PERMISSAO_PARA_EXCLUIR =
  'Você não tem permissão para excluir leads. Peça a um administrador.';

/**
 * Apaga o lead de vez.
 *
 * Dez tabelas apagam em cascata junto: anotações, anexos, etiquetas,
 * histórico, mensagens de WhatsApp e afins. Não há desfazer — quem chama
 * precisa ter confirmado com o usuário antes.
 *
 * Os arquivos dos anexos ficam no Storage e não seguem a cascata do Postgres,
 * então são removidos aqui, antes, senão viram lixo pago para sempre.
 */
export async function deleteLeads(input: { leadIds: string[]; companyId: string }): Promise<number> {
  if (!input.leadIds.length) return 0;

  // Uma consulta e um remove pro lote inteiro, em vez de N chamadas: com 50
  // leads selecionados, o laço faria 100 idas ao servidor.
  const { data: files } = await (supabase as any)
    .from('lead_attachments')
    .select('storage_path')
    .in('lead_id', input.leadIds);

  const paths = (files ?? [])
    .map((f: { storage_path?: string | null }) => f.storage_path)
    .filter(Boolean) as string[];

  /* O banco PRIMEIRO. Antes os arquivos eram removidos antes do DELETE: se o
     DELETE falhasse (permissão, rede), os leads ficavam de pé sem os anexos —
     perda sem volta. Arquivo órfão no bucket é o mal menor. */
  const { data: apagados, error } = await supabase
    .from('leads')
    .delete()
    .in('id', input.leadIds)
    .eq('company_id', input.companyId)
    .select('id');

  if (error) throw new Error(error.message);
  // O RLS que barra o DELETE não devolve erro, só zero linhas: sem esta conferência a tela
  // dava "excluído" e os anexos do Storage eram apagados de leads que continuaram existindo.
  if (!apagados?.length) throw new Error(SEM_PERMISSAO_PARA_EXCLUIR);

  if (paths.length) {
    await supabase.storage.from('lead-attachments').remove(paths).catch(() => {});
  }
  return apagados.length;
}

export async function deleteLead(input: { leadId: string; companyId: string }): Promise<void> {
  const { data: files } = await (supabase as any)
    .from('lead_attachments')
    .select('storage_path')
    .eq('lead_id', input.leadId);

  const paths = (files ?? [])
    .map((f: { storage_path?: string | null }) => f.storage_path)
    .filter(Boolean) as string[];

  const { data: apagados, error } = await supabase
    .from('leads')
    .delete()
    .eq('id', input.leadId)
    .eq('company_id', input.companyId)
    .select('id');

  if (error) throw new Error(error.message);
  if (!apagados?.length) throw new Error(SEM_PERMISSAO_PARA_EXCLUIR);

  if (paths.length) {
    // Depois do DELETE, e sem travar: arquivo órfão no bucket é menos grave do
    // que apagar os anexos de um lead que acabou não sendo excluído.
    await supabase.storage.from('lead-attachments').remove(paths).catch(() => {});
  }
}

export async function archiveLead(input: ArchiveLeadInput): Promise<LeadRow> {
  const archivedAt = new Date().toISOString();
  const { data: currentLead, error: readError } = await supabase
    .from('leads')
    .select('*')
    .eq('id', input.leadId)
    .eq('company_id', input.companyId)
    .single();

  if (readError) throw readError;

  const metadata: Record<string, Json> = {
    ...getLeadMetadata(currentLead as LeadRow),
    archived_at: archivedAt,
  };

  const { data, error } = await supabase
    .from('leads')
    .update({ status: 'archived', metadata, updated_at: new Date().toISOString() })
    .eq('id', input.leadId)
    .eq('company_id', input.companyId)
    .select('*')
    .single();

  if (error) throw error;

  await createLeadEvent(input.leadId, 'lead_archived', 'Lead arquivado para manter histórico sem exclusão física.', {
    archived_at: archivedAt,
  });

  return data as LeadRow;
}

async function fetchLeadEvents(leadId: string): Promise<LeadEventRow[]> {
  const { data, error } = await supabase
    .from('lead_events')
    .select('*')
    .eq('lead_id', leadId)
    .order('created_at', { ascending: false });

  if (error) return [];
  return (data ?? []) as LeadEventRow[];
}

async function fetchLeadTracking(lead: LeadRow): Promise<LeadPageView[]> {
  const visitorId = getLeadVisitorId(lead);
  if (!visitorId) return [];

  const { data, error } = await supabase
    .from('page_views')
    .select('id,title,url,created_at,sessions!inner(visitor_id)')
    .eq('sessions.visitor_id', visitorId)
    .order('created_at', { ascending: false })
    .limit(25);

  if (error) return [];

  return ((data ?? []) as Array<Partial<LeadPageView>>)
    .filter((view): view is LeadPageView => typeof view.id === 'string' && typeof view.url === 'string')
    .map((view) => ({
      id: view.id,
      title: view.title ?? null,
      url: view.url,
      created_at: view.created_at ?? null,
    }));
}

async function fetchLatestAnalysis(leadId: string): Promise<Record<string, Json> | null> {
  const { data, error } = await supabase
    .from('ai_analysis')
    .select('*')
    .eq('lead_id', leadId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error || !data || typeof data !== 'object' || Array.isArray(data)) return null;
  return data as Record<string, Json>;
}

async function createLeadEvent(
  leadId: string,
  eventType: string,
  description: string,
  metadata: Record<string, Json>,
): Promise<void> {
  await supabase.from('lead_events').insert({
    lead_id: leadId,
    event_type: eventType,
    description,
    metadata,
  });
}
/**
 * O caminho que o lead percorreu, do mais antigo ao mais recente.
 *
 * Vem do gatilho no banco, não da tela: o registro que a tela fazia só cobria o
 * arrastar no Kanban, então lead movido por etiqueta do WhatsApp ou por
 * automação sumia do histórico. Nome e posição da etapa são os do momento do
 * movimento — renomear ou reordenar o funil depois não reescreve o passado.
 */
export interface MovimentoDeEtapa {
  from_stage_name: string | null;
  from_order_index: number | null;
  to_stage_name: string | null;
  to_order_index: number | null;
  moved_at: string;
  moved_by: string | null;
  origem: string | null;
  /** Fotografado no movimento, quando o destino era etapa de perda. */
  loss_reason_name: string | null;
}

export async function listarCaminhoDoLead(leadId: string): Promise<MovimentoDeEtapa[]> {
  const { data, error } = await supabase
    .from('lead_stage_history')
    .select('from_stage_name, from_order_index, to_stage_name, to_order_index, moved_at, moved_by, origem, loss_reason_name')
    .eq('lead_id', leadId)
    .order('moved_at', { ascending: true });
  if (error) throw error;
  return (data ?? []) as MovimentoDeEtapa[];
}

/**
 * Até onde o lead chegou — a posição mais funda que ele alcançou, mesmo que
 * tenha voltado depois. É o número que dá sentido a público de lead perdido:
 * quem caiu em "Proposta enviada" não é o mesmo que caiu em "Primeiro contato".
 *
 * Lê o histórico E a etapa atual, porque o histórico começa agora: um lead
 * parado desde julho não tem movimento registrado, e olhar só o histórico diria
 * que ele nunca saiu do lugar.
 */
export async function profundidadeMaximaDoLead(leadId: string): Promise<number> {
  const { data, error } = await (supabase as any).rpc('profundidade_maxima_do_lead', {
    p_lead_id: leadId,
  });
  if (error) throw error;
  return typeof data === 'number' ? data : -1;
}

/**
 * Define o responsável pelo lead.
 *
 * `null` devolve o lead para a fila de ninguém — que é um estado legítimo, e
 * diferente de nunca ter tido dono, porque a data de alteração registra quando.
 */
export async function atribuirResponsavel(
  leadId: string,
  userId: string | null,
): Promise<void> {
  const { data: atualizados, error } = await (supabase as any)
    .from('leads')
    .update({ assigned_to: userId, updated_at: new Date().toISOString() })
    .eq('id', leadId)
    .select('id');
  if (error) throw new Error(error.message);
  // Zero linhas = o RLS filtrou o UPDATE (sem permissão); não pode parecer que atribuiu.
  if (!atualizados?.length) throw new Error(MENSAGEM_SEM_PERMISSAO);
}
