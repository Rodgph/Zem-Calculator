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

  function getUpSellerAttributeAliases(attributeName) {
    const name = normalizeLabel(attributeName);
    if (['cor', 'color', 'colour'].includes(name)) return ['cor', 'color', 'colour'];
    if (['quantidade', 'quantity'].includes(name)) {
      return ['quantidade', 'quantity', 'tamanho', 'size'];
    }
    return [name];
  }

  function getCombinationKey(color, quantity, variationType) {
    if (!['color', 'quantity', 'color_quantity'].includes(variationType)) return null;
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

  function normalizeAttributeLabel(value) {
    return String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLocaleLowerCase('pt-BR');
  }

  function buildVariantAttributeGroups(variantAttributes) {
    const groups = new Map();
    (Array.isArray(variantAttributes) ? variantAttributes : []).forEach(record => {
      if (!Array.isArray(record?.attributes)) return;
      record.attributes.forEach(attribute => {
        const name = typeof attribute?.name === 'string' ? attribute.name.trim() : '';
        const value = typeof attribute?.value === 'string' ? attribute.value.trim() : '';
        const nameKey = normalizeAttributeLabel(name);
        const valueKey = normalizeAttributeLabel(value);
        if (!name || !value || !nameKey || !valueKey) return;

        let group = groups.get(nameKey);
        if (!group) {
          group = { name, options: [], optionKeys: new Set() };
          groups.set(nameKey, group);
        }
        if (group.optionKeys.has(valueKey)) return;
        group.optionKeys.add(valueKey);
        group.options.push(value);
      });
    });

    return [...groups.values()]
      .filter(group => group.options.length > 1)
      .map(({ name, options }) => ({ name, options }));
  }

  function getVariantAttributeCombinationKey(rowText, groups) {
    const normalizedRow = ` ${normalizeLabel(rowText)} `;
    if (!Array.isArray(groups) || groups.length < 1 || groups.length > 2) return null;

    const values = [];
    for (const group of groups) {
      const matches = group.options
        .map(option => normalizeLabel(option))
        .filter(option => option && normalizedRow.includes(` ${option} `))
        .sort((left, right) => right.length - left.length);
      if (!matches.length || (matches.length > 1 && matches[0].length === matches[1].length)) {
        return null;
      }
      values.push(matches[0]);
    }
    return JSON.stringify(values);
  }

  function buildVariantAttributeMap(variantProducts, variantAttributes) {
    const groups = buildVariantAttributeGroups(variantAttributes);
    if (!groups.length || groups.length > 2) return { groups, variants: new Map() };

    const attributesBySku = new Map();
    (Array.isArray(variantAttributes) ? variantAttributes : []).forEach(record => {
      if (typeof record?.sku !== 'string' || !Array.isArray(record.attributes)) return;
      const sku = normalizeLabel(record.sku);
      const attributes = attributesBySku.get(sku) || new Map();
      record.attributes.forEach(attribute => {
        if (typeof attribute?.name !== 'string' || typeof attribute?.value !== 'string') return;
        const name = normalizeAttributeLabel(attribute.name);
        const value = normalizeLabel(attribute.value);
        if (name && value) attributes.set(name, value);
      });
      attributesBySku.set(sku, attributes);
    });

    const variants = new Map();
    (Array.isArray(variantProducts) ? variantProducts : []).forEach(product => {
      if (typeof product?.sku !== 'string' || !product.sku.trim()) return;
      const attributes = attributesBySku.get(normalizeLabel(product.sku));
      if (!attributes) return;
      const values = groups.map(group =>
        attributes.get(normalizeAttributeLabel(group.name)) || '',
      );
      if (values.some(value => !value)) return;
      const key = JSON.stringify(values);
      const candidates = variants.get(key) || [];
      candidates.push(product);
      variants.set(key, candidates);
    });
    return { groups, variants };
  }

  function findUniqueVariantByAttributes(variantMap, rowText, groups) {
    const key = getVariantAttributeCombinationKey(rowText, groups);
    if (!key) return null;
    const candidates = variantMap.get(key);
    return candidates?.length === 1 ? candidates[0] : null;
  }

  const api = {
    buildVariantAttributeMap,
    buildVariantAttributeGroups,
    buildVariantMap,
    canonicalColor,
    findUniqueVariantByAttributes,
    findUniqueVariant,
    getUpSellerAttributeAliases,
    getVariantAttributeCombinationKey,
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
