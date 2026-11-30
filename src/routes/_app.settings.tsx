import { Outlet, createFileRoute, Link, useRouterState } from "@tanstack/react-router";
import { cn } from "@/lib/utils";
import { secaoDoEndereco } from "@/modules/company/lib/secaoDeConfiguracoes";
import { Card, CardContent } from "@/components/ui/card";
import {
  User,
  Building,
  Shield,
  Bell,
  Share2,
  Zap,
  Users,
  Send,
  BadgeCheck,
  Code2,
  MessageCircle,
  Sparkles,
  Rocket,
  Plug,
  Clock,
  SlidersHorizontal,
  EyeOff,
  ShieldCheck,
  UserPlus,
  KeyRound,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

export const Route = createFileRoute("/_app/settings")({
  component: ConfiguraçõesLayout,
});

const settingsNav = [
  { title: "Perfil", icon: User, to: "/settings/" },
  { title: "Empresa", icon: Building, to: "/settings/company" },
  { title: "Integrações", icon: Share2, to: "/settings/integrations" },
  { title: "Instalação guiada", icon: Rocket, to: "/settings/install" },
  { title: "Widgets do site", icon: Code2, to: "/settings/widgets" },
  { title: "Chat: setores e atendentes", icon: MessageCircle, to: "/settings/chat" },
  { title: "Respostas rápidas", icon: Sparkles, to: "/settings/quick-replies" },
  { title: "Conexões", icon: Plug, to: "/settings/conexoes" },
  { title: "WhatsApp oficial", icon: MessageCircle, to: "/settings/whatsapp" },
  { title: "Horário de atendimento", icon: Clock, to: "/settings/horarios" },
  { title: "Campos personalizados", icon: SlidersHorizontal, to: "/settings/campos" },
  { title: "Quem vê as conversas", icon: EyeOff, to: "/settings/visibilidade" },
  { title: "Equipe", icon: UserPlus, to: "/settings/equipe" },
  { title: "Permissões da equipe", icon: ShieldCheck, to: "/settings/permissoes" },
  { title: "Plano e recursos", icon: BadgeCheck, to: "/settings/plano" },
  { title: "API e webhooks", icon: KeyRound, to: "/settings/desenvolvedores" },
  { title: "Histórico de envios", icon: Send, to: "/settings/envios" },
  { title: "Automações", icon: Zap, to: "/settings/automations" },
  { title: "Distribuição de Leads", icon: Users, to: "/settings/routing" },
  { title: "Segurança", icon: Shield, to: "/settings/security" },
  { title: "Notificações", icon: Bell, to: "/settings/notifications" },
];

/* Celular e tablet: as 21 seções agrupadas por assunto, numa lista de aplicativo. */
const GRUPOS_DA_LISTA: { titulo: string; secoes: string[] }[] = [
  { titulo: "Sua conta", secoes: ["/settings/", "/settings/notifications", "/settings/security"] },
  {
    titulo: "Empresa e equipe",
    secoes: ["/settings/company", "/settings/equipe", "/settings/permissoes", "/settings/visibilidade", "/settings/horarios", "/settings/routing"],
  },
  {
    titulo: "Atendimento",
    secoes: ["/settings/conexoes", "/settings/whatsapp", "/settings/chat", "/settings/quick-replies", "/settings/widgets", "/settings/install"],
  },
  {
    titulo: "Dados e integrações",
    secoes: ["/settings/integrations", "/settings/campos", "/settings/automations", "/settings/envios", "/settings/desenvolvedores", "/settings/plano"],
  },
];

function ListaDeSecoes() {
  return (
    <nav aria-label="Lista das configurações" className="space-y-[21px] lg:hidden">
      {GRUPOS_DA_LISTA.map((grupo) => (
        <section key={grupo.titulo}>
          <h2 className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{grupo.titulo}</h2>
          <ul className="divide-y overflow-hidden rounded-[16px] border bg-card">
            {grupo.secoes.map((to) => {
              const item = settingsNav.find((i) => i.to === to)!;
              const perfil = to === "/settings/";
              return (
                <li key={to}>
                  <Link
                    to={(perfil ? "/settings" : to) as any}
                    hash={perfil ? "perfil" : undefined}
                    className="flex min-h-[55px] items-center gap-[13px] px-[13px] py-2 text-sm font-medium active:bg-muted"
                  >
                    <span className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px] bg-[var(--superficie-tonal)] text-muted-foreground">
                      <item.icon className="h-[18px] w-[18px]" />
                    </span>
                    <span className="min-w-0 flex-1">{item.title}</span>
                    <ChevronRight className="h-[18px] w-[18px] shrink-0 text-muted-foreground" aria-hidden="true" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </nav>
  );
}

function ConfiguraçõesLayout() {
  const { caminho, hash } = useRouterState({ select: (e) => ({ caminho: e.location.pathname, hash: e.location.hash }) });
  const atual = secaoDoEndereco(settingsNav.map((i) => i.to), caminho);
  const raiz = atual === "/settings/";
  // Abaixo de lg a raiz é a lista; o perfil abre em #perfil.
  const naLista = raiz && hash !== "perfil";
  return (
    <div className="space-y-6 max-md:space-y-[13px]">
      <div className="max-md:contents">
        <h1 className="titulo-da-tela text-2xl font-bold tracking-tight">Configurações</h1>
        <p className="hidden text-sm text-muted-foreground md:block">Sua conta e as preferências da plataforma.</p>
      </div>

      <div className="flex flex-col lg:flex-row gap-8">
        <aside className="hidden w-64 shrink-0 lg:block">
          <nav aria-label="Seções das configurações" className="flex flex-col gap-1">
            {settingsNav.map((item) => (
              <Link
                key={item.title}
                to={item.to as any}
                className="flex items-center gap-3 px-3 py-2 text-sm font-medium rounded-md transition-colors hover:bg-muted data-[state=active]:bg-primary/10 data-[state=active]:text-primary"
                activeProps={{ "data-state": "active" }}
                /* Sem isto "Perfil" (a raiz) ficava marcado em todas as seções. */
                activeOptions={{ exact: item.to === "/settings/" }}
              >
                <item.icon className="h-4 w-4" />
                {item.title}
              </Link>
            ))}
          </nav>
        </aside>

        {naLista && <ListaDeSecoes />}

        <div className={cn("min-w-0 flex-1 max-w-4xl", naLista && "hidden lg:block")}>
          {/* No celular o "voltar" fica no topo; no tablet, aqui. */}
          <Link to="/settings" className="mb-3 hidden items-center gap-1 text-sm font-medium text-muted-foreground md:inline-flex lg:hidden">
            <ChevronLeft className="h-4 w-4" aria-hidden="true" /> Configurações
          </Link>
          <Outlet />
        </div>
      </div>
    </div>
  );
}
