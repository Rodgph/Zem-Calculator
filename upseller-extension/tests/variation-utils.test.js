const test = require('node:test');
const assert = require('node:assert/strict');
const variationUtils = import(
  '../../supabase/functions/generate-listing/variation-utils.mjs'
);

test('preserves each SKU color, size, and model as separate attributes', async () => {
  const { normalizeVariantAttributes } = await variationUtils;
  const products = [
    {
      sku: 'WJ-3176-A',
      title: 'Cadeira Azul modelo Alpha',
      description: 'Tamanho pequeno.',
    },
    {
      sku: 'WJ-3176-B',
      title: 'Cadeira Azul modelo Beta',
      description: 'Tamanho grande.',
    },
    {
      sku: 'WJ-3176-C',
      title: 'Cadeira Vermelha modelo Beta',
      description: 'Tamanho grande.',
    },
  ];
  const attributes = normalizeVariantAttributes([
    {
      sku: 'WJ-3176-A',
      attributes: [
        { name: 'Cor', value: 'Azul' },
        { name: 'Modelo', value: 'Alpha' },
        { name: 'Tamanho', value: 'pequeno' },
      ],
    },
    {
      sku: 'WJ-3176-B',
      attributes: [
        { name: 'Cor', value: 'Azul' },
        { name: 'Modelo', value: 'Beta' },
        { name: 'Tamanho', value: 'grande' },
      ],
    },
    {
      sku: 'WJ-3176-C',
      attributes: [
        { name: 'Cor', value: 'Vermelha' },
        { name: 'Modelo', value: 'Beta' },
        { name: 'Tamanho', value: 'grande' },
      ],
    },
  ], products);

  assert.deepEqual(attributes, [
    {
      sku: 'WJ-3176-A',
      attributes: [
        { name: 'Cor', value: 'Azul' },
        { name: 'Modelo', value: 'Alpha' },
        { name: 'Tamanho', value: 'pequeno' },
      ],
    },
    {
      sku: 'WJ-3176-B',
      attributes: [
        { name: 'Cor', value: 'Azul' },
        { name: 'Modelo', value: 'Beta' },
        { name: 'Tamanho', value: 'grande' },
      ],
    },
    {
      sku: 'WJ-3176-C',
      attributes: [
        { name: 'Cor', value: 'Vermelha' },
        { name: 'Modelo', value: 'Beta' },
        { name: 'Tamanho', value: 'grande' },
      ],
    },
  ]);
});

test('drops SKU suffix guesses, unsupported values, and attributes that do not vary', async () => {
  const { normalizeVariantAttributes } = await variationUtils;
  const products = [
    { sku: 'WJ-3176-A', title: 'Cadeira Alpha', description: 'Estrutura metálica.' },
    { sku: 'WJ-3176-B', title: 'Cadeira Beta', description: 'Estrutura metálica.' },
  ];

  assert.deepEqual(normalizeVariantAttributes([
    {
      sku: 'WJ-3176-A',
      attributes: [
        { name: 'Modelo', value: 'Alpha' },
        { name: 'Cor', value: 'A' },
        { name: 'Material', value: 'metal' },
        { name: 'Tamanho', value: 'XL' },
      ],
    },
    {
      sku: 'WJ-3176-B',
      attributes: [
        { name: 'Modelo', value: 'Beta' },
        { name: 'Cor', value: 'B' },
        { name: 'Material', value: 'metálica' },
        { name: 'Tamanho', value: 'XL' },
      ],
    },
  ], products), [
    { sku: 'WJ-3176-A', attributes: [{ name: 'Modelo', value: 'Alpha' }] },
    { sku: 'WJ-3176-B', attributes: [{ name: 'Modelo', value: 'Beta' }] },
  ]);
});

test('uses cited source text to create a model attribute instead of mistaking shared colors for options', async () => {
  const { normalizeVariantAttributes, reconcileVariationDecision } = await variationUtils;
  const products = [
    { sku: 'WJ-1417', title: '弹货-8钢钢丝钳 剥线钳', description: '颜色：黑灰 包装：OPP袋' },
    { sku: 'WJ-1417-A', title: '弹货-8尖尖嘴钳 剥线钳', description: '颜色：黑灰 包装：OPP袋' },
    { sku: 'WJ-1417-B', title: '弹货-8斜斜嘴钳 剥线钳', description: '颜色：黑灰 包装：OPP袋' },
  ];
  const attributes = normalizeVariantAttributes([
    {
      sku: 'WJ-1417',
      attributes: [
        { name: 'Alicates', value: 'Alicate universal', evidence: '钢丝钳' },
        { name: 'Cor', value: 'Preto e cinza' },
      ],
    },
    {
      sku: 'WJ-1417-A',
      attributes: [
        { name: 'Alicates', value: 'Alicate de ponta fina', evidence: '尖尖嘴钳' },
        { name: 'Cor', value: 'Preto e cinza' },
      ],
    },
    {
      sku: 'WJ-1417-B',
      attributes: [
        { name: 'Alicates', value: 'Alicate diagonal', evidence: '斜斜嘴钳' },
        { name: 'Cor', value: 'Preto e cinza' },
      ],
    },
  ], products);

  assert.deepEqual(attributes, [
    { sku: 'WJ-1417', attributes: [{ name: 'Alicates', value: 'Alicate universal' }] },
    { sku: 'WJ-1417-A', attributes: [{ name: 'Alicates', value: 'Alicate de ponta fina' }] },
    { sku: 'WJ-1417-B', attributes: [{ name: 'Alicates', value: 'Alicate diagonal' }] },
  ]);

  assert.deepEqual(reconcileVariationDecision({
    listingMode: 'simple',
    variationType: 'none',
    candidateIndexes: [],
    selectedProductIndex: 0,
    productCount: products.length,
    hasSkuAttributeVariants: attributes.length > 0,
  }), {
    listingMode: 'variants',
    variationType: 'attributes',
    candidateIndexes: [0, 1, 2],
  });
});

test('recovers inconsistent AI decisions without failing the listing draft', async () => {
  const { reconcileVariationDecision } = await variationUtils;

  assert.deepEqual(reconcileVariationDecision({
    listingMode: 'variants',
    variationType: 'none',
    candidateIndexes: [1],
    selectedProductIndex: 0,
    productCount: 2,
    hasSkuAttributeVariants: false,
  }), {
    listingMode: 'simple',
    variationType: 'none',
    candidateIndexes: [],
  });
});

test('accepts high-confidence image evidence for distinct tool models only when each SKU has an image', async () => {
  const { normalizeVariantAttributes } = await variationUtils;
  const products = [
    { sku: 'A', title: 'Alicate', description: '', image: 'image-a' },
    { sku: 'B', title: 'Alicate', description: '', image: 'image-b' },
  ];

  assert.deepEqual(normalizeVariantAttributes([
    {
      sku: 'A',
      attributes: [{ name: 'Alicates', value: 'Universal', evidence: 'imagem', confidence: 0.9 }],
    },
    {
      sku: 'B',
      attributes: [{ name: 'Alicates', value: 'Diagonal', evidence: 'imagem', confidence: 0.9 }],
    },
  ], products), [
    { sku: 'A', attributes: [{ name: 'Alicates', value: 'Universal' }] },
    { sku: 'B', attributes: [{ name: 'Alicates', value: 'Diagonal' }] },
  ]);

  assert.deepEqual(normalizeVariantAttributes([
    {
      sku: 'A',
      attributes: [{ name: 'Alicates', value: 'Universal', evidence: 'imagem', confidence: 0.7 }],
    },
    {
      sku: 'B',
      attributes: [{ name: 'Alicates', value: 'Diagonal', evidence: 'imagem', confidence: 0.9 }],
    },
  ], products), []);
});
