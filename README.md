# ML Imagens JPG

Extensão para Google Chrome (e navegadores baseados em Chromium como Opera, Edge e Brave) em **Manifest V3** que captura as imagens da galeria de um anúncio do **Mercado Livre** em alta resolução, converte automaticamente de **WebP para JPG** (com fundo branco) e salva em uma subpasta organizada pelo nome do produto.

---

## Por que essa extensão existe?

O Mercado Livre entrega as fotos dos produtos em formato `.webp`. Muitos ERPs, marketplaces, integradores e editores de imagem não aceitam arquivos WebP, obrigando o vendedor a baixar foto por foto, converter em sites externos e renomear manualmente.

Com a **ML Imagens JPG**, todo esse fluxo acontece localmente no navegador com **um clique**.

---

## Funcionalidades atuais

- **Detecção automática do anúncio:** extrai o título oficial do produto e todas as imagens da galeria principal.
- **Máxima resolução disponível:** prioriza a URL `2x zoom` (`-F.webp`) do CDN `mlstatic.com` e remove miniaturas duplicadas.
- **Conversão 100% local (WebP → JPG):** usa `OffscreenCanvas` / `Canvas` diretamente no navegador (sem enviar dados para servidores externos) e aplica fundo branco (`#ffffff`) para evitar fundo preto em imagens com transparência.
- **Download em lote ("Salvar todas" ou "Salvar selecionadas"):**
  - Permite marcar/desmarcar quais fotos baixar.
  - Controle de qualidade do JPG (`95%`, `92%` ou `85%`).
  - Organiza automaticamente em subpastas dentro de `Downloads`:
    ```text
    Downloads/
    └── ML-Imagens/
        └── nome-do-produto-sanitizado/
            ├── 01.jpg
            ├── 02.jpg
            └── 03.jpg
    ```

---

## Estrutura do projeto

```text
ml-imagens-jpg/
├── manifest.json        # Configuração da extensão (Manifest V3)
├── background.js        # Service worker
├── content.js           # Coleta título e URLs de alta resolução no DOM do Mercado Livre
├── popup/
│   ├── popup.html       # Interface do popup
│   ├── popup.css        # Estilos da grade de miniaturas e controles
│   └── popup.js         # Lógica de seleção, progresso e download em lote
├── lib/
│   ├── convert.js       # Conversão WebP -> JPG com fundo branco
│   └── filenames.js     # Sanitização de nomes de pasta e numeração 01.jpg, 02.jpg...
└── AGENTS.md            # Especificação técnica e roteiro por fases
```

---

## Como instalar e testar (Modo Desenvolvedor)

1. Clone ou baixe este repositório em uma pasta no seu computador.
2. No Chrome (ou Opera/Edge/Brave), acesse `chrome://extensions`.
3. Ative a chave **Modo do desenvolvedor** (*Developer mode*) no canto superior direito.
4. Clique em **Carregar sem compactação** (*Load unpacked*) e selecione a pasta do projeto.
5. Abra qualquer anúncio de produto no [Mercado Livre](https://www.mercadolivre.com.br) e clique no ícone da extensão **ML Imagens JPG**.
6. Clique em **Salvar todas** (ou escolha imagens específicas e clique em **Salvar selecionadas**).

> **Dica:** Para que o navegador salve todas as fotos direto na subpasta sem abrir uma janela de confirmação para cada imagem, deixe desmarcada a opção *"Perguntar onde salvar cada arquivo antes de fazer o download"* em `chrome://settings/downloads`.

---

## Roadmap

- [x] **Fase 1:** Protótipo funcional (detecção do anúncio, miniaturas e conversão WebP → JPG).
- [x] **Fase 2:** Download em lote ("Salvar todas" / "Salvar selecionadas"), subpasta automática com título sanitizado, controle de qualidade e barra de progresso.
- [ ] **Fase 2.1:** Opção de baixar todas as imagens compactadas em um único arquivo `.zip`.
- [ ] **Fase 3:** Escolha de pasta personalizada no computador via File System Access API (`showDirectoryPicker`).
- [ ] **Fase 4:** Ferramentas de apoio à criação de anúncios (cópia rápida de título/descrição e padronização de dimensões).

---

## Aviso legal e privacidade

- **Privacidade:** Esta extensão roda 100% localmente no navegador do usuário. Nenhum dado de navegação, imagem ou informação pessoal é coletado ou enviado para servidores externos.
- **Direitos autorais:** Utilize esta ferramenta apenas em anúncios próprios ou de fornecedores/fabricantes que autorizam o uso comercial das imagens.

