function normalizeEvidence(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function containsEvidence(source, value) {
  const normalizedSource = ` ${normalizeEvidence(source)} `;
  const normalizedValue = normalizeEvidence(value);
  return Boolean(normalizedValue && normalizedSource.includes(` ${normalizedValue} `));
}

/**
 * Keep only explicit, SKU-specific attributes whose values actually vary.
 * SKU codes are deliberately excluded as evidence for attribute values.
 * @param {unknown} rawAttributes
 * @param {Array<{ sku: string, title?: string, description?: string }>} variantProducts
 * @returns {Array<{ sku: string, attributes: Array<{ name: string, value: string }> }>}
 */
export function normalizeVariantAttributes(rawAttributes, variantProducts) {
  if (!Array.isArray(rawAttributes) || !Array.isArray(variantProducts)) return [];

  const productsBySku = new Map(variantProducts
    .filter(product => typeof product?.sku === 'string' && product.sku.trim())
    .map(product => [product.sku.trim().toLocaleUpperCase('pt-BR'), product]));
  const valuesByAttribute = new Map();
  const conflicts = new Set();

  rawAttributes.forEach(record => {
    if (
      !record
      || typeof record.sku !== 'string'
      || !Array.isArray(record.attributes)
    ) return;
    const sku = record.sku.trim().toLocaleUpperCase('pt-BR');
    const product = productsBySku.get(sku);
    if (!product) return;

    record.attributes.forEach(attribute => {
      if (
        !attribute
        || typeof attribute.name !== 'string'
        || typeof attribute.value !== 'string'
        || attribute.name.trim().length > 60
        || attribute.value.trim().length > 100
      ) return;
      const name = attribute.name.trim();
      const value = attribute.value.trim();
      const normalizedName = normalizeEvidence(name);
      const normalizedValue = normalizeEvidence(value);
      const sourceText = `${product.title || ''}\n${product.description || ''}`;
      const evidence = typeof attribute.evidence === 'string'
        ? attribute.evidence.trim()
        : '';
      const valueIsExplicit = containsEvidence(sourceText, value);
      const evidenceIsExplicit = evidence.length > 0
        && evidence.length <= 160
        && sourceText.toLocaleLowerCase().includes(evidence.toLocaleLowerCase());
      const evidenceIsVisual = evidence.toLocaleLowerCase() === 'imagem'
        && Boolean(product.image)
        && typeof attribute.confidence === 'number'
        && attribute.confidence >= 0.85
        && attribute.confidence <= 1;
      if (
        !normalizedName
        || !normalizedValue
        || (!valueIsExplicit && !evidenceIsExplicit && !evidenceIsVisual)
      ) return;

      const key = `${sku}\u0000${normalizedName}`;
      const existing = valuesByAttribute.get(normalizedName)?.get(sku);
      if (existing && normalizeEvidence(existing.value) !== normalizedValue) {
        conflicts.add(key);
        valuesByAttribute.get(normalizedName).delete(sku);
        return;
      }
      if (conflicts.has(key)) return;

      let valuesBySku = valuesByAttribute.get(normalizedName);
      if (!valuesBySku) {
        valuesBySku = new Map();
        valuesByAttribute.set(normalizedName, valuesBySku);
      }
      if (!valuesBySku.has(sku)) valuesBySku.set(sku, { name, value });
    });
  });

  const varyingAttributes = new Map();
  valuesByAttribute.forEach((valuesBySku, normalizedName) => {
    const distinctValues = new Set([...valuesBySku.values()]
      .map(attribute => normalizeEvidence(attribute.value)));
    if (valuesBySku.size < 2 || distinctValues.size < 2) return;
    varyingAttributes.set(normalizedName, valuesBySku);
  });

  return variantProducts.map(product => {
    const sku = String(product?.sku || '').trim();
    const normalizedSku = sku.toLocaleUpperCase('pt-BR');
    const attributes = [];
    varyingAttributes.forEach(valuesBySku => {
      const attribute = valuesBySku.get(normalizedSku);
      if (attribute) attributes.push(attribute);
    });
    return { sku, attributes };
  }).filter(record => record.attributes.length);
}

export function reconcileVariationDecision({
  listingMode,
  variationType,
  candidateIndexes,
  selectedProductIndex,
  productCount,
  hasSkuAttributeVariants,
}) {
  if (hasSkuAttributeVariants) {
    return {
      listingMode: 'variants',
      variationType: 'attributes',
      candidateIndexes: Array.from({ length: productCount }, (_, index) => index),
    };
  }

  if (
    listingMode === 'simple'
    || variationType === 'none'
    || !candidateIndexes.includes(selectedProductIndex)
  ) {
    return { listingMode: 'simple', variationType: 'none', candidateIndexes: [] };
  }

  return { listingMode, variationType, candidateIndexes };
}
