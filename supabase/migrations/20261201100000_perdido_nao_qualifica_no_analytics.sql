-- Lead perdido não conta como qualificado, também no resumo e no comparativo do Analytics.
--
-- A migration 20261031200000 já tinha corrigido `relatorio_anuncios`. `resumo_analytics` e
-- `comparativo_do_periodo` continuavam contando "etapa com order_index >= corte", e "Perdido" fica
-- no fim da ordem: todo lead perdido entrava como qualificado e inflava a taxa.
--
-- Mesmo limite de antes: a conta olha a etapa ATUAL. Quem qualificou e depois foi perdido deixa de
-- contar. Preferimos subcontar a contar lead perdido.
--
-- Patch sobre a definição real, com asserção: se o trecho esperado não estiver lá, a migration
-- aborta em vez de gravar uma função diferente da prevista. Pode rodar de novo sem efeito.
DO $$
DECLARE
  def text := pg_get_functiondef('public.resumo_analytics(uuid,timestamptz)'::regprocedure);
  colunas text := 'SELECT l.*, st.order_index
';
  contagem text := 'ELSE (SELECT count(*) FROM periodo WHERE order_index >= (SELECT corte FROM regua)) END';
BEGIN
  IF position('tipo_da_etapa' in def) > 0 THEN
    RETURN; -- já aplicada
  END IF;
  IF position(colunas in def) = 0 OR position(contagem in def) = 0 THEN
    RAISE EXCEPTION 'resumo_analytics: trecho esperado não encontrado, nada foi alterado';
  END IF;
  def := replace(def, colunas, 'SELECT l.*, st.order_index, st.kind AS tipo_da_etapa
');
  def := replace(def, contagem,
    'ELSE (SELECT count(*) FROM periodo WHERE order_index >= (SELECT corte FROM regua) AND tipo_da_etapa <> ''lost'') END');
  EXECUTE def;
END $$;

DO $$
DECLARE
  def text := pg_get_functiondef('public.comparativo_do_periodo(uuid,timestamptz,integer)'::regprocedure);
  contagem text := 'count(j.id) FILTER (WHERE j.order_index >= (SELECT corte FROM regua)) END';
BEGIN
  IF position('j.kind <> ''lost''' in def) > 0 THEN
    RETURN; -- já aplicada
  END IF;
  IF position(contagem in def) = 0 THEN
    RAISE EXCEPTION 'comparativo_do_periodo: trecho esperado não encontrado, nada foi alterado';
  END IF;
  def := replace(def, contagem,
    'count(j.id) FILTER (WHERE j.order_index >= (SELECT corte FROM regua) AND j.kind <> ''lost'') END');
  EXECUTE def;
END $$;
