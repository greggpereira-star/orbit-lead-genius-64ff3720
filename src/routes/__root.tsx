 import { AuthProvider, useAuth } from "@/core/auth/context/AuthContext";
 import { Toaster } from "sonner";
import { AuthErrorBoundary } from "@/components/error/AuthErrorBoundary";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
 import { initTracking } from "../core/tracking/pixel";
import { ErrorBoundary } from "@/components/error/ErrorBoundary";
import { logger } from "@/core/observability/logger";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
 import { InfrastructureGuard } from "@/components/infra/InfrastructureGuard";
 import { RuntimeStatus } from "@/components/infra/RuntimeStatus";
 import { TenantBootstrap } from "@/components/auth/TenantBootstrap";
 import { WorkspaceRecoveryMode } from "@/components/auth/WorkspaceRecoveryMode";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";

import appCss from "../styles.css?url";
import { SCRIPT_ANTI_PISCADA } from "@/core/theme/tema";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Página não encontrada</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Esta página não existe ou mudou de endereço.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Ir para o início
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: any; reset: () => void }) {
  console.error("!!! Route Loading Error !!!", error);
  const router = useRouter();
  
  // Self-healing for chunk load failures
  const isChunkError = error?.message?.includes('Failed to fetch dynamically imported module') || 
                      error?.message?.includes('chunk load failed');

  if (isChunkError) {
    return (
      <div className="flex h-screen items-center justify-center bg-background p-6">
        <div className="max-w-sm text-center space-y-4">
          <Loader2 className="mx-auto h-8 w-8 text-primary animate-spin" />
          <p className="font-bold text-sm">Atualizando aplicação...</p>
          <p className="text-xs text-muted-foreground">Há uma versão nova do sistema. Recarregue para continuar.</p>
          <Button onClick={() => window.location.reload()} size="sm">
            Recarregar Agora
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          Esta página não carregou
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          O erro foi do nosso lado. Tente recarregar ou volte ao início.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Tentar de novo
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Ir para o início
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "ALT Leadflow" },
      { name: "description", content: "Origem de cada lead, atendimento da equipe no WhatsApp, funil, automações e a conversão devolvida à Meta e ao Google." },
      { name: "author", content: "Alt Partners" },
      { property: "og:title", content: "ALT Leadflow" },
      { property: "og:description", content: "Origem de cada lead, atendimento da equipe no WhatsApp, funil, automações e a conversão devolvida à Meta e ao Google." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "ALT Leadflow" },
      { name: "twitter:description", content: "Origem de cada lead, atendimento da equipe no WhatsApp, funil, automações e a conversão devolvida à Meta e ao Google." },
      { property: "og:image", content: "https://altleadflow.com.br/og-leadflow.png" },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { property: "og:image:alt", content: "ALT Leadflow: do clique do anúncio à venda" },
      { property: "og:locale", content: "pt_BR" },
      { name: "twitter:image", content: "https://altleadflow.com.br/og-leadflow.png" },
    ],
    links: [
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        // Fontes de título usadas pelos temas do Alt Quiz (design-presets.ts) — carregadas
        // globalmente pra já estarem disponíveis tanto no link público do quiz quanto no
        // preview dentro do Builder, sem precisar de lógica por rota.
        href: "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Fraunces:opsz,wght@9..144,600;9..144,700&family=Playfair+Display:wght@600;700&family=Space+Grotesk:wght@500;600;700&family=Fredoka:wght@500;600;700&family=Cormorant+Garamond:wght@500;600;700&family=Jost:wght@400;500;600&display=swap",
      },
      {
        rel: "stylesheet",
        href: appCss,
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <head>
        {/* Antes de QUALQUER coisa: aplica o tema guardado na primeira pintura.
            Depois do React, a página nasceria clara e viraria escura na
            hidratação — um clarão branco em todo carregamento. */}
        <script dangerouslySetInnerHTML={{ __html: SCRIPT_ANTI_PISCADA }} />
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

 function RootComponent() {
   const { queryClient } = Route.useRouteContext();
   return (
     <ErrorBoundary name="GlobalRoot">
       <QueryClientProvider client={queryClient}>
         <AuthProvider>
           <AuthWrapper />
         </AuthProvider>
       </QueryClientProvider>
     </ErrorBoundary>
   );
 }
 
  function AuthWrapper() {
    const { state } = useAuth();
 
   useEffect(() => {
    logger.info("Application Root Mounted");
    initTracking();

    window.onerror = (message, source, lineno, colno, error) => {
      console.error("!!! UNCAUGHT ERROR !!!", { message, source, lineno, colno, error });
      return false;
    };

    window.onunhandledrejection = (event) => {
      console.error("!!! UNHANDLED REJECTION !!!", event.reason);
    };
   }, []);
 
    // Only show bootstrap UI if we ARE in a bootstrap state AND we don't have a workspace ready cache
    // This prevents background re-validations (e.g. on tab focus) from unmounting the active UI.
    const isBootstrapping = [
      'TENANT_VALIDATING', 
      'TENANT_RECOVERING', 
      'MEMBERSHIP_RECOVERING', 
      'ROLE_RECOVERING', 
      'PERMISSIONS_RECOVERING',
      'WORKSPACE_READY'
    ].includes(state as string);
 
    const hasWorkspaceCache = typeof window !== 'undefined' && !!localStorage.getItem('workspace_readiness_snapshot');

    if (isBootstrapping && !hasWorkspaceCache) {
     const statusMap: Record<string, any> = {
       TENANT_VALIDATING: 'BOOTSTRAPPING',
       TENANT_RECOVERING: 'BOOTSTRAPPING',
       MEMBERSHIP_RECOVERING: 'BOOTSTRAPPING',
       WORKSPACE_READY: 'FINALIZING',
     };
     
     return <TenantBootstrap status={statusMap[state as string] || 'BOOTSTRAPPING'} />;
   }

   if (state === 'ONBOARDING_REQUIRED') {
     // Fallback to TenantBootstrap with the starting status or redirect to an onboarding flow if we had one.
     // Since we don't have a dedicated /onboarding yet, we use TenantBootstrap as the interface.
     return <TenantBootstrap status="ACCOUNT_CREATED" />;
   }

   if (state === 'RECOVERY_MODE') {
     return <WorkspaceRecoveryMode />;
   }
 
   return (
     <InfrastructureGuard>
       <AuthErrorBoundary name="GlobalAuthProvider">
         <Outlet />
         <RuntimeStatus />
         <Toaster richColors position="top-right" closeButton />
       </AuthErrorBoundary>
     </InfrastructureGuard>
   );
 }
