import { Outlet, createFileRoute, Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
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

function ConfiguraçõesLayout() {
  const navigate = useNavigate();
  const caminho = useRouterState({ select: (e) => e.location.pathname });
  const atual = secaoDoEndereco(settingsNav.map((i) => i.to), caminho);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Configurações</h1>
        <p className="text-muted-foreground text-sm">Sua conta e as preferências da plataforma.</p>
      </div>

      <div className="flex flex-col lg:flex-row gap-8">
        <aside className="w-full lg:w-64 shrink-0">
          {/* No celular eram 21 seções numa faixa de 2.600px: virou uma lista. */}
          <div className="lg:hidden">
            <Select value={atual} onValueChange={(to) => void navigate({ to: to as any })}>
              <SelectTrigger aria-label="Seção das configurações" className="h-11 w-full bg-card">
                <SelectValue placeholder="Escolha a seção" />
              </SelectTrigger>
              <SelectContent className="max-h-[60dvh]">
                {settingsNav.map((item) => (
                  <SelectItem key={item.to} value={item.to} className="min-h-11">
                    {item.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <nav aria-label="Seções das configurações" className="hidden lg:flex lg:flex-col gap-1">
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

        <div className="min-w-0 flex-1 max-w-4xl">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
