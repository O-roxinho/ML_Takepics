/**
 * lib/prompt.js
 * Monta o prompt para gerar o infográfico do anúncio em uma IA (Gemini / Claude).
 *
 * O modelo é editável no popup e fica salvo no chrome.storage.local.
 * Marcadores substituídos pelos dados do anúncio:
 *   {titulo}           - título do anúncio
 *   {descricao}        - descrição completa
 *   {caracteristicas}  - tabela "Características principais" (uma por linha: "Nome: valor")
 */

const DEFAULT_PROMPT_TEMPLATE = `Crie uma imagem de infográfico de produto para anúncio do Mercado Livre, formato vertical (proporção 1034x1200), usando a FOTO ANEXADA como o produto real. Mantenha o produto fiel à foto (formato, cores, textura de impressão 3D e proporções). Não invente outro produto.

ESTILO VISUAL
- Fundo bege claro/creme, com cartões arredondados em bege um pouco mais escuro.
- Textos em marrom escuro, tipografia sans-serif em negrito para os títulos.
- Ícones em linha fina, brancos, dentro de círculos marrom-dourado.
- Visual limpo, aconchegante e profissional, iluminação suave de estúdio.

LAYOUT
1. Canto superior esquerdo: título "INFORMAÇÕES" com a faixa "DO PRODUTO" em marrom escuro com letras claras.
2. Abaixo do título, lista com ícones separada por linhas tracejadas:
   - MATERIAL (ex.: PLA, impressão 3D)
   - ALTURA
   - LARGURA (ou comprimento/profundidade, se fizer mais sentido)
   - CONTEÚDO DA VENDA
3. Lado direito superior: o produto em destaque, de frente, com linhas de cota (setas com pontas) mostrando a altura na vertical e a largura na horizontal, com os valores escritos.
4. Faixa inferior com três cartões:
   - "DETALHES QUE ENCANTAM": 3 recortes circulares em close de partes do produto, cada um com uma frase curta de benefício.
   - "IDEAL PARA ..." (complete conforme o uso do produto): o produto em um ambiente real de uso, com 3 ícones e legendas curtas embaixo.
   - "VISTA LATERAL": o produto visto de lado (uma ou duas vistas).
5. Rodapé com dois selos: "FEITO COM CARINHO" (ícone de coração) e "IMPRESSÃO 3D" (ícone de impressora 3D), cada um com uma frase curta.

REGRAS
- Use SOMENTE as medidas e dados abaixo. Se alguma informação não existir, omita o item; não invente medidas.
- Todos os textos em português do Brasil, sem erros de ortografia.
- Não coloque preço, logotipo do Mercado Livre, marca d'água nem contato.

DADOS DO ANÚNCIO
Título: {titulo}

Características:
{caracteristicas}

Descrição:
{descricao}`;

const MAX_DESCRIPTION_CHARS = 3000;

/**
 * Preenche o modelo com os dados do anúncio.
 * @param {string} template
 * @param {{title: string, description: string, specs: Array<{name: string, value: string}>}} data
 * @returns {string}
 */
function buildPrompt(template, data) {
  let description = (data.description || '').trim();
  if (description.length > MAX_DESCRIPTION_CHARS) {
    description = description.slice(0, MAX_DESCRIPTION_CHARS).trim() + '…';
  }

  const specsText =
    data.specs && data.specs.length
      ? data.specs.map((s) => `- ${s.name}: ${s.value}`).join('\n')
      : '(não informado)';

  return (template || DEFAULT_PROMPT_TEMPLATE)
    // Funções no replace evitam que "$" no texto do anúncio seja interpretado como padrão especial
    .replace(/\{titulo\}/g, () => data.title || '')
    .replace(/\{caracteristicas\}/g, () => specsText)
    .replace(/\{descricao\}/g, () => description || '(sem descrição)');
}
