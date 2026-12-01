import * as React from "react"
import { BarChart3, FileText, GitPullRequest, LayoutDashboard, ListChecks, LogOut, PhoneForwarded, Plug, Settings, Share2, Users, Zap } from "lucide-react"

import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command"
import { useNavigate } from "@tanstack/react-router"
import { useAuth } from "@/core/auth/hooks/useAuth"

const TELAS = [
  { rotulo: "Dashboard", icone: LayoutDashboard, to: "/dashboard" },
  { rotulo: "Atender agora", icone: PhoneForwarded, to: "/atender" },
  { rotulo: "Leads", icone: Users, to: "/leads" },
  { rotulo: "Pipeline", icone: GitPullRequest, to: "/pipeline" },
  { rotulo: "Tarefas", icone: ListChecks, to: "/tarefas" },
  { rotulo: "Formulários", icone: FileText, to: "/forms" },
  { rotulo: "Automações", icone: Zap, to: "/automations" },
  { rotulo: "Meta Lead Ads", icone: Share2, to: "/integrations/meta" },
  { rotulo: "Analytics", icone: BarChart3, to: "/analytics" },
] as const

const AJUSTES = [
  { rotulo: "Integrações", icone: Plug, to: "/settings/integrations" },
  { rotulo: "Configurações", icone: Settings, to: "/settings" },
] as const

export function CommandPalette() {
  const [open, setOpen] = React.useState(false)
  const navigate = useNavigate()
  const { logout } = useAuth()

  React.useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        setOpen((open) => !open)
      }
    }

    document.addEventListener("keydown", down)
    return () => document.removeEventListener("keydown", down)
  }, [])

  const runCommand = (command: () => void) => {
    setOpen(false)
    command()
  }

  return (
    <CommandDialog open={open} onOpenChange={setOpen}>
      <CommandInput placeholder="Digite o nome da tela…" />
      <CommandList>
        <CommandEmpty>Nenhuma tela com esse nome.</CommandEmpty>
        <CommandGroup heading="Ir para">
          {TELAS.map((t) => (
            <CommandItem key={t.to} className="max-sm:min-h-11" onSelect={() => runCommand(() => navigate({ to: t.to }))}>
              <t.icone className="mr-2 h-4 w-4" />
              <span>{t.rotulo}</span>
            </CommandItem>
          ))}
        </CommandGroup>
        <CommandSeparator />
        <CommandGroup heading="Ajustes">
          {AJUSTES.map((t) => (
            <CommandItem key={t.to} className="max-sm:min-h-11" onSelect={() => runCommand(() => navigate({ to: t.to }))}>
              <t.icone className="mr-2 h-4 w-4" />
              <span>{t.rotulo}</span>
            </CommandItem>
          ))}
          <CommandItem className="max-sm:min-h-11" onSelect={() => runCommand(() => void logout())}>
            <LogOut className="mr-2 h-4 w-4 text-destructive" />
            <span>Sair da conta</span>
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  )
}
