const test = require('node:test');
const assert = require('node:assert/strict');
const {
  buildVariantMap,
  findUniqueVariant,
  mergeVariantPrices,
  parseQuantity,
} = require('../variant-utils.js');

test('maps kit rows by quantity and defaults the base product to one unit', () => {
  const products = [
    { sku: 'BASE', kitQuantity: null, listingPrice: 42.99, promotionPrice: 7.99 },
    { sku: 'KIT-2', kitQuantity: 2, listingPrice: 62.99, promotionPrice: 15.99 },
    { sku: 'KIT-5', kitQuantity: 5 },
  ];
  const variants = buildVariantMap(products, [], 'quantity');

  assert.equal(findUniqueVariant(variants, '', '1 unidade', 'quantity').listingPrice, 42.99);
  assert.equal(findUniqueVariant(variants, '', '1 unidade', 'quantity').promotionPrice, 7.99);
  assert.equal(findUniqueVariant(variants, '', '2 unidades', 'quantity').listingPrice, 62.99);
  assert.equal(findUniqueVariant(variants, '', '5', 'quantity').sku, 'KIT-5');
});

test('maps color and quantity together without mixing the combinations', () => {
  const products = [
    { sku: 'PRETO-1', kitQuantity: null },
    { sku: 'PRETO-3', kitQuantity: 3 },
    { sku: 'BRANCO-1', kitQuantity: null },
  ];
  const colors = [
    { sku: 'PRETO-1', color: 'Preto', confidence: 0.95 },
    { sku: 'PRETO-3', color: 'Black', confidence: 0.95 },
    { sku: 'BRANCO-1', color: 'White', confidence: 0.95 },
  ];
  const variants = buildVariantMap(products, colors, 'color_quantity');

  assert.equal(findUniqueVariant(variants, 'BLACK', 1, 'color_quantity').sku, 'PRETO-1');
  assert.equal(findUniqueVariant(variants, 'preto', 3, 'color_quantity').sku, 'PRETO-3');
  assert.equal(findUniqueVariant(variants, 'branco', 1, 'color_quantity').sku, 'BRANCO-1');
  assert.equal(findUniqueVariant(variants, 'branco', 3, 'color_quantity'), null);
});

test('leaves ambiguous combinations and low-confidence colors unresolved', () => {
  const products = [
    { sku: 'DUP-1', kitQuantity: null },
    { sku: 'DUP-1B', kitQuantity: null },
    { sku: 'LOW', kitQuantity: null },
  ];
  const colors = [
    { sku: 'DUP-1', color: 'Azul', confidence: 0.95 },
    { sku: 'DUP-1B', color: 'Azul', confidence: 0.95 },
    { sku: 'LOW', color: 'Vermelho', confidence: 0.74 },
  ];
  const variants = buildVariantMap(products, colors, 'color');

  assert.equal(findUniqueVariant(variants, 'azul', '', 'color'), null);
  assert.equal(findUniqueVariant(variants, 'vermelho', '', 'color'), null);
  assert.equal(parseQuantity('kit com 12 unidades'), 12);
  assert.equal(parseQuantity('kit com 2 peças'), 2);
  assert.equal(parseQuantity('sem quantidade'), null);
});

test('preserves catalog prices when the generator omits per-variant prices', () => {
  const variants = mergeVariantPrices(
    [
      { sku: 'MJ-1191-A', listingPrice: null, promotionPrice: null },
      { sku: 'MJ-1191-B', listingPrice: 70.99, promotionPrice: 35.99 },
      { sku: 'MJ-1191-C' },
    ],
    [
      { sku: 'mj-1191-a', listingPrice: 61.99, promotionPrice: 26.99 },
      { sku: 'MJ-1191-B', listingPrice: 62.99, promotionPrice: 27.99 },
    ],
  );

  assert.deepEqual(variants, [
    { sku: 'MJ-1191-A', listingPrice: 61.99, promotionPrice: 26.99 },
    { sku: 'MJ-1191-B', listingPrice: 70.99, promotionPrice: 35.99 },
    { sku: 'MJ-1191-C', listingPrice: null, promotionPrice: null },
  ]);
});
