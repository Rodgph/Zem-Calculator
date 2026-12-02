(() => {
  const normalizeLabel = value => String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');

  const colorAliases = new Map([
    ['white', 'branco'],
    ['black', 'preto'],
    ['red', 'vermelho'],
    ['green', 'verde'],
    ['grey', 'cinza'],
    ['gray', 'cinza'],
    ['brown', 'marrom'],
    ['pink', 'rosa'],
    ['orange', 'laranja'],
    ['burgundy', 'vinho tinto'],
    ['purple', 'roxo'],
    ['dark blue', 'azul escuro'],
  ]);

  function canonicalColor(value) {
    const normalized = normalizeLabel(value);
    return colorAliases.get(normalized) || normalized;
  }

  function parseQuantity(value) {
    const match = String(value || '').match(/(?:^|\D)(\d{1,5})(?:\D|$)/);
    if (!match) return null;
    const quantity = Number(match[1]);
    return Number.isInteger(quantity) && quantity > 0 && quantity <= 10000
      ? quantity
      : null;
  }

  function getCombinationKey(color, quantity, variationType) {
    const hasColor = ['color', 'color_quantity'].includes(variationType);
    const hasQuantity = ['quantity', 'color_quantity'].includes(variationType);
    const normalizedColor = hasColor ? canonicalColor(color) : '';
    const normalizedQuantity = hasQuantity ? parseQuantity(quantity) : 0;
    if ((hasColor && !normalizedColor) || (hasQuantity && normalizedQuantity === null)) {
      return null;
    }
    return `${normalizedColor}\u0000${normalizedQuantity}`;
  }

  function buildVariantMap(variantProducts, variantColorOptions, variationType) {
    const hasColor = ['color', 'color_quantity'].includes(variationType);
    const hasQuantity = ['quantity', 'color_quantity'].includes(variationType);
    const colorsBySku = new Map();
    (variantColorOptions || []).forEach(option => {
      if (
        !option
        || typeof option.sku !== 'string'
        || typeof option.color !== 'string'
        || !option.color.trim()
        || typeof option.confidence !== 'number'
        || !Number.isFinite(option.confidence)
        || option.confidence < 0.75
        || option.confidence > 1
      ) return;
      const sku = normalizeLabel(option.sku);
      if (!colorsBySku.has(sku)) colorsBySku.set(sku, new Set());
      colorsBySku.get(sku).add(canonicalColor(option.color));
    });

    const variantMap = new Map();
    (variantProducts || []).forEach(candidate => {
      if (!candidate || typeof candidate.sku !== 'string' || !candidate.sku.trim()) return;
      const sku = normalizeLabel(candidate.sku);
      const colors = colorsBySku.get(sku);
      const color = hasColor && colors?.size === 1 ? [...colors][0] : '';
      const quantity = hasQuantity
        ? (candidate.kitQuantity == null ? 1 : candidate.kitQuantity)
        : 0;
      const key = getCombinationKey(color, quantity, variationType);
      if (key === null) return;
      const candidates = variantMap.get(key) || [];
      if (!candidates.some(item => normalizeLabel(item.sku) === sku)) {
        candidates.push(candidate);
      }
      variantMap.set(key, candidates);
    });
    return variantMap;
  }

  function findUniqueVariant(variantMap, color, quantity, variationType) {
    const key = getCombinationKey(color, quantity, variationType);
    if (key === null) return null;
    const candidates = variantMap.get(key);
    return candidates?.length === 1 ? candidates[0] : null;
  }

  function mergeVariantPrices(variantProducts, relatedProducts) {
    const relatedBySku = new Map((relatedProducts || [])
      .filter(product => typeof product?.sku === 'string' && product.sku.trim())
      .map(product => [product.sku.trim().toLocaleUpperCase('pt-BR'), product]));
    return (variantProducts || []).map(product => {
      const related = relatedBySku.get(
        String(product?.sku || '').trim().toLocaleUpperCase('pt-BR'),
      );
      return {
        ...product,
        listingPrice: product?.listingPrice ?? related?.listingPrice ?? null,
        promotionPrice: product?.promotionPrice ?? related?.promotionPrice ?? null,
      };
    });
  }

  const api = {
    buildVariantMap,
    canonicalColor,
    findUniqueVariant,
    getCombinationKey,
    mergeVariantPrices,
    normalizeLabel,
    parseQuantity,
  };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    globalThis.ZemVariantUtils = api;
  }
})();
