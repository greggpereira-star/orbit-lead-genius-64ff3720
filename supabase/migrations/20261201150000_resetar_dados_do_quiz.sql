-- "Resetar dados" do quiz: apaga tudo ou nada.
--
-- Antes o navegador fazia três exclusões soltas, sem olhar o erro:
--   * `quiz_events` não dá DELETE a `authenticated`: os eventos não eram apagados
--     (só saíam os ligados a uma resposta, pela chave estrangeira);
--   * quem não podia excluir lead recebia zero linhas apagadas, sem erro;
--   * a tela dizia "Dados apagados" com a contagem feita antes.
--
-- Aqui é uma transação só, a permissão é a de excluir lead e a contagem é do que saiu.
CREATE OR REPLACE FUNCTION public.resetar_dados_do_quiz(p_quiz_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_company_id uuid;
  v_eventos integer;
  v_submissoes integer;
  v_leads integer;
BEGIN
  SELECT company_id INTO v_company_id FROM quiz_funnels WHERE id = p_quiz_id;

  -- Mesma resposta para quiz inexistente e quiz de outra empresa.
  IF v_company_id IS NULL OR NOT pode_excluir_lead(v_company_id) THEN
    RAISE EXCEPTION 'sem permissão para apagar os dados deste quiz' USING ERRCODE = '42501';
  END IF;

  -- Eventos primeiro: apagar a resposta antes levaria parte deles em cascata, fora da conta.
  DELETE FROM quiz_events WHERE quiz_id = p_quiz_id;
  GET DIAGNOSTICS v_eventos = ROW_COUNT;
  DELETE FROM quiz_submissions WHERE quiz_id = p_quiz_id;
  GET DIAGNOSTICS v_submissoes = ROW_COUNT;
  DELETE FROM leads WHERE quiz_id = p_quiz_id AND company_id = v_company_id;
  GET DIAGNOSTICS v_leads = ROW_COUNT;

  RETURN jsonb_build_object('eventos', v_eventos, 'submissoes', v_submissoes, 'leads', v_leads);
END;
$$;

REVOKE ALL ON FUNCTION public.resetar_dados_do_quiz(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resetar_dados_do_quiz(uuid) TO authenticated;
