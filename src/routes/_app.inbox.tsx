import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { chatService, type ChatConversation, type ChatMessage } from '@/modules/chat/services/chatService';
import { chatTeamService, type ChatDepartment, type ChatOperator } from '@/modules/chat/services/chatTeamService';
import { quickReplyService, type ChatQuickReply } from '@/modules/chat/services/quickReplyService';
import { useAuth } from '@/core/auth/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Link } from '@tanstack/react-router';
import { Send, MessageCircle, Circle, CheckCheck, User, Zap, ArrowRightLeft, ArrowLeft, Users } from 'lucide-react';
import { useOnlineVisitors } from '@/modules/chat/hooks/useOnlineVisitors';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { formatDistanceToNow } from 'date-fns';
import { ptBR } from 'date-fns/locale';

export const Route = createFileRoute('/_app/inbox')({
  component: InboxPage,
});

function InboxPage() {
  const { company, user } = useAuth();
  const companyId = company?.id;
  const queryClient = useQueryClient();
  const [activeId, setActiveId] = useState<string | null>(null);

  const conversationsQuery = useQuery({
    queryKey: ['chat', 'conversations', companyId],
    queryFn: () => chatService.listConversations(companyId!),
    enabled: !!companyId,
  });

  useEffect(() => {
    if (!companyId) return;
    return chatService.subscribeToConversations(companyId, () => {
      queryClient.invalidateQueries({ queryKey: ['chat', 'conversations', companyId] });
    });
  }, [companyId, queryClient]);

  const conversations = conversationsQuery.data ?? [];
  const active = useMemo(() => conversations.find((c) => c.id === activeId) ?? null, [conversations, activeId]);

  /* Abrir a primeira conversa sozinho só faz sentido com as duas colunas na tela: no
     celular ela cobriria a lista e seria marcada como lida sem ninguém pedir. */
  useEffect(() => {
    if (activeId || conversations.length === 0) return;
    if (window.matchMedia('(min-width: 1024px)').matches) setActiveId(conversations[0].id);
  }, [conversations, activeId]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Com uma conversa aberta no celular o cabeçalho sai: a tela é da conversa. */}
      <header className={cn('flex flex-wrap items-center justify-between gap-3 border-b pb-3', active && 'max-lg:hidden')}>
        <div className="min-w-0">
          <h1 className="titulo-da-tela text-2xl font-semibold flex items-center gap-2">
            <MessageCircle className="h-6 w-6 shrink-0" /> Chat ao vivo
          </h1>
          <p className="hidden text-sm text-muted-foreground sm:block">Atenda visitantes do site em tempo real, capture leads e acompanhe toda a jornada de origem.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 max-sm:[&>*]:min-h-11">
          <OnlineVisitorsPopover companyId={companyId} />
          <Button variant="outline" size="sm" asChild>
            <Link to="/chat-reports">Relatórios</Link>
          </Button>
          <Button variant="outline" size="sm" asChild>
            <Link to="/settings/widgets">Instalar widget</Link>
          </Button>
        </div>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden lg:grid-cols-[320px_minmax(0,1fr)]">
        <aside className={cn('min-h-0 overflow-y-auto lg:border-r', active && 'max-lg:hidden')}>
          {conversationsQuery.isLoading && <div className="p-4 text-sm text-muted-foreground">Carregando…</div>}
          {/* Falha não é caixa vazia: dizer "nenhuma conversa" aqui faria alguém deixar o visitante esperando. */}
          {conversationsQuery.isError && !conversationsQuery.data && (
            <div role="alert" className="space-y-3 p-4 text-sm">
              <p className="font-medium text-foreground">Não foi possível carregar as conversas</p>
              <Button size="sm" variant="outline" className="max-sm:min-h-11" onClick={() => void conversationsQuery.refetch()}>
                Tentar de novo
              </Button>
            </div>
          )}
          {conversationsQuery.isSuccess && conversations.length === 0 && (
            <div className="p-4 text-sm text-muted-foreground space-y-3 lg:p-6">
              <p className="font-medium text-foreground">Nenhuma conversa ainda</p>
              <p>Instale o widget no seu site ou ative o botão de WhatsApp para começar a receber mensagens.</p>
              <Button size="sm" className="w-full max-sm:min-h-11" asChild>
                <Link to="/settings/widgets">Ver instruções</Link>
              </Button>
            </div>
          )}
          {conversations.map((c) => (
            <button
              key={c.id}
              onClick={() => setActiveId(c.id)}
              className={cn(
                'w-full text-left px-4 py-3 border-b hover:bg-muted/40 transition-colors',
                activeId === c.id && 'bg-muted',
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium truncate">
                  {c.visitor_name || c.visitor_email || `Visitante ${c.visitor_id.slice(0, 6)}`}
                </span>
                {c.unread_agent > 0 && (
                  <Badge className="h-5 min-w-5 rounded-full px-1.5">{c.unread_agent}</Badge>
                )}
              </div>
              <div className="text-xs text-muted-foreground flex items-center gap-1 mt-1">
                <Circle className={cn('h-2 w-2 fill-current', c.status === 'open' ? 'text-[var(--sucesso)]' : c.status === 'pending' ? 'text-[var(--aviso)]' : 'text-muted-foreground')} />
                {formatDistanceToNow(new Date(c.last_message_at), { addSuffix: true, locale: ptBR })}
              </div>
            </button>
          ))}
        </aside>

        <section className={cn('flex min-h-0 min-w-0 flex-col overflow-hidden', !active && 'max-lg:hidden')}>
          {active ? (
            <ConversationView key={active.id} conversation={active} agentId={user?.id ?? ''} aoVoltar={() => setActiveId(null)} />
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center gap-3 p-8">
              <MessageCircle className="h-12 w-12 text-muted-foreground/40" />
              <p className="text-sm text-muted-foreground max-w-md">
                {conversations.length === 0 ? 'As conversas do site aparecem aqui.' : 'Escolha uma conversa na lista.'}
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function ConversationView({ conversation, agentId, aoVoltar }: { conversation: ChatConversation; agentId: string; aoVoltar: () => void }) {
  const queryClient = useQueryClient();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [showReplies, setShowReplies] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const messagesQuery = useQuery({
    queryKey: ['chat', 'messages', conversation.id],
    queryFn: () => chatService.listMessages(conversation.id),
  });
  const messages: ChatMessage[] = messagesQuery.data ?? [];

  const repliesQuery = useQuery({
    queryKey: ['chat', 'quick-replies', conversation.company_id],
    queryFn: () => quickReplyService.list(conversation.company_id),
  });
  const replies: ChatQuickReply[] = repliesQuery.data ?? [];

  const filteredReplies = useMemo(() => {
    if (!text.startsWith('/')) return [] as ChatQuickReply[];
    const q = text.slice(1).toLowerCase();
    return replies
      .filter((r) => r.shortcut.toLowerCase().includes(q) || r.content.toLowerCase().includes(q))
      .slice(0, 6);
  }, [text, replies]);

  useEffect(() => {
    setShowReplies(text.startsWith('/') && filteredReplies.length > 0);
  }, [text, filteredReplies.length]);

  useEffect(() => {
    // Marcar como lida é conveniência: se falhar, não pode virar rejeição solta.
    chatService.markRead(conversation.id, 'agent').catch(() => {});
  }, [conversation.id, messages.length]);

  useEffect(() => {
    return chatService.subscribeToMessages(conversation.id, () => {
      queryClient.invalidateQueries({ queryKey: ['chat', 'messages', conversation.id] });
    });
  }, [conversation.id, queryClient]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages.length]);

  function applyReply(r: ChatQuickReply) {
    setText(r.content);
    setShowReplies(false);
    setTimeout(() => inputRef.current?.focus(), 0);
  }

  async function send() {
    const content = text.trim();
    if (!content || sending) return;
    setSending(true);
    try {
      await chatService.sendAgentMessage({
        conversationId: conversation.id,
        companyId: conversation.company_id,
        senderId: agentId,
        content,
      });
      setText('');
    } catch (e) {
      /* Antes não havia `catch`: a mensagem não saía, o texto continuava no
         campo e nada avisava — o atendente achava que tinha respondido. */
      toast.error(e instanceof Error && e.message ? `Não foi possível enviar: ${e.message}` : 'Não foi possível enviar a mensagem.');
    } finally {
      setSending(false);
      // O campo fica desabilitado durante o envio e perde o foco: sem devolvê-lo,
      // cada resposta exigia um clique antes de digitar a próxima.
      setTimeout(() => inputRef.current?.focus(), 0);
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b py-2 lg:px-6 lg:py-3">
        <Button type="button" variant="ghost" size="icon" className="h-11 w-11 shrink-0 lg:hidden" aria-label="Voltar para a lista de conversas" onClick={aoVoltar}>
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium">
            {conversation.visitor_name || conversation.visitor_email || `Visitante ${conversation.visitor_id.slice(0, 8)}`}
          </div>
          <div className="text-xs text-muted-foreground flex items-center gap-2 min-w-0">
            {conversation.visitor_email && <span>{conversation.visitor_email}</span>}
            {conversation.page_url && <span className="truncate">· {conversation.page_url}</span>}
            {conversation.rating && (
              <span className="text-[var(--aviso)] font-medium">· ★ {conversation.rating}/5</span>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 max-lg:w-full max-lg:[&>*]:min-h-11">
          {(conversation as ChatConversation & { lead_id?: string | null }).lead_id && (
            <Button variant="secondary" size="sm" asChild>
              <Link to="/leads/$id" params={{ id: (conversation as ChatConversation & { lead_id?: string | null }).lead_id! }}>
                <User className="h-4 w-4 mr-1" /> Ver lead
              </Link>
            </Button>
          )}
          <TransferPopover conversation={conversation} onDone={() => queryClient.invalidateQueries({ queryKey: ['chat', 'conversations', conversation.company_id] })} />
          <Button
            variant="outline"
            size="sm"
            onClick={async () => {
              try {
                await chatService.closeConversation(conversation.id);
                queryClient.invalidateQueries({ queryKey: ['chat', 'conversations', conversation.company_id] });
              } catch (e) {
                toast.error(e instanceof Error && e.message ? `Não foi possível encerrar: ${e.message}` : 'Não foi possível encerrar a conversa.');
              }
            }}
            disabled={conversation.status === 'closed'}
          >
            Encerrar
          </Button>
        </div>
      </div>

      <ScrollArea className="flex-1">
        <div ref={scrollRef} className="py-4 lg:p-6 space-y-3 max-h-full overflow-y-auto">
          {messages.map((m) => (
            <div key={m.id} className={cn('flex', m.sender_type === 'agent' ? 'justify-end' : 'justify-start')}>
              <Card className={cn(
                'px-3 py-2 max-w-[85%] lg:max-w-[70%] text-sm',
                m.sender_type === 'agent' ? 'bg-primary text-primary-foreground' : 'bg-muted',
              )}>
                <div className="whitespace-pre-wrap break-words">{m.content}</div>
                <div className={cn('text-[10px] mt-1 flex items-center gap-1', m.sender_type === 'agent' ? 'text-primary-foreground/70' : 'text-muted-foreground')}>
                  {new Date(m.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                  {m.sender_type === 'agent' && m.read_at && <CheckCheck className="h-3 w-3" />}
                </div>
              </Card>
            </div>
          ))}
        </div>
      </ScrollArea>

      <div className="border-t relative">
        {showReplies && (
          <div className="absolute bottom-full left-0 right-0 mb-1 mx-3 rounded-md border bg-popover shadow-lg max-h-64 overflow-y-auto z-10">
            <div className="px-3 py-1.5 text-[10px] uppercase tracking-wide text-muted-foreground border-b flex items-center gap-1">
              <Zap className="h-3 w-3" /> Respostas rápidas
            </div>
            {filteredReplies.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => applyReply(r)}
                className="w-full text-left px-3 py-2 hover:bg-muted/60 border-b last:border-b-0"
              >
                <div className="text-xs font-medium">
                  <code className="bg-muted px-1 rounded">/{r.shortcut}</code>
                </div>
                <div className="text-xs text-muted-foreground line-clamp-2 mt-0.5">{r.content}</div>
              </button>
            ))}
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
          className="py-3 lg:px-3 flex items-center gap-2 max-lg:[&_input]:h-11 max-lg:[&_button]:h-11 max-lg:[&_button]:w-11"
        >
          <Input
            ref={inputRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Escreva uma resposta… ( / para atalhos)"
            disabled={sending || conversation.status === 'closed'}
            onKeyDown={(e) => {
              if (e.key === 'Tab' && showReplies && filteredReplies.length > 0) {
                e.preventDefault();
                applyReply(filteredReplies[0]);
              } else if (e.key === 'Escape') {
                setShowReplies(false);
              }
            }}
          />
          <Button type="submit" aria-label="Enviar" disabled={sending || !text.trim() || conversation.status === 'closed'}>
            <Send className="h-4 w-4" />
          </Button>
        </form>
      </div>
    </>
  );
}

function TransferPopover({ conversation, onDone }: { conversation: ChatConversation; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [departmentId, setDepartmentId] = useState<string>(conversation.department_id ?? '');
  const [assignedTo, setAssignedTo] = useState<string>(conversation.assigned_to ?? '');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const { user } = useAuth();

  const departmentsQuery = useQuery({
    queryKey: ['chat', 'departments', conversation.company_id],
    queryFn: () => chatTeamService.listDepartments(conversation.company_id),
    enabled: open,
  });
  const operatorsQuery = useQuery({
    queryKey: ['chat', 'operators', conversation.company_id],
    queryFn: () => chatTeamService.listOperators(conversation.company_id),
    enabled: open,
  });
  const departments: ChatDepartment[] = departmentsQuery.data ?? [];
  const operators: ChatOperator[] = operatorsQuery.data ?? [];
  const filteredOps = departmentId
    ? operators.filter((o) => o.department_id === departmentId && o.is_active)
    : operators.filter((o) => o.is_active);

  async function submit() {
    if (saving) return;
    setSaving(true);
    try {
      const deptLabel = departments.find((d) => d.id === departmentId)?.name;
      const opLabel = operators.find((o) => o.user_id === assignedTo)?.display_name;
      const dest = [deptLabel, opLabel].filter(Boolean).join(' / ') || 'fila geral';
      await chatService.transferConversation({
        conversationId: conversation.id,
        companyId: conversation.company_id,
        departmentId: departmentId || null,
        assignedTo: assignedTo || null,
        note: note.trim() ? `${note.trim()} → ${dest}` : `para ${dest}`,
        actorLabel: user?.email ?? 'Atendente',
      });
      setOpen(false);
      setNote('');
      onDone();
    } catch (e) {
      toast.error(e instanceof Error && e.message ? `Não foi possível transferir: ${e.message}` : 'Não foi possível transferir a conversa.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm">
          <ArrowRightLeft className="h-4 w-4 mr-1" /> Transferir
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 space-y-3" align="end">
        <div className="font-medium text-sm">Transferir conversa</div>
        <div className="space-y-1.5">
          <Label className="text-xs">Setor</Label>
          <select
            className="w-full border rounded-md px-2 py-1.5 text-sm bg-background"
            value={departmentId}
            onChange={(e) => { setDepartmentId(e.target.value); setAssignedTo(''); }}
          >
            <option value="">Sem setor</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs">Atendente</Label>
          <select
            className="w-full border rounded-md px-2 py-1.5 text-sm bg-background"
            value={assignedTo}
            onChange={(e) => setAssignedTo(e.target.value)}
          >
            <option value="">Qualquer atendente do setor</option>
            {filteredOps.map((o) => (
              <option key={o.id} value={o.user_id}>
                {o.display_name || o.user_id.slice(0, 8)} · {o.status}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs">Nota interna (opcional)</Label>
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Contexto da transferência" />
        </div>
        <Button className="w-full" size="sm" onClick={submit} disabled={saving}>
          {saving ? 'Transferindo…' : 'Confirmar transferência'}
        </Button>
      </PopoverContent>
    </Popover>
  );
}

function OnlineVisitorsPopover({ companyId }: { companyId: string | undefined }) {
  const visitors = useOnlineVisitors(companyId);
  const count = visitors.length;
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [messageByVisitor, setMessageByVisitor] = useState<Record<string, string>>({});

  async function startWith(v: { visitor_id: string; visitor_name?: string | null; page_url: string }) {
    if (!companyId || !user?.id || openingId) return;
    const msg = (messageByVisitor[v.visitor_id] || 'Olá! Posso te ajudar em algo?').trim();
    if (!msg) return;
    setOpeningId(v.visitor_id);
    try {
      await chatService.startAgentConversation({
        companyId,
        visitorId: v.visitor_id,
        visitorName: v.visitor_name ?? null,
        pageUrl: v.page_url,
        agentId: user.id,
        firstMessage: msg,
      });
      queryClient.invalidateQueries({ queryKey: ['chat', 'conversations', companyId] });
      setMessageByVisitor((prev) => ({ ...prev, [v.visitor_id]: '' }));
      toast.success('Conversa iniciada.');
    } catch (e) {
      toast.error(e instanceof Error && e.message ? `Não foi possível iniciar: ${e.message}` : 'Não foi possível iniciar a conversa.');
    } finally {
      setOpeningId(null);
    }
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="gap-2">
          <Users className="h-4 w-4" />
          <span>Online</span>
          <Badge variant={count > 0 ? 'default' : 'secondary'} className="ml-1">{count}</Badge>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-96 p-0">
        <div className="px-3 py-2 border-b">
          <div className="text-sm font-semibold">Visitantes online agora</div>
          <div className="text-xs text-muted-foreground">Puxe uma conversa proativa em tempo real</div>
        </div>
        <ScrollArea className="max-h-96">
          {count === 0 && (
            <div className="p-4 text-xs text-muted-foreground">Nenhum visitante com o chat aberto no momento.</div>
          )}
          {visitors.map((v) => {
            let host = v.page_url;
            try { host = new URL(v.page_url).host + new URL(v.page_url).pathname; } catch { /* noop */ }
            const msg = messageByVisitor[v.visitor_id] ?? '';
            return (
              <div key={v.visitor_id} className="px-3 py-2 border-b last:border-b-0 space-y-2">
                <div className="flex items-center gap-2 text-sm">
                  <Circle className="h-2 w-2 fill-green-500 text-[var(--sucesso)]" />
                  <span className="font-medium truncate">{v.visitor_name || 'Visitante anônimo'}</span>
                </div>
                <div className="text-[11px] text-muted-foreground truncate">{host}</div>
                <div className="flex gap-1.5">
                  <Input
                    value={msg}
                    onChange={(e) => setMessageByVisitor((prev) => ({ ...prev, [v.visitor_id]: e.target.value }))}
                    placeholder="Olá! Posso te ajudar em algo?"
                    className="h-8 text-xs"
                  />
                  <Button
                    size="sm"
                    className="h-8"
                    disabled={openingId === v.visitor_id}
                    onClick={() => startWith(v)}
                  >
                    {openingId === v.visitor_id ? '…' : 'Puxar'}
                  </Button>
                </div>
              </div>
            );
          })}
        </ScrollArea>
      </PopoverContent>
    </Popover>
  );
}

