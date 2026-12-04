const test = require('node:test');
const assert = require('node:assert/strict');
const {
  buildImageCacheIdentity,
  buildVariantImageJobs,
  withRetry,
  withTimeout,
} = require('../image-utils.js');

test('builds v2 storage paths from product and slot while retaining v1 lookup paths', async () => {
  const { buildImageCacheObjectPath } = await import(
    '../../supabase/functions/generate-listing/image-cache.mjs'
  );
  const identity = { sku: 'SKU-1188', slot: 'listing-1', referenceFingerprint: 'a'.repeat(64) };
  const path = await buildImageCacheObjectPath(identity, ['https://temporary.example/one.jpg'], 'v2');

  assert.equal(
    await buildImageCacheObjectPath(
      { ...identity, referenceFingerprint: 'b'.repeat(64) },
      ['https://temporary.example/another-run.jpg'],
      'v2',
    ),
    path,
  );
  assert.notEqual(
    await buildImageCacheObjectPath({ ...identity, slot: 'listing-2' }, [], 'v2'),
    path,
  );
  assert.notEqual(
    await buildImageCacheObjectPath({ ...identity, sku: 'SKU-1189' }, [], 'v2'),
    path,
  );
  assert.notEqual(
    await buildImageCacheObjectPath(identity, ['https://temporary.example/one.jpg'], 'v1'),
    await buildImageCacheObjectPath(
      { ...identity, referenceFingerprint: 'b'.repeat(64) },
      ['https://temporary.example/one.jpg'],
      'v1',
    ),
  );
  assert.notEqual(
    await buildImageCacheObjectPath(
      { sku: identity.sku, slot: identity.slot },
      ['https://images.example.com/one.jpg'],
      'v2',
    ),
    await buildImageCacheObjectPath(
      { sku: identity.sku, slot: identity.slot },
      ['https://images.example.com/two.jpg'],
      'v1',
    ),
  );
  assert.notEqual(
    await buildImageCacheObjectPath({ sku: identity.sku, slot: identity.slot }, [
      'https://images.example.com/one.jpg',
    ], 'v1'),
    path,
  );
});

test('bounds cache lookup latency and returns a generation fallback warning', async () => {
  const { readCachedImageWithTimeout } = await import(
    '../../supabase/functions/generate-listing/image-cache.mjs'
  );
  const result = await readCachedImageWithTimeout(
    signal => new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
    }),
    new AbortController().signal,
    5,
  );

  assert.equal(result.url, null);
  assert.match(result.warning, /timed out/i);
});

test('does not hide Supabase authorization failures during cache lookup', async () => {
  const { readCachedImageWithTimeout } = await import(
    '../../supabase/functions/generate-listing/image-cache.mjs'
  );
  const error = Object.assign(new Error('unauthorized'), { status: 403 });

  await assert.rejects(
    readCachedImageWithTimeout(() => Promise.reject(error), new AbortController().signal, 50),
    error,
  );
});

test('scopes reusable image cache identities to the product, image slot, and reference crop', () => {
  const first = buildImageCacheIdentity(' sku-1188 ', 'listing-1', 'a'.repeat(64));
  const same = buildImageCacheIdentity('SKU-1188', 'listing 1', 'a'.repeat(64));

  assert.deepEqual(first, {
    sku: 'SKU-1188',
    slot: 'listing-1',
    referenceFingerprint: 'a'.repeat(64),
  });
  assert.deepEqual(same, first);
  assert.notDeepEqual(
    buildImageCacheIdentity('SKU-1188', 'variant-quantity-2-units'),
    first,
  );
  assert.notDeepEqual(
    buildImageCacheIdentity('SKU-1189', 'listing-1', 'a'.repeat(64)),
    first,
  );
  assert.equal(buildImageCacheIdentity('', 'listing-1'), null);
});

test('runs variant images one at a time alongside standard listing images', async () => {
  const { runImageTaskQueues } = require('../image-utils.js');
  let activeTasks = 0;
  let activeVariants = 0;
  let maxActiveTasks = 0;
  let maxActiveVariants = 0;
  let overlapped = false;

  await runImageTaskQueues({
    listingTasks: ['listing-1', 'listing-2', 'listing-3'],
    variantTasks: ['variant-1', 'variant-2'],
    concurrency: 2,
    processTask: async task => {
      activeTasks += 1;
      maxActiveTasks = Math.max(maxActiveTasks, activeTasks);
      if (task.startsWith('variant')) {
        activeVariants += 1;
        maxActiveVariants = Math.max(maxActiveVariants, activeVariants);
      }
      if (task.startsWith('listing') && activeVariants > 0) overlapped = true;
      await new Promise(resolve => setTimeout(resolve, 5));
      if (task.startsWith('variant')) activeVariants -= 1;
      activeTasks -= 1;
    },
  });

  assert.equal(overlapped, true);
  assert.equal(maxActiveVariants, 1);
  assert.equal(maxActiveTasks, 2);
});

test('builds quantity-specific prompts that show the exact number of products', () => {
  const jobs = buildVariantImageJobs({
    variationType: 'quantity',
    variantProducts: [
      { sku: 'MJ-1188', kitQuantity: null },
      { sku: 'MJ-1188-2', kitQuantity: 2 },
    ],
    relatedProducts: [
      { sku: 'MJ-1188', image: 'https://images.example.com/one.jpg' },
      { sku: 'MJ-1188-2', image: 'https://images.example.com/two.jpg' },
    ],
    productImages: ['https://images.example.com/base.jpg'],
  });

  assert.deepEqual(jobs.map(job => job.optionLabel), ['1 unidade', '2 unidades']);
  assert.match(jobs[0].prompt, /exactly 1 complete/);
  assert.match(jobs[1].prompt, /exactly 2 separate complete products/);
  assert.deepEqual(jobs[1].images, ['https://images.example.com/two.jpg']);
});

test('builds color-specific prompts only for confident mapped SKU colors', () => {
  const jobs = buildVariantImageJobs({
    variationType: 'color',
    variantProducts: [
      { sku: 'BLUE', kitQuantity: null },
      { sku: 'RED', kitQuantity: null },
    ],
    variantColorOptions: [
      { sku: 'BLUE', color: 'Black', confidence: 0.95 },
      { sku: 'RED', color: 'Vermelho', confidence: 0.7 },
    ],
    relatedProducts: [{ sku: 'BLUE', image: 'https://images.example.com/black.jpg' }],
    productImages: ['https://images.example.com/base.jpg'],
  });

  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].attributeName, 'Cor');
  assert.equal(jobs[0].optionLabel, 'Preto');
  assert.match(jobs[0].prompt, /Change only the main product color/);
  assert.deepEqual(jobs[0].images, ['https://images.example.com/black.jpg']);
});

test('builds separate color and quantity images for combined variants', () => {
  const jobs = buildVariantImageJobs({
    variationType: 'color_quantity',
    variantProducts: [
      { sku: 'BLACK-1', kitQuantity: null },
      { sku: 'BLACK-2', kitQuantity: 2 },
      { sku: 'WHITE-1', kitQuantity: null },
    ],
    variantColorOptions: [
      { sku: 'BLACK-1', color: 'Black', confidence: 0.95 },
      { sku: 'BLACK-2', color: 'Black', confidence: 0.95 },
      { sku: 'WHITE-1', color: 'White', confidence: 0.95 },
    ],
    relatedProducts: [
      { sku: 'BLACK-1', image: 'https://images.example.com/black-one.jpg' },
      { sku: 'BLACK-2', image: 'https://images.example.com/black-two.jpg' },
      { sku: 'WHITE-1', image: 'https://images.example.com/white-one.jpg' },
    ],
  });

  assert.deepEqual(
    jobs.map(({ attributeName, optionLabel }) => [attributeName, optionLabel]),
    [
      ['Quantidade', '1 unidade'],
      ['Quantidade', '2 unidades'],
      ['Cor', 'Preto'],
      ['Cor', 'Branco'],
    ],
  );
});

test('aborts a timed-out image operation and returns a retryable error', async () => {
  let requestSignal;
  await assert.rejects(
    withTimeout(
      signal => {
        requestSignal = signal;
        return new Promise((resolve, reject) => {
          signal.addEventListener('abort', () => {
            const error = new Error('Aborted');
            error.name = 'AbortError';
            reject(error);
          }, { once: true });
        });
      },
      5,
      'Image request timed out.',
    ),
    /Image request timed out/,
  );
  assert.equal(requestSignal.aborted, true);
});

test('retries a failed image operation once and returns the successful result', async () => {
  let calls = 0;
  const attempts = [];
  const result = await withRetry(async attempt => {
    calls += 1;
    attempts.push(attempt);
    if (calls === 1) throw new Error('temporary failure');
    return 'image-url';
  });

  assert.equal(result, 'image-url');
  assert.deepEqual(attempts, [1, 2]);
});

test('reports the retry before starting it', async () => {
  const retries = [];
  await withRetry(
    async attempt => {
      if (attempt === 1) throw new Error('temporary failure');
      return true;
    },
    (error, nextAttempt) => retries.push([error.message, nextAttempt]),
  );

  assert.deepEqual(retries, [['temporary failure', 2]]);
});

test('does not retry aborted image requests', async () => {
  let calls = 0;
  const abortError = new Error('aborted');
  abortError.name = 'AbortError';

  await assert.rejects(withRetry(async () => {
    calls += 1;
    throw abortError;
  }), { name: 'AbortError' });
  assert.equal(calls, 1);
});

test('caps the full image retry cycle at the operation deadline', async () => {
  let attempts = 0;
  await assert.rejects(
    withTimeout(
      signal => withRetry(async () => {
        attempts += 1;
        if (attempts === 1) throw new Error('temporary failure');
        return new Promise((resolve, reject) => {
          const abort = () => {
            const error = new Error('Aborted');
            error.name = 'AbortError';
            reject(error);
          };
          if (signal.aborted) abort();
          else signal.addEventListener('abort', abort, { once: true });
        });
      }, null, 1),
      20,
      'Image generation exceeded the two-minute deadline.',
    ),
    /two-minute deadline/,
  );
  assert.equal(attempts, 2);
});

test('surfaces the error after the retry also fails', async () => {
  let calls = 0;
  await assert.rejects(withRetry(async () => {
    calls += 1;
    throw new Error('blocked');
  }), { message: 'blocked' });
  assert.equal(calls, 2);
});
