/**
 * Identidade de UM preenchimento do formulário público.
 *
 * O envio no banco atualiza o lead que já tem esta sessão — é o que faz uma
 * nova tentativa não duplicar. Mas a chave nunca era trocada: no mesmo aparelho
 * (balcão, celular emprestado), a segunda pessoa sobrescrevia os dados da
 * primeira. A sessão agora termina quando o envio dá certo.
 *
 * A chave mudou de nome para não herdar sessões já concluídas; a antiga só é
 * aproveitada se guardar um rascunho ainda em andamento.
 *
 * Armazenamento bloqueado (navegador embutido, modo privado) não pode derrubar o
 * formulário: tudo aqui falha calado.
 */
const nova = (slug: string) => `lf_preenchimento_${slug}`;
const antiga = (slug: string) => `lf_session_${slug}`;

function ler(chave: string): string | null {
  try {
    return localStorage.getItem(chave);
  } catch {
    return null;
  }
}

function apagar(chave: string) {
  try {
    localStorage.removeItem(chave);
  } catch {
    /* sem armazenamento, não há o que apagar */
  }
}

export const lerSessao = (slug: string) => ler(nova(slug));
export const lerSessaoAntiga = (slug: string) => ler(antiga(slug));
export const esquecerSessaoAntiga = (slug: string) => apagar(antiga(slug));

export function guardarSessao(slug: string, id: string) {
  try {
    localStorage.setItem(nova(slug), id);
  } catch {
    /* o preenchimento segue; só não dá para retomar depois */
  }
}

export function encerrarSessao(slug: string) {
  apagar(nova(slug));
  apagar(antiga(slug));
}
