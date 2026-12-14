# Referências técnicas — integração Meta Leads Ads

Documentação oficial consultada em 13 de dezembro de 2026:

- OAuth server-side e validação de `state`: https://developers.facebook.com/documentation/facebook-login/guides/advanced/manual-flow
- Recuperação de leads, permissões exigidas, `/{FORM_ID}/leads` e formato `field_data`: https://developers.facebook.com/documentation/ads-commerce/marketing-api/guides/lead-ads/retrieving
- Webhooks Page/`leadgen`, instalação da app e `/{PAGE_ID}/subscribed_apps`: https://developers.facebook.com/docs/graph-api/webhooks/getting-started/webhooks-for-leadgen/

## Requisitos da Meta

O fluxo de recuperação exige tokens de Página ou usuário com acesso publicitário apropriado e as permissões `leads_retrieval`, `pages_show_list`, `pages_read_engagement`, `pages_manage_ads` e `ads_management`. Para Webhooks, a Meta também requer `pages_manage_metadata`. O painel precisa configurar no produto Webhooks da App a entidade Page e o campo `leadgen`; cada Página deve instalar a app usando `POST /{page-id}/subscribed_apps?subscribed_fields=leadgen` com token de Página.

O OAuth usa autorização por código, `state` CSRF de uso único, troca server-to-server e conversão para token de longa duração. O segredo da aplicação não deve ir ao navegador. Leads chegam com `leadgen_id`, `page_id`, `form_id` e metadados; o servidor recupera o registro do lead na Graph API e lê `field_data`.

## Segurança e implantação

Tokens de Página, dados de resposta de lead e token de verificação do webhook são criptografados no banco usando chave de servidor. A assinatura `X-Hub-Signature-256` do POST é validada antes de processar avisos. A integração requer app id e segredo rotacionado por entrada protegida de segredos; a chave de app exibida numa captura foi tratada como comprometida e não deve ser reutilizada. O usuário ainda precisa cadastrar no Meta o URI de retorno OAuth mostrado nas configurações, habilitar as permissões no app e configurar o callback de webhook indicado pelo painel.
