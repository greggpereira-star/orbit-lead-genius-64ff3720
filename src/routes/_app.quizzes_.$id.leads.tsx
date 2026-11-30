import { createFileRoute, Link, useParams } from '@tanstack/react-router';
import { Button } from '@/components/ui/button';
import { ArrowLeft } from 'lucide-react';
import { useAuth } from '@/core/auth/hooks/useAuth';
import { QuizLeadsBoard } from '@/modules/quiz/components/QuizLeadsBoard';

export const Route = createFileRoute('/_app/quizzes_/$id/leads')({
  component: QuizLeadsPage,
});

function QuizLeadsPage() {
  const { id } = useParams({ from: '/_app/quizzes_/$id/leads' });
  const { company } = useAuth();

  return (
    /* Mesma altura presa ao viewport da página de Pipeline: o board rola por
       dentro (colunas na vertical, funil na horizontal) e, sem um pai de
       altura definida, ele cresceria até empurrar a rolagem pra fora da tela. */
    <div className="flex h-[calc(100dvh-2rem)] flex-col gap-5 overflow-hidden max-md:h-full max-md:gap-[13px] md:h-[calc(100dvh-3rem)]">
      <div className="flex items-center gap-3">
        <Button asChild variant="ghost" size="sm" className="max-md:hidden">
          <Link to="/quizzes"><ArrowLeft className="h-4 w-4 mr-2" />Voltar</Link>
        </Button>
        <div>
          <h1 className="titulo-da-tela text-2xl font-bold tracking-tight">Leads do quiz</h1>
          <p className="text-sm text-muted-foreground">Visitantes e leads gerados por este funil, organizados por etapa.</p>
        </div>
      </div>

      <div className="min-h-0 flex-1">
        {company?.id && <QuizLeadsBoard quizId={id} companyId={company.id} />}
      </div>
    </div>
  );
}
