const assert = require('node:assert/strict');
const test = require('node:test');

test('groups only manually linked product variants, not kits or base products', async () => {
  const { getManualVariantGroups } = await import('../../src/lib/product-variants.mjs');
  const products = [
    { id: 'base-1', sku: 'WJ-2096', parent_product_id: null },
    { id: 'variant-1', sku: 'WJ-2097', parent_product_id: 'base-1', kit_quantity: null },
    { id: 'variant-2', sku: 'WJ-2098', parent_product_id: 'base-1' },
    { id: 'kit-1', sku: 'WJ-2096-KIT-2', parent_product_id: 'base-1', kit_quantity: 2 },
  ];

  assert.deepEqual(
    [...getManualVariantGroups(products).entries()].map(([parentId, variants]) => [
      parentId,
      variants.map(variant => variant.sku),
    ]),
    [['base-1', ['WJ-2097', 'WJ-2098']]],
  );
});
