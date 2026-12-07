import { useEffect, useRef, useState } from "react";
import { documentoIsolado, SANDBOX_DO_HTML, AVISO_DE_ALTURA } from "../lib/htmlIsolado";

/**
 * HTML escrito pelo autor do quiz, dentro de um iframe sem acesso à página:
 * não lê a sessão, o armazenamento nem o DOM de quem está olhando.
 */
export function HtmlIsolado({
  html,
  cor,
  fonte,
  className,
}: {
  html: string;
  cor?: string;
  fonte?: string;
  className?: string;
}) {
  const quadro = useRef<HTMLIFrameElement>(null);
  const [altura, setAltura] = useState(0);

  useEffect(() => {
    const ouvir = (e: MessageEvent) => {
      if (e.source !== quadro.current?.contentWindow) return;
      const dados = e.data as { tipo?: unknown; altura?: unknown } | null;
      if (dados?.tipo !== AVISO_DE_ALTURA || typeof dados.altura !== "number") return;
      setAltura(Math.min(Math.max(0, Math.ceil(dados.altura)), 5000));
    };
    window.addEventListener("message", ouvir);
    return () => window.removeEventListener("message", ouvir);
  }, []);

  if (!html.trim()) return null;

  return (
    <iframe
      ref={quadro}
      title="Conteúdo personalizado"
      sandbox={SANDBOX_DO_HTML}
      srcDoc={documentoIsolado(html, { cor, fonte })}
      className={className}
      style={{ width: "100%", height: altura || 150, border: 0, display: "block" }}
    />
  );
}
