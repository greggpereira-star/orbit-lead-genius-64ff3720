/**
 * Nomes em português para os códigos que a tela "Saúde do sistema" mostra.
 * Código desconhecido aparece como veio: inventar um nome esconderia a novidade.
 */
const ENVIO: Record<string, string> = {
  pending: "Pendente",
  sending: "Enviando",
  success: "Enviado",
  retrying: "Nova tentativa",
  failed: "Falhou",
  dead_letter: "Na fila de falhas",
};

const CONEXAO: Record<string, string> = {
  connected: "Conectado",
  disconnected: "Desconectado",
  validating: "Validando",
  failed: "Com falha",
};

const NIVEL: Record<string, string> = {
  debug: "depuração",
  info: "informação",
  warn: "aviso",
  warning: "aviso",
  error: "erro",
};

export const nomeDoEnvio = (codigo: string): string => ENVIO[codigo] ?? codigo;
export const nomeDaConexao = (codigo: string): string => CONEXAO[codigo] ?? codigo;
export const nomeDoNivel = (codigo: string): string => NIVEL[codigo] ?? codigo;
