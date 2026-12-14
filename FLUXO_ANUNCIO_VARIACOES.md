# Fluxo de Criação de Anúncio com Variações

## Visão Geral
O sistema suporta **4 tipos de anúncios com variações** no UpSeller/Shopee, detectados automaticamente pela estrutura dos produtos:

| Tipo | Código | Descrição |
|------|--------|-----------|
| **Simples** | `simple` | 1 produto, 1 SKU, sem variações |
| **Cor** | `color` | Variações de cor (SKU base + sufixos A, B, C...) |
| **Quantidade** | `quantity` | Kits (mesmo produto, quantidades diferentes) |
| **Cor + Qtd** | `color_quantity` | Variações de cor **e** kits |
| **Atributos** | `attributes` | Variações complexas (cor + quantidade + outros atributos) |

---

## Como as Variações São Detectadas

### 1. Variações de Cor (SKU Family)
**Arquivo**: `src/lib/sku.js` → `getSkuVariationMap()`

```javascript
// Detecta SKUs como: ABC123-A, ABC123-B, ABC123-C
// Base: ABC123 | Variações: A, B, C
```

- SKUs com **sufixo alfanumérico** após hífen (`-A`, `-B`, `-01`, `-AZUL`)
- Agrupa automaticamente em "família de cor"
- Produto base = SKU sem sufixo (ou o primeiro alfabeticamente)

### 2. Kits (Variações de Quantidade)
**Estrutura no banco**: `products` com `parent_product_id` + `kit_quantity`

```sql
-- Produto base
INSERT INTO products (id, sku, nome, ...) VALUES ('uuid-1', 'ABC123', 'Tênis X');

-- Kit 2 unidades
INSERT INTO products (id, parent_product_id, kit_quantity, sku, ...) 
VALUES ('uuid-2', 'uuid-1', 2, 'ABC123-K2', 'Kit 2x Tênis X');

-- Kit 5 unidades
INSERT INTO products (id, parent_product_id, kit_quantity, sku, ...) 
VALUES ('uuid-3', 'uuid-1', 5, 'ABC123-K5', 'Kit 5x Tênis X');
```

### 3. Variações Manuais (Drag & Drop)
- Usuário **arrasta** um produto sobre outro na tabela
- Cria vinculo `parent_product_id` **sem** `kit_quantity`
- Útil para agrupar SKUs diferentes que são a mesma variação

---

## Determinação do `listingType`

**Arquivo**: `ContainerPage.jsx` → função `getListingType()` (linhas ~1057-1074)

```javascript
const getListingType = product => {
  const familyProduct = product.parent_product_id != null
    ? productsById.get(String(product.parent_product_id)) || product
    : product;
  
  const skuFamily = skuVariations.get(String(familyProduct.id));
  const familyMembers = [...]; // variações de cor + manuais
  
  const hasSkuFamily = Boolean(skuFamily || manualVariantsByParent.get(...)?.length);
  const hasQuantity = familyMembers.some(member => parentsWithKits.has(String(member.id)));
  
  if (hasSkuFamily && hasQuantity) return 'attributes';      // Cor + Qtd
  if (hasSkuFamily) return 'attributes';                      // Só cor → 'attributes' no UpSeller
  if (hasQuantity) return 'quantity';                         // Só kits
  return 'simple';
};
```

> **Nota**: No UpSeller, "cor" e "cor+quantidade" usam o mesmo tipo `attributes`. A distinção `color_quantity` é interna.

---

## Fluxo no `createAd()` para Variações

### 1. Coleta de Produtos Relacionados (`relatedProducts`)
**Linhas 1470-1487** em `ContainerPage.jsx`

```javascript
const relatedProductMap = new Map([[String(product.id), product]]);
relatedProducts.forEach(relatedProduct => {
  relatedProductMap.set(String(relatedProduct.id), relatedProduct);
});

// Deduplica por SKU (mantém o produto base)
const candidateProductsBySku = new Map();
relatedProductMap.forEach(candidate => {
  const skuKey = String(candidate.sku || '').trim().toLocaleUpperCase('pt-BR');
  if (!skuKey) return;
  const current = candidateProductsBySku.get(skuKey);
  if (!current || String(candidate.id) === String(product.id)) {
    candidateProductsBySku.set(skuKey, candidate);
  }
});
const candidateProducts = [...candidateProductsBySku.values()];

// LIMITE: 20 produtos/kits
if (candidateProducts.length > 20) {
  onNotice('A família contém mais de 20 produtos ou kits...', 'error');
  return false;
}
```

### 2. Construção do `skuFamily`
**Linhas 1506-1512**

```javascript
const skuFamily = skuVariation && Array.isArray(skuVariation.members)
  ? {
      type: 'color',
      baseSku: String(skuVariation.baseSku || ''),
      skus: [...new Set(skuVariation.members.map(member => 
        String(member.sku || '').trim()).filter(Boolean))],
    }
  : null;
```

Envia para UpSeller:
```json
{
  "skuFamily": {
    "type": "color",
    "baseSku": "ABC123",
    "skus": ["ABC123-A", "ABC123-B", "ABC123-C"]
  }
}
```

### 3. `relatedProducts` no Payload
**Linhas 1585-1619** — Cada produto da família vira:

```javascript
relatedProducts: candidateProducts.map(candidate => ({
  sku: String(candidate.sku || ''),
  title: String(candidate.nome || candidate.sku || ''),
  description: String(candidate.descricao || ''),
  image: candidate.img_path ? publicImageUrl(candidate.img_path) : '',
  
  // Se for kit: parentSku = SKU do produto base
  parentSku: candidate.parent_product_id != null && candidate.kit_quantity != null
    ? products.find(p => p.id === candidate.parent_product_id)?.sku || null
    : null,
  
  // Se variação manual (drag-drop): manuallyLinked = true
  manuallyLinked: candidate.parent_product_id != null && candidate.kit_quantity == null,
  
  // Quantidade do kit (se aplicável)
  kitQuantity: candidate.kit_quantity ? Number(candidate.kit_quantity) : null,
  
  // Preços calculados para cada variação
  listingPrice: getUpsellerListingPrice(shopeePrice),
  promotionPrice: getUpsellerPromotionPrice(shopeePrice),
}))
```

---

## Diferenças por Tipo de Variação

### A) Apenas Cor (`color` / `attributes`)
- `skuFamily` populado com `baseSku` + array `skus`
- `relatedProducts` = variações de cor + kits (se houver)
- `parentSku` = null (são variações independentes)
- `kitQuantity` = null
- UpSeller cria **1 anúncio com variações de cor**

### B) Apenas Kits (`quantity`)
- `skuFamily` = null
- `relatedProducts` = kits do produto base
- `parentSku` = SKU do produto base
- `kitQuantity` = 2, 5, 10, etc.
- UpSeller cria **1 anúncio com variações de quantidade**

### C) Cor + Kits (`color_quantity` / `attributes`)
- `skuFamily` populado
- `relatedProducts` = variações de cor **E** kits de cada variação
- Estrutura hierárquica: base → variações de cor → kits de cada cor
- UpSeller cria **anúncio com atributos combinados**

### D) Variações Manuais
- `manuallyLinked: true` no `relatedProducts`
- `parentSku` = SKU do produto base (onde foi solto)
- `skuFamily` = null (não detectado por SKU)
- Comporta-se como "cor" mas sem sufixo padronizado

---

## Exemplo Completo: Produto com Cor + Kits

### Estrutura no Banco
| id | sku | parent_product_id | kit_quantity | nome |
|----|-----|-------------------|--------------|------|
| 1 | `TENIS-X` | null | null | Tênis X |
| 2 | `TENIS-X-A` | null | null | Tênis X Azul |
| 3 | `TENIS-X-B` | null | null | Tênis X Vermelho |
| 4 | `TENIS-X-A-K2` | 2 | 2 | Kit 2x Tênis X Azul |
| 5 | `TENIS-X-B-K3` | 3 | 3 | Kit 3x Tênis X Vermelho |

### `skuVariation` Detectado
```javascript
{
  baseSku: 'TENIS-X',
  members: [produto1, produto2, produto3],
  letters: ['', 'A', 'B']
}
```

### `skuFamily` Enviado ao UpSeller
```json
{
  "type": "color",
  "baseSku": "TENIS-X",
  "skus": ["TENIS-X", "TENIS-X-A", "TENIS-X-B"]
}
```

### `relatedProducts` Enviado (6 itens)
```json
[
  { "sku": "TENIS-X", "title": "Tênis X", "parentSku": null, "kitQuantity": null, ... },
  { "sku": "TENIS-X-A", "title": "Tênis X Azul", "parentSku": null, "kitQuantity": null, ... },
  { "sku": "TENIS-X-B", "title": "Tênis X Vermelho", "parentSku": null, "kitQuantity": null, ... },
  { "sku": "TENIS-X-A-K2", "title": "Kit 2x Tênis X Azul", "parentSku": "TENIS-X-A", "kitQuantity": 2, ... },
  { "sku": "TENIS-X-B-K3", "title": "Kit 3x Tênis X Vermelho", "parentSku": "TENIS-X-B", "kitQuantity": 3, ... }
]
```

### `listingType` = `'attributes'` (cor + quantidade)

---

## Interface do Usuário: Badges Visuais

**Arquivo**: `ProductRow` (linhas 552-568)

```jsx
{skuVariation && (
  <small className={`sku-variation-badge ${skuVariation.type === 'variant' ? 'sku-variation-member' : 'sku-variation-base'}`}>
    {skuVariation.type === 'variant'
      ? `Variação ${skuVariation.letter} · Base ${skuVariation.baseSku}`
      : `Produto base · Variações ${skuVariation.letters.join(', ')}`}
  </small>
)}

{listingType !== 'simple' && (
  <small className={`ad-type-badge ad-type-${listingType}`}>
    {{ color: 'Variação de cor', quantity: 'Variação de quantidade', 
       color_quantity: 'Variação de cor e quantidade', attributes: 'Variação por atributos' }[listingType]}
  </small>
)}
```

Mostra na linha do produto:
- **Azul**: "Produto base · Variações A, B"
- **Verde**: "Variação A · Base TENIS-X"
- **Laranja**: "Variação por atributos"

---

## Limitações Conhecidas

1. **Máximo 20 itens** na família (hardcoded em `createAd`)
2. **UpSeller aceita** até 100 variações por anúncio, mas o sistema limita a 20 por performance
3. **Preços**: Cada variação usa sua própria margem/preço calculado
4. **Imagens**: UpSeller usa a imagem do produto base para todas as variações de cor (pode ser sobrescrito manualmente no UpSeller)
5. **Categoria**: Mesma categoria para toda a família (baseado no produto clicado)

---

## Como Testar

1. **Criar variação de cor**:
   - Adicione produtos com SKUs: `ABC123`, `ABC123-A`, `ABC123-B`
   - Sistema detecta automaticamente

2. **Criar kit**:
   - No contêiner, clique `+` no produto base → "Criar kit"
   - Define quantidade (ex: 2) → SKU vira `ABC123-K2`

3. **Variação manual**:
   - Arraste produto `XYZ789` sobre `ABC123`
   - Vira variação manual (badge "Vinculada manualmente ao SKU base ABC123")

4. **Criar anúncio**:
   - Clique 🤖 no produto **base** (ou qualquer da família)
   - Selecione imagens → Confirmar
   - UpSeller abre com estrutura completa