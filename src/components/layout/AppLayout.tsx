import { Outlet, useRouter } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useAuth } from '@/core/auth/hooks/useAuth';
import { SidebarProvider, SidebarInset } from '@/components/ui/sidebar';
import { AppSidebar } from '@/design-system/components/AppSidebar';
import { useTelaCheia } from '@/lib/modoFoco';
import { Topbar } from '@/design-system/components/Topbar';
import { CommandPalette } from '@/design-system/components/CommandPalette';
import { tracker } from '@/core/tracking/tracker';
import { Button } from '@/components/ui/button';
import { RefreshCcw, LogOut, ShieldAlert, Loader2 } from 'lucide-react';
import { logger } from '@/core/observability/logger';
import { somenteLeitura } from '@/modules/permissoes/permissoes';
import { useInboxNotifications } from '@/modules/chat/hooks/useInboxNotifications';
import { BarraDeAbas } from '@/design-system/components/BarraDeAbas';
import { cn } from '@/lib/utils';
import { useTema } from '@/core/theme/useTema';

export function AppLayout() {
   const { state, company, membership, logout, refreshContext, error, traceId } = useAuth();
  const router = useRouter();
  const telaCheia = useTelaCheia();
  const [retryCount, setRetryCount] = useState(0);
  // Uma assinatura só: o menu lateral e a barra de abas mostram o mesmo número.
  const { unreadCount } = useInboxNotifications(company?.id);
  const { efetivo: tema } = useTema();

  // A barra do aparelho acompanha a cor do topo, inclusive no tema escuro.
  useEffect(() => {
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', tema === 'escuro' ? '#111827' : '#f8fafc');
  }, [tema, state]);

   const needsLogin = state === 'UNAUTHENTICATED';
   const needsVerify = state === 'EMAIL_SENT' || state === 'WAITING_EMAIL_CONFIRMATION';

   useEffect(() => {
     if (needsLogin) {
       logger.info('User is unauthenticated, redirecting to login', { traceId });
       router.navigate({ to: '/login', replace: true });
     } else if (needsVerify) {
       logger.info('Email verification required, redirecting', { traceId });
       router.navigate({ to: '/verify-email', replace: true });
     }
   }, [needsLogin, needsVerify, router, traceId]);

  useEffect(() => {
    if (state === 'READY' && company) {
      tracker.init(company.id);
    }
  }, [state, company?.id]);

   if (needsLogin || needsVerify) {
     return (
       <div className="flex h-screen items-center justify-center bg-background">
         <Loader2 className="h-6 w-6 text-primary animate-spin" />
       </div>
     );
   }

   const isLoadingState = [
      'IDLE',
     'BOOTSTRAP_START',
     'INITIALIZING',
     'SESSION_LOADING',
     'AUTHENTICATING',
     'PROFILE_LOADING',
     'TENANT_VALIDATING',
     'TENANT_RECOVERING',
    'MEMBERSHIP_RECOVERING',
    'ROLE_RECOVERING',
    'PERMISSIONS_RECOVERING',
    'DASHBOARD_BOOTSTRAP',
    'WORKSPACE_READY'
  ].includes(state as string);

    if (isLoadingState && state !== 'READY' && state !== 'AUTHENTICATED') {
     return (
       <div role="status" className="flex h-dvh items-center justify-center bg-background p-6">
         <div className="flex flex-col items-center gap-3 text-center">
           <Loader2 className="h-8 w-8 animate-spin text-primary" aria-hidden="true" />
           <p className="text-sm text-muted-foreground">Carregando sua conta…</p>
         </div>
       </div>
     );
   }

   if (state === 'ERROR') {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background p-6">
        <div className="w-full max-w-md space-y-6 text-center">
          <ShieldAlert className="mx-auto h-10 w-10 text-destructive" aria-hidden="true" />
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold tracking-tight">Não foi possível abrir sua conta</h1>
            <p className="text-sm text-muted-foreground">
              Confira a conexão e tente de novo. Se continuar, saia e entre outra vez.
            </p>
          </div>

          <div className="flex flex-col gap-2">
            <Button size="lg" onClick={() => {
              setRetryCount(prev => prev + 1);
              refreshContext();
            }} className="h-12 gap-2">
              <RefreshCcw className="h-4 w-4" />
              Tentar de novo
            </Button>
            <Button variant="ghost" onClick={() => logout()} className="h-12 gap-2 text-muted-foreground">
              <LogOut className="h-4 w-4" />
              Sair da conta
            </Button>
          </div>

          {/* Para quem for pedir ajuda: o motivo técnico fica recolhido. */}
          <details className="border-t pt-4 text-left text-xs text-muted-foreground">
            <summary className="cursor-pointer py-2">Detalhes para o suporte</summary>
            <p className="mt-1 break-words font-mono">{error || 'Conta sem empresa vinculada.'}</p>
            <p suppressHydrationWarning className="mt-1 font-mono">Código: {traceId} · tentativas: {retryCount}</p>
          </details>
        </div>
      </div>
    );
  }

   const userRole = membership?.role;
   
   if ((state === 'READY' || state === 'AUTHENTICATED') && !company) {
     return (
       <div className="flex h-screen items-center justify-center bg-background">
         <div className="flex flex-col items-center gap-4 text-center">
           <Loader2 className="h-8 w-8 text-primary animate-spin" />
           <div className="space-y-1">
             <p className="text-sm text-muted-foreground">Carregando sua empresa…</p>
           </div>
         </div>
       </div>
     );
   }

   return (
     <SidebarProvider>
       {!telaCheia && <AppSidebar naoLidas={unreadCount} />}
        {/* O shell é dono da altura da janela, e quem rola é o <main>.
            Antes era `min-h-screen` com o <main> crescendo livre, e cada página
            que quisesse ocupar a tela inteira precisava adivinhar quanto
            descontar. A do Pipeline descontava o padding e esquecia o Topbar,
            então o documento ficava mais alto que a janela pela altura exata
            dele — era a segunda barra de rolagem. Com a altura presa aqui,
            `h-full` numa página passa a significar o que parece significar. */}
        <SidebarInset
          className={cn(
            'casca-do-app relative z-0 flex h-dvh flex-col overflow-hidden pointer-events-auto',
            // Sem a barra do topo, quem protege o recorte da câmera é a casca.
            telaCheia && 'max-md:pt-[env(safe-area-inset-top)]',
          )}
        >
          {!telaCheia && <Topbar />}
          {somenteLeitura(membership?.role) && (
            <div
              role="status"
              className="border-b bg-muted/60 px-4 py-1.5 text-center text-xs text-muted-foreground"
            >
              Acesso somente leitura: você pode consultar tudo, mas não alterar. Para editar, peça a
              um administrador.
            </div>
          )}
          <main className="sup-tonal flex min-h-0 flex-1 flex-col overflow-y-auto p-4 md:p-6">
            {/* A medida de 80rem serve texto, não um board de sete colunas de
                20rem — num monitor grande ela escondia três etapas sem motivo.
                Páginas que precisam da largura inteira se marcam com
                `data-largura-total`, e só elas abrem mão do limite. */}
            <div className="mx-auto flex w-full min-h-0 max-w-7xl flex-1 flex-col has-[[data-largura-total]]:max-w-none">
              <Outlet />
            </div>
          </main>
          {!telaCheia && <BarraDeAbas naoLidas={unreadCount} />}
        </SidebarInset>
       <CommandPalette />
     </SidebarProvider>
  );
}
