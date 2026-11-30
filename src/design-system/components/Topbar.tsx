 import * as React from 'react';
 import { Link, useLocation } from '@tanstack/react-router';
 import { Search, ChevronLeft } from 'lucide-react';
import { CentroDeAvisos } from '@/modules/avisos/CentroDeAvisos';
import { telaAtual } from '@/design-system/lib/telas';
 import { Button } from '@/components/ui/button';
 import {
   DropdownMenu,
   DropdownMenuContent,
   DropdownMenuItem,
   DropdownMenuLabel,
   DropdownMenuSeparator,
   DropdownMenuTrigger,
 } from '@/components/ui/dropdown-menu';
 import { useAuth } from '@/core/auth/hooks/useAuth';
import { AlternadorDeTema } from "./AlternadorDeTema";
 import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
 
 export function Topbar() {
   const { user, logout } = useAuth();
   const { pathname, hash } = useLocation();
   const tela = telaAtual(pathname, hash);
   const abrirBusca = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true }));
 
    return (
      <header className="sticky top-0 z-10 flex h-16 items-center justify-between gap-2 border-b border-border/80 bg-card px-3 shadow-sm backdrop-blur-md max-md:h-auto max-md:min-h-[55px] max-md:pt-[env(safe-area-inset-top)] max-md:shadow-none sm:px-6">
         {/* Celular: topo de aplicativo, com voltar nas subtelas e o nome de onde se está. */}
         <div className="flex min-w-0 flex-1 items-center md:hidden">
           {tela.voltar && (
             <Link
               to={tela.voltar.to as any}
               aria-label="Voltar"
               className="-ml-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full active:bg-muted"
             >
               <ChevronLeft className="h-6 w-6" />
             </Link>
           )}
           <p className="min-w-0 truncate pl-0.5 text-[18px] font-bold leading-[23px] tracking-tight">{tela.titulo}</p>
         </div>
         <div className="relative hidden min-w-0 max-w-md flex-1 items-center md:flex group">
           <Search className="absolute left-3 h-4 w-4 text-muted-foreground group-focus-within:text-primary transition-colors" />
           <div 
             className="flex items-center w-full pl-10 pr-3 h-9 bg-background rounded-md border border-input hover:border-border-foreground/20 focus-within:ring-2 focus-within:ring-primary focus-within:border-primary transition-all cursor-pointer"
             onClick={abrirBusca}
           >
             <span className="text-sm text-muted-foreground flex-1 truncate whitespace-nowrap font-medium">Buscar ou ir para…</span>
             <kbd className="hidden sm:inline-flex h-5 select-none items-center gap-1 rounded border bg-background px-1.5 font-mono text-[10px] font-bold text-foreground opacity-100">
               <span className="text-xs">⌘</span>K
             </kbd>
           </div>
         </div>
       <div className="flex shrink-0 items-center gap-0 md:gap-4">
        <Button variant="ghost" size="icon" className="h-11 w-11 md:hidden" onClick={abrirBusca} aria-label="Buscar ou ir para">
          <Search className="h-5 w-5 text-muted-foreground" />
        </Button>
        <span className="hidden md:inline-flex">
          <AlternadorDeTema />
        </span>
        <CentroDeAvisos />
         <DropdownMenu>
           <DropdownMenuTrigger asChild>
             <Button variant="ghost" aria-label="Minha conta" className="flex items-center gap-2 p-1 sm:pl-2 max-sm:h-11 max-sm:w-11">
               <span className="text-sm font-medium hidden sm:inline-block">{user?.name}</span>
               <Avatar className="h-8 w-8">
                 <AvatarFallback className="bg-[var(--superficie-tonal)] text-muted-foreground">
                   {user?.name?.charAt(0).toUpperCase()}
                 </AvatarFallback>
               </Avatar>
             </Button>
           </DropdownMenuTrigger>
           <DropdownMenuContent align="end" className="w-56">
             <DropdownMenuLabel>Minha conta</DropdownMenuLabel>
             <DropdownMenuSeparator />
             <DropdownMenuItem asChild><Link to="/settings" hash="perfil">Perfil</Link></DropdownMenuItem>
             <DropdownMenuItem asChild><Link to="/settings/plano">Plano e recursos</Link></DropdownMenuItem>
             <DropdownMenuItem asChild><Link to="/settings/equipe">Equipe</Link></DropdownMenuItem>
             <DropdownMenuSeparator />
             <DropdownMenuItem onClick={() => logout()} className="text-destructive">
               Sair
             </DropdownMenuItem>
           </DropdownMenuContent>
         </DropdownMenu>
       </div>
     </header>
   );
 }