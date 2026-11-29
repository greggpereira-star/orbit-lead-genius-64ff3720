import { toast } from "sonner";

/** Endereço que abre a lista com a ficha deste lead por cima. */
export const linkDoLead = (id: string, origem: string) => `${origem}/leads/${id}`;

export async function copiarLinkDoLead(id: string) {
  try {
    await navigator.clipboard.writeText(linkDoLead(id, window.location.origin));
    toast.success("Link do lead copiado");
  } catch {
    toast.error("O navegador não deixou copiar o link.");
  }
}
