import * as React from 'react';
import { Link, useLocation } from '@tanstack/react-router';
import { Ellipsis, GitPullRequest, LayoutDashboard, LogOut, Monitor, Moon, Settings, Sun, Users } from 'lucide-react';
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from '@/components/ui/drawer';
import { useAuth } from '@/core/auth/hooks/useAuth';
import { useTema } from '@/core/theme/useTema';
import type { PreferenciaDeTema } from '@/core/theme/tema';
import { cn } from '@/lib/utils';
import { menuGroups } from './AppSidebar';
import { WhatsAppIcon } from './WhatsAppIcon';

/* As quatro telas de uso diário ficam a um toque do polegar; o resto mora em "Mais". */
const ABAS = [
  { rotulo: 'Início', to: '/dashboard', Icone: LayoutDashboard },
  { rotulo: 'Leads', to: '/leads', Icone: Users },
  { rotulo: 'Pipeline', to: '/pipeline', Icone: GitPullRequest },
  { rotulo: 'WhatsApp', to: '/whatsapp', Icone: WhatsAppIcon },
] as const;

const TEMAS: { valor: PreferenciaDeTema; rotulo: string; Icone: typeof Sun }[] = [
  { valor: 'claro', rotulo: 'Claro', Icone: Sun },
  { valor: 'escuro', rotulo: 'Escuro', Icone: Moon },
  { valor: 'sistema', rotulo: 'Automático', Icone: Monitor },
];

const noCaminho = (caminho: string, to: string) => caminho === to || caminho.startsWith(to + '/');

function Aba({ ativa, rotulo, Icone, aviso }: { ativa: boolean; rotulo: string; Icone: React.ComponentType<{ className?: string }>; aviso?: number }) {
  return (
    <>
      <span
        className={cn(
          'relative flex h-7 w-[55px] items-center justify-center rounded-full transition-colors',
          ativa && 'bg-[var(--selecao-suave)] text-primary',
        )}
      >
        <Icone className="h-[21px] w-[21px]" />
        {!!aviso && (
          <span className="absolute -top-1 right-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-primary px-1 text-[11px] font-bold leading-none text-primary-foreground">
            {aviso > 99 ? '99+' : aviso}
          </span>
        )}
      </span>
      <span className={cn('max-w-full truncate text-[11px] leading-[13px]', ativa ? 'font-semibold text-foreground' : 'font-medium')}>{rotulo}</span>
    </>
  );
}

const classeDaAba =
  'flex h-[55px] w-full min-w-0 flex-col items-center justify-center gap-0.5 text-muted-foreground active:bg-muted';

export function BarraDeAbas({ naoLidas = 0 }: { naoLidas?: number }) {
  const { pathname } = useLocation();
  const { company, user, logout, membership } = useAuth();
  const { preferencia, escolher } = useTema();
  const [aberto, setAberto] = React.useState(false);
  const administra = membership?.role === 'owner' || membership?.role === 'admin';
  const emAba = ABAS.some((a) => noCaminho(pathname, a.to));

  // Trocar de tela fecha a folha, inclusive pelo "voltar" do aparelho.
  React.useEffect(() => setAberto(false), [pathname]);

  const jaNasAbas = new Set<string>(ABAS.map((a) => a.to));
  // Uma grade só: com um título por grupo, o tema e o "Sair" ficavam abaixo da dobra.
  const destinos = [
    ...menuGroups.flatMap((g) => g.items.filter((i) => !jaNasAbas.has(i.to) && (!i.soAdmin || administra))),
    { title: 'Configurações', icon: Settings, to: '/settings', notify: undefined },
  ];

  return (
    <>
      <nav aria-label="Navegação principal" className="barra-de-abas shrink-0 border-t bg-card pb-[env(safe-area-inset-bottom)] md:hidden">
        <ul className="grid grid-cols-5">
          {ABAS.map((a) => {
            const ativa = noCaminho(pathname, a.to);
            return (
              <li key={a.to}>
                <Link to={a.to as any} className={classeDaAba} aria-current={ativa ? 'page' : undefined}>
                  <Aba ativa={ativa} rotulo={a.rotulo} Icone={a.Icone} />
                </Link>
              </li>
            );
          })}
          <li>
            <button type="button" className={classeDaAba} onClick={() => setAberto(true)} aria-haspopup="dialog" aria-expanded={aberto}>
              <Aba ativa={!emAba} rotulo="Mais" Icone={Ellipsis} aviso={naoLidas} />
            </button>
          </li>
        </ul>
      </nav>

      <Drawer open={aberto} onOpenChange={setAberto} shouldScaleBackground={false}>
        <DrawerContent className="max-h-[89dvh] rounded-t-[21px] md:hidden">
          <div className="min-h-0 overflow-y-auto px-[13px] pb-[calc(21px+env(safe-area-inset-bottom))] pt-[13px]">
            <DrawerTitle className="truncate text-[18px] font-bold leading-[23px]">{company?.name || 'ALT Leadflow'}</DrawerTitle>
            <DrawerDescription className="truncate text-[13px] text-muted-foreground">{user?.name || user?.email}</DrawerDescription>

            <ul className="mt-[21px] grid grid-cols-4 gap-x-1 gap-y-[13px]">
              {destinos.map((i) => {
                const ativo = noCaminho(pathname, i.to);
                return (
                  <li key={i.to}>
                    <Link
                      to={i.to as any}
                      onClick={() => setAberto(false)}
                      aria-current={ativo ? 'page' : undefined}
                      className="flex min-w-0 flex-col items-center gap-2 rounded-[13px] py-1 text-center active:bg-muted"
                    >
                      <span
                        className={cn(
                          'relative flex h-[55px] w-[55px] items-center justify-center rounded-[16px] bg-[var(--superficie-tonal)] text-foreground',
                          ativo && 'bg-[var(--selecao-suave)] text-primary',
                        )}
                      >
                        <i.icon className="h-[23px] w-[23px]" />
                        {i.notify === 'inbox' && naoLidas > 0 && (
                          <span className="absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-primary px-1 text-[11px] font-bold leading-none text-primary-foreground">
                            {naoLidas > 99 ? '99+' : naoLidas}
                          </span>
                        )}
                      </span>
                      <span className="line-clamp-2 text-[11px] font-medium leading-[13px]">{i.title}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>

            <div role="group" aria-label="Tema" className="mt-[21px] grid grid-cols-3 gap-1 rounded-[13px] bg-[var(--superficie-tonal)] p-1">
              {TEMAS.map(({ valor, rotulo, Icone }) => (
                <button
                  key={valor}
                  type="button"
                  aria-pressed={preferencia === valor}
                  onClick={() => escolher(valor)}
                  className={cn(
                    'flex h-11 items-center justify-center gap-1.5 rounded-[10px] text-[13px] font-medium text-muted-foreground',
                    preferencia === valor && 'bg-[var(--superficie-cartao)] font-semibold text-foreground shadow-sm',
                  )}
                >
                  <Icone className="h-4 w-4" /> {rotulo}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => void logout()}
              className="mt-[13px] flex h-11 w-full items-center justify-center gap-2 rounded-[13px] text-sm font-semibold text-destructive active:bg-destructive/10"
            >
              <LogOut className="h-4 w-4" /> Sair da conta
            </button>
          </div>
        </DrawerContent>
      </Drawer>
    </>
  );
}
