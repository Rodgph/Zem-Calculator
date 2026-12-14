# Fluxo de Criação de Anúncio Simples

## Visão Geral
O sistema permite criar anúncios no **UpSeller** (ferramenta para Shopee) usando IA para gerar título, descrição e imagens. O fluxo é iniciado a partir da listagem de produtos dentro de um contêiner.

---

## Fluxo Passo a Passo

### 1. Gatilho: Botão "Criar anúncio com IA" (🤖)
**Localização**: `src/pages/ContainerPage.jsx` → Componente `ProductRow` (linha ~717-734)

```jsx
<button
  className="icon-button ad-create-button"
  type="button"
  onClick={event => {
    setSelectedAdImages({ primary: Boolean(primaryImagePath), secondary: !primaryImagePath && Boolean(secondaryImagePath) });
    setAdImageCrops({});
    setAdImageSelectorAnchor(event.currentTarget);
    setAdImageSelectorPosition(null);
    setAdImageSelectorOpen(true);
  }}
  aria-label={`Criar anúncio com IA para ${product.nome || product.sku}`}
  title="Criar anúncio com IA"
>
  <span aria-hidden="true">🤖</span>
</button>
```

- Abre um **popover** (`ad-image-selector-popover`) ancorado no botão
- Pré-seleciona a imagem principal (ou secundária se não houver principal)

---

### 2. Seleção e Recorte de Imagens
**Componente**: `ImageCropSelector` dentro do popover

O popover mostra:
- **Imagem principal** (checkbox + área de recorte)
- **Imagem secundária** (checkbox + área de recorte) — se existir

**Ações do usuário**:
1. Marca/desmarca checkboxes das imagens desejadas
2. Arrasta uma caixa dentro de cada imagem para recortar **somente o produto**
3. O que ficar fora da caixa **não será enviado** como referência para a IA

**Validação**: Pelo menos uma imagem deve ter recorte (`selectedAdImages[key] && adImageCrops[key]`)

---

### 3. Confirmação → Função `createAd`
**Localização**: `ContainerPage.jsx` linhas 1446-1640

#### Validações Iniciais
```javascript
// Pelo menos uma imagem recortada
if (!values.referenceImages?.length) {
  onNotice('Selecione pelo menos uma área da imagem que mostre o produto.', 'error');
  return false;
}

// Preço válido
if (!Number.isFinite(values.price) || values.price <= 0) {
  onNotice('Informe um preço de venda Shopee válido antes de criar o anúncio.', 'error');
  return false;
}
```

#### Cálculo de Preços UpSeller
```javascript
const listingPrice = getUpsellerListingPrice(values.price);      // Preço do anúncio
const promotionPrice = getUpsellerPromotionPrice(values.price); // Preço promocional

// Limites: > 0 e <= 999.999,99
```

#### Produtos Relacionados (Família SKU)
Coleta produtos da mesma família para criar variações:
- Produto base + variações de cor (SKU com sufixos A, B, C...)
- Kits vinculados
- Variações manuais (arrastar-e-soltar)
- **Limite**: 20 produtos/kits no total

#### Previsão de Categoria (IA)
```javascript
const prediction = await predictCategoryForProduct(product, {
  title: productTitle,
  description: productDescription,
  priority: true, // Pula a fila
});
```
- Usa nome, descrição e imagens do produto
- Busca anúncios semelhantes na Shopee
- Retorna `categoryPath` (ex: `["Moda", "Calçados", "Tênis"]`)
- Salva no banco (`category_prediction`) se bem-sucedida

#### Upload de Recortes Temporários
```javascript
for (const referenceImage of values.referenceImages) {
  const uploaded = await uploadReferenceCrop(referenceImage);
  temporaryImagePaths.push(uploaded.path);
  referenceImageUrls.push(uploaded.url);
}
```
- Envia os recortes para o Supabase Storage
- Retorna URLs públicas para o payload

#### Montagem do Payload para UpSeller
```javascript
const payload = {
  title: values.title,                    // Nome do produto (editável na linha)
  description: values.description,        // Descrição (editável na linha)
  price: values.price,                    // Preço base
  listingPrice,                           // Preço calculado p/ anúncio
  promotionPrice,                         // Preço promocional calculado
  sku: product.sku,
  preferredCategoryPath,                  // Categoria prevista pela IA
  images: referenceImageUrls,             // URLs dos recortes
  temporaryImagePaths,                    // Paths p/ limpeza posterior
  skuFamily,                              // Info de variações de cor
  relatedProducts: [...],                 // Produtos da família com preços
  supabaseUrl: SUPABASE_URL,
  supabaseAnonKey: SUPABASE_KEY,
};
```

#### Abertura do UpSeller
```javascript
const url = new URL('https://app.upseller.com/pt/products/shopee/create');
url.hash = new URLSearchParams({ 'zem-listing': JSON.stringify(payload) }).toString();
opened.location.replace(url.href);
```
- Abre **nova aba** no UpSeller
- Passa dados via **hash da URL** (não query string, por segurança)
- O UpSeller lê `window.location.hash` e preenche o formulário

#### Feedback ao Usuário
```javascript
onNotice(`UpSeller aberto. ${categoryMessage} Gerando título, descrição e nove imagens.`);
```

---

## Estrutura de Dados Enviada ao UpSeller

| Campo | Origem |
|-------|--------|
| `title` | `nameDraft` (editado inline na tabela) ou `product.nome` |
| `description` | `descricaoDraft` ou `product.descricao` |
| `price` | `priceDraft` (editado inline) ou `calculations.shopee.price` |
| `listingPrice` | `getUpsellerListingPrice(price)` |
| `promotionPrice` | `getUpsellerPromotionPrice(price)` |
| `sku` | `product.sku` |
| `preferredCategoryPath` | Resultado de `predictCategoryForProduct` |
| `images` | URLs dos recortes (`uploadReferenceCrop`) |
| `skuFamily` | `{ type: 'color', baseSku, skus: [...] }` se houver variações |
| `relatedProducts` | Array com SKU, título, descrição, imagem, preços calculados |

---

## Tratamento de Erros

| Cenário | Ação |
|---------|------|
| Navegador bloqueia popup | `onNotice('Permita pop-ups para este site.', 'error')` |
| Falha no upload de imagens | Fecha aba, limpa imagens temporárias, mostra erro |
| Categoria não encontrada | Abre UpSeller mesmo assim; IA fará busca normal |
| Mais de 20 produtos relacionados | Bloqueia com erro: "Reduza as opções relacionadas" |

---

## Limpeza (Cleanup)
Se houver erro após upload das imagens:
```javascript
const cleanupErrors = await removeImages(temporaryImagePaths);
```
Remove os recortes temporários do Storage para não acumular lixo.

---

## Pontos de Extensão / Personalização

1. **Alterar mercado-alvo**: Hoje fixo em Shopee (`/pt/products/shopee/create`)
2. **Ajustar cálculo de preços**: `getUpsellerListingPrice` / `getUpsellerPromotionPrice` em `lib/pricing.js`
3. **Modificar payload**: Editar objeto `payload` na função `createAd`
4. **Adicionar campos**: Incluir mais dados do produto no `relatedProducts`
5. **Mudar IA de categoria**: `predictCategoryForProduct` → `requestCategoryPath` em `lib/categoryPredictions.js`

---

## Resumo Visual do Fluxo

```
Usuário clica 🤖
       │
       ▼
┌──────────────────┐
│ Popover: Escolha │
│ fotos + Recorte  │
└────────┬─────────┘
         │ Confirmar
         ▼
┌──────────────────┐
│ createAd()       │
│ 1. Valida        │
│ 2. Calcula preços│
│ 3. Família SKU   │
│ 4. Categoria IA  │
│ 5. Upload crops  │
│ 6. Monta payload │
│ 7. Abre UpSeller │
└────────┬─────────┘
         │
         ▼
    UpSeller abre
    com formulário
    pré-preenchido
```