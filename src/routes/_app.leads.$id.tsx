import { createFileRoute } from '@tanstack/react-router';

/**
 * `/leads/<id>` não tem tela própria: a rota é filha de `/leads`, que mostra a
 * lista com a ficha deste lead aberta. Apagar este arquivo quebraria o link.
 */
export const Route = createFileRoute('/_app/leads/$id')({});
