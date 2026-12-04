(() => {
  const normalizeLabel = value => String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');

  function buildImageCacheIdentity(productSku, imageSlot, referenceFingerprint = null) {
    if (typeof productSku !== 'string' || !productSku.trim()) return null;
    const slot = normalizeLabel(imageSlot).replace(/\s+/g, '-');
    if (!slot) return null;

    const identity = {
      sku: productSku.normalize('NFKC').trim().toLocaleUpperCase('pt-BR'),
      slot,
    };
    if (typeof referenceFingerprint === 'string' && referenceFingerprint) {
      identity.referenceFingerprint = referenceFingerprint;
    }
    return identity;
  }

  const standardColorLabels = new Map([
    ['branco', 'Branco'],
    ['white', 'Branco'],
    ['preto', 'Preto'],
    ['black', 'Preto'],
    ['vermelho', 'Vermelho'],
    ['vermelha', 'Vermelho'],
    ['red', 'Vermelho'],
    ['verde', 'Verde'],
    ['green', 'Verde'],
    ['cinza', 'Cinza'],
    ['cinzento', 'Cinza'],
    ['gray', 'Cinza'],
    ['grey', 'Cinza'],
    ['marrom', 'Marrom'],
    ['castanho', 'Marrom'],
    ['brown', 'Marrom'],
    ['rosa', 'Rosa'],
    ['pink', 'Rosa'],
    ['laranja', 'Laranja'],
    ['orange', 'Laranja'],
    ['vinho tinto', 'Vinho Tinto'],
    ['bordo', 'Vinho Tinto'],
    ['burgundy', 'Vinho Tinto'],
    ['branco leitoso', 'Branco Leitoso'],
    ['azul escuro', 'Azul Escuro'],
    ['dark blue', 'Azul Escuro'],
    ['roxo', 'Roxo'],
    ['purple', 'Roxo'],
    ['azul', 'Azul'],
    ['blue', 'Azul'],
  ]);

  function parseQuantity(value) {
    const match = String(value || '').match(/(?:^|\D)(\d{1,5})(?:\D|$)/);
    if (!match) return null;
    const quantity = Number(match[1]);
    return Number.isInteger(quantity) && quantity > 0 && quantity <= 10000
      ? quantity
      : null;
  }

  function buildVariantImageJobs({
    variationType,
    variantProducts = [],
    variantLabels = [],
    variantColorOptions = [],
    variantAttributes = [],
    relatedProducts = [],
    productImages = [],
  }) {
    if (!['color', 'quantity', 'color_quantity', 'attributes'].includes(variationType)) {
      return [];
    }

    const sourcesBySku = new Map((relatedProducts || [])
      .filter(product => typeof product?.sku === 'string' && product.sku.trim())
      .map(product => [normalizeLabel(product.sku), product]));
    const fallbackImages = (productImages || [])
      .filter(image => typeof image === 'string' && image.trim());
    const getImages = sku => {
      const sourceImage = sourcesBySku.get(normalizeLabel(sku))?.image;
      if (typeof sourceImage === 'string' && sourceImage.trim()) return [sourceImage.trim()];
      return [...new Set(fallbackImages)].slice(0, 2);
    };
    const jobs = [];
    const addJob = (attributeName, optionLabel, prompt, sourceSku) => {
      const images = getImages(sourceSku);
      if (!images.length) return;
      const attributeKey = normalizeLabel(attributeName).replace(/\s+/g, '-');
      const optionKey = normalizeLabel(optionLabel).replace(/\s+/g, '-');
      jobs.push({
        id: `${attributeKey}-${optionKey}`,
        attributeName,
        optionLabel,
        prompt,
        images,
      });
    };

    if (['quantity', 'color_quantity'].includes(variationType)) {
      const quantities = new Map();
      for (const product of variantProducts || []) {
        if (typeof product?.sku !== 'string' || !product.sku.trim()) continue;
        const quantity = Number.isInteger(product.kitQuantity) ? product.kitQuantity : 1;
        if (!quantities.has(quantity)) quantities.set(quantity, product.sku);
      }
      for (const label of variantLabels || []) {
        const quantity = parseQuantity(label);
        if (quantity !== null && !quantities.has(quantity)) {
          const source = (variantProducts || []).find(product =>
            Number.isInteger(product?.kitQuantity)
              ? product.kitQuantity === quantity
              : quantity === 1,
          );
          if (source?.sku) quantities.set(quantity, source.sku);
        }
      }

      for (const [quantity, sourceSku] of [...quantities].sort(([left], [right]) => left - right)) {
        const optionLabel = `${quantity} ${quantity === 1 ? 'unidade' : 'unidades'}`;
        addJob(
          'Quantidade',
          optionLabel,
          [
            `Create a square e-commerce product image showing exactly ${quantity} complete, identical units of the product in the reference image.`,
            quantity === 1
              ? 'Show one complete product only.'
              : `Show exactly ${quantity} separate complete products side by side, all fully visible, so the number of products is immediately clear.`,
            'Keep the product itself faithful to the reference: same shape, materials, color, components, and proportions. The number of complete products is the only change.',
            'Use a clean neutral background. Do not add text, numerals, labels, icons, packaging, logos, or extra products.',
          ].join(' '),
          sourceSku,
        );
      }
    }

    if (['color', 'color_quantity'].includes(variationType)) {
      const colors = new Map();
      const variantSkus = new Set((variantProducts || [])
        .filter(product => typeof product?.sku === 'string')
        .map(product => normalizeLabel(product.sku)));
      for (const option of variantColorOptions || []) {
        if (
          typeof option?.sku !== 'string'
          || !variantSkus.has(normalizeLabel(option.sku))
          || typeof option.color !== 'string'
          || !option.color.trim()
          || typeof option.confidence !== 'number'
          || option.confidence < 0.75
        ) continue;
        const rawColor = option.color.trim().replace(/[\r\n]+/g, ' ').slice(0, 50);
        const color = standardColorLabels.get(normalizeLabel(rawColor)) || rawColor;
        const colorKey = normalizeLabel(color);
        if (colorKey && !colors.has(colorKey)) {
          colors.set(colorKey, { color, sku: option.sku });
        }
      }

      for (const { color, sku } of colors.values()) {
        addJob(
          'Cor',
          color,
          [
            `Create a square e-commerce product image of the exact product in the reference image, in the variant color ${JSON.stringify(color)}.`,
            'Change only the main product color to the requested color. Preserve its exact shape, proportions, materials, texture, components, and every other color.',
            'Show one complete product on a clean neutral background. Do not add text, labels, color swatches, packaging, logos, or extra products.',
          ].join(' '),
          sku,
        );
      }
    }

    if (variationType === 'attributes') {
      const attributeGroups = new Map();
      for (const record of variantAttributes || []) {
        if (typeof record?.sku !== 'string') continue;
        for (const attribute of record.attributes || []) {
          if (
            typeof attribute?.name !== 'string'
            || !attribute.name.trim()
            || typeof attribute.value !== 'string'
            || !attribute.value.trim()
          ) continue;
          const key = normalizeLabel(attribute.name);
          if (!attributeGroups.has(key)) attributeGroups.set(key, new Map());
          const options = attributeGroups.get(key);
          const valueKey = normalizeLabel(attribute.value);
          if (valueKey && !options.has(valueKey)) {
            options.set(valueKey, {
              name: attribute.name.trim(),
              value: attribute.value.trim().slice(0, 50),
              sku: record.sku,
            });
          }
        }
      }
      for (const options of attributeGroups.values()) {
        if (options.size < 2) continue;
        for (const { name, value, sku } of options.values()) {
          addJob(
            name,
            value,
            [
              `Create a square e-commerce product image for the exact product option ${JSON.stringify(name)}=${JSON.stringify(value)} shown in the reference image.`,
              'Use the reference image for product identity and details. Depict only the requested option; do not invent product features or add text, labels, packaging, logos, or extra products.',
            ].join(' '),
            sku,
          );
        }
      }
    }

    return jobs;
  }

  async function withRetry(operation, onRetry, maxRetries = 1) {
    let attempt = 0;
    while (true) {
      try {
        return await operation(attempt + 1);
      } catch (error) {
        attempt += 1;
        if (attempt > maxRetries || error?.name === 'AbortError') throw error;
        if (typeof onRetry === 'function') await onRetry(error, attempt + 1);
      }
    }
  }

  async function withTimeout(operation, timeoutMs, timeoutMessage, signal = null) {
    const controller = new AbortController();
    let timedOut = false;
    const abortForCaller = () => controller.abort();
    if (signal) {
      if (signal.aborted) abortForCaller();
      else signal.addEventListener('abort', abortForCaller, { once: true });
    }

    const timeout = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    try {
      return await operation(controller.signal);
    } catch (error) {
      if (timedOut) throw new Error(timeoutMessage);
      throw error;
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', abortForCaller);
    }
  }

  async function runImageTaskQueues({
    listingTasks = [],
    variantTasks = [],
    concurrency = 2,
    processTask,
    shouldStop = () => false,
  }) {
    if (typeof processTask !== 'function') {
      throw new TypeError('Image task processor must be a function.');
    }

    const processSequentially = async tasks => {
      for (const task of tasks) {
        if (shouldStop()) return;
        await processTask(task);
      }
    };

    if (listingTasks.length && variantTasks.length) {
      await Promise.all([
        processSequentially(listingTasks),
        processSequentially(variantTasks),
      ]);
      return;
    }

    if (variantTasks.length) {
      await processSequentially(variantTasks);
      return;
    }

    let nextTaskIndex = 0;
    await Promise.all(Array.from(
      { length: Math.min(concurrency, listingTasks.length) },
      async () => {
        while (!shouldStop()) {
          const task = listingTasks[nextTaskIndex];
          nextTaskIndex += 1;
          if (!task) return;
          await processTask(task);
        }
      },
    ));
  }

  const api = {
    buildImageCacheIdentity,
    buildVariantImageJobs,
    runImageTaskQueues,
    withRetry,
    withTimeout,
  };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    globalThis.ZemImageUtils = api;
  }
})();
