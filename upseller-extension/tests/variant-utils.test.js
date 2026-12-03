const test = require('node:test');
const assert = require('node:assert/strict');
const {
  buildVariantAttributeGroups,
  buildVariantAttributeMap,
  buildVariantMap,
  findUniqueVariantByAttributes,
  findUniqueVariant,
  getUpSellerAttributeAliases,
  mergeVariantPrices,
  parseQuantity,
} = require('../variant-utils.js');

test('maps kit quantity to UpSeller size when quantity is not a native attribute', () => {
  assert.deepEqual(getUpSellerAttributeAliases('Quantidade'), [
    'quantidade',
    'quantity',
    'tamanho',
    'size',
  ]);
});

test('groups AI attributes independently and deduplicates their options', () => {
  const groups = buildVariantAttributeGroups([
    {
      sku: 'WJ-3176-A',
      attributes: [
        { name: 'Cor', value: 'Preto' },
        { name: 'Modelo', value: 'A' },
        { name: 'Tamanho', value: 'Pequeno' },
      ],
    },
    {
      sku: 'WJ-3176-B',
      attributes: [
        { name: 'cor', value: ' preto ' },
        { name: 'Modelo', value: 'B' },
        { name: 'Tamanho', value: 'Grande' },
      ],
    },
    {
      sku: 'WJ-3176-C',
      attributes: [
        { name: 'Cor', value: 'Branco' },
        { name: 'Modelo', value: 'C' },
        { name: 'Tamanho', value: 'Grande' },
      ],
    },
  ]);

  assert.deepEqual(groups, [
    { name: 'Cor', options: ['Preto', 'Branco'] },
    { name: 'Modelo', options: ['A', 'B', 'C'] },
    { name: 'Tamanho', options: ['Pequeno', 'Grande'] },
  ]);
});

test('does not create attribute groups with only one distinct option', () => {
  assert.deepEqual(buildVariantAttributeGroups([
    { sku: 'BASE', attributes: [{ name: 'Material', value: 'Aço' }] },
    { sku: 'VAR', attributes: [{ name: 'Material', value: 'aço' }] },
  ]), []);
});

test('maps each generated row to its SKU using two independent attributes', () => {
  const products = [
    { sku: 'A', listingPrice: 40.99, promotionPrice: 20.99 },
    { sku: 'B', listingPrice: 45.99, promotionPrice: 22.99 },
    { sku: 'C', listingPrice: 49.99, promotionPrice: 24.99 },
  ];
  const attributes = [
    { sku: 'A', attributes: [{ name: 'Tamanho', value: 'Pequeno' }, { name: 'Modelo', value: 'Universal' }] },
    { sku: 'B', attributes: [{ name: 'Tamanho', value: 'Grande' }, { name: 'Modelo', value: 'Universal' }] },
    { sku: 'C', attributes: [{ name: 'Tamanho', value: 'Grande' }, { name: 'Modelo', value: 'Diagonal' }] },
  ];
  const { groups, variants } = buildVariantAttributeMap(products, attributes);

  assert.equal(groups.length, 2);
  assert.equal(findUniqueVariantByAttributes(variants, 'Grande Universal', groups).sku, 'B');
  assert.equal(findUniqueVariantByAttributes(variants, 'Grande Diagonal', groups).promotionPrice, 24.99);
  assert.equal(findUniqueVariantByAttributes(variants, 'Pequeno Diagonal', groups), null);
});

test('does not guess a variant when multiple SKUs have the same attribute combination', () => {
  const groups = [
    { name: 'Modelo', options: ['Universal', 'Diagonal'] },
    { name: 'Tamanho', options: ['Pequeno', 'Grande'] },
  ];
  const variants = new Map([
    [JSON.stringify(['universal', 'pequeno']), [{ sku: 'SKU-A' }, { sku: 'SKU-B' }]],
  ]);
  assert.equal(findUniqueVariantByAttributes(variants, 'Universal Pequeno', groups), null);
});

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

test('does not map generic model or size variations as color/quantity combinations', () => {
  const products = [
    { sku: 'WJ-3176-A', title: 'Modelo A, tamanho pequeno' },
    { sku: 'WJ-3176-B', title: 'Modelo B, tamanho grande' },
  ];
  const variants = buildVariantMap(products, [], 'attributes');

  assert.equal(variants.size, 0);
  assert.equal(findUniqueVariant(variants, 'B', 1, 'attributes'), null);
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
