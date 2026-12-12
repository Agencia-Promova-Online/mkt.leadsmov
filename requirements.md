# Requisitos do Meta Ads Command Center

## Produto

- Exibir métricas de contas Meta Ads com filtros por conta e período, incluindo período personalizado.
- Manter a leitura alinhada ao Ads Manager: janela de atribuição `1d_click`, Resultados exclusivamente como conversões de formulário e Conversas iniciadas em métrica independente.
- Permitir análise de campanhas, conjuntos e anúncios com métricas de investimento, entrega, cliques, CTR, resultados, conversas e custo.
- Na página Anúncios, organizar os dados em cascata semelhante ao Gerenciador de Anúncios: nível 1 Campanha, nível 2 Conjunto, nível 3 Anúncio. Cada nível deve poder ser expandido e recolhido, mostrando os totais consolidados do respectivo agrupamento.
- Preservar busca geral, filtros por coluna, ordenação, rolagem horizontal por arraste e preview do criativo na página Anúncios.
- Remover o card ROAS da visão geral. Relatórios PDF não devem conter ROAS; CSV, tabelas e visões existentes preservam apenas o que já é suportado pela interface.
- Permitir alternar o cálculo de Custo por Resultado entre Resultados e Conversas iniciadas.
- Disponibilizar sincronização Meta Graph API, status/última sincronização, atualização automática, recomendações de IA e links compartilhados somente leitura com contas autorizadas.

## Segurança e acesso

- Tokens Meta devem permanecer criptografados no banco e configuráveis pela área de Configurações.
- Links compartilhados devem limitar contas autorizadas e expor somente a visualização configurada.
