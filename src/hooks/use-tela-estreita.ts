import { useEffect, useState } from "react";

const CONSULTA = "(max-width: 767px)";

/** Verdadeiro em celular. Já nasce certo no navegador, para o editor não piscar o layout grande. */
export function useTelaEstreita(): boolean {
  const [estreita, setEstreita] = useState(
    () => typeof window !== "undefined" && !!window.matchMedia?.(CONSULTA).matches,
  );
  useEffect(() => {
    const mq = window.matchMedia(CONSULTA);
    const aoMudar = () => setEstreita(mq.matches);
    aoMudar();
    mq.addEventListener("change", aoMudar);
    return () => mq.removeEventListener("change", aoMudar);
  }, []);
  return estreita;
}
