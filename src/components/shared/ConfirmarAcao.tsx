import type { ReactNode } from "react";
import { Loader2 } from "lucide-react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

/**
 * Pergunta antes de apagar. O título nomeia o que vai sumir e o texto diz o que
 * vai junto: "Tem certeza?" é confirmado no automático.
 */
export function ConfirmarAcao({
  aberto,
  titulo,
  descricao,
  rotulo,
  pendente,
  aoConfirmar,
  aoFechar,
}: {
  aberto: boolean;
  titulo: string;
  descricao: ReactNode;
  rotulo: string;
  pendente?: boolean;
  aoConfirmar: () => void;
  aoFechar: () => void;
}) {
  return (
    <AlertDialog open={aberto} onOpenChange={(v) => !v && aoFechar()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="break-words">{titulo}</AlertDialogTitle>
          <AlertDialogDescription>{descricao}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="gap-2 sm:gap-0">
          <AlertDialogCancel className="max-sm:min-h-11">Cancelar</AlertDialogCancel>
          <AlertDialogAction
            disabled={pendente}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90 max-sm:min-h-11"
            onClick={(e) => {
              // Fica aberta até terminar: quem chama fecha no sucesso; no erro dá para tentar de novo.
              e.preventDefault();
              aoConfirmar();
            }}
          >
            {pendente && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {rotulo}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
