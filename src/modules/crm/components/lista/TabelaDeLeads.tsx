import { Fragment } from 'react';
import { Eye, Link2, MapPin, MessageCircle, MoreHorizontal, Trash2 } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { copiarLinkDoLead } from '@/modules/crm/lib/linkDoLead';
import { formatDateTime, getLeadCity, getLeadOrigin, relativeTime, toTitleCase, whatsappLink } from '@/modules/crm/lib/leadFields';
import { agruparPorChegada, chaveDoCanal, diasNaEtapa, rotuloDoCanalDeOrigem, type GrupoDeChegada } from '@/modules/crm/lib/listaDeLeads';
import { getLeadDisplayName, type LeadRow } from '@/modules/crm/services/leadService';
import type { Stage } from '@/modules/crm/services/stageService';
import { cn } from '@/lib/utils';

export interface ColunaDeLeads { id: string; label: string }

export interface PropsDaLista {
  leads: LeadRow[];
  /** Quantos há em cada grupo no resultado inteiro, não só nesta página. */
  totalPorGrupo: Map<GrupoDeChegada, number>;
  agora: number;
  colunas: ColunaDeLeads[];
  etapas: Stage[];
  nomeDe: (usuarioId: string) => string;
  selecionados: string[];
  aoSelecionar: (id: string) => void;
  aoSelecionarPagina: (marcar: boolean) => void;
  aoAbrir: (lead: LeadRow) => void;
  /** Ausente quando a pessoa não pode excluir leads: o item nem aparece. */
  aoExcluir?: (lead: LeadRow) => void;
}

const nomeNaTela = (l: LeadRow) => toTitleCase(getLeadDisplayName(l)) || getLeadDisplayName(l);

/** "Meta Lead Ad" sobre "Meta Lead Ads" não informa nada: a segunda linha some. */
const mesmoTexto = (a: string, b: string) => a.trim().toLowerCase().replace(/s$/, '') === b.trim().toLowerCase().replace(/s$/, '');

/** Clique que terminou uma seleção de texto (copiar o telefone) não abre a ficha. */
const selecionouTexto = () => typeof window !== 'undefined' && Boolean(window.getSelection()?.toString());

function Etapa({ lead, etapas, agora }: { lead: LeadRow; etapas: Stage[]; agora: number }) {
  const etapa = etapas.find((s) => s.id === (lead as { stage_id?: string | null }).stage_id);
  if (!etapa) return <Badge variant="secondary">Sem etapa</Badge>;
  const dias = diasNaEtapa(lead, agora);
  return (
    <div className="grid justify-items-start gap-[3px]">
      {/* A cor da etapa vai no ponto; o texto fica na cor do corpo e se lê em qualquer matiz. */}
      <Badge variant="outline" className="gap-[5px] whitespace-nowrap font-medium" style={{ borderColor: `${etapa.color}55`, backgroundColor: `${etapa.color}14` }}>
        <span aria-hidden="true" className="h-[7px] w-[7px] rounded-full" style={{ backgroundColor: etapa.color }} />
        {etapa.name}
      </Badge>
      {etapa.kind === 'open' && dias >= 1 && (
        <span className="text-xs tabular-nums text-muted-foreground">há {dias} {dias === 1 ? 'dia' : 'dias'} na etapa</span>
      )}
    </div>
  );
}

function Chegada({ lead }: { lead: LeadRow }) {
  const faz = relativeTime(lead.created_at);
  const data = formatDateTime(lead.created_at);
  return (
    <div className="whitespace-nowrap">
      <div className="text-[13px] font-medium">{faz || data.slice(0, 10)}</div>
      <div className="text-xs tabular-nums text-muted-foreground">{faz ? data : data.slice(-5)}</div>
    </div>
  );
}

function BotaoWhatsApp({ lead, className }: { lead: LeadRow; className?: string }) {
  const link = whatsappLink(lead.phone);
  if (!link) return <span className={cn('inline-block', className)} aria-hidden="true" />;
  return (
    <Button asChild variant="ghost" size="icon" className={className}>
      <a href={link} target="_blank" rel="noopener noreferrer" aria-label={`Abrir WhatsApp de ${nomeNaTela(lead)}`} title="Abrir no WhatsApp">
        <MessageCircle className="h-4 w-4" />
      </a>
    </Button>
  );
}

function Menu({ lead, aoAbrir, aoExcluir, className }: { lead: LeadRow; aoAbrir: PropsDaLista['aoAbrir']; aoExcluir?: PropsDaLista['aoExcluir']; className?: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className={className} aria-label={`Ações de ${nomeNaTela(lead)}`}>
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      {/* O menu vive num portal, mas o clique sobe pela árvore do React até a linha. */}
      <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
        <DropdownMenuItem onClick={() => aoAbrir(lead)} className="gap-2"><Eye className="h-4 w-4" />Ver ficha</DropdownMenuItem>
        <DropdownMenuItem onClick={() => copiarLinkDoLead(lead.id)} className="gap-2"><Link2 className="h-4 w-4" />Copiar link do lead</DropdownMenuItem>
        {aoExcluir && (
          <DropdownMenuItem onClick={() => aoExcluir(lead)} className="gap-2 text-destructive focus:text-destructive">
            <Trash2 className="h-4 w-4" />Excluir
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Cidade é o dado mais fraco da linha (muitas vezes só o DDD): é a primeira a sair quando falta largura. */
const classeDaColuna = (id: string) => (id === 'cidade' ? 'hidden @min-[960px]:table-cell' : undefined);

/** Tabela quando há largura. A linha inteira abre a ficha; o nome é o botão para quem usa teclado. */
export function TabelaDeLeads(p: PropsDaLista) {
  const mostra = (id: string) => p.colunas.some((c) => c.id === id);
  const todosMarcados = p.leads.length > 0 && p.leads.every((l) => p.selecionados.includes(l.id));
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead className="w-10">
            {/* Marca só o que está NESTA PÁGINA: marcar o que não se vê seria excluir às cegas. */}
            <Checkbox aria-label="Selecionar os leads desta página" checked={todosMarcados} onCheckedChange={(v) => p.aoSelecionarPagina(Boolean(v))} />
          </TableHead>
          {p.colunas.map((c) => <TableHead key={c.id} className={classeDaColuna(c.id)}>{c.label}</TableHead>)}
          <TableHead className="w-[89px]"><span className="sr-only">Ações</span></TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {agruparPorChegada(p.leads, p.agora).map((grupo) => (
          <Fragment key={grupo.titulo}>
            <TableRow className="hover:bg-transparent">
              <TableCell colSpan={p.colunas.length + 2} className="bg-muted/50 py-2">
                <h2 className="text-[13px] font-semibold">
                  {grupo.titulo}
                  <span className="ml-2 font-medium tabular-nums text-muted-foreground">{p.totalPorGrupo.get(grupo.titulo) ?? grupo.leads.length}</span>
                </h2>
              </TableCell>
            </TableRow>
            {grupo.leads.map((lead) => {
              const origem = getLeadOrigin(lead);
              const cidade = getLeadCity(lead);
              const canal = rotuloDoCanalDeOrigem(chaveDoCanal(lead));
              return (
                <TableRow
                  key={lead.id}
                  className="cursor-pointer transition-colors hover:bg-muted/60"
                  onClick={() => { if (!selecionouTexto()) p.aoAbrir(lead); }}
                  data-state={p.selecionados.includes(lead.id) ? 'selected' : undefined}
                >
                  <TableCell className="w-10" onClick={(e) => e.stopPropagation()}>
                    <Checkbox checked={p.selecionados.includes(lead.id)} onCheckedChange={() => p.aoSelecionar(lead.id)} aria-label={`Selecionar ${nomeNaTela(lead)}`} />
                  </TableCell>
                  {mostra('contato') && (
                    <TableCell className="min-w-[200px] max-w-[200px] @min-[1080px]:max-w-[320px]">
                      <button type="button" className="block max-w-full truncate rounded text-left text-sm font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" title={nomeNaTela(lead)}>
                        {nomeNaTela(lead)}
                      </button>
                      <div className="truncate text-[13px] tabular-nums text-muted-foreground">{lead.phone || lead.email || 'Sem contato informado'}</div>
                    </TableCell>
                  )}
                  {mostra('origem') && (
                    <TableCell className="max-w-[160px] @min-[1080px]:max-w-[233px]">
                      <div className="truncate text-[13px] font-medium" title={origem ?? undefined}>{origem ?? <span className="font-normal text-muted-foreground">Sem formulário</span>}</div>
                      {!(origem && mesmoTexto(origem, canal)) && <div className="truncate text-xs text-muted-foreground">{canal}</div>}
                    </TableCell>
                  )}
                  {mostra('cidade') && (
                    <TableCell className={classeDaColuna('cidade')}>
                      {cidade ? (
                        <span className="flex items-center gap-[5px] text-[13px]" title={cidade.inferred ? 'Deduzido do DDD do telefone' : undefined}>
                          {cidade.inferred && <MapPin className="h-3 w-3 shrink-0 text-muted-foreground/60" />}
                          <span className={cidade.inferred ? 'text-muted-foreground' : 'font-medium'}>{cidade.label}</span>
                        </span>
                      ) : <span className="text-[13px] text-muted-foreground">—</span>}
                    </TableCell>
                  )}
                  {mostra('status') && <TableCell><Etapa lead={lead} etapas={p.etapas} agora={p.agora} /></TableCell>}
                  {mostra('atribuido') && (
                    <TableCell className="whitespace-nowrap text-[13px]">
                      {lead.assigned_to ? p.nomeDe(lead.assigned_to) : <span className="text-muted-foreground">Sem responsável</span>}
                    </TableCell>
                  )}
                  {mostra('criado') && <TableCell><Chegada lead={lead} /></TableCell>}
                  <TableCell className="whitespace-nowrap text-right" onClick={(e) => e.stopPropagation()}>
                    <BotaoWhatsApp lead={lead} className="h-[34px] w-[34px]" />
                    <Menu lead={lead} aoAbrir={p.aoAbrir} aoExcluir={p.aoExcluir} className="h-[34px] w-[34px]" />
                  </TableCell>
                </TableRow>
              );
            })}
          </Fragment>
        ))}
      </TableBody>
    </Table>
  );
}

/** Sem largura (celular, ou janela estreita com o menu aberto) vira fila de cartões, com o WhatsApp à mão. */
export function CartoesDeLeads(p: PropsDaLista) {
  return (
    <div>
      {agruparPorChegada(p.leads, p.agora).map((grupo) => (
        <section key={grupo.titulo} aria-label={grupo.titulo}>
          <h2 className="border-b bg-muted/50 px-[13px] py-2 text-[13px] font-semibold">
            {grupo.titulo}
            <span className="ml-2 font-medium tabular-nums text-muted-foreground">{p.totalPorGrupo.get(grupo.titulo) ?? grupo.leads.length}</span>
          </h2>
          <ul>
            {grupo.leads.map((lead) => (
              <li key={lead.id} className={cn('flex items-start gap-[5px] border-b py-2 pl-[5px] pr-[5px]', p.selecionados.includes(lead.id) && 'bg-[var(--selecao-suave)]')}>
                <label className="flex h-11 w-9 shrink-0 items-center justify-center">
                  <Checkbox checked={p.selecionados.includes(lead.id)} onCheckedChange={() => p.aoSelecionar(lead.id)} aria-label={`Selecionar ${nomeNaTela(lead)}`} />
                </label>
                <button type="button" onClick={() => p.aoAbrir(lead)} className="grid min-w-0 flex-1 gap-[3px] text-left">
                  <span className="truncate text-sm font-semibold">{nomeNaTela(lead)}</span>
                  <span className="truncate text-[13px] text-muted-foreground">
                    {relativeTime(lead.created_at) || formatDateTime(lead.created_at).slice(0, 10)} · {getLeadOrigin(lead) ?? rotuloDoCanalDeOrigem(chaveDoCanal(lead))}
                  </span>
                  <span className="mt-[3px]"><Etapa lead={lead} etapas={p.etapas} agora={p.agora} /></span>
                </button>
                <div className="flex shrink-0">
                  <BotaoWhatsApp lead={lead} className="h-11 w-11" />
                  <Menu lead={lead} aoAbrir={p.aoAbrir} aoExcluir={p.aoExcluir} className="h-11 w-11" />
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
