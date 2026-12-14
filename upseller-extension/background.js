importScripts('variant-utils.js', 'image-utils.js');

const SUPABASE_ORIGIN = 'https://chthfkbrkcwgcsijwjix.supabase.co';
const FUNCTION_PATH = '/functions/v1/generate-listing';
const IMAGE_GENERATION_CONCURRENCY = 2;
const IMAGE_REQUEST_TIMEOUT_MS = 120_000;
const VARIANT_UTILS = globalThis.ZemVariantUtils;
const IMAGE_UTILS = globalThis.ZemImageUtils;
const STORE_LIST_TIMEOUT_MS = 30_000;
const pendingStoreRequests = new Map();
const LISTING_QUEUE_LIMIT = 1;
const LISTING_QUEUE_TAB_TIMEOUT_MS = 5 * 60 * 1000;
const listingQueues = new Map();
const queuedListingTabs = new Map();

function post(port, message) {
  try {
    port.postMessage(message);
  } catch {
    // The page may have closed while a request was in flight.
  }
}

function closeTab(tabId) {
  if (tabId == null) return;
  chrome.tabs.remove(tabId, () => {
    void chrome.runtime.lastError;
  });
}

function finishStoreRequest(requestId, result) {
  const entry = pendingStoreRequests.get(requestId);
  if (!entry) return;
  pendingStoreRequests.delete(requestId);
  clearTimeout(entry.timeout);
  closeTab(entry.tabId);
  if (result.error) {
    entry.reject(new Error(result.error));
    return;
  }
  entry.resolve(Array.isArray(result.stores) ? result.stores : []);
}

function listUpSellerStores() {
  return new Promise((resolve, reject) => {
    const requestId = crypto.randomUUID();
    const timeout = setTimeout(() => {
      finishStoreRequest(requestId, {
        error: 'O UpSeller não respondeu ao pedido de lojas a tempo.',
      });
    }, STORE_LIST_TIMEOUT_MS);
    const entry = {
      resolve,
      reject,
      timeout,
      tabId: null,
    };
    pendingStoreRequests.set(requestId, entry);

    const url = new URL('https://app.upseller.com/pt/products/shopee/create');
    url.searchParams.set('zem-stores', '1');
    url.searchParams.set('zem-stores-request', requestId);
    chrome.tabs.create({ url: url.href, active: false }, tab => {
      const current = pendingStoreRequests.get(requestId);
      if (!current) {
        closeTab(tab?.id);
        return;
      }
      if (chrome.runtime.lastError || tab?.id == null) {
        pendingStoreRequests.delete(requestId);
        clearTimeout(timeout);
        reject(new Error(
          chrome.runtime.lastError?.message || 'Não foi possível abrir a página do UpSeller.',
        ));
        return;
      }
      current.tabId = tab.id;
    });
  });
}

function buildStoreUniqueTitle(title, storeName) {
  const base = typeof title === 'string' ? title.trim() : '';
  const store = typeof storeName === 'string' ? storeName.trim() : '';
  if (!base || !store) return base;
  const marker = `.=${store}.=`;
  if (base.includes(marker)) return base;
  return `${base} ${marker}`;
}

function buildListingPayload(listing, storeName = '') {
  return listing
    && typeof listing === 'object'
    && typeof listing.title === 'string'
    && typeof listing.description === 'string'
    && listing.title.trim()
    && listing.description.trim()
    ? JSON.stringify({
      prefillOnly: true,
      title: buildStoreUniqueTitle(listing.title, storeName),
      description: listing.description.trim(),
      sku: typeof listing.sku === 'string' ? listing.sku.trim() : '',
      price: Number.isFinite(Number(listing.price)) ? Number(listing.price) : null,
      listingPrice: Number.isFinite(Number(listing.listingPrice)) ? Number(listing.listingPrice) : null,
      promotionPrice: Number.isFinite(Number(listing.promotionPrice)) ? Number(listing.promotionPrice) : null,
      preferredCategoryPath: Array.isArray(listing.preferredCategoryPath)
        ? listing.preferredCategoryPath.filter(item => typeof item === 'string')
        : [],
      shippingDetails: listing.shippingDetails && typeof listing.shippingDetails === 'object'
        ? listing.shippingDetails
        : null,
      listingImageUrl: typeof listing.listingImageUrl === 'string' ? listing.listingImageUrl.trim() : '',
      listingImageUrls: Array.isArray(listing.listingImageUrls)
        ? listing.listingImageUrls.filter(item => typeof item === 'string' && item.trim()).slice(0, 9)
        : [],
      skuFamily: listing.skuFamily && typeof listing.skuFamily === 'object'
        ? listing.skuFamily
        : null,
      relatedProducts: Array.isArray(listing.relatedProducts)
        ? listing.relatedProducts
        : [],
      images: Array.isArray(listing.images)
        ? listing.images.filter(item => typeof item === 'string' && item.trim()).slice(0, 9)
        : [],
      imageReferenceFingerprint: typeof listing.imageReferenceFingerprint === 'string'
        ? listing.imageReferenceFingerprint
        : null,
      variantAnalysis: listing.variantAnalysis && typeof listing.variantAnalysis === 'object'
        ? listing.variantAnalysis
        : null,
      variantImages: Array.isArray(listing.variantImages)
        ? listing.variantImages.filter(item => item && typeof item.url === 'string' && item.url.trim())
        : [],
      supabaseUrl: typeof listing.supabaseUrl === 'string' ? listing.supabaseUrl : '',
      supabaseAnonKey: typeof listing.supabaseAnonKey === 'string' ? listing.supabaseAnonKey : '',
    })
    : '';
}

function finalizeQueuedListingTab(tabId) {
  const queueId = queuedListingTabs.get(tabId);
  if (!queueId) return;
  queuedListingTabs.delete(tabId);
  const queue = listingQueues.get(queueId);
  if (!queue) return;
  const index = queue.activeTabIds.indexOf(tabId);
  if (index >= 0) queue.activeTabIds.splice(index, 1);
  const timeout = queue.timeouts.get(tabId);
  if (timeout) {
    clearTimeout(timeout);
    queue.timeouts.delete(tabId);
  }
  pumpListingQueue(queueId);
}

function pumpListingQueue(queueId) {
  const queue = listingQueues.get(queueId);
  if (!queue) return;
  while ((queue.activeTabIds.length + queue.startingCount) < LISTING_QUEUE_LIMIT && queue.pending.length) {
    const next = queue.pending.shift();
    queue.startingCount += 1;
    const isFirst = queue.activeTabIds.length === 0 && queue.startingCount === 1;
    const url = new URL('https://app.upseller.com/pt/products/shopee/create');
    url.searchParams.set('zem-store', next.name);
    const listingPayload = queue.listing ? buildListingPayload(queue.listing, next.name) : '';
    if (listingPayload) {
      url.hash = new URLSearchParams({ 'zem-listing': listingPayload }).toString();
    }
    chrome.tabs.create({ url: url.href, active: isFirst }, tab => {
      queue.startingCount = Math.max(0, queue.startingCount - 1);
      if (chrome.runtime.lastError || tab?.id == null) {
        console.warn('[upseller-bridge] Could not open queued listing tab:', chrome.runtime.lastError?.message);
        pumpListingQueue(queueId);
        return;
      }
      queue.activeTabIds.push(tab.id);
      queuedListingTabs.set(tab.id, queueId);
      const timeout = setTimeout(() => finalizeQueuedListingTab(tab.id), LISTING_QUEUE_TAB_TIMEOUT_MS);
      queue.timeouts.set(tab.id, timeout);
    });
  }
  if (!queue.pending.length && !queue.activeTabIds.length && queue.startingCount === 0) {
    listingQueues.delete(queueId);
  }
}

function openListingTabsForStores(stores, listing) {
  const names = (Array.isArray(stores) ? stores : [])
    .map(store => (typeof store?.name === 'string' ? store.name.trim() : ''))
    .filter(Boolean);
  if (!names.length) return Promise.resolve(0);

  const hasListing = listing
    && typeof listing === 'object'
    && typeof listing.title === 'string'
    && typeof listing.description === 'string'
    && listing.title.trim()
    && listing.description.trim();
  // Sem payload de prefill, abre tudo (comportamento antigo).
  if (!hasListing) {
    return Promise.all(names.map((name, index) => new Promise((resolve, reject) => {
      const url = new URL('https://app.upseller.com/pt/products/shopee/create');
      url.searchParams.set('zem-store', name);
      chrome.tabs.create({ url: url.href, active: index === 0 }, tab => {
        if (chrome.runtime.lastError || tab?.id == null) {
          reject(new Error(chrome.runtime.lastError?.message || `Não foi possível abrir a aba para ${name}.`));
          return;
        }
        resolve(tab.id);
      });
    }))).then(tabs => tabs.length);
  }

  // Prefill multi-conta: abre em lotes de 1 para não estourar a classificação de categoria por IA.
  const queueId = crypto.randomUUID();
  listingQueues.set(queueId, {
    pending: names.map(name => ({ name })),
    listing,
    activeTabIds: [],
    startingCount: 0,
    timeouts: new Map(),
  });
  pumpListingQueue(queueId);
  return Promise.resolve(names.length);
}

function getSupabaseConfig(product) {
  let url;
  try {
    url = new URL(product.supabaseUrl);
  } catch {
    throw new Error('A configuração do Supabase recebida do catálogo é inválida.');
  }
  if (
    url.origin !== SUPABASE_ORIGIN
    || typeof product.supabaseAnonKey !== 'string'
    || !product.supabaseAnonKey.startsWith('sb_publishable_')
  ) {
    throw new Error('A configuração pública do Supabase não corresponde a este catálogo.');
  }
  return { url: url.origin, key: product.supabaseAnonKey };
}

async function invokeGenerator(config, body, signal) {
  const request = {
    method: 'POST',
    headers: {
      apikey: config.key,
      Authorization: `Bearer ${config.key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  };
  if (signal) request.signal = signal;
  const response = await fetch(`${config.url}${FUNCTION_PATH}`, request);
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(result?.error || `A função do Supabase respondeu com HTTP ${response.status}.`);
  }
  return result;
}

function waitForCategorySelection(port) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error('A seleção da categoria não foi concluída a tempo.'));
    }, 5 * 60 * 1000);
    const cleanup = () => {
      clearTimeout(timeout);
      port.onMessage.removeListener(onMessage);
      port.onDisconnect.removeListener(onDisconnect);
    };
    const onMessage = message => {
      if (message.type === 'category-complete') {
        cleanup();
        resolve(message.path);
      } else if (message.type === 'category-error') {
        cleanup();
        reject(new Error(message.message || 'Não foi possível concluir a seleção da categoria.'));
      }
    };
    const onDisconnect = () => {
      cleanup();
      reject(new Error('A conexão com o formulário foi encerrada antes da seleção da categoria.'));
    };

    port.onMessage.addListener(onMessage);
    port.onDisconnect.addListener(onDisconnect);
  });
}

function validateProduct(product) {
  if (
    !product
    || typeof product.title !== 'string'
    || typeof product.description !== 'string'
    || typeof product.sku !== 'string'
    || !product.sku.trim()
    || product.sku.trim().length > 100
    || !Number.isFinite(Number(product.price))
    || Number(product.price) <= 0
    || !Number.isFinite(Number(product.listingPrice))
    || Number(product.listingPrice) <= 0
    || !Number.isFinite(Number(product.promotionPrice))
    || Number(product.promotionPrice) <= 0
    || !Array.isArray(product.images)
    || product.images.length < 1
    || product.images.length > 2
    || (product.imageReferenceFingerprint !== undefined
      && product.imageReferenceFingerprint !== null
      && (typeof product.imageReferenceFingerprint !== 'string'
        || !/^[a-f0-9]{64}$/i.test(product.imageReferenceFingerprint)))
    || (product.preferredCategoryPath !== undefined
      && (!Array.isArray(product.preferredCategoryPath)
        || product.preferredCategoryPath.length > 6
        || product.preferredCategoryPath.some(category =>
          typeof category !== 'string' || !category.trim() || category.length > 200,
        )))
    || (product.temporaryImagePaths !== undefined
      && (!Array.isArray(product.temporaryImagePaths)
        || product.temporaryImagePaths.length > 2
        || product.temporaryImagePaths.length !== product.images.length
        || product.temporaryImagePaths.some(path =>
          typeof path !== 'string'
          || !/^ai-listing-references\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/i.test(path),
        )))
    || (product.relatedProducts !== undefined
      && (!Array.isArray(product.relatedProducts)
        || product.relatedProducts.length < 1
        || product.relatedProducts.length > 20
        || product.relatedProducts.some(candidate =>
          !candidate
          || typeof candidate.sku !== 'string'
          || !candidate.sku.trim()
          || candidate.sku.length > 200
          || typeof candidate.title !== 'string'
          || candidate.title.length > 500
          || typeof candidate.description !== 'string'
          || candidate.description.length > 5000
          || (candidate.parentSku !== undefined
            && candidate.parentSku !== null
            && (typeof candidate.parentSku !== 'string' || candidate.parentSku.length > 200))
          || (candidate.kitQuantity !== null
            && candidate.kitQuantity !== undefined
            && (!Number.isInteger(candidate.kitQuantity)
              || candidate.kitQuantity < 1
              || candidate.kitQuantity > 10000))
          || (candidate.listingPrice !== undefined
            && candidate.listingPrice !== null
            && (!Number.isFinite(candidate.listingPrice)
              || candidate.listingPrice <= 0
              || candidate.listingPrice > 999999.99
              || Math.round(candidate.listingPrice * 100) % 100 !== 99))
          || (candidate.promotionPrice !== undefined
            && candidate.promotionPrice !== null
            && (!Number.isFinite(candidate.promotionPrice)
              || candidate.promotionPrice <= 0
              || candidate.promotionPrice > 999999.99
              || Math.round(candidate.promotionPrice * 100) % 100 !== 99))
        )))
  ) {
    throw new Error('Os dados do produto estão incompletos. Verifique SKU, preço de venda, preço final e imagens.');
  }
  if (
    Array.isArray(product.relatedProducts)
    && !product.relatedProducts.some(candidate =>
      candidate.sku.toLocaleUpperCase('pt-BR') === product.sku.trim().toLocaleUpperCase('pt-BR'),
    )
  ) {
    throw new Error('A lista de opções não inclui o SKU selecionado.');
  }
  if (product.skuFamily !== undefined && product.skuFamily !== null) {
    const family = product.skuFamily;
    const relatedSkus = new Set((product.relatedProducts || []).map(candidate =>
      candidate.sku.toLocaleUpperCase('pt-BR'),
    ));
    if (
      !family
      || typeof family !== 'object'
      || !['color', 'variant'].includes(family.type)
      || typeof family.baseSku !== 'string'
      || !family.baseSku.trim()
      || !Array.isArray(family.skus)
      || family.skus.length < 2
      || family.skus.length > 20
      || family.skus.some(sku => typeof sku !== 'string' || !sku.trim() || !relatedSkus.has(sku.trim().toLocaleUpperCase('pt-BR')))
      || new Set(family.skus.map(sku => sku.trim().toLocaleUpperCase('pt-BR'))).size !== family.skus.length
      || !family.skus.some(sku => sku.trim().toLocaleUpperCase('pt-BR') === family.baseSku.trim().toLocaleUpperCase('pt-BR'))
      || !family.skus.some(sku => sku.trim().toLocaleUpperCase('pt-BR') === product.sku.trim().toLocaleUpperCase('pt-BR'))
    ) {
      throw new Error('A família de variações do catálogo está inválida ou não corresponde aos produtos relacionados.');
    }
  }
}

function isValidShippingDetails(details) {
  if (!details || typeof details !== 'object') return false;
  const { weightKg, widthCm, lengthCm, heightCm } = details;
  return typeof weightKg === 'number'
    && Number.isFinite(weightKg)
    && weightKg >= 0.01
    && weightKg <= 999999.99
    && [widthCm, lengthCm, heightCm].every(value =>
      typeof value === 'number'
      && Number.isFinite(value)
      && value >= 1
      && value <= 999999.99,
    );
}

async function runGeneration(port, product, onListing) {
  let config = null;
  const temporaryImagePaths = Array.isArray(product?.temporaryImagePaths)
    ? [...new Set(product.temporaryImagePaths.filter(path =>
      typeof path === 'string'
      && /^ai-listing-references\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/i.test(path),
    ))]
    : [];
  try {
    config = getSupabaseConfig(product);
    validateProduct(product);
    const imageUrls = product.images;
    const productData = {
      title: product.title,
      description: product.description,
      price: Number(product.price),
      sku: product.sku || '',
      imageReferenceFingerprint: product.imageReferenceFingerprint || null,
      images: imageUrls,
      skuFamily: product.skuFamily || null,
      relatedProducts: product.relatedProducts || [{
        sku: product.sku,
        title: product.title,
        description: product.description,
        kitQuantity: null,
      }],
    };

    post(port, { type: 'status', message: 'Analisando as informações e imagens do produto…' });
    const listing = await invokeGenerator(config, { action: 'analyze', product: productData });
    if (
      typeof listing.title !== 'string'
      || typeof listing.description !== 'string'
      || !isValidShippingDetails(listing.shippingDetails)
      || !Array.isArray(listing.imagePrompts)
      || listing.imagePrompts.length !== 9
      || !['simple', 'variants'].includes(listing.listingMode)
      || !['none', 'color', 'quantity', 'color_quantity', 'attributes'].includes(listing.variationType)
      || !Array.isArray(listing.variantProducts)
      || listing.variantProducts.some(candidate =>
        !candidate
        || typeof candidate.sku !== 'string'
        || !candidate.sku.trim()
        || (candidate.parentSku !== undefined
          && candidate.parentSku !== null
          && (typeof candidate.parentSku !== 'string' || candidate.parentSku.length > 200))
        || (candidate.kitQuantity !== null
          && (!Number.isInteger(candidate.kitQuantity)
            || candidate.kitQuantity < 1
            || candidate.kitQuantity > 10000))
        || (candidate.listingPrice !== undefined
          && candidate.listingPrice !== null
          && (!Number.isFinite(candidate.listingPrice)
            || candidate.listingPrice <= 0
            || candidate.listingPrice > 999999.99
            || Math.round(candidate.listingPrice * 100) % 100 !== 99))
        || (candidate.promotionPrice !== undefined
          && candidate.promotionPrice !== null
          && (!Number.isFinite(candidate.promotionPrice)
            || candidate.promotionPrice <= 0
            || candidate.promotionPrice > 999999.99
            || Math.round(candidate.promotionPrice * 100) % 100 !== 99))
      )
      || !Array.isArray(listing.variantLabels)
      || listing.variantLabels.some(label => typeof label !== 'string' || !label.trim())
      || (listing.variantAttributes !== undefined
        && (!Array.isArray(listing.variantAttributes)
          || listing.variantAttributes.some(record =>
            !record
            || typeof record.sku !== 'string'
            || !record.sku.trim()
            || !Array.isArray(record.attributes)
            || record.attributes.some(attribute =>
              !attribute
              || typeof attribute.name !== 'string'
              || !attribute.name.trim()
              || typeof attribute.value !== 'string'
              || !attribute.value.trim()))))
      || (listing.variantColorOptions !== undefined
        && (!Array.isArray(listing.variantColorOptions)
          || listing.variantColorOptions.some(option =>
            !option
            || typeof option.sku !== 'string'
            || !option.sku.trim()
            || typeof option.color !== 'string'
            || !option.color.trim()
            || typeof option.confidence !== 'number'
            || !Number.isFinite(option.confidence)
            || option.confidence < 0
            || option.confidence > 1)))
      || typeof listing.classificationConfidence !== 'number'
      || !Number.isFinite(listing.classificationConfidence)
      || listing.classificationConfidence < 0
      || listing.classificationConfidence > 1
      || (listing.listingMode === 'variants'
        && (listing.variationType === 'none'
          || listing.variantProducts.length < 1
          || !listing.variantProducts.some(candidate => candidate.sku === productData.sku)))
      || (listing.listingMode === 'simple'
        && (listing.variationType !== 'none'
          || listing.variantProducts.length !== 0
          || listing.variantLabels.length !== 0))
    ) {
      throw new Error('A função do Supabase não retornou título, imagens e estimativas de envio válidas. Publique a versão atualizada da função.');
    }

    const variantProducts = VARIANT_UTILS.mergeVariantPrices(
      listing.variantProducts,
      productData.relatedProducts,
    );
    const variantImageJobs = listing.listingMode === 'variants'
      ? IMAGE_UTILS.buildVariantImageJobs({
        variationType: listing.variationType,
        variantProducts,
        variantLabels: listing.variantLabels,
        variantColorOptions: listing.variantColorOptions || [],
        variantAttributes: listing.variantAttributes || [],
        relatedProducts: productData.relatedProducts,
        productImages: imageUrls,
      })
      : [];
    onListing({
      config,
      product: productData,
      listing: {
        title: listing.title,
        description: listing.description,
        listingMode: listing.listingMode,
        variationType: listing.variationType,
        variantProducts,
        variantLabels: listing.variantLabels,
        variantAttributes: listing.variantAttributes || [],
        variantColorOptions: listing.variantColorOptions || [],
        variantImageJobs: variantImageJobs.map(({ id, attributeName, optionLabel }) => ({
          id,
          attributeName,
          optionLabel,
        })),
        variantColorWarning: typeof listing.variantColorWarning === 'string'
          ? listing.variantColorWarning
          : '',
        classificationConfidence: listing.classificationConfidence,
        shippingDetails: listing.shippingDetails,
      },
    });
    const selectedRelatedProduct = productData.relatedProducts.find(candidate =>
      candidate.sku.toLocaleUpperCase('pt-BR') === productData.sku.trim().toLocaleUpperCase('pt-BR'),
    );
    const categorySelection = listing.listingMode === 'simple'
      ? waitForCategorySelection(port)
      : null;
    post(port, {
      type: 'listing',
      title: listing.title,
      description: listing.description,
      sku: productData.sku,
      baseSku: productData.skuFamily?.baseSku || selectedRelatedProduct?.parentSku || productData.sku,
      listingPrice: Number(product.listingPrice),
      listingMode: listing.listingMode,
      variationType: listing.variationType,
      variantProducts,
      variantLabels: listing.variantLabels,
      variantAttributes: listing.variantAttributes || [],
      variantColorOptions: listing.variantColorOptions || [],
      variantImageJobs: variantImageJobs.map(({ id, attributeName, optionLabel }) => ({
        id,
        attributeName,
        optionLabel,
      })),
      variantColorWarning: typeof listing.variantColorWarning === 'string'
        ? listing.variantColorWarning
        : '',
      classificationConfidence: listing.classificationConfidence,
      classificationNote: listing.classificationNote,
      shippingDetails: listing.shippingDetails,
      totalImages: listing.imagePrompts.length,
    });

    const listingImageTasks = listing.imagePrompts
      .map((prompt, index) => ({ type: 'listing', index, prompt }));
    const variantImageTasks = variantImageJobs
      .map(job => ({ type: 'variant', job }));
    let activeRequests = 0;
    let completedImages = 0;
    let imageGenerationCancelled = false;
    const imageFailures = [];
    const imageControllers = new Set();
    const processImageTask = async task => {
      if (imageGenerationCancelled) return;
        const startedAt = Date.now();
        const taskController = new AbortController();
        let taskTimedOut = false;
        imageControllers.add(taskController);
        const taskTimeout = setTimeout(() => {
          taskTimedOut = true;
          taskController.abort();
        }, IMAGE_REQUEST_TIMEOUT_MS);
        try {
          const result = await IMAGE_UTILS.withRetry(async attempt => {
            activeRequests += 1;
            if (task.type === 'listing') {
              post(port, { type: 'image-start', index: task.index, attempt });
            } else {
              post(port, {
                type: 'variant-image-start',
                jobId: task.job.id,
                attributeName: task.job.attributeName,
                optionLabel: task.job.optionLabel,
                attempt,
              });
            }
            post(port, {
              type: 'status',
              message: task.type === 'listing'
                ? (attempt === 1
                  ? `Gerando imagens: ${completedImages} de ${listing.imagePrompts.length} concluídas; ${activeRequests} em andamento…`
                  : `Reiniciando imagem ${task.index + 1} após falha (${attempt}/2)…`)
                : (attempt === 1
                  ? `Criando imagem da variação ${task.job.optionLabel}…`
                  : `Reiniciando imagem da variação ${task.job.optionLabel} (${attempt}/2)…`),
            });
            const controller = new AbortController();
            const abortForTask = () => controller.abort();
            if (taskController.signal.aborted) abortForTask();
            else taskController.signal.addEventListener('abort', abortForTask, { once: true });
            imageControllers.add(controller);
            try {
              const taskPrompt = task.type === 'listing' ? task.prompt : task.job.prompt;
              const prompt = attempt === 1
                ? taskPrompt
                : `${taskPrompt}\n\nRetry as a neutral e-commerce studio image. Follow the requested variant exactly and preserve every unrequested product detail.`;
              const cacheIdentity = IMAGE_UTILS.buildImageCacheIdentity(
                productData.skuFamily?.baseSku || productData.sku,
                task.type === 'listing'
                  ? `listing-${task.index + 1}`
                  : `variant-${task.job.id}`,
                task.type === 'listing' ? productData.imageReferenceFingerprint : null,
              );
              const imageResult = await IMAGE_UTILS.withTimeout(
                signal => invokeGenerator(config, {
                  action: 'image',
                  prompt,
                  images: task.type === 'listing' ? imageUrls : task.job.images,
                  cacheIdentity,
                }, signal),
                IMAGE_REQUEST_TIMEOUT_MS,
                'A geração da imagem excedeu o limite de 2 minutos.',
                controller.signal,
              );
              if (typeof imageResult.imageUrl !== 'string' || !imageResult.imageUrl.trim()) {
                throw new Error(task.type === 'listing'
                  ? `O Supabase não retornou o endereço da imagem ${task.index + 1}.`
                  : `O Supabase não retornou a imagem da variação ${task.job.optionLabel}.`);
              }
              return imageResult;
            } finally {
              imageControllers.delete(controller);
              taskController.signal.removeEventListener('abort', abortForTask);
              activeRequests -= 1;
            }
          }, (error, nextAttempt) => {
            if (imageGenerationCancelled) return;
            post(port, {
              type: 'status',
              message: task.type === 'listing'
                ? `A imagem ${task.index + 1} falhou; reiniciando com uma composição segura (${nextAttempt}/2)… ${error.message || ''}`
                : `A imagem da variação ${task.job.optionLabel} falhou; reiniciando (${nextAttempt}/2)… ${error.message || ''}`,
            });
          });
          const durationMs = Date.now() - startedAt;
          if (task.type === 'listing') {
            completedImages += 1;
            post(port, {
              type: 'image',
              index: task.index,
              url: result.imageUrl,
              durationMs,
              cacheHit: result.cacheHit === true,
              cacheWarning: typeof result.cacheWarning === 'string' ? result.cacheWarning : '',
            });
            post(port, {
              type: 'status',
              message: `Gerando imagens: ${completedImages} de ${listing.imagePrompts.length} concluídas; ${activeRequests} em andamento…`,
            });
          } else {
            post(port, {
              type: 'variant-image',
              jobId: task.job.id,
              attributeName: task.job.attributeName,
              optionLabel: task.job.optionLabel,
              url: result.imageUrl,
              durationMs,
              cacheHit: result.cacheHit === true,
              cacheWarning: typeof result.cacheWarning === 'string' ? result.cacheWarning : '',
            });
          }
        } catch (error) {
          if (imageGenerationCancelled) return;
          const durationMs = Date.now() - startedAt;
          const errorMessage = taskTimedOut
            ? 'A geração da imagem excedeu o limite total de 2 minutos.'
            : error.message || 'Falha ao gerar a imagem.';
          if (task.type === 'listing') {
            post(port, {
              type: 'image-error',
              index: task.index,
              durationMs,
              message: errorMessage || `A geração da imagem ${task.index + 1} falhou.`,
            });
            imageFailures.push({ index: task.index, message: errorMessage });
          } else {
            post(port, {
              type: 'variant-image-error',
              jobId: task.job.id,
              attributeName: task.job.attributeName,
              optionLabel: task.job.optionLabel,
              durationMs,
              message: errorMessage,
            });
          }
        } finally {
          clearTimeout(taskTimeout);
          imageControllers.delete(taskController);
        }
    };

    const imageGenerationTask = IMAGE_UTILS.runImageTaskQueues({
      listingTasks: listingImageTasks,
      variantTasks: variantImageTasks,
      concurrency: IMAGE_GENERATION_CONCURRENCY,
      processTask: processImageTask,
      shouldStop: () => imageGenerationCancelled,
    }).then(() => {
      if (imageFailures.length) {
        const failedIndexes = imageFailures.map(failure => failure.index + 1).join(', ');
        const failureReason = imageFailures[0]?.message;
        throw new Error(
          `${imageFailures.length} imagem(ns) falharam após uma tentativa de reinicialização: ${failedIndexes}.${failureReason ? ` Motivo: ${failureReason}` : ''}`,
        );
      }
    });
    imageGenerationTask.catch(() => {});

    try {
      await categorySelection;
    } catch (error) {
      imageGenerationCancelled = true;
      imageControllers.forEach(controller => controller.abort());
      await imageGenerationTask.catch(() => {});
      throw error;
    }

    post(port, {
      type: 'status',
      message: listing.listingMode === 'variants'
        ? 'Continuando o preenchimento e gerando imagens enquanto as variantes são preparadas…'
        : 'Categoria confirmada. Continuando o preenchimento enquanto as imagens são geradas…',
    });
    post(port, {
      type: 'shipping-details',
      shippingDetails: listing.shippingDetails,
    });
    if (listing.listingMode === 'simple') {
      post(port, {
        type: 'listing-price',
        basePrice: productData.price,
        listingPrice: Number(product.listingPrice),
        promotionPrice: Number(product.promotionPrice),
      });
    }
    await imageGenerationTask;
    post(port, { type: 'complete' });
  } catch (error) {
    post(port, { type: 'error', message: error.message || 'Não foi possível gerar o anúncio.' });
  } finally {
    if (config && temporaryImagePaths.length) {
      try {
        await invokeGenerator(config, {
          action: 'cleanup-reference-images',
          paths: temporaryImagePaths,
        });
      } catch (error) {
        console.warn('[upseller-bridge] Could not remove temporary reference crops.', error);
      }
    }
  }
}

async function handleCategoryOptions(port, context, message) {
  try {
    if (
      typeof message.requestId !== 'string'
      || !Array.isArray(message.candidates)
      || !Array.isArray(message.path)
      || !Array.isArray(message.candidatesHaveChildren)
      || message.candidatesHaveChildren.length !== message.candidates.length
      || message.candidatesHaveChildren.some(hasChildren => typeof hasChildren !== 'boolean')
    ) {
      throw new Error('A solicitação de classificação de categoria é inválida.');
    }
    if (!context) throw new Error('A análise do produto ainda não está pronta.');

    const decision = await invokeGenerator(context.config, {
      action: 'classify-category',
      product: context.product,
      listing: context.listing,
      path: message.path,
      candidates: message.candidates,
      candidatesHaveChildren: message.candidatesHaveChildren,
    });
    if (
      decision.optionIndex !== null
      && (!Number.isInteger(decision.optionIndex)
        || decision.optionIndex < 0
        || decision.optionIndex >= message.candidates.length)
    ) {
      throw new Error('A IA retornou uma categoria que não está disponível no UpSeller.');
    }
    post(port, {
      type: 'category-choice',
      requestId: message.requestId,
      optionIndex: decision.optionIndex,
    });
  } catch (error) {
    post(port, {
      type: 'category-choice',
      requestId: message.requestId,
      error: error.message || 'Não foi possível classificar a categoria.',
    });
  }
}

chrome.runtime.onConnect.addListener(port => {
  if (port.name !== 'zem-listing') return;
  let started = false;
  let categoryContext = null;
  port.onMessage.addListener(message => {
    if (message?.type === 'category-options') {
      handleCategoryOptions(port, categoryContext, message);
      return;
    }
    if (message?.type === 'category-prefill-init' && !started) {
      try {
        const product = message.product || {};
        const config = getSupabaseConfig(product);
        categoryContext = {
          config,
          product: {
            title: typeof product.title === 'string' ? product.title : '',
            description: typeof product.description === 'string' ? product.description : '',
            price: Number.isFinite(Number(product.price)) ? Number(product.price) : 0,
            sku: typeof product.sku === 'string' ? product.sku : '',
          },
          listing: {
            title: typeof product.title === 'string' ? product.title : '',
            description: typeof product.description === 'string' ? product.description : '',
          },
        };
      } catch (error) {
        post(port, { type: 'error', message: error.message || 'Não foi possível iniciar a classificação da categoria.' });
      }
      return;
    }
    if (started || message?.type !== 'generate') return;
    started = true;
    runGeneration(port, message.product, context => {
      categoryContext = context;
    });
  });
});

chrome.tabs.onRemoved.addListener(tabId => {
  finalizeQueuedListingTab(tabId);
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === 'zem-list-stores') {
    listUpSellerStores()
      .then(stores => sendResponse({ stores }))
      .catch(error => sendResponse({
        error: error.message || 'Não foi possível listar as lojas do UpSeller.',
      }));
    return true;
  }

  if (message?.type === 'zem-open-listing-tabs') {
    openListingTabsForStores(message.stores, message.listing)
      .then(opened => sendResponse({ opened }))
      .catch(error => sendResponse({
        error: error.message || 'Não foi possível abrir as abas do UpSeller.',
      }));
    return true;
  }

  if (message?.type === 'zem-generate-image') {
    (async () => {
      try {
        const config = getSupabaseConfig(message.product || {});
        const prompt = typeof message.prompt === 'string' ? message.prompt : '';
        const images = Array.isArray(message.images)
          ? message.images.filter(item => typeof item === 'string' && item.trim()).slice(0, 2)
          : [];
        const result = await IMAGE_UTILS.withRetry(async () => IMAGE_UTILS.withTimeout(
          signal => invokeGenerator(config, {
            action: 'image',
            prompt,
            images,
            cacheIdentity: message.cacheIdentity || null,
          }, signal),
          IMAGE_REQUEST_TIMEOUT_MS,
          'A geração da imagem excedeu o limite de 2 minutos.',
        ));
        sendResponse({ imageUrl: result?.imageUrl || '', cacheHit: result?.cacheHit === true });
      } catch (error) {
        sendResponse({ error: error.message || 'Não foi possível gerar a imagem.' });
      }
    })();
    return true;
  }

  if (message?.type === 'zem-stores-result') {
    finishStoreRequest(
      typeof message.requestId === 'string' ? message.requestId : '',
      { stores: message.stores, error: message.error },
    );
    return false;
  }

  if (message?.type === 'zem-listing-prefill-complete') {
    const tabId = sender?.tab?.id;
    if (tabId != null) finalizeQueuedListingTab(tabId);
    return false;
  }
  return false;
});
