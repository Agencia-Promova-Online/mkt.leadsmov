# Arquitetura e direção visual

## Stack e limites

O projeto usa React 19, TypeScript, Vite, Tailwind 4, tRPC 11, Drizzle ORM e MySQL/TiDB. A integração Meta Graph API e a agregação de métricas ficam no servidor; a página principal consome um `DashboardSnapshot` e renderiza estados live ou snapshot. Alterações desta etapa são de apresentação e agregação local da árvore, sem mudar o contrato da API.

## Design

**Movimento:** dashboard de operações futurista, com linguagem de centro de comando e baixa luminosidade.

**Princípios:** densidade informativa controlada; hierarquia visual clara; acentos ciano/violeta para estado e foco; interações compactas e reversíveis.

**Paleta:** fundo azul-noturno quase preto para reduzir ruído em análises longas; violeta sinaliza controle e estrutura; ciano sinaliza dados live e navegação; âmbar marca atenção.

**Layout:** composição assimétrica de painéis, barra lateral fixa e tabelas densas. A página de anúncios usa uma tabela única com linhas em árvore, evitando duplicar colunas e mantendo comparação direta entre níveis.

**Elementos de assinatura:** marca em raio, bordas finas luminosas, badges de estado e indentação com trilha vertical/horizontal para comunicar a cascata Campanha → Conjunto → Anúncio.

**Interação:** expandir/recolher revela progressivamente o detalhe; busca, ordenação e filtros permanecem globais; o arraste horizontal é explícito para preservar a interação existente.

**Tipografia:** Space Grotesk para títulos e números; DM Sans para interface, tabelas e microcopy.

**Essência:** um centro de comando preciso para gestores de tráfego explicarem performance a clientes. Personalidade: analítico, futurista e confiável.

**Voz:** objetiva, operacional e sem prometer além dos dados retornados pela Meta. Exemplos: “Desça um nível para localizar o criativo” e “Totais consolidados do agrupamento selecionado”.

**Marca:** wordmark `commandcenter` com raio luminoso como sinal de ativação.
