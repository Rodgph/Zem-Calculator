export function getManualVariantGroups(products) {
  const groups = new Map();

  (products || []).forEach(product => {
    if (!product || product.parent_product_id == null || product.kit_quantity != null) return;

    const parentId = String(product.parent_product_id);
    const variants = groups.get(parentId) || [];
    variants.push(product);
    groups.set(parentId, variants);
  });

  return groups;
}
