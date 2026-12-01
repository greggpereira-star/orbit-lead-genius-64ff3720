/**
 * Quem trabalha nesta empresa.
 *
 * Existe para o campo de responsável do lead: `leads.assigned_to` já estava no
 * banco e só o mapeamento de formulário da Meta escrevia nele. Medido em
 * 03/10/2026: 0 dos 489 leads tinham dono. Sem isso não há como perguntar
 * "quantos leads o João está segurando?" nem cobrar follow-up de alguém.
 */
import type { Responsavel } from '@/lib/equipe/responsaveis';

export type MembroDaEquipe = Responsavel;

/**
 * Pelo servidor: a regra do banco só deixa o navegador ler o próprio vínculo, e a lista montada
 * aqui mostrava apenas quem estava logado.
 */
export async function listarMembrosDaEquipe(companyId: string): Promise<MembroDaEquipe[]> {
  // Carregada na hora, como as outras funções de servidor chamadas pelos serviços.
  const { listarResponsaveis } = await import('@/lib/equipe.functions');
  const r = await listarResponsaveis();
  return r.companyId === companyId ? r.membros : [];
}
