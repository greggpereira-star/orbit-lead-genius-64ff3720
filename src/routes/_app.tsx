import { createFileRoute } from '@tanstack/react-router';
import { AppLayout } from '@/components/layout/AppLayout';

/**
 * Route: /_app
 * Decoupled layout component to ensure stable chunk splitting in TanStack Router.
 *
 * O `head` daqui permite instalar o sistema na tela inicial do celular. Fica só na área logada:
 * quiz, formulário e páginas públicas dos clientes não viram "ALT Leadflow".
 */
export const Route = createFileRoute('/_app')({
  head: () => ({
    meta: [
      // `cover` libera o recorte da câmera; a casca devolve a margem com env(safe-area-inset-*).
      // `resizes-content`: no Android o teclado encolhe a tela em vez de cobrir o campo.
      { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content' },
      { name: 'theme-color', content: '#f8fafc' },
      { name: 'mobile-web-app-capable', content: 'yes' },
      { name: 'apple-mobile-web-app-capable', content: 'yes' },
      { name: 'apple-mobile-web-app-title', content: 'Leadflow' },
    ],
    links: [
      { rel: 'manifest', href: '/manifest.webmanifest' },
      { rel: 'apple-touch-icon', href: '/icones/apple-touch-icon.png' },
    ],
  }),
  component: AppLayout,
});
