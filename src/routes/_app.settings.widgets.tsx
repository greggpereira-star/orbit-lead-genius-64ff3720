import { createFileRoute } from '@tanstack/react-router';
import { useState, useMemo, useEffect } from 'react';
import { useAuth } from '@/core/auth/hooks/useAuth';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Copy, Check, MessageSquare, Phone, Shield, X } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';

export const Route = createFileRoute('/_app/settings/widgets')({
  component: WidgetsSettings,
});

function SnippetBox({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="relative">
      <pre className="bg-muted text-foreground text-xs p-4 rounded-lg overflow-x-auto border">
        <code>{code}</code>
      </pre>
      <Button
        size="sm"
        variant="secondary"
        className="absolute top-2 right-2 gap-1"
        onClick={() => {
          navigator.clipboard.writeText(code);
          setCopied(true);
          toast.success('Snippet copiado');
          setTimeout(() => setCopied(false), 2000);
        }}
      >
        {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
        {copied ? 'Copiado' : 'Copiar'}
      </Button>
    </div>
  );
}

function WidgetsSettings() {
  const { company } = useAuth();
  const companyId = company?.id ?? 'SEU_COMPANY_ID';
  const host = typeof window !== 'undefined' ? window.location.origin : 'https://www.altleadflow.com.br';

  const [chatColor, setChatColor] = useState('#4f46e5');
  const [inviteMessage, setInviteMessage] = useState('Posso ajudar? 👋');
  const [inviteDelay, setInviteDelay] = useState('8');
  const [waPhone, setWaPhone] = useState('5511999999999');
  const [waMessage, setWaMessage] = useState('Olá! Vim pelo site e quero saber mais.');
  const [waLabel, setWaLabel] = useState('Fale no WhatsApp');
  const [waColor, setWaColor] = useState('#25D366');
  const [allowedDomains, setAllowedDomains] = useState<string[]>([]);
  const [newDomain, setNewDomain] = useState('');
  const [savingDomains, setSavingDomains] = useState(false);

  useEffect(() => {
    if (!company?.id) return;
    (async () => {
      const { data } = await supabase.from('companies' as never).select('chat_allowed_domains').eq('id' as never, company.id as never).maybeSingle();
      const row = data as { chat_allowed_domains?: string[] } | null;
      setAllowedDomains(row?.chat_allowed_domains ?? []);
    })();
  }, [company?.id]);

  function normalizeDomain(raw: string): string {
    let v = raw.trim().toLowerCase();
    if (!v) return '';
    try { v = new URL(v.startsWith('http') ? v : `https://${v}`).hostname; } catch { /* noop */ }
    return v.replace(/^www\./, '');
  }

  async function saveDomains(next: string[]) {
    if (!company?.id) return;
    setSavingDomains(true);
    // `.select('id')`: sem permissão o banco não dá erro, só não altera nenhuma linha.
    const { data, error } = await supabase.from('companies' as never).update({ chat_allowed_domains: next } as never).eq('id' as never, company.id as never).select('id' as never);
    setSavingDomains(false);
    if (error || !data || (data as unknown[]).length === 0) { toast.error('Não foi possível salvar. Só dono e administrador alteram a empresa.'); return; }
    setAllowedDomains(next);
    toast.success('Domínios atualizados');
  }

  function addDomain() {
    const d = normalizeDomain(newDomain);
    if (!d) return;
    if (allowedDomains.includes(d)) { toast.info('Domínio já está na lista'); return; }
    saveDomains([...allowedDomains, d]);
    setNewDomain('');
  }
  function removeDomain(d: string) { saveDomains(allowedDomains.filter((x) => x !== d)); }

  const chatSnippet = useMemo(
    () => `<script src="${host}/chat-widget.js"
  data-company-id="${companyId}"
  data-color="${chatColor}"${inviteMessage ? `
  data-invite-message="${inviteMessage}"
  data-invite-delay="${inviteDelay || '0'}"` : ''}
  defer></script>`,
    [host, companyId, chatColor, inviteMessage, inviteDelay],
  );

  const waSnippet = useMemo(
    () => `<script src="${host}/whatsapp-widget.js"
  data-company-id="${companyId}"
  data-phone="${waPhone}"
  data-message="${waMessage}"
  data-label="${waLabel}"
  data-color="${waColor}"
  data-position="bottom-right" defer></script>`,
    [host, companyId, waPhone, waMessage, waLabel, waColor],
  );

  return (
    <div className="space-y-6">
      <div>
        <h2 className="titulo-da-tela text-xl font-semibold">Widgets para o seu site</h2>
        <p className="text-muted-foreground text-sm">
          Instale o chat ao vivo e o botão de WhatsApp em qualquer site. Todos os cliques e conversas são rastreados
          automaticamente (UTMs, fbclid, gclid) e viram leads no seu CRM.
        </p>
      </div>

      <Tabs defaultValue="chat" className="w-full">
        <TabsList className="grid w-full grid-cols-2 max-w-md">
          <TabsTrigger value="chat" className="gap-2">
            <MessageSquare className="h-4 w-4" /> Chat ao vivo
          </TabsTrigger>
          <TabsTrigger value="whatsapp" className="gap-2">
            <Phone className="h-4 w-4" /> WhatsApp
          </TabsTrigger>
        </TabsList>

        <TabsContent value="chat" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Chat ao vivo</CardTitle>
              <CardDescription>
                Widget flutuante que abre uma conversa em tempo real com sua equipe no Inbox.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="chat-color">Cor do botão</Label>
                  <div className="flex gap-2 items-center">
                    <Input
                      id="chat-color"
                      type="color"
                      value={chatColor}
                      onChange={(e) => setChatColor(e.target.value)}
                      className="w-16 h-10 p-1"
                    />
                    <Input value={chatColor} onChange={(e) => setChatColor(e.target.value)} />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="invite-delay">Convite proativo após (segundos)</Label>
                  <Input
                    id="invite-delay"
                    type="number"
                    min="0"
                    value={inviteDelay}
                    onChange={(e) => setInviteDelay(e.target.value)}
                  />
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="invite-msg">Mensagem do convite (vazio = desativado)</Label>
                  <Input
                    id="invite-msg"
                    value={inviteMessage}
                    onChange={(e) => setInviteMessage(e.target.value)}
                    placeholder="Posso ajudar? 👋"
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label>Cole antes do &lt;/body&gt; do seu site</Label>
                <SnippetBox code={chatSnippet} />
              </div>
            </CardContent>
          </Card>

          <Card className="mt-4">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base"><Shield className="h-4 w-4" /> Domínios autorizados</CardTitle>
              <CardDescription>
                Restrinja o chat a domínios específicos. Deixe em branco para permitir qualquer site. Subdomínios são aceitos automaticamente.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex gap-2">
                <Input
                  placeholder="exemplo.com.br"
                  value={newDomain}
                  onChange={(e) => setNewDomain(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addDomain(); } }}
                />
                <Button onClick={addDomain} disabled={savingDomains || !newDomain.trim()}>Adicionar</Button>
              </div>
              {allowedDomains.length === 0 ? (
                <p className="text-xs text-muted-foreground">Nenhum domínio configurado — o chat funcionará em qualquer site.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {allowedDomains.map((d) => (
                    <Badge key={d} variant="secondary" className="gap-1 pr-1">
                      {d}
                      <button type="button" onClick={() => removeDomain(d)} className="hover:bg-muted-foreground/20 rounded-sm p-0.5" aria-label={`Remover ${d}`}>
                        <X className="h-3 w-3" />
                      </button>
                    </Badge>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>


        <TabsContent value="whatsapp" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Botão de WhatsApp rastreável</CardTitle>
              <CardDescription>
                Redireciona para o wa.me registrando UTMs, fbclid e cria um lead se o visitante deixar contato.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="wa-phone">Número (com DDI, só dígitos)</Label>
                  <Input id="wa-phone" value={waPhone} onChange={(e) => setWaPhone(e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="wa-label">Texto do botão</Label>
                  <Input id="wa-label" value={waLabel} onChange={(e) => setWaLabel(e.target.value)} />
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="wa-msg">Mensagem pré-preenchida</Label>
                  <Input id="wa-msg" value={waMessage} onChange={(e) => setWaMessage(e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="wa-color">Cor</Label>
                  <div className="flex gap-2 items-center">
                    <Input
                      id="wa-color"
                      type="color"
                      value={waColor}
                      onChange={(e) => setWaColor(e.target.value)}
                      className="w-16 h-10 p-1"
                    />
                    <Input value={waColor} onChange={(e) => setWaColor(e.target.value)} />
                  </div>
                </div>
              </div>
              <div className="space-y-2">
                <Label>Cole antes do &lt;/body&gt; do seu site</Label>
                <SnippetBox code={waSnippet} />
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
