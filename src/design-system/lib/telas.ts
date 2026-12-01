/** Nome de cada tela para o topo do celular e para onde o botão "voltar" leva. */
export interface Tela {
  titulo: string;
  voltar?: { to: string; hash?: string };
}

const SECOES_DE_CONFIGURACOES: Record<string, string> = {
  company: "Empresa",
  integrations: "Integrações",
  install: "Instalação guiada",
  widgets: "Widgets do site",
  chat: "Setores e atendentes",
  "quick-replies": "Respostas rápidas",
  conexoes: "Conexões",
  whatsapp: "WhatsApp oficial",
  horarios: "Horários",
  campos: "Campos personalizados",
  visibilidade: "Quem vê as conversas",
  equipe: "Equipe",
  permissoes: "Permissões",
  plano: "Plano e recursos",
  desenvolvedores: "API e webhooks",
  envios: "Histórico de envios",
  automations: "Automações",
  routing: "Distribuição de leads",
  security: "Segurança",
  notifications: "Notificações",
};

const TELAS: Record<string, string> = {
  dashboard: "Início",
  atender: "Atender agora",
  leads: "Leads",
  pipeline: "Pipeline",
  tarefas: "Tarefas",
  forms: "Formulários",
  quizzes: "Alt Quiz",
  inbox: "Chat ao vivo",
  whatsapp: "WhatsApp",
  automations: "Automações",
  integrations: "Meta Lead Ads",
  analytics: "Analytics",
  observability: "Saúde do sistema",
};

const TELAS_DO_QUIZ: Record<string, string> = {
  leads: "Leads do quiz",
  performance: "Desempenho",
  preview: "Prévia",
};

export function telaAtual(caminho: string, hash = ""): Tela {
  const [raiz = "", segundo, terceiro] = caminho.split("/").filter(Boolean);

  if (raiz === "settings") {
    if (!segundo) {
      return hash === "perfil"
        ? { titulo: "Seu perfil", voltar: { to: "/settings" } }
        : { titulo: "Configurações" };
    }
    const titulo = SECOES_DE_CONFIGURACOES[segundo] ?? "Configurações";
    // Página dentro de uma seção (ex.: uma conexão) volta para a seção.
    return { titulo, voltar: { to: terceiro ? `/settings/${segundo}` : "/settings" } };
  }
  if (raiz === "quizzes" && segundo) {
    return { titulo: TELAS_DO_QUIZ[terceiro ?? ""] ?? "Alt Quiz", voltar: { to: "/quizzes" } };
  }
  if (raiz === "leads" && segundo) return { titulo: "Leads" };
  if (raiz === "chat-reports") return { titulo: "Relatórios do chat", voltar: { to: "/inbox" } };
  if (raiz === "midia") return { titulo: "Biblioteca de mídia", voltar: { to: "/quizzes" } };
  return { titulo: TELAS[raiz] ?? "ALT Leadflow" };
}
