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

## Meta Leads Ads

- Oferecer áreas distintas para Base de leads, Campos personalizados, Páginas conectadas e Mapeamento de campos Meta → CRM.
- Conectar páginas pelo fluxo OAuth com ação “Conectar Página”, consultar formulários/campos e permitir sincronizar leads por formulário.
- Receber novos leads por Webhook `Page / leadgen`, validar a assinatura HMAC `X-Hub-Signature-256` e deduplicar eventos/lead IDs.
- Centralizar os leads recebidos no banco sem expiração ou limite artificial de quantidade; não aplicar política automática de retenção ou descarte. A lista deve ser paginada e oferecer total armazenado e busca.
- Permitir acompanhar o histórico/detalhes do lead, registrar abertura e atualizar status de atendimento/conversão.
- Permitir criar campos personalizados e mapear as perguntas dos formulários Meta para esses campos.
- Exibir as URLs e o token de verificação necessários para cadastrar OAuth e Webhook no Meta Developers.

## Dependências operacionais externas

- Registrar a URI de retorno OAuth e o callback/token do Webhook nas configurações da aplicação Meta, habilitar `Page / leadgen` e obter permissões/revisões que a Meta exigir para as páginas em questão.
- A conexão real e a confirmação de eventos dependem da autorização de uma conta Facebook com acesso às páginas e da configuração dessas opções no Meta Developers.

## Segurança e acesso

- Tokens de acesso Meta devem permanecer criptografados no banco; segredos de aplicação e chaves devem ser lidos da configuração segura do servidor e nunca expostos em respostas da aplicação.
- Permitir atualizar App ID e App Secret pela área protegida de Configurações mediante senha administrativa; mostrar App ID ativo, manter App Secret sempre mascarado, cifrá-lo no banco e nunca retorná-lo ao navegador.
- Usar `state` OAuth de uso único e validar a assinatura dos Webhooks antes de processar notificações.
- Links compartilhados devem limitar contas autorizadas e expor somente a visualização configurada.
