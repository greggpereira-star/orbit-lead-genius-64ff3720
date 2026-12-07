import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { Suspense } from 'react';
import { QuizPlayer } from '@/modules/quiz/components/QuizPlayer';
import { quizService } from '@/modules/quiz/services/quizService';
import { buscaDoQuiz, CHAVES_DE_RASTREIO } from '@/modules/quiz/lib/buscaDoQuiz';
import {
  ehEnderecoDeEmpresa,
  LIMPAR_SESSAO_NO_ENDERECO_DA_EMPRESA,
} from '@/lib/seguranca/origemDoCliente';

const getRequestHost = createServerFn({ method: 'GET' }).handler(async () => {
  const { getRequest } = await import('@tanstack/react-start/server');
  return getRequest()?.headers.get('host') ?? null;
});

const DEFAULT_TITLE = 'Quiz interativo';
const DEFAULT_DESCRIPTION = 'Responda o quiz e receba seu resultado personalizado.';

export const Route = createFileRoute('/q/$slug')({
  validateSearch: (s) => buscaDoQuiz.parse(s),
  loader: async ({ params }) => {
    const host = (await getRequestHost().catch(() => null)) ?? undefined;
    const data = await quizService.getPublishedBySlug(params.slug, host).catch(() => null);
    const settings = (data?.quiz.settings ?? {}) as Record<string, unknown>;
    return {
      seoTitle: (settings.seo_title as string) || data?.quiz.name || DEFAULT_TITLE,
      seoDescription: (settings.seo_description as string) || DEFAULT_DESCRIPTION,
      seoOgImage: (settings.seo_og_image as string) || undefined,
      // Só no endereço próprio da empresa: no do painel, o script leria a sessão.
      customHeadScript: ehEnderecoDeEmpresa(host)
        ? (settings.custom_head_script as string) || undefined
        : undefined,
    };
  },
  head: ({ loaderData }) => {
    const title = loaderData?.seoTitle ?? DEFAULT_TITLE;
    const description = loaderData?.seoDescription ?? DEFAULT_DESCRIPTION;
    return {
      meta: [
        { title },
        { name: 'description', content: description },
        { property: 'og:title', content: title },
        { property: 'og:description', content: description },
        ...(loaderData?.seoOgImage ? [{ property: 'og:image', content: loaderData.seoOgImage }] : []),
      ],
    };
  },
  component: QuizPage,
});

function QuizPage() {
  const { slug } = Route.useParams();
  const search = Route.useSearch();
  const loaderData = Route.useLoaderData();
  const isPreview = search.preview === '1' || search.preview === 'true' || search.preview === 1 || search.preview === true;
  const tracking: Record<string, string> = {};
  for (const key of CHAVES_DE_RASTREIO) {
    const value = search[key];
    if (value) tracking[key] = value;
  }
  return (
    <>
      {loaderData?.customHeadScript && (
        <>
          <script dangerouslySetInnerHTML={{ __html: LIMPAR_SESSAO_NO_ENDERECO_DA_EMPRESA }} />
          <script dangerouslySetInnerHTML={{ __html: loaderData.customHeadScript }} />
        </>
      )}
      <Suspense
        fallback={
          <div className="min-h-screen flex items-center justify-center bg-black text-white/60 text-sm">
            Carregando quiz…
          </div>
        }
      >
        <QuizPlayer slug={slug} preview={isPreview} tracking={tracking} />
      </Suspense>
    </>
  );
}
