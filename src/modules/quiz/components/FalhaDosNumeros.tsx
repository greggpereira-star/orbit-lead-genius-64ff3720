import { AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Falha de leitura é dita como falha: zero na tela levaria a mexer num funil que talvez esteja bem. */
export function FalhaDosNumeros({ aoTentar }: { aoTentar: () => void }) {
  return (
    <div role="alert" className="mx-auto flex max-w-md flex-col items-center gap-[13px] rounded-[16px] border border-destructive/40 bg-destructive/10 p-[21px] text-center">
      <AlertCircle className="h-6 w-6 text-destructive" aria-hidden="true" />
      <p className="text-sm font-medium">Não deu para ler os números deste quiz.</p>
      <p className="text-[13px] text-muted-foreground">Confira a conexão e tente de novo.</p>
      <Button variant="outline" size="sm" onClick={aoTentar}>Tentar de novo</Button>
    </div>
  );
}
