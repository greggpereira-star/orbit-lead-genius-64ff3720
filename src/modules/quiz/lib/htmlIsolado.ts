/**
 * Sem `allow-same-origin`: o conteúdo ganha uma origem própria e vazia. Com ele
 * junto de `allow-scripts`, o isolamento não existiria.
 */
export const SANDBOX_DO_HTML =
  "allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation";

export const AVISO_DE_ALTURA = "leadflow-altura-do-html";

const valorDeCss = (v: string | undefined, padrao: string) =>
  v && !/[<>{};]/.test(v) ? v : padrao;

export function documentoIsolado(html: string, estilo: { cor?: string; fonte?: string } = {}): string {
  const cor = valorDeCss(estilo.cor, "inherit");
  const escolhida = valorDeCss(estilo.fonte, "");
  const fonte = escolhida ? `${escolhida}, system-ui, sans-serif` : "system-ui, sans-serif";
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><base target="_blank"><style>html,body{margin:0;padding:0;background:transparent}body{display:flow-root;color:${cor};font-family:${fonte};overflow-wrap:break-word}img,video,iframe{max-width:100%}</style></head><body>${html}<script>(function(){function m(){parent.postMessage({tipo:"${AVISO_DE_ALTURA}",altura:document.body.getBoundingClientRect().height},"*")}if(window.ResizeObserver)new ResizeObserver(m).observe(document.body);addEventListener("load",m);m()})()</script></body></html>`;
}
