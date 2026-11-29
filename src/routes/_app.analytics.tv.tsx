import { createFileRoute, redirect } from '@tanstack/react-router';

/* O "modo TV" nunca chegou a aparecer (a rota era filha de `/analytics`, que não
   desenha filhas) e o painel por trás dele tinha números inventados no código.
   O endereço continua valendo para quem salvou: leva ao Analytics. */
export const Route = createFileRoute('/_app/analytics/tv')({
  beforeLoad: () => {
    throw redirect({ to: '/analytics' });
  },
});
