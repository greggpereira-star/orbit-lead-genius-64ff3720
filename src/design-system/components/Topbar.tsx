 import * as React from 'react';
 import { Link } from '@tanstack/react-router';
 import { Search, PanelLeft } from 'lucide-react';
import { CentroDeAvisos } from '@/modules/avisos/CentroDeAvisos';
import { useSidebar } from '@/components/ui/sidebar';
 import { Input } from '@/components/ui/input';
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
   const { toggleSidebar, isMobile } = useSidebar();
 
    return (
      <header className="h-16 border-b border-border/80 bg-card flex items-center justify-between gap-2 px-3 sm:px-6 sticky top-0 z-10 shadow-sm backdrop-blur-md">
         {/* No celular o menu é uma gaveta e NADA a abria: não havia botão em lugar nenhum. */}
         {isMobile && (
           <Button
             variant="ghost"
             size="icon"
             className="shrink-0 max-sm:h-11 max-sm:w-11"
             onClick={toggleSidebar}
             aria-label="Abrir menu"
             title="Abrir menu"
           >
             <PanelLeft className="h-5 w-5" />
           </Button>
         )}
         <div className="flex items-center flex-1 min-w-0 max-w-md relative group">
           <Search className="absolute left-3 h-4 w-4 text-muted-foreground group-focus-within:text-primary transition-colors" />
           <div 
             className="flex items-center w-full pl-10 pr-3 h-9 bg-background rounded-md border border-input hover:border-border-foreground/20 focus-within:ring-2 focus-within:ring-primary focus-within:border-primary transition-all cursor-pointer"
             onClick={() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true }))}
           >
             <span className="text-sm text-muted-foreground flex-1 truncate whitespace-nowrap font-medium">Buscar ou ir para…</span>
             <kbd className="hidden sm:inline-flex h-5 select-none items-center gap-1 rounded border bg-background px-1.5 font-mono text-[10px] font-bold text-foreground opacity-100">
               <span className="text-xs">⌘</span>K
             </kbd>
           </div>
         </div>
       <div className="flex shrink-0 items-center gap-1 sm:gap-4">
        <AlternadorDeTema />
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
             <DropdownMenuItem asChild><Link to="/settings">Perfil</Link></DropdownMenuItem>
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