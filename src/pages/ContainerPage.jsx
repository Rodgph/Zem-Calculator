import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BsArrowRepeat } from 'react-icons/bs';
import { createPortal } from 'react-dom';
import { Link, useNavigate, useParams } from 'react-router-dom';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import ImageCropSelector from '../components/ImageCropSelector.jsx';
import ImageViewer from '../components/ImageViewer.jsx';
import KitFormDialog from '../components/KitFormDialog.jsx';
import MarketplaceFeesDialog from '../components/MarketplaceFeesDialog.jsx';
import Modal from '../components/Modal.jsx';
import ProductFormDialog from '../components/ProductFormDialog.jsx';
import { supabase, SUPABASE_KEY, SUPABASE_URL } from '../lib/supabase.js';
import {
  createCategoryPredictionRecord,
  getCachedCategoryPrediction,
  getCategoryPredictionKey,
  loadLocalCategoryMap,
  readStoredCategoryPrediction,
  requestCategoryPath,
  saveCategoryPrediction,
} from '../lib/categoryPredictions.js';
import {
  DEFAULT_FEES,
  DEFAULT_MARGIN,
  MARKETS,
  PRICE_COLUMN_MARKETS,
  calculateProduct,
  formatCurrency,
  getUpsellerListingPrice,
  getUpsellerPromotionPrice,
  parseAmount,
} from '../lib/pricing.js';
import {
  fingerprintReferenceImages,
  publicImageUrl,
  removeImages,
  uploadImage,
  uploadReferenceCrop,
} from '../lib/images.js';
import { buildImageCacheIdentity, buildVariantImageJobs } from '../lib/variantImageJobs.js';
import {
  compareProductsByCode,
  getSkuVariationMap,
  matchesSkuPrefix,
} from '../lib/sku.js';
import { getManualVariantGroups } from '../lib/product-variants.mjs';

const PAGE_SIZE = 500;
const MARKET_BY_KEY = Object.fromEntries(MARKETS.map(market => [market.key, market]));
const VISIBLE_MARKETS_STORAGE_KEY = 'visible-marketplace-price-columns';
const DEFAULT_VISIBLE_MARKETS = ['ml'];
let categoryRowsObserver;
const categoryRowCallbacks = new Map();

function observeCategoryRow(element, callback) {
  if (typeof IntersectionObserver === 'undefined') {
    callback();
    return () => {};
  }

  if (!categoryRowsObserver) {
    categoryRowsObserver = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        const onVisible = categoryRowCallbacks.get(entry.target);
        if (!onVisible) return;
        categoryRowCallbacks.delete(entry.target);
        categoryRowsObserver.unobserve(entry.target);
        onVisible();
      });
      if (!categoryRowCallbacks.size) {
        categoryRowsObserver.disconnect();
        categoryRowsObserver = null;
      }
    }, { rootMargin: '200px 0px' });
  }
  categoryRowCallbacks.set(element, callback);
  categoryRowsObserver.observe(element);

  return () => {
    categoryRowCallbacks.delete(element);
    categoryRowsObserver?.unobserve(element);
    if (!categoryRowCallbacks.size) {
      categoryRowsObserver?.disconnect();
      categoryRowsObserver = null;
    }
  };
}

function readVisibleMarkets() {
  try {
    const saved = window.localStorage.getItem(VISIBLE_MARKETS_STORAGE_KEY);
    if (!saved) return DEFAULT_VISIBLE_MARKETS;
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed)) return DEFAULT_VISIBLE_MARKETS;
    return [...new Set(parsed.filter(key => PRICE_COLUMN_MARKETS.some(market => market.key === key)))];
  } catch {
    return DEFAULT_VISIBLE_MARKETS;
  }
}

function formatAmountInput(value) {
  if (value == null || value === '') return '';
  const amount = Number(value);
  return Number.isFinite(amount)
    ? amount.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : '';
}

function formatPercentInput(value) {
  return Number.isFinite(value)
    ? value.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
    : '';
}

async function getFunctionErrorMessage(error) {
  const response = error?.context;
  if (response && typeof response.clone === 'function') {
    const body = await response.clone().json().catch(() => null);
    if (typeof body?.error === 'string' && body.error.trim()) return body.error.trim();
  }
  return error?.message || String(error);
}

function ProductRow({
  product,
  margin,
  fees,
  visibleMarkets,
  costRange,
  groupedProductCount = 1,
  groupedProductNames = [],
  isKit = false,
  hasVariants = false,
  indentLevel = 0,
  skuVariation,
  isManualVariant = false,
  manualVariantParentSku,
  canDragProduct = false,
  isDraggingProduct = false,
  isDropTarget = false,
  onStartProductDrag,
  onEndProductDrag,
  onDragOverProduct,
  onDropProduct,
  onUnlinkManualVariant,
  listingType = 'simple',
  displayImagePath,
  displaySecondaryImagePath,
  showListingStatus = false,
  onSavePrice,
  onSaveField,
  onSaveMargin,
  onNotice,
  onDelete,
  onViewImages,
  onAddKit,
  onCreateAd,
  onPredictCategory,
  relatedProducts = [],
  allowAddKit = false,
}) {
  const [priceDraft, setPriceDraft] = useState(formatAmountInput(product.shopee));
  const [priceDirty, setPriceDirty] = useState(false);
  const [skuDraft, setSkuDraft] = useState(product.sku ?? '');
  const [nameDraft, setNameDraft] = useState(product.nome ?? '');
  const [descricaoDraft, setDescricaoDraft] = useState(product.descricao ?? '');
  const [costDraft, setCostDraft] = useState(formatAmountInput(product.custo));
  const [costDirty, setCostDirty] = useState(false);
  const [savingListingStatus, setSavingListingStatus] = useState(false);
  const [adImageSelectorOpen, setAdImageSelectorOpen] = useState(false);
  const [adImageSelectorPurpose, setAdImageSelectorPurpose] = useState('ai');
  const [adImageSelectorAnchor, setAdImageSelectorAnchor] = useState(null);
  const [adImageSelectorPosition, setAdImageSelectorPosition] = useState(null);
  const [preparingAdImages, setPreparingAdImages] = useState(false);
  const [selectedAdImages, setSelectedAdImages] = useState({ primary: true, secondary: false });
  const [adImageCrops, setAdImageCrops] = useState({});
  const [multiAccountListingOpen, setMultiAccountListingOpen] = useState(false);
  const [multiAccountListing, setMultiAccountListing] = useState({ title: '', description: '' });
  const [multiAccountReferenceImages, setMultiAccountReferenceImages] = useState([]);
  const [storeOptions, setStoreOptions] = useState([]);
  const [selectedStores, setSelectedStores] = useState([]);
  const [storesLoading, setStoresLoading] = useState(false);
  const [storesError, setStoresError] = useState('');
  const [multiAccountGenerating, setMultiAccountGenerating] = useState(false);
  const [multiAccountGenerationError, setMultiAccountGenerationError] = useState('');
  const [multiAccountListingMeta, setMultiAccountListingMeta] = useState(null);
  const [multiAccountImages, setMultiAccountImages] = useState([]); // {index,prompt,url,cacheHit,loading,error}
  const [multiAccountImagesLoading, setMultiAccountImagesLoading] = useState(false);
  const [multiAccountShipping, setMultiAccountShipping] = useState(null);
  const [multiAccountCategoryPath, setMultiAccountCategoryPath] = useState([]);
  const [multiAccountAnalysis, setMultiAccountAnalysis] = useState(null);
  const [multiAccountVariantImages, setMultiAccountVariantImages] = useState([]); // {id, attributeName, optionLabel, url, cacheHit, error}
  const [multiAccountVariantImagesLoading, setMultiAccountVariantImagesLoading] = useState(false);
  const multiAccountGenerationIdRef = useRef(0);
  const multiAccountImageIdRef = useRef(0);
  const multiAccountReferencePathsRef = useRef([]);
  const multiAccountReferenceUrlsRef = useRef([]);
  const storeRequestNonceRef = useRef('');
  const storeRequestTimerRef = useRef(null);
  const storeRequestStartedRef = useRef(false);
  const adImageSelectorRef = useRef(null);
  const categoryRowRef = useRef(null);
  const closeAdImageSelector = useCallback(() => {
    setAdImageSelectorOpen(false);
    setAdImageSelectorAnchor(null);
    setAdImageSelectorPosition(null);
  }, []);
  const requestStores = useCallback(() => {
    const nonce = window.crypto.randomUUID();
    storeRequestNonceRef.current = nonce;
    window.clearTimeout(storeRequestTimerRef.current);
    setStoresLoading(true);
    setStoresError('');
    setStoreOptions([]);
    setSelectedStores([]);
    window.postMessage({ type: 'zem-extension-stores-request', nonce }, window.location.origin);
    storeRequestTimerRef.current = window.setTimeout(() => {
      if (storeRequestNonceRef.current !== nonce) return;
      storeRequestNonceRef.current = '';
      setStoresLoading(false);
      setStoresError('A extensão não respondeu. Verifique se ela está instalada e atualizada.');
    }, 30000);
  }, []);
  const enabledStoreIds = storeOptions
    .filter(store => !store.disabled)
    .map(store => store.id);
  const allStoresSelected = enabledStoreIds.length > 0
    && enabledStoreIds.every(id => selectedStores.includes(id));
  const toggleAllStores = () => {
    setSelectedStores(current => {
      const everySelected = enabledStoreIds.length > 0
        && enabledStoreIds.every(id => current.includes(id));
      if (everySelected) return current.filter(id => !enabledStoreIds.includes(id));
      return [...new Set([...current, ...enabledStoreIds])];
    });
  };
  function releaseMultiAccountReferences() {
    const paths = multiAccountReferencePathsRef.current;
    multiAccountReferencePathsRef.current = [];
    multiAccountReferenceUrlsRef.current = [];
    if (paths.length) removeImages(paths).catch(() => {});
  }
  useEffect(() => () => {
    multiAccountGenerationIdRef.current += 1;
    multiAccountImageIdRef.current += 1;
    const paths = multiAccountReferencePathsRef.current;
    multiAccountReferencePathsRef.current = [];
    multiAccountReferenceUrlsRef.current = [];
    if (paths.length) removeImages(paths).catch(() => {});
  }, []);
  const closeMultiAccountListing = () => {
    multiAccountGenerationIdRef.current += 1;
    multiAccountImageIdRef.current += 1;
    setMultiAccountGenerating(false);
    setMultiAccountImagesLoading(false);
    setMultiAccountListingOpen(false);
    setMultiAccountImages([]);
    setMultiAccountListingMeta(null);
    setMultiAccountShipping(null);
    setMultiAccountCategoryPath([]);
    setMultiAccountAnalysis(null);
    setMultiAccountVariantImages([]);
    setMultiAccountVariantImagesLoading(false);
    releaseMultiAccountReferences();
  };

  async function openMultiAccountStores() {
    const stores = storeOptions.filter(store => selectedStores.includes(store.id) && !store.disabled);
    if (!stores.length) {
      onNotice('Selecione pelo menos uma loja.', 'error');
      return;
    }
    const draftTitle = (multiAccountListing?.title || '').trim();
    const draftDescription = (multiAccountListing?.description || '').trim();
    if (!draftTitle || !draftDescription) {
      onNotice('Gere o título e a descrição antes de abrir as abas.', 'error');
      return;
    }

    const basePrice = parseAmount(priceDraft) ?? calculations.shopee.price;
    const listingPrice = getUpsellerListingPrice(basePrice);
    const promotionPrice = getUpsellerPromotionPrice(basePrice);
    const validPrice = Number.isFinite(listingPrice)
      && listingPrice > 0
      && Number.isFinite(promotionPrice)
      && promotionPrice > 0;
    const preferredCategoryPath = Array.isArray(multiAccountCategoryPath) && multiAccountCategoryPath.length
      ? multiAccountCategoryPath
      : (Array.isArray(product?.probableCategoryPath) ? product.probableCategoryPath : []);

    // Monta dados de variações/kit (mesmo modelo do fluxo simples/createAd)
    const relatedProductMap = new Map([[String(product.id), product]]);
    (Array.isArray(relatedProducts) ? relatedProducts : []).forEach(item => {
      relatedProductMap.set(String(item.id), item);
    });
    const candidateProductsBySku = new Map();
    relatedProductMap.forEach(candidate => {
      const skuKey = String(candidate.sku || '').trim().toLocaleUpperCase('pt-BR');
      if (!skuKey) return;
      const current = candidateProductsBySku.get(skuKey);
      if (!current || String(candidate.id) === String(product.id)) {
        candidateProductsBySku.set(skuKey, candidate);
      }
    });
    const candidateProducts = [...candidateProductsBySku.values()];
    const getCandidateShopeePrice = candidate => {
      if (String(candidate.id) === String(product.id)) return basePrice;
      const savedPrice = parseAmount(candidate.shopee);
      if (savedPrice !== null && savedPrice > 0) return savedPrice;
      const cost = parseAmount(candidate.custo);
      if (cost === null) return null;
      const calculation = calculateProduct({
        ...candidate,
        custo: cost,
        shopee: null,
        margens: { ...candidate.margens, shopee: margin },
      }, 'shopee', fees);
      return Number.isFinite(calculation.price) && calculation.price > 0 ? calculation.price : null;
    };
    const skuFamily = skuVariation && Array.isArray(skuVariation.members)
      ? {
        type: 'color',
        baseSku: String(skuVariation.baseSku || ''),
        skus: [...new Set(skuVariation.members.map(member => String(member.sku || '').trim()).filter(Boolean))],
      }
      : null;
    const payloadRelatedProducts = candidateProducts.map(candidate => {
      const shopeePrice = getCandidateShopeePrice(candidate);
      const variantListingPrice = getUpsellerListingPrice(shopeePrice);
      const variantPromotionPrice = getUpsellerPromotionPrice(shopeePrice);
      return {
        sku: String(candidate.sku || ''),
        title: String(candidate.nome || candidate.sku || ''),
        description: String(candidate.descricao || ''),
        image: candidate.img_path || candidate.img_path_secondary
          ? publicImageUrl(candidate.img_path || candidate.img_path_secondary)
          : '',
        parentSku: candidate.parent_product_id != null && candidate.kit_quantity != null
          ? (Array.isArray(relatedProducts) ? relatedProducts : []).find(item => String(item.id) === String(candidate.parent_product_id))?.sku || null
          : null,
        manuallyLinked: candidate.parent_product_id != null && candidate.kit_quantity == null,
        kitQuantity: candidate.parent_product_id != null
          && candidate.kit_quantity != null
          && Number.isFinite(Number(candidate.kit_quantity))
          && Number.isInteger(Number(candidate.kit_quantity))
          && Number(candidate.kit_quantity) >= 1
          && Number(candidate.kit_quantity) <= 10000
          ? Number(candidate.kit_quantity)
          : null,
        listingPrice: Number.isFinite(variantListingPrice) && variantListingPrice > 0 && variantListingPrice <= 999999.99
          ? variantListingPrice
          : null,
        promotionPrice: Number.isFinite(variantPromotionPrice) && variantPromotionPrice > 0 && variantPromotionPrice <= 999999.99
          ? variantPromotionPrice
          : null,
      };
    });

    const listingPayloadData = {
      prefillOnly: true,
      title: draftTitle,
      description: draftDescription,
      sku: String(product.sku || '').trim(),
      price: Number.isFinite(basePrice) && basePrice > 0 ? basePrice : null,
      listingPrice: validPrice ? listingPrice : null,
      promotionPrice: validPrice ? promotionPrice : null,
      preferredCategoryPath,
      shippingDetails: multiAccountShipping && typeof multiAccountShipping === 'object'
        ? multiAccountShipping
        : null,
      listingImageUrl: (multiAccountImages.find(item => item.url)?.url) || null,
      listingImageUrls: (Array.isArray(multiAccountImages) ? multiAccountImages : [])
        .filter(item => item && typeof item.url === 'string' && item.url.trim())
        .map(item => item.url),
      skuFamily,
      relatedProducts: payloadRelatedProducts,
      images: Array.isArray(multiAccountListingMeta?.imageUrls) ? multiAccountListingMeta.imageUrls : [],
      imageReferenceFingerprint: multiAccountListingMeta?.fingerprint || null,
      variantAnalysis: multiAccountAnalysis && typeof multiAccountAnalysis === 'object'
        ? multiAccountAnalysis
        : null,
      variantImages: (Array.isArray(multiAccountVariantImages) ? multiAccountVariantImages : [])
        .filter(item => item && typeof item.url === 'string' && item.url.trim())
        .map(item => ({ id: item.id, attributeName: item.attributeName, optionLabel: item.optionLabel, url: item.url })),
      supabaseUrl: SUPABASE_URL,
      supabaseAnonKey: SUPABASE_KEY,
    };

    // Preferir a extensão (abre várias abas sem bloqueio de pop-up).
    const nonce = window.crypto?.randomUUID?.() || String(Date.now());
    const openedViaExtension = await new Promise(resolve => {
      let done = false;
      const finish = value => {
        if (done) return;
        done = true;
        window.clearTimeout(timer);
        window.removeEventListener('message', handler);
        resolve(value);
      };
      const timer = window.setTimeout(() => finish(false), 1500);
      const handler = event => {
        if (
          event.source !== window
          || event.origin !== window.location.origin
          || event.data?.type !== 'zem-extension-open-tabs-response'
          || event.data?.nonce !== nonce
        ) {
          return;
        }
        finish(!event.data?.error && Number(event.data?.opened) > 0);
      };
      window.addEventListener('message', handler);
      window.postMessage(
        {
          type: 'zem-extension-open-tabs-request',
          nonce,
          stores: stores.map(store => ({ name: store.name })),
          listing: listingPayloadData,
        },
        window.location.origin,
      );
    });

    if (openedViaExtension) {
      onNotice(
        stores.length === 1
          ? `Abrindo a aba do UpSeller para ${stores[0].name}.`
          : `Abrindo ${stores.length} abas do UpSeller para as lojas selecionadas.`,
      );
      return;
    }

    // Fallback sem extensão abriria todas de uma vez e quebra a seleção de categoria.
    onNotice(
      'A extensão não respondeu (precisa da v0.12.63+ com fila). Recarregue a extensão em chrome://extensions e dê F5 nesta página do catálogo. As abas não foram abertas para evitar erro de categoria.',
      'error',
    );
  }
  async function generateMultiAccountImages({ imagePrompts, fingerprint, imageUrls, forceNew = false } = {}) {
    const prompts = (Array.isArray(imagePrompts) ? imagePrompts : [])
      .filter(prompt => typeof prompt === 'string' && prompt.trim())
      .slice(0, 9);
    const urls = Array.isArray(imageUrls) && imageUrls.length
      ? imageUrls
      : multiAccountReferenceUrlsRef.current;
    if (!prompts.length || !urls.length) return;

    const imageId = multiAccountImageIdRef.current + 1;
    multiAccountImageIdRef.current = imageId;
    setMultiAccountImagesLoading(true);
    setMultiAccountImages(prompts.map((prompt, index) => ({
      index,
      prompt,
      url: '',
      cacheHit: false,
      loading: true,
      error: '',
    })));

    try {
      const skuBase = String(skuVariation?.baseSku || product.sku || '').trim();
      for (let i = 0; i < prompts.length; i += 1) {
        if (imageId !== multiAccountImageIdRef.current) return;
        const prompt = prompts[i];
        try {
          const cacheIdentity = skuBase
            ? {
              sku: skuBase,
              slot: `listing-${i + 1}${forceNew ? `-r${Date.now()}-${i}` : ''}`,
              ...(typeof fingerprint === 'string' && fingerprint
                ? { referenceFingerprint: fingerprint }
                : {}),
            }
            : null;
          const finalPrompt = forceNew
            ? `${prompt}\n\nVariação: gere uma composição diferente (ângulo/enquadramento/arranjo) mantendo o mesmo produto e fidelidade. seed:${Date.now()}-${i}.`
            : prompt;
          const { data, error } = await supabase.functions.invoke('generate-listing', {
            body: {
              action: 'image',
              prompt: finalPrompt,
              images: urls,
              cacheIdentity,
            },
          });
          if (imageId !== multiAccountImageIdRef.current) return;
          if (error) throw new Error(await getFunctionErrorMessage(error));
          if (typeof data?.imageUrl !== 'string' || !data.imageUrl.trim()) {
            throw new Error('A geração não retornou a imagem do anúncio.');
          }
          setMultiAccountImages(current => current.map(item => item.index === i
            ? { ...item, url: data.imageUrl, cacheHit: data?.cacheHit === true, loading: false, error: '' }
            : item));
        } catch (error) {
          if (imageId !== multiAccountImageIdRef.current) return;
          setMultiAccountImages(current => current.map(item => item.index === i
            ? { ...item, loading: false, error: error.message || 'Não foi possível gerar a imagem.' }
            : item));
        }
      }
    } finally {
      if (imageId === multiAccountImageIdRef.current) {
        setMultiAccountImagesLoading(false);
      }
    }
  }

  async function generateMultiAccountVariantImages(analysis, imageUrls) {
    const urls = Array.isArray(imageUrls) && imageUrls.length ? imageUrls : multiAccountReferenceUrlsRef.current;
    if (!analysis || analysis.listingMode !== 'variants' || !urls.length) {
      setMultiAccountVariantImages([]);
      return;
    }
    const relatedForJobs = (() => {
      const relatedProductMap = new Map([[String(product.id), product]]);
      (Array.isArray(relatedProducts) ? relatedProducts : []).forEach(item => relatedProductMap.set(String(item.id), item));
      return [...relatedProductMap.values()].map(candidate => ({
        sku: String(candidate.sku || ''),
        image: candidate.img_path || candidate.img_path_secondary
          ? publicImageUrl(candidate.img_path || candidate.img_path_secondary)
          : '',
        kitQuantity: candidate.parent_product_id != null
          && candidate.kit_quantity != null
          && Number.isFinite(Number(candidate.kit_quantity))
          && Number.isInteger(Number(candidate.kit_quantity))
          ? Number(candidate.kit_quantity)
          : null,
      }));
    })();
    const jobs = buildVariantImageJobs({
      variationType: analysis.variationType,
      variantProducts: Array.isArray(analysis.variantProducts) ? analysis.variantProducts : [],
      variantLabels: Array.isArray(analysis.variantLabels) ? analysis.variantLabels : [],
      variantColorOptions: Array.isArray(analysis.variantColorOptions) ? analysis.variantColorOptions : [],
      variantAttributes: Array.isArray(analysis.variantAttributes) ? analysis.variantAttributes : [],
      relatedProducts: relatedForJobs,
      productImages: urls,
    });
    if (!jobs.length) {
      setMultiAccountVariantImages([]);
      return;
    }

    const generationId = multiAccountGenerationIdRef.current;
    setMultiAccountVariantImages(jobs.map(job => ({ ...job, url: '', cacheHit: false, error: '', loading: true })));
    setMultiAccountVariantImagesLoading(true);
    try {
      for (const job of jobs) {
        if (generationId !== multiAccountGenerationIdRef.current) return;
        try {
          const skuBase = String(skuVariation?.baseSku || product.sku || '').trim();
          const cacheIdentity = buildImageCacheIdentity(skuBase, `variant-${job.id}`, null);
          const { data, error } = await supabase.functions.invoke('generate-listing', {
            body: {
              action: 'image',
              prompt: job.prompt,
              images: job.images?.length ? job.images : urls,
              cacheIdentity,
            },
          });
          if (generationId !== multiAccountGenerationIdRef.current) return;
          if (error) throw new Error(await getFunctionErrorMessage(error));
          const imageUrl = typeof data?.imageUrl === 'string' ? data.imageUrl : '';
          if (!imageUrl) throw new Error('A geração não retornou a imagem da variação.');
          setMultiAccountVariantImages(current => current.map(item => item.id === job.id
            ? { ...item, url: imageUrl, cacheHit: data?.cacheHit === true, loading: false, error: '' }
            : item));
        } catch (error) {
          if (generationId !== multiAccountGenerationIdRef.current) return;
          setMultiAccountVariantImages(current => current.map(item => item.id === job.id
            ? { ...item, loading: false, error: error.message || 'Falha ao gerar imagem da variação.' }
            : item));
        }
      }
    } finally {
      if (generationId === multiAccountGenerationIdRef.current) {
        setMultiAccountVariantImagesLoading(false);
      }
    }
  }
  async function generateMultiAccountContent(referenceImages) {
    if (!Array.isArray(referenceImages) || !referenceImages.length) {
      setMultiAccountGenerationError('Selecione pelo menos uma imagem de referência.');
      return;
    }

    const generationId = multiAccountGenerationIdRef.current + 1;
    multiAccountGenerationIdRef.current = generationId;
    setMultiAccountGenerating(true);
    setMultiAccountGenerationError('');
    multiAccountImageIdRef.current += 1;
    setMultiAccountImages([]);
    setMultiAccountImagesLoading(false);
    setMultiAccountListingMeta(null);
    setMultiAccountShipping(null);
    setMultiAccountCategoryPath(Array.isArray(product?.probableCategoryPath) ? product.probableCategoryPath : []);
    setMultiAccountAnalysis(null);
    setMultiAccountVariantImages([]);
    setMultiAccountVariantImagesLoading(false);
    releaseMultiAccountReferences();

    try {
      const imageUrls = [];
      for (const referenceImage of referenceImages) {
        const uploaded = await uploadReferenceCrop(referenceImage);
        multiAccountReferencePathsRef.current = [
          ...multiAccountReferencePathsRef.current,
          uploaded.path,
        ];
        multiAccountReferenceUrlsRef.current = [
          ...multiAccountReferenceUrlsRef.current,
          uploaded.url,
        ];
        imageUrls.push(uploaded.url);
      }
      let referenceFingerprint = null;
      try {
        referenceFingerprint = await fingerprintReferenceImages(referenceImages);
      } catch {
        referenceFingerprint = null;
      }

      const relatedProductMap = new Map([[String(product.id), product]]);
      relatedProducts.forEach(relatedProduct => {
        relatedProductMap.set(String(relatedProduct.id), relatedProduct);
      });
      const candidateProductsBySku = new Map();
      relatedProductMap.forEach(candidate => {
        const skuKey = String(candidate.sku || '').trim().toLocaleUpperCase('pt-BR');
        if (!skuKey) return;
        const current = candidateProductsBySku.get(skuKey);
        if (!current || String(candidate.id) === String(product.id)) {
          candidateProductsBySku.set(skuKey, candidate);
        }
      });
      const candidateProducts = [...candidateProductsBySku.values()];
      const price = parseAmount(priceDraft) ?? calculations.shopee.price;
      if (!Number.isFinite(price) || price <= 0) {
        throw new Error('Informe um preço de venda Shopee válido antes de gerar o anúncio.');
      }

      const getCandidateShopeePrice = candidate => {
        if (String(candidate.id) === String(product.id)) return price;

        const savedPrice = parseAmount(candidate.shopee);
        if (savedPrice !== null && savedPrice > 0) return savedPrice;

        const cost = parseAmount(candidate.custo);
        if (cost === null) return null;
        const calculation = calculateProduct({
          ...candidate,
          custo: cost,
          shopee: null,
          margens: { ...candidate.margens, shopee: margin },
        }, 'shopee', fees);
        return Number.isFinite(calculation.price) && calculation.price > 0
          ? calculation.price
          : null;
      };
      const skuFamily = skuVariation && Array.isArray(skuVariation.members)
        ? {
          type: 'color',
          baseSku: String(skuVariation.baseSku || ''),
          skus: [...new Set(skuVariation.members.map(member => String(member.sku || '').trim()).filter(Boolean))],
        }
        : null;

      const productData = {
        title: nameDraft.trim() || product.nome || '',
        description: descricaoDraft.trim() || product.descricao || '',
        price,
        sku: product.sku || '',
        images: imageUrls,
        relatedProducts: candidateProducts.map(candidate => {
          const shopeePrice = getCandidateShopeePrice(candidate);
          const variantListingPrice = getUpsellerListingPrice(shopeePrice);
          const variantPromotionPrice = getUpsellerPromotionPrice(shopeePrice);
          return {
            sku: String(candidate.sku || ''),
            title: String(candidate.nome || candidate.sku || ''),
            description: String(candidate.descricao || ''),
            image: candidate.img_path || candidate.img_path_secondary
              ? publicImageUrl(candidate.img_path || candidate.img_path_secondary)
              : '',
            parentSku: candidate.parent_product_id != null && candidate.kit_quantity != null
              ? relatedProducts.find(item => String(item.id) === String(candidate.parent_product_id))?.sku || null
              : null,
            manuallyLinked: candidate.parent_product_id != null && candidate.kit_quantity == null,
            kitQuantity: candidate.parent_product_id != null
              && candidate.kit_quantity != null
              && Number.isFinite(Number(candidate.kit_quantity))
              && Number.isInteger(Number(candidate.kit_quantity))
              && Number(candidate.kit_quantity) >= 1
              && Number(candidate.kit_quantity) <= 10000
              ? Number(candidate.kit_quantity)
              : null,
            listingPrice: Number.isFinite(variantListingPrice)
              && variantListingPrice > 0
              && variantListingPrice <= 999999.99
              ? variantListingPrice
              : null,
            promotionPrice: Number.isFinite(variantPromotionPrice)
              && variantPromotionPrice > 0
              && variantPromotionPrice <= 999999.99
              ? variantPromotionPrice
              : null,
          };
        }),
        skuFamily,
      };

      const { data, error } = await supabase.functions.invoke('generate-listing', {
        body: { action: 'analyze', product: productData },
      });
      if (generationId !== multiAccountGenerationIdRef.current) return;
      if (error) {
        throw new Error(await getFunctionErrorMessage(error));
      }
      if (
        typeof data?.title !== 'string'
        || !data.title.trim()
        || typeof data?.description !== 'string'
        || !data.description.trim()
      ) {
        throw new Error('A geração não retornou título e descrição válidos.');
      }

      const listingMeta = {
        imagePrompts: Array.isArray(data.imagePrompts) ? data.imagePrompts : [],
        fingerprint: referenceFingerprint,
        imageUrls,
        shippingDetails: data.shippingDetails || null,
      };
      const analysis = {
        listingMode: data.listingMode || 'simple',
        variationType: data.variationType || 'none',
        variantProducts: Array.isArray(data.variantProducts) ? data.variantProducts : [],
        variantLabels: Array.isArray(data.variantLabels) ? data.variantLabels : [],
        variantAttributes: Array.isArray(data.variantAttributes) ? data.variantAttributes : [],
        variantColorOptions: Array.isArray(data.variantColorOptions) ? data.variantColorOptions : [],
        variantColorWarning: typeof data.variantColorWarning === 'string' ? data.variantColorWarning : '',
      };
      setMultiAccountListing({
        title: data.title.trim(),
        description: data.description.trim(),
      });
      setMultiAccountListingMeta(listingMeta);
      setMultiAccountShipping(data.shippingDetails || null);
      setMultiAccountAnalysis(analysis);
      try {
        const prediction = await predictCategoryForProduct(product, {
          title: data.title.trim(),
          description: data.description.trim(),
          priority: true,
        });
        const path = Array.isArray(prediction?.categoryPath) && prediction.categoryPath.length
          ? prediction.categoryPath
          : (Array.isArray(product?.probableCategoryPath) ? product.probableCategoryPath : []);
        setMultiAccountCategoryPath(path);
      } catch {
        setMultiAccountCategoryPath(Array.isArray(product?.probableCategoryPath) ? product.probableCategoryPath : []);
      }
      if (listingMeta.imagePrompts.length) {
        void generateMultiAccountImages(listingMeta);
      }
      // Gera imagens de kit/cor/variações no modal (não no UpSeller)
      void generateMultiAccountVariantImages(analysis, imageUrls);
    } catch (error) {
      if (generationId !== multiAccountGenerationIdRef.current) return;
      setMultiAccountGenerationError(
        error.message || 'Não foi possível gerar o título e a descrição.',
      );
      releaseMultiAccountReferences();
    } finally {
      if (generationId === multiAccountGenerationIdRef.current) {
        setMultiAccountGenerating(false);
      }
    }
  }

  useEffect(() => {
    if (!multiAccountListingOpen) {
      storeRequestStartedRef.current = false;
      return undefined;
    }

    const handleStoreResponse = event => {
      if (
        event.source !== window
        || event.origin !== window.location.origin
        || event.data?.type !== 'zem-extension-stores-response'
        || event.data.nonce !== storeRequestNonceRef.current
      ) {
        return;
      }

      window.clearTimeout(storeRequestTimerRef.current);
      storeRequestNonceRef.current = '';
      setStoresLoading(false);

      if (typeof event.data.error === 'string' && event.data.error.trim()) {
        setStoreOptions([]);
        setSelectedStores([]);
        setStoresError(event.data.error.trim());
        return;
      }

      const seen = new Set();
      const stores = (Array.isArray(event.data.stores) ? event.data.stores : [])
        .filter(store => store && typeof store.name === 'string' && store.name.trim())
        .map((store, index) => {
          const name = store.name.trim();
          const id = typeof store.id === 'string' && store.id.trim()
            ? store.id.trim()
            : `${name}-${index}`;
          return {
            id,
            name,
            disabled: Boolean(store.disabled),
          };
        })
        .filter(store => {
          if (seen.has(store.id)) return false;
          seen.add(store.id);
          return true;
        });

      setStoreOptions(stores);
      setSelectedStores([]);
      setStoresError(stores.length
        ? ''
        : 'Nenhuma loja foi encontrada no seletor do UpSeller.');
    };

    window.addEventListener('message', handleStoreResponse);
    if (!storeRequestStartedRef.current) {
      storeRequestStartedRef.current = true;
      requestStores();
    }
    return () => {
      window.removeEventListener('message', handleStoreResponse);
      window.clearTimeout(storeRequestTimerRef.current);
    };
  }, [multiAccountListingOpen, requestStores]);
  const primaryImagePath = displayImagePath || product.img_path;
  const secondaryImagePath = displaySecondaryImagePath || product.img_path_secondary;
  const adImageOptions = [
    {
      key: 'primary',
      path: primaryImagePath,
      label: 'Imagem principal',
      description: 'Use como referência do produto.',
    },
    {
      key: 'secondary',
      path: secondaryImagePath,
      label: 'Imagem secundária',
      description: 'Pode mostrar caixa, etiqueta ou embalagem.',
    },
  ].filter(image => image.path);
  const thumbnailImagePath = primaryImagePath || secondaryImagePath;
  const calculations = useMemo(() => {
    const marginKeys = new Set([...Object.keys(product.margens || {}), ...Object.keys(fees)]);
    const adjusted = {
      ...product,
      margens: Object.fromEntries([...marginKeys].map(key => [key, margin])),
    };
    return {
      shopee: calculateProduct(adjusted, 'shopee', fees),
      marketplaces: Object.fromEntries(visibleMarkets.map(key => [
        key,
        calculateProduct(adjusted, key, fees),
      ])),
    };
  }, [fees, margin, product, visibleMarkets]);
  const [percentDraft, setPercentDraft] = useState(formatPercentInput(calculations.shopee.margin));
  const [percentDirty, setPercentDirty] = useState(false);

  useLayoutEffect(() => {
    if (!adImageSelectorOpen || !adImageSelectorAnchor || !adImageSelectorRef.current) return undefined;

    const updatePosition = () => {
      const panel = adImageSelectorRef.current;
      if (!panel || !adImageSelectorAnchor.isConnected) {
        closeAdImageSelector();
        return;
      }

      const anchorRect = adImageSelectorAnchor.getBoundingClientRect();
      const margin = 12;
      const gap = 8;
      const panelRect = panel.getBoundingClientRect();
      const left = Math.max(
        margin,
        Math.min(anchorRect.right - panelRect.width, window.innerWidth - panelRect.width - margin),
      );
      const top = Math.max(margin, anchorRect.top - panelRect.height - gap);

      setAdImageSelectorPosition(current => (
        current?.left === left && current?.top === top ? current : { left, top }
      ));
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [adImageSelectorAnchor, adImageSelectorOpen, closeAdImageSelector]);

  useEffect(() => {
    if (!adImageSelectorOpen) return undefined;

    const handlePointerDown = event => {
      if (
        !adImageSelectorRef.current?.contains(event.target)
        && !adImageSelectorAnchor?.contains(event.target)
      ) {
        closeAdImageSelector();
      }
    };
    const handleKeyDown = event => {
      if (event.key === 'Escape') closeAdImageSelector();
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [adImageSelectorAnchor, adImageSelectorOpen, closeAdImageSelector]);

  useEffect(() => {
    setPriceDraft(formatAmountInput(product.shopee));
    setPriceDirty(false);
  }, [product.shopee]);
  useEffect(() => setSkuDraft(product.sku ?? ''), [product.sku]);
  useEffect(() => setNameDraft(product.nome ?? ''), [product.nome]);
  useEffect(() => {
    setDescricaoDraft(product.descricao ?? '');
  }, [product.descricao]);
  useEffect(() => {
    setCostDraft(formatAmountInput(product.custo));
    setCostDirty(false);
  }, [product.custo]);
  useEffect(() => {
    if (!percentDirty) setPercentDraft(formatPercentInput(calculations.shopee.margin));
  }, [calculations.shopee.margin, percentDirty]);
  useEffect(() => {
    if (
      isKit
      || !onPredictCategory
      || product.probableCategoryPath !== undefined
      || product.categoryPredictionError
      || product.categoryPredictionLoading
    ) return undefined;

    const row = categoryRowRef.current;
    if (!row) return undefined;
    return observeCategoryRow(row, () => {
      void onPredictCategory(product);
    });
  }, [
    isKit,
    onPredictCategory,
    product.categoryPredictionError,
    product.categoryPredictionLoading,
    product.id,
    product.img_path,
    product.img_path_secondary,
    product.nome,
    product.descricao,
    product.probableCategoryPath,
  ]);

  async function saveSku() {
    const sku = skuDraft.trim();
    if (!sku || sku === product.sku) {
      if (!sku) setSkuDraft(product.sku ?? '');
      return;
    }
    if (!await onSaveField(product, 'sku', sku)) setSkuDraft(product.sku ?? '');
  }

  async function saveName() {
    const name = nameDraft.trim();
    if (!name || name === product.nome) {
      if (!name) setNameDraft(product.nome ?? '');
      return;
    }
    if (!await onSaveField(product, 'nome', name)) setNameDraft(product.nome ?? '');
  }

  async function copyDescricao() {
    try {
      await navigator.clipboard.writeText(product.descricao);
      onNotice('Descrição copiada.');
    } catch (error) {
      onNotice(`Não foi possível copiar a descrição: ${error.message || String(error)}`, 'error');
    }
  }

  async function saveCost() {
    if (!costDirty) return;
    const cost = parseAmount(costDraft);
    if (cost == null || cost <= 0) {
      setCostDraft(formatAmountInput(product.custo));
      setCostDirty(false);
      return;
    }
    setCostDirty(false);
    if (cost !== Number(product.custo) && !await onSaveField(product, 'custo', cost)) {
      setCostDraft(formatAmountInput(product.custo));
    }
  }

  async function savePercent() {
    if (!percentDirty) return;
    const percent = parseAmount(percentDraft);
    const maxPercent = 100 - fees.shopee.com - fees.shopee.imp;
    if (percent == null || percent < 0 || percent >= maxPercent) {
      setPercentDraft(formatPercentInput(calculations.shopee.margin));
      setPercentDirty(false);
      onNotice(`Informe uma porcentagem de 0% até menos de ${maxPercent}%.`, 'error');
      return;
    }

    setPercentDirty(false);
    const saved = await onSaveMargin(product, percent);
    if (!saved) setPercentDraft(formatPercentInput(calculations.shopee.margin));
  }

  async function savePrice() {
    if (!priceDirty) return;
    setPriceDirty(false);
    if (priceDraft === '' || priceDraft == null) {
      if (product.shopee != null && !await onSavePrice(product, null)) {
        setPriceDraft(formatAmountInput(product.shopee));
      }
      return;
    }
    const price = parseAmount(priceDraft);
    if (price == null || price <= 0) {
      setPriceDraft(formatAmountInput(product.shopee));
      return;
    }
    if (price !== Number(product.shopee) && !await onSavePrice(product, price)) {
      setPriceDraft(formatAmountInput(product.shopee));
    }
  }

  return (
    <tr
      ref={categoryRowRef}
      className={[
        indentLevel > 0 ? 'kit-row' : '',
        isManualVariant ? 'manual-variant-row' : '',
        isDraggingProduct ? 'product-dragging' : '',
        isDropTarget ? 'product-drop-target' : '',
      ].filter(Boolean).join(' ')}
      onDragOver={event => {
        if (!onDropProduct || isDraggingProduct) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        onDragOverProduct?.(product);
      }}
      onDrop={event => {
        if (!onDropProduct) return;
        event.preventDefault();
        event.stopPropagation();
        const sourceId = event.dataTransfer.getData('text/plain');
        if (sourceId && sourceId !== String(product.id)) {
          onDropProduct(product, sourceId);
        }
      }}
    >
      <td className="product-name-cell">
        <div className={`product-ident${indentLevel === 1 ? ' kit-ident' : ''}${indentLevel > 1 ? ' kit-ident-deep' : ''}`}>
          {indentLevel > 0 && <span className="kit-branch" aria-hidden="true">↳</span>}
          {canDragProduct && (
            <div className="drag-product-control">
              <button
                className={`drag-product-handle${isManualVariant ? ' unlink-manual-variant-handle' : ''}`}
                type="button"
                draggable={!isManualVariant}
                title={isManualVariant
                  ? `Remover vínculo com o SKU base ${manualVariantParentSku || ''}`
                  : 'Arraste este item para o SKU base'}
                aria-label={isManualVariant
                  ? `Remover vínculo de ${product.sku} com o SKU base ${manualVariantParentSku || ''}`
                  : `Arrastar ${product.nome || product.sku} para um SKU base`}
                onClick={isManualVariant
                  ? () => onUnlinkManualVariant?.(product)
                  : undefined}
                onDragStart={event => {
                  if (isManualVariant) {
                    event.preventDefault();
                    return;
                  }
                  event.dataTransfer.effectAllowed = 'move';
                  event.dataTransfer.setData('text/plain', String(product.id));
                  onStartProductDrag?.(product);
                }}
                onDragEnd={onEndProductDrag}
              >
                {isManualVariant ? '×' : '⋮⋮'}
              </button>
            </div>
          )}
          {showListingStatus && (
            <label className="listing-created-checkbox" title="Marcar se o anúncio deste item já foi criado">
              <input
                type="checkbox"
                checked={Boolean(product.listing_created)}
                disabled={savingListingStatus}
                onChange={async event => {
                  const listingCreated = event.currentTarget.checked;
                  setSavingListingStatus(true);
                  try {
                    await onSaveField(product, 'listing_created', listingCreated);
                  } finally {
                    setSavingListingStatus(false);
                  }
                }}
                aria-label={`Anúncio criado para ${product.nome || product.sku}`}
              />
            </label>
          )}
          {thumbnailImagePath ? (
            <button
              className="image-preview-button"
              type="button"
              onClick={() => onViewImages([
                ...(primaryImagePath ? [{
                  src: publicImageUrl(primaryImagePath),
                  alt: `${product.nome || product.sku} — imagem principal`,
                  label: 'Imagem principal',
                }] : []),
                ...(secondaryImagePath ? [{
                  src: publicImageUrl(secondaryImagePath),
                  alt: `${product.nome || product.sku} — imagem secundária`,
                  label: 'Imagem secundária',
                }] : []),
              ])}
              aria-label={`Ampliar imagem${primaryImagePath && secondaryImagePath ? 's' : ''} de ${product.nome || product.sku}`}
            >
              <img className="product-thumb" src={publicImageUrl(thumbnailImagePath)} alt="" />
            </button>
          ) : (
            <span className="product-thumb placeholder-thumb" aria-hidden="true">Z</span>
          )}
          <span>
            {isKit ? (
              <>
                <input
                  className="editable-product-name"
                  value={nameDraft}
                  onChange={event => setNameDraft(event.target.value)}
                  onBlur={saveName}
                  onKeyDown={event => {
                    if (event.key === 'Enter') event.currentTarget.blur();
                  }}
                  aria-label={`Nome do kit ${product.sku}`}
                />
                <small className="kit-quantity">{product.kit_quantity} unidades no kit</small>
              </>
            ) : (
              <>
                <strong>{product.nome || 'Produto sem nome'}</strong>
                {product.descricao && (
                  <button
                    className="product-description-copy"
                    type="button"
                    title={product.descricao}
                    onClick={copyDescricao}
                    aria-label={`Copiar descrição de ${product.nome || product.sku}`}
                  >
                    {product.descricao}
                  </button>
                )}
              </>
            )}
            <small className="editable-sku">
              SKU:
              <input
                value={skuDraft}
                onChange={event => setSkuDraft(event.target.value)}
                onBlur={saveSku}
                onKeyDown={event => {
                  if (event.key === 'Enter') event.currentTarget.blur();
                }}
                aria-label={`SKU do produto ${product.nome || product.sku}`}
              />
            </small>
            {isManualVariant && (
              <small className="sku-variation-badge sku-variation-member">
                Vinculada manualmente ao SKU base {manualVariantParentSku || ''}
              </small>
            )}
            {isDropTarget && (
              <small className="product-drop-hint">Solte aqui para adicionar como variação</small>
            )}
            {groupedProductCount > 1 && (
              <small
                className="grouped-product-count"
                title={groupedProductNames.join('\n')}
              >
                {groupedProductCount} registros agrupados
              </small>
            )}
            {groupedProductNames.length > 1 && (
              <small
                className="grouped-product-names"
                title={groupedProductNames.join('\n')}
              >
                Inclui: {groupedProductNames.slice(1).join(' · ')}
              </small>
            )}
            {skuVariation && (
              <small className={`sku-variation-badge ${skuVariation.type === 'variant' ? 'sku-variation-member' : 'sku-variation-base'}`}>
                {skuVariation.type === 'variant'
                  ? `Variação ${skuVariation.letter} · Base ${skuVariation.baseSku}`
                  : `Produto base · Variações ${skuVariation.letters.join(', ')}`}
              </small>
            )}
            {listingType !== 'simple' && (
              <small className={`ad-type-badge ad-type-${listingType}`}>
                {{
                  color: 'Variação de cor',
                  quantity: 'Variação de quantidade',
                  color_quantity: 'Variação de cor e quantidade',
                  attributes: 'Variação por atributos',
                }[listingType]}
              </small>
            )}
            {!isKit && (
              <small
                className="probable-category"
                title={[
                  Array.isArray(product.probableCategoryPath)
                    ? product.probableCategoryPath.join(' > ')
                    : '',
                  product.categoryPredictionError || '',
                ].filter(Boolean).join('\n')}
              >
                <strong>Categoria provável:</strong>{' '}
                {Array.isArray(product.probableCategoryPath) && product.probableCategoryPath.length
                  ? `${product.probableCategoryPath.join(' › ')}${product.categoryPredictionError ? ' · não salva no banco' : ''}`
                  : product.categoryPredictionError
                    ? `falha no pré-cálculo: ${product.categoryPredictionError}`
                    : product.categoryPredictionLoading
                      ? 'calculando antes de abrir o UpSeller…'
                      : 'aguardando pré-cálculo automático'}
              </small>
            )}
            {product.categoryPredictionReferences?.length > 0 && (
              <small className="probable-category probable-category-sources">
                <strong>Anúncios semelhantes:</strong>{' '}
                {product.categoryPredictionReferences.map((listing, index) => (
                  <Fragment key={listing.url}>
                    {index > 0 ? ' · ' : ''}
                    <a
                      href={listing.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={listing.title}
                    >
                      {listing.title.length > 48
                        ? `${listing.title.slice(0, 48)}…`
                        : listing.title}
                    </a>
                  </Fragment>
                ))}
              </small>
            )}
          </span>
        </div>
      </td>
      <td>
        {costRange ? (
          <div
            className="cost-range"
            role="note"
            title={costRange.min == null
              ? `Sem custo informado em ${costRange.count} registros do código ${product.sku}. Para editar, selecione um contêiner.`
              : costRange.min === costRange.max
                ? `Custo ${formatCurrency(costRange.min)} em ${costRange.costCount} de ${costRange.count} registros. Para editar, selecione um contêiner.`
                : `Faixa de custo em ${costRange.costCount} de ${costRange.count} registros: ${formatCurrency(costRange.min)} a ${formatCurrency(costRange.max)}. Para editar, selecione um contêiner.`}
            aria-label={costRange.min == null
              ? `Sem custo informado para o código ${product.sku}`
              : costRange.min === costRange.max
                ? `Custo ${formatCurrency(costRange.min)} para o código ${product.sku}`
                : `Custo entre ${formatCurrency(costRange.min)} e ${formatCurrency(costRange.max)} para o código ${product.sku}`}
          >
            {costRange.min == null ? (
              <strong>Sem custo</strong>
            ) : (
              <>
                <span>R$</span>
                <strong>
                  {Number(costRange.min).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  {costRange.min !== costRange.max && (
                    <>
                      {' a '}
                      {Number(costRange.max).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </>
                  )}
                </strong>
              </>
            )}
          </div>
        ) : (
          <label className="price-input cost-input">
            <span className="visually-hidden">Custo de {product.sku}</span>
            <span>R$</span>
            <input
              inputMode="decimal"
              value={costDraft}
              onChange={event => {
                setCostDraft(event.target.value);
                setCostDirty(true);
              }}
              onBlur={saveCost}
              onKeyDown={event => {
                if (event.key === 'Enter') event.currentTarget.blur();
              }}
              aria-label={`Custo do produto ${product.sku}`}
            />
          </label>
        )}
      </td>
      <td>
        <label className="price-input">
          <span className="visually-hidden">Preço de venda Shopee para {product.sku}</span>
          <span>R$</span>
          <input
            inputMode="decimal"
            value={priceDraft}
            placeholder={formatCurrency(calculations.shopee.price).replace('R$', '').trim()}
            onChange={event => {
              setPriceDraft(event.target.value);
              setPriceDirty(true);
            }}
            onBlur={savePrice}
            onKeyDown={event => {
              if (event.key === 'Enter') event.currentTarget.blur();
            }}
            aria-label={`Preço Shopee para ${product.sku}`}
          />
        </label>
      </td>
      <td className="result-cell">
        <strong>{formatCurrency(calculations.shopee.profit)}</strong>
        <label className="editable-percent">
          <input
            inputMode="decimal"
            value={percentDraft}
            onChange={event => {
              setPercentDraft(event.target.value);
              setPercentDirty(true);
            }}
            onBlur={savePercent}
            onKeyDown={event => {
              if (event.key === 'Enter') event.currentTarget.blur();
            }}
            aria-label={`Margem Shopee do produto ${product.sku}`}
          />
          <span>%</span>
        </label>
      </td>
      {visibleMarkets.map(market => {
        const calculation = calculations.marketplaces[market];
        const configured = Boolean(fees[market]);
        return (
          <td key={market}>
            <strong>{formatCurrency(calculation.price)}</strong>
            <small className={configured ? undefined : 'muted'}>
              {configured ? `${formatCurrency(calculation.profit)} lucro` : 'Configure as taxas'}
            </small>
          </td>
        );
      })}
      <td>
        <button
          className="icon-button ad-create-button"
          type="button"
          onClick={event => {
            setAdImageSelectorPurpose('ai');
            setSelectedAdImages({
              primary: Boolean(primaryImagePath),
              secondary: !primaryImagePath && Boolean(secondaryImagePath),
            });
            setAdImageCrops({});
            setAdImageSelectorAnchor(event.currentTarget);
            setAdImageSelectorPosition(null);
            setAdImageSelectorOpen(true);
          }}
          aria-label={`Criar anúncio com IA para ${product.nome || product.sku}`}
          title="Criar anúncio com IA"
        >
          <span aria-hidden="true">🤖</span>
        </button>
        <button
          className="icon-button multi-account-ad-button"
          type="button"
          onClick={event => {
            setAdImageSelectorPurpose('multi-account');
            setSelectedAdImages({
              primary: Boolean(primaryImagePath),
              secondary: !primaryImagePath && Boolean(secondaryImagePath),
            });
            setAdImageCrops({});
            setAdImageSelectorAnchor(event.currentTarget);
            setAdImageSelectorPosition(null);
            setAdImageSelectorOpen(true);
          }}
          aria-label={`Publicar anúncio em múltiplas contas para ${product.nome || product.sku}`}
          title="Publicar anúncio em múltiplas contas"
        >
          <span aria-hidden="true">📢</span>
        </button>
        {adImageSelectorOpen && (
          createPortal(
            <section
              className="ad-image-selector-popover"
              ref={adImageSelectorRef}
              role="dialog"
              aria-modal="false"
              aria-labelledby="ad-image-selector-title"
              style={{
                left: adImageSelectorPosition?.left ?? 0,
                top: adImageSelectorPosition?.top ?? 0,
                visibility: adImageSelectorPosition ? 'visible' : 'hidden',
              }}
            >
              <header className="ad-image-selector-header">
                <h2 id="ad-image-selector-title">Escolha as fotos do produto</h2>
                <button
                  className="icon-button"
                  type="button"
                  onClick={closeAdImageSelector}
                  aria-label="Fechar seleção de fotos"
                >
                  ×
                </button>
              </header>
              <p className="muted ad-image-selector-hint">
                Marque a foto e arraste uma caixa dentro dela para recortar somente o produto.
                O que ficar fora da caixa não será enviado como referência.
              </p>
              <div className="ad-image-selector-grid">
                {adImageOptions.map(image => {
                  const checked = Boolean(selectedAdImages[image.key]);
                  return (
                    <section
                      className={`ad-image-option${checked ? ' selected' : ''}`}
                      key={image.key}
                    >
                      <label className="ad-image-option-heading">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={event => setSelectedAdImages(current => ({
                            ...current,
                            [image.key]: event.target.checked,
                          }))}
                        />
                        <span className="ad-image-option-title">{image.label}</span>
                        <small>{image.description}</small>
                      </label>
                      <ImageCropSelector
                        src={publicImageUrl(image.path)}
                        alt={image.label}
                        onCrop={blob => setAdImageCrops(current => ({
                          ...current,
                          [image.key]: blob,
                        }))}
                      />
                    </section>
                  );
                })}
              </div>
              <div className="modal-actions">
                <button
                  className="btn ghost"
                  type="button"
                  disabled={preparingAdImages}
                  onClick={closeAdImageSelector}
                >
                  Cancelar
                </button>
                <button
                  className="btn"
                  type="button"
                  disabled={preparingAdImages || !adImageOptions.some(image =>
                    selectedAdImages[image.key] && adImageCrops[image.key],
                  )}
                  onClick={async () => {
                    const referenceImages = adImageOptions
                      .filter(image => selectedAdImages[image.key])
                      .map(image => adImageCrops[image.key]);
                    if (adImageSelectorPurpose === 'multi-account') {
                      setMultiAccountReferenceImages(referenceImages);
                      setMultiAccountListing({
                        title: nameDraft.trim() || product.nome || '',
                        description: descricaoDraft.trim() || product.descricao || '',
                      });
                      setMultiAccountGenerationError('');
                      closeAdImageSelector();
                      setMultiAccountListingOpen(true);
                      void generateMultiAccountContent(referenceImages);
                      return;
                    }
                    setPreparingAdImages(true);
                    try {
                      const opened = await onCreateAd(product, {
                        title: nameDraft.trim() || product.nome || '',
                        description: descricaoDraft.trim(),
                        price: parseAmount(priceDraft) ?? calculations.shopee.price,
                        referenceImages,
                      }, relatedProducts, skuVariation);
                      if (opened) closeAdImageSelector();
                    } finally {
                      setPreparingAdImages(false);
                    }
                  }}
                >
                  {preparingAdImages
                    ? 'Preparando recortes…'
                    : adImageSelectorPurpose === 'multi-account'
                      ? 'Continuar'
                      : 'Confirmar seleção'}
                </button>
              </div>
            </section>,
            document.body,
          )
        )}
        {multiAccountListingOpen && createPortal(
          <Modal
            title="Gerar anúncio para múltiplas contas"
            onClose={closeMultiAccountListing}
            className="multi-account-listing-modal"
          >
            <p className="muted multi-account-listing-intro">
              Revise o título, a descrição e a imagem gerados pela mesma IA do modelo simples.
            </p>
            <fieldset className="store-picker">
              <legend>Lojas que o robô vai abrir</legend>
              {storesLoading ? (
                <p className="store-picker-status">Buscando lojas no UpSeller…</p>
              ) : null}
              {storesError ? (
                <p className="error-message" role="alert">{storesError}</p>
              ) : null}
              {!storesLoading && !storesError && storeOptions.length === 0 ? (
                <p className="store-picker-status">Nenhuma loja encontrada.</p>
              ) : null}
              {storeOptions.length > 0 ? (
                <>
                  <div className="store-picker-toolbar">
                    <label className="store-picker-all">
                      <input
                        type="checkbox"
                        checked={allStoresSelected}
                        onChange={toggleAllStores}
                      />
                      <span>Selecionar todas</span>
                    </label>
                    <span className="store-picker-count">
                      {selectedStores.length} de {enabledStoreIds.length} selecionadas
                    </span>
                  </div>
                  <div className="store-picker-list">
                    {storeOptions.map(store => (
                      <label className="store-picker-option" key={store.id}>
                        <input
                          type="checkbox"
                          checked={selectedStores.includes(store.id)}
                          disabled={store.disabled}
                          onChange={event => {
                            const checked = event.currentTarget.checked;
                            setSelectedStores(current => (checked
                              ? [...current, store.id]
                              : current.filter(id => id !== store.id)));
                          }}
                        />
                        <span>{store.name}</span>
                        {store.disabled ? <small>indisponível</small> : null}
                      </label>
                    ))}
                  </div>
                </>
              ) : null}
              <button
                className="btn ghost store-picker-reload"
                type="button"
                onClick={requestStores}
                disabled={storesLoading}
              >
                {storesLoading ? 'Buscando lojas…' : 'Recarregar lojas'}
              </button>
            </fieldset>
            <div className="multi-account-listing-generation">
              <span>
                {multiAccountGenerating
                  ? 'Gerando título e descrição com IA…'
                  : 'Título e descrição prontos para revisão.'}
              </span>
              <button
                className="btn ghost"
                type="button"
                disabled={multiAccountGenerating || multiAccountReferenceImages.length === 0}
                onClick={() => generateMultiAccountContent(multiAccountReferenceImages)}
              >
                {multiAccountGenerating ? 'Gerando…' : 'Gerar novamente'}
              </button>
            </div>
            {multiAccountGenerationError ? (
              <p className="error-message" role="alert">{multiAccountGenerationError}</p>
            ) : null}
            <label className="field">
              Título do anúncio
              <input
                value={multiAccountListing.title}
                disabled={multiAccountGenerating}
                onChange={event => setMultiAccountListing(current => ({
                  ...current,
                  title: event.target.value,
                }))}
              />
            </label>
            <label className="field">
              Descrição do anúncio
              <textarea
                value={multiAccountListing.description}
                disabled={multiAccountGenerating}
                onChange={event => setMultiAccountListing(current => ({
                  ...current,
                  description: event.target.value,
                }))}
                rows={8}
              />
            </label>
            <fieldset className="multi-account-image-picker">
              <legend>Imagens do anúncio (9)</legend>
              {multiAccountImages.length ? (
                <div className="multi-account-variant-images">
                  {multiAccountImages.map(item => (
                    <figure key={item.index} className="multi-account-image-preview">
                      <div className={`multi-account-image-thumb${item.loading ? ' is-loading' : ''}`}>
                        {item.loading ? (
                          <svg className="multi-account-image-progress" viewBox="0 0 36 36" aria-hidden="true">
                            <path className="track" d="M18 2.5a15.5 15.5 0 1 1 0 31a15.5 15.5 0 1 1 0-31" />
                            <path className="bar" d="M18 2.5a15.5 15.5 0 1 1 0 31a15.5 15.5 0 1 1 0-31" />
                          </svg>
                        ) : null}
                        {item.url ? (
                          <img src={item.url} alt={`Imagem ${item.index + 1} do anúncio`} />
                        ) : (
                          <div className="multi-account-image-placeholder" aria-label={`Gerando imagem ${item.index + 1}`} />
                        )}
                      </div>
                      <figcaption>
                        <strong>Imagem {item.index + 1}</strong>
                        {item.error
                          ? <span className="error-message"> {item.error}</span>
                          : item.loading
                            ? ' Gerando…'
                            : item.cacheHit
                              ? ' Cache.'
                              : ' Gerada.'}
                        {' '}
                        {item.url ? <a href={item.url} target="_blank" rel="noreferrer">Abrir</a> : null}
                      </figcaption>
                    </figure>
                  ))}
                </div>
              ) : null}
              {!multiAccountImagesLoading && !multiAccountImages.length ? (
                <p className="multi-account-image-status">
                  As imagens serão geradas automaticamente após o título e a descrição.
                </p>
              ) : null}
              <div className="multi-account-image-actions">
                <button
                  className="btn ghost"
                  type="button"
                  disabled={multiAccountGenerating
                    || multiAccountImagesLoading
                    || !multiAccountListingMeta?.imagePrompts?.length}
                  onClick={() => generateMultiAccountImages({ ...multiAccountListingMeta, forceNew: true })}
                >
                  {multiAccountImagesLoading
                    ? 'Gerando imagens…'
                    : multiAccountImages.some(item => item.url)
                      ? 'Gerar imagens novamente'
                      : 'Gerar imagens'}
                </button>
                <span>
                  {multiAccountImages.length
                    ? `${multiAccountImages.filter(item => item.url).length}/${multiAccountImages.length} imagens prontas; serão replicadas em todas as lojas.`
                    : 'Até 9 imagens por anúncio, replicadas em todas as lojas.'}
                </span>
              </div>
            </fieldset>
            {multiAccountVariantImages.length ? (
              <fieldset className="multi-account-image-picker">
                <legend>Imagens das variações (kit/cor)</legend>
                <div className="multi-account-variant-images">
                  {multiAccountVariantImages.map(item => (
                    <figure key={item.id} className="multi-account-image-preview">
                      <div className={`multi-account-image-thumb${item.loading ? ' is-loading' : ''}`}>
                        {item.loading ? (
                          <svg className="multi-account-image-progress" viewBox="0 0 36 36" aria-hidden="true">
                            <path className="track" d="M18 2.5a15.5 15.5 0 1 1 0 31a15.5 15.5 0 1 1 0-31" />
                            <path className="bar" d="M18 2.5a15.5 15.5 0 1 1 0 31a15.5 15.5 0 1 1 0-31" />
                          </svg>
                        ) : null}
                        {item.url ? (
                          <img src={item.url} alt={`Variação ${item.optionLabel}`} />
                        ) : (
                          <div className="multi-account-image-placeholder" aria-label={`Gerando ${item.optionLabel}`} />
                        )}
                      </div>
                      <figcaption>
                        <strong>{item.optionLabel}</strong>
                        {item.error
                          ? <span className="error-message"> {item.error}</span>
                          : item.loading
                            ? ' Gerando…'
                            : item.cacheHit
                              ? ' Cache.'
                              : ' Gerada.'}
                      </figcaption>
                    </figure>
                  ))}
                </div>
                {multiAccountVariantImagesLoading ? (
                  <p className="multi-account-image-status">Gerando imagens das variações…</p>
                ) : null}
              </fieldset>
            ) : null}
            <p className="multi-account-listing-images">
              {selectedStores.length === 1
                ? '1 loja selecionada'
                : `${selectedStores.length} lojas selecionadas`}
              {' · '}
              {multiAccountReferenceImages.length === 1
                ? '1 imagem de referência.'
                : `${multiAccountReferenceImages.length} imagens de referência.`}
            </p>
            <div className="modal-actions">
              <button
                className="btn ghost"
                type="button"
                onClick={closeMultiAccountListing}
              >
                Cancelar
              </button>
              <button
                className="btn"
                type="button"
                disabled={!selectedStores.length || storesLoading || multiAccountGenerating || multiAccountVariantImagesLoading || multiAccountImagesLoading}
                title={(multiAccountVariantImagesLoading || multiAccountImagesLoading)
                  ? 'Aguarde as imagens terminarem de gerar'
                  : selectedStores.length
                    ? 'Abrir abas do UpSeller para as lojas selecionadas'
                    : 'Selecione pelo menos uma loja'}
                onClick={() => { void openMultiAccountStores(); }}
              >
                {(multiAccountVariantImagesLoading || multiAccountImagesLoading)
                  ? 'Gerando imagens…'
                  : `Abrir ${selectedStores.length} ${selectedStores.length === 1 ? 'aba' : 'abas'}`}
              </button>
            </div>
          </Modal>,
          document.body,
        )}
        {allowAddKit && !isKit && (
          <button className="icon-button add-kit-button" type="button" onClick={() => onAddKit(product)} aria-label={`Criar kit de ${product.nome || product.sku}`}>
            +
          </button>
        )}
        <button className="icon-button danger-text" type="button" onClick={() => onDelete(product)} aria-label={`Apagar produto ${product.sku}`}>
          ×
        </button>
      </td>
    </tr>
  );
}

export default function ContainerPage({
  containers,
  loadingContainers,
  onContainersChanged,
  onNotice,
  containerId,
  productScope,
  filtersToolbar,
  embedded = false,
  skuPrefix = '',
  codeOrder = 'asc',
  addProductOpen,
  onAddProductOpenChange,
}) {
  const routeParams = useParams();
  const id = containerId !== undefined ? containerId : routeParams.id || null;
  const scope = productScope || (id ? 'container' : 'all');
  const navigate = useNavigate();
  const container = id ? containers.find(item => String(item.id) === String(id)) : null;
  const PageRoot = embedded ? 'section' : 'main';
  const [products, setProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [pageError, setPageError] = useState('');
  const [filter, setFilter] = useState('');
  const [margin, setMargin] = useState(DEFAULT_MARGIN);
  const [marginInput, setMarginInput] = useState(String(DEFAULT_MARGIN));
  const [addBusy, setAddBusy] = useState(false);
  const [productToKit, setProductToKit] = useState(null);
  const [kitBusy, setKitBusy] = useState(false);
  const [draggedProductId, setDraggedProductId] = useState(null);
  const [dropTargetProductId, setDropTargetProductId] = useState(null);
  const [variantLinkBusy, setVariantLinkBusy] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [productToDelete, setProductToDelete] = useState(null);
  const [productDeleteBusy, setProductDeleteBusy] = useState(false);
  const [viewingImages, setViewingImages] = useState(null);
  const [marketFees, setMarketFees] = useState(DEFAULT_FEES);
  const [feesDialogOpen, setFeesDialogOpen] = useState(false);
  const [feesBusy, setFeesBusy] = useState(false);
  const [feesError, setFeesError] = useState('');
  const [visibleMarkets, setVisibleMarkets] = useState(readVisibleMarkets);
  const [marketToAdd, setMarketToAdd] = useState('');
  const categoryPredictionQueueRef = useRef([]);
  const categoryPredictionJobsRef = useRef(new Map());
  const activeCategoryPredictionsRef = useRef(0);
  const pumpCategoryPredictionQueueRef = useRef(null);

  const loadProducts = useCallback(async () => {
    setLoadingProducts(true);
    setPageError('');
    try {
      const allProducts = [];
      let offset = 0;
      while (true) {
        let query = supabase.from('products').select('*');
        if (scope === 'container') query = query.eq('container_id', id);
        if (scope === 'unassigned') query = query.is('container_id', null);
        const { data, error } = await query
          .order('sku', { ascending: true })
          .order('id', { ascending: true })
          .range(offset, offset + PAGE_SIZE - 1);
        if (error) throw new Error(error.message);
        allProducts.push(...(data || []));
        if (!data || data.length < PAGE_SIZE) break;
        offset += PAGE_SIZE;
      }
      let categoryMapLoaded = false;
      try {
        await loadLocalCategoryMap();
        categoryMapLoaded = true;
      } catch (error) {
        console.warn('Não foi possível validar previsões de categoria salvas:', error);
      }
      setProducts(allProducts.map(product => {
        if (!categoryMapLoaded) return product;
        const prediction = readStoredCategoryPrediction(product);
        return prediction
          ? {
            ...product,
            probableCategoryPath: prediction.categoryPath,
            categoryPredictionReferences: prediction.similarListings,
            categoryPredictionSearchSummary: prediction.similarSearchSummary,
            categoryPredictionKey: prediction.key,
            categoryPredictionError: prediction.error,
          }
          : product;
      }));
    } catch (error) {
      setPageError(`Erro ao carregar produtos: ${error.message || String(error)}`);
    } finally {
      setLoadingProducts(false);
    }
  }, [id, scope]);

  useEffect(() => {
    if (scope !== 'container' || container) loadProducts();
  }, [container, loadProducts, scope]);

  useEffect(() => {
    const savedMargin = Number(window.localStorage.getItem(`container-margin-${id || scope}`));
    const nextMargin = Number.isFinite(savedMargin) && savedMargin > 0 && savedMargin < 100
      ? savedMargin
      : DEFAULT_MARGIN;
    setMargin(nextMargin);
    setMarginInput(String(nextMargin));
  }, [id, scope]);

  useEffect(() => {
    window.localStorage.setItem(VISIBLE_MARKETS_STORAGE_KEY, JSON.stringify(visibleMarkets));
  }, [visibleMarkets]);

  useEffect(() => {
    let active = true;
    async function loadMarketplaceFees() {
      try {
        const { data, error } = await supabase
          .from('fees')
          .select('marketplace,com,fix,imp');
        if (error) throw new Error(error.message);
        if (!active) return;

        const loadedFees = { ...DEFAULT_FEES };
        (data || []).forEach(row => {
          const fee = { com: Number(row.com), fix: Number(row.fix), imp: Number(row.imp) };
          if (Number.isFinite(fee.com) && Number.isFinite(fee.fix) && Number.isFinite(fee.imp)) {
            loadedFees[row.marketplace] = fee;
          }
        });
        setMarketFees(loadedFees);
        setFeesError('');
      } catch (error) {
        if (!active) return;
        setFeesError(`Não foi possível carregar as taxas salvas: ${error.message || String(error)}`);
      }
    }

    loadMarketplaceFees();
    return () => {
      active = false;
    };
  }, []);

  const skuVariations = useMemo(() => getSkuVariationMap(products), [products]);
  const costRangesBySku = useMemo(() => {
    if (scope !== 'all') return new Map();
    const costsBySku = new Map();
    products.forEach(product => {
      if (product.parent_product_id != null) return;
      const sku = String(product.sku || '').trim().toLocaleUpperCase('pt-BR');
      if (!sku) return;
      const summary = costsBySku.get(sku) || { costs: [], count: 0 };
      summary.count += 1;
      if (product.custo != null && !(typeof product.custo === 'string' && !product.custo.trim())) {
        const cost = Number(product.custo);
        if (Number.isFinite(cost)) summary.costs.push(cost);
      }
      costsBySku.set(sku, summary);
    });

    const ranges = new Map();
    costsBySku.forEach(({ costs, count }, sku) => {
      if (count < 2) return;
      const { min, max } = costs.length
        ? costs.reduce(
          (range, cost) => ({ min: Math.min(range.min, cost), max: Math.max(range.max, cost) }),
          { min: Infinity, max: -Infinity },
        )
        : { min: null, max: null };
      ranges.set(sku, { min, max, count, costCount: costs.length });
    });
    return ranges;
  }, [products, scope]);

  const productGroups = useMemo(() => {
    const productsById = new Map(products.map(product => [String(product.id), product]));
    const childrenByParent = new Map();
    const manualVariantsByParent = getManualVariantGroups(products);
    products.forEach(product => {
      if (product.parent_product_id == null) return;
      const parentId = String(product.parent_product_id);
      const children = childrenByParent.get(parentId) || [];
      children.push(product);
      childrenByParent.set(parentId, children);
    });
    const parentsWithKits = new Set(
      products
        .filter(product => product.parent_product_id != null && product.kit_quantity != null)
        .map(product => String(product.parent_product_id)),
    );
    const getRelatedProducts = product => {
      const familyProduct = product.parent_product_id != null
        ? productsById.get(String(product.parent_product_id)) || product
        : product;
      const colorFamily = skuVariations.get(String(familyProduct.id));
      const familyMembers = [...new Map([
        ...(colorFamily?.members || [familyProduct]),
        ...(manualVariantsByParent.get(String(familyProduct.id)) || []),
      ].map(member => [String(member.id), member])).values()];
      const candidates = new Map([[String(product.id), product]]);
      familyMembers.forEach(member => {
        candidates.set(String(member.id), member);
        (childrenByParent.get(String(member.id)) || []).forEach(child => {
          candidates.set(String(child.id), child);
        });
      });
      return [...candidates.values()];
    };
    const getListingType = product => {
      const familyProduct = product.parent_product_id != null
        ? productsById.get(String(product.parent_product_id)) || product
        : product;
      const skuFamily = skuVariations.get(String(familyProduct.id));
      const familyMembers = [...new Map([
        ...(skuFamily?.members || [familyProduct]),
        ...(manualVariantsByParent.get(String(familyProduct.id)) || []),
      ].map(member => [String(member.id), member])).values()];
      const hasSkuFamily = Boolean(
        skuFamily || manualVariantsByParent.get(String(familyProduct.id))?.length,
      );
      const hasQuantity = familyMembers.some(member => parentsWithKits.has(String(member.id)));
      if (hasSkuFamily && hasQuantity) return 'attributes';
      if (hasSkuFamily) return 'attributes';
      if (hasQuantity) return 'quantity';
      return 'simple';
    };
    const query = filter.trim().toLocaleLowerCase('pt-BR');
    const matches = product =>
      `${product.nome || ''} ${product.sku || ''}`.toLocaleLowerCase('pt-BR').includes(query)
      && matchesSkuPrefix(product.sku, skuPrefix);
    const direction = codeOrder === 'desc' ? -1 : 1;
    const sortedProducts = [...products].sort((left, right) => compareProductsByCode(left, right, direction));
    const skuGroupKey = product => {
      const sku = String(product.sku || '').trim().toLocaleUpperCase('pt-BR');
      return sku || `product:${product.id}`;
    };
    const uniqueBySku = items => {
      const unique = new Map();
      items.forEach(product => {
        const key = skuGroupKey(product);
        if (!unique.has(key)) unique.set(key, product);
      });
      return [...unique.values()];
    };
    const productsBySku = new Map();
    if (scope === 'all') {
      products
        .filter(product => product.parent_product_id == null)
        .forEach(product => {
          const key = skuGroupKey(product);
          const sameSkuProducts = productsBySku.get(key) || [];
          sameSkuProducts.push(product);
          productsBySku.set(key, sameSkuProducts);
        });
    }
    const groupedProductsFor = product => (
      scope === 'all'
        ? productsBySku.get(skuGroupKey(product)) || [product]
        : [product]
    );
    const matchesGroup = product => groupedProductsFor(product).some(matches);

    const colorFamiliesByRoot = new Map();
    const colorRootByProductId = new Map();
    const seenColorFamilies = new Set();
    skuVariations.forEach(variation => {
      const familyKey = variation.baseSku.toLocaleUpperCase('pt-BR');
      if (seenColorFamilies.has(familyKey)) return;
      seenColorFamilies.add(familyKey);

      const membersById = new Map(
        variation.members.map(member => [String(member.id), member]),
      );
      const members = [...membersById.values()];
      const rootProduct = members.find(member =>
        String(member.sku || '').trim().toLocaleUpperCase('pt-BR') === familyKey,
      ) || [...members].sort((left, right) => {
        const leftLetter = skuVariations.get(String(left.id))?.letter || '';
        const rightLetter = skuVariations.get(String(right.id))?.letter || '';
        return leftLetter.localeCompare(rightLetter, 'pt-BR')
          || compareProductsByCode(left, right, direction);
      })[0];
      if (!rootProduct) return;

      const rootId = String(rootProduct.id);
      const familyMembers = scope === 'all' ? uniqueBySku(members) : members;
      const colorMembers = familyMembers
        .filter(member => String(member.id) !== rootId)
        .filter(member => scope !== 'all' || skuGroupKey(member) !== skuGroupKey(rootProduct))
        .sort((left, right) => {
          const leftLetter = skuVariations.get(String(left.id))?.letter || '';
          const rightLetter = skuVariations.get(String(right.id))?.letter || '';
          return leftLetter.localeCompare(rightLetter, 'pt-BR')
            || compareProductsByCode(left, right, direction);
        });
      colorFamiliesByRoot.set(rootId, { product: rootProduct, colorMembers });
      members.forEach(member => colorRootByProductId.set(String(member.id), rootId));
    });

    if (scope !== 'container') {
      const groups = [];
      const handledFamilies = new Set();
      const productsToShow = scope === 'all'
        ? sortedProducts.filter(product => product.parent_product_id == null)
        : sortedProducts;
      (scope === 'all' ? uniqueBySku(productsToShow) : productsToShow).forEach(product => {
        const productId = String(product.id);
        const rootId = colorRootByProductId.get(productId)
          || (manualVariantsByParent.has(productId) ? productId : null);
        if (!rootId) {
          if (matchesGroup(product)) {
            groups.push({
              product,
              kits: [],
              colorVariants: [],
              groupedProducts: groupedProductsFor(product),
              skuVariation: skuVariations.get(String(product.id)),
              listingType: getListingType(product),
              relatedProducts: getRelatedProducts(product),
            });
          }
          return;
        }
        if (handledFamilies.has(rootId)) return;
        handledFamilies.add(rootId);

        const colorFamily = colorFamiliesByRoot.get(rootId);
        const familyProduct = colorFamily?.product || productsById.get(rootId);
        const familyMembers = [
          ...(colorFamily?.colorMembers || []).map(variant => ({ product: variant, manual: false })),
          ...(manualVariantsByParent.get(rootId) || []).map(variant => ({ product: variant, manual: true })),
        ];
        const matchingVariants = familyMembers.filter(({ product: variant }) => matchesGroup(variant));
        if (!matchesGroup(familyProduct) && matchingVariants.length === 0) return;
        groups.push({
          product: familyProduct,
          kits: [],
          colorVariants: matchingVariants.map(({ product: variant, manual }) => ({
            product: variant,
            kits: [],
            colorVariants: [],
            groupedProducts: groupedProductsFor(variant),
            skuVariation: skuVariations.get(String(variant.id)),
            isManualVariant: manual,
            manualVariantParentSku: manual ? familyProduct.sku : undefined,
            listingType: getListingType(variant),
            relatedProducts: getRelatedProducts(variant),
          })),
          groupedProducts: groupedProductsFor(familyProduct),
          skuVariation: skuVariations.get(rootId),
          listingType: getListingType(familyProduct),
          relatedProducts: getRelatedProducts(familyProduct),
        });
      });
      return groups.sort((left, right) => compareProductsByCode(left.product, right.product, direction));
    }

    const productIds = new Set(sortedProducts.map(product => String(product.id)));
    const kitsByParent = new Map();
    sortedProducts.forEach(product => {
      if (
        product.parent_product_id == null
        || product.kit_quantity == null
        || !productIds.has(String(product.parent_product_id))
      ) return;
      const parentId = String(product.parent_product_id);
      const kits = kitsByParent.get(parentId) || [];
      kits.push(product);
      kitsByParent.set(parentId, kits);
    });
    return sortedProducts
      .filter(product => !product.parent_product_id
        && (!colorRootByProductId.has(String(product.id))
          || colorRootByProductId.get(String(product.id)) === String(product.id)))
      .map(product => {
        const kits = kitsByParent.get(String(product.id)) || [];
        const matchingKits = kits
          .filter(matches)
          .map(kit => ({
            product: kit,
            relatedProducts: getRelatedProducts(kit),
          }));
        const productMatches = matches(product);
        const colorFamily = colorFamiliesByRoot.get(String(product.id));
        const familyMembers = [
          ...(colorFamily?.colorMembers || []).map(variant => ({ product: variant, manual: false })),
          ...(manualVariantsByParent.get(String(product.id)) || [])
            .map(variant => ({ product: variant, manual: true })),
        ];
        const colorVariants = familyMembers
          .map(({ product: variant, manual }) => {
            const variantKits = kitsByParent.get(String(variant.id)) || [];
            const matchingVariantKits = variantKits
              .filter(matches)
              .map(kit => ({
                product: kit,
                relatedProducts: getRelatedProducts(kit),
              }));
            return {
              product: variant,
              kits: matchingVariantKits,
              colorVariants: [],
              skuVariation: skuVariations.get(String(variant.id)),
              isManualVariant: manual,
              manualVariantParentSku: manual ? product.sku : undefined,
              listingType: getListingType(variant),
              relatedProducts: getRelatedProducts(variant),
              visible: matches(variant) || matchingVariantKits.length > 0,
            };
          })
          .filter(variant => variant.visible);
        return {
          product,
          kits: matchingKits,
          colorVariants,
          skuVariation: skuVariations.get(String(product.id)),
          listingType: getListingType(product),
          relatedProducts: getRelatedProducts(product),
          productMatches,
          visible: productMatches || matchingKits.length > 0 || colorVariants.length > 0,
        };
      })
      .filter(group => group.visible);
  }, [codeOrder, filter, products, scope, skuPrefix, skuVariations]);
  const kitCount = products.filter(product => product.kit_quantity != null).length;
  const productCount = products.length - kitCount;
  const createdListingCount = products.filter(product => product.listing_created).length;
  const containerCompletion = products.length
    ? Math.round((createdListingCount / products.length) * 100)
    : 0;

  const runCategoryPredictionJob = useCallback(async job => {
    let result;
    try {
      const prediction = await requestCategoryPath(
        job.title,
        job.description,
        job.categoryMap,
        job.imageUrls,
      );
      saveCategoryPrediction(job.key, prediction);
      result = {
        ...prediction,
        error: prediction.categoryPath.length
          ? ''
          : 'Não foi possível confirmar uma categoria com confiança suficiente.',
        success: true,
      };
    } catch (error) {
      result = {
        categoryPath: [],
        error: error.message || 'Não foi possível calcular a categoria provável.',
        success: false,
      };
    }

    job.resolve(result);
  }, []);

  const pumpCategoryPredictionQueue = useCallback(() => {
    while (
      activeCategoryPredictionsRef.current < 2
      && categoryPredictionQueueRef.current.length
    ) {
      const job = categoryPredictionQueueRef.current.shift();
      job.status = 'running';
      activeCategoryPredictionsRef.current += 1;
      void runCategoryPredictionJob(job).finally(() => {
        activeCategoryPredictionsRef.current -= 1;
        categoryPredictionJobsRef.current.delete(job.key);
        pumpCategoryPredictionQueueRef.current?.();
      });
    }
  }, [runCategoryPredictionJob]);
  pumpCategoryPredictionQueueRef.current = pumpCategoryPredictionQueue;

  const predictCategoryForProduct = useCallback(async (product, options = {}) => {
    const title = String(options.title ?? product.nome ?? '').trim();
    const description = String(options.description ?? product.descricao ?? '').trim();
    const imagePaths = [product.img_path, product.img_path_secondary].filter(Boolean);
    const imageUrls = imagePaths.map(publicImageUrl);
    const updateProduct = (result, key = '') => {
      setProducts(current => current.map(item => String(item.id) === String(product.id)
        ? {
          ...item,
          categoryPredictionKey: key,
          probableCategoryPath: result.categoryPath,
          categoryPredictionReferences: result.similarListings || [],
          categoryPredictionSearchSummary: result.similarSearchSummary || '',
          categoryPredictionError: result.error,
          categoryPredictionLoading: false,
        }
        : item));
    };
    const persistPrediction = async (result, key) => {
      const currentImagePaths = [product.img_path, product.img_path_secondary].filter(Boolean);
      const matchesProduct = title === String(product.nome ?? '').trim()
        && description === String(product.descricao ?? '').trim()
        && imagePaths.length === currentImagePaths.length
        && imagePaths.every((path, index) => path === currentImagePaths[index]);
      if (!result.success || !product.id || !matchesProduct) {
        updateProduct(result, key);
        return result;
      }

      try {
        const categoryPrediction = createCategoryPredictionRecord(
          title,
          description,
          result,
          imagePaths,
        );
        const { error } = await supabase
          .from('products')
          .update({ category_prediction: categoryPrediction })
          .eq('id', product.id);
        if (error) throw error;
        updateProduct(result, key);
        return result;
      } catch (error) {
        const failedSave = {
          ...result,
          error: `Categoria calculada, mas não salva no banco: ${error.message || String(error)}`,
        };
        updateProduct(failedSave, key);
        return failedSave;
      }
    };

    if (!title) {
      const result = {
        categoryPath: [],
        error: 'O produto não tem nome para classificar.',
        success: false,
      };
      updateProduct(result);
      return result;
    }

    try {
      const categoryMap = await loadLocalCategoryMap();
      const key = getCategoryPredictionKey(title, description, imagePaths);
      const cached = getCachedCategoryPrediction(key);
      if (cached) {
        return persistPrediction(cached, key);
      }

      let job = categoryPredictionJobsRef.current.get(key);
      if (!job) {
        let resolve;
        const promise = new Promise(resolvePromise => {
          resolve = resolvePromise;
        });
        job = {
          key,
          title,
          description,
          categoryMap,
          imageUrls,
          productId: product.id,
          promise,
          resolve,
          status: 'queued',
        };
        categoryPredictionJobsRef.current.set(key, job);
        if (options.priority) categoryPredictionQueueRef.current.unshift(job);
        else categoryPredictionQueueRef.current.push(job);
      } else if (options.priority && job.status === 'queued') {
        const queuedIndex = categoryPredictionQueueRef.current.indexOf(job);
        if (queuedIndex >= 0) {
          categoryPredictionQueueRef.current.splice(queuedIndex, 1);
          categoryPredictionQueueRef.current.unshift(job);
        }
      }

      setProducts(current => current.map(item => String(item.id) === String(product.id)
        ? {
          ...item,
          categoryPredictionKey: key,
          categoryPredictionLoading: true,
          categoryPredictionError: '',
        }
        : item));
      pumpCategoryPredictionQueueRef.current?.();
      const result = await job.promise;
      return persistPrediction(result, key);
    } catch (error) {
      const result = {
        categoryPath: [],
        error: error.message || 'Não foi possível calcular a categoria provável.',
        success: false,
      };
      updateProduct(result);
      return result;
    }
  }, []);

  async function createAd(product, values, relatedProducts = [], skuVariation = null) {
    if (!Array.isArray(values.referenceImages) || !values.referenceImages.length) {
      onNotice('Selecione pelo menos uma área da imagem que mostre o produto.', 'error');
      return false;
    }
    if (!Number.isFinite(values.price) || values.price <= 0) {
      onNotice('Informe um preço de venda Shopee válido antes de criar o anúncio.', 'error');
      return false;
    }

    const listingPrice = getUpsellerListingPrice(values.price);
    const promotionPrice = getUpsellerPromotionPrice(values.price);
    if (
      !Number.isFinite(listingPrice)
      || listingPrice <= 0
      || listingPrice > 999999.99
      || !Number.isFinite(promotionPrice)
      || promotionPrice <= 0
      || promotionPrice > 999999.99
    ) {
      onNotice('O preço calculado para o anúncio está fora do limite aceito pelo UpSeller.', 'error');
      return false;
    }

    const relatedProductMap = new Map([[String(product.id), product]]);
    relatedProducts.forEach(relatedProduct => {
      relatedProductMap.set(String(relatedProduct.id), relatedProduct);
    });
    const candidateProductsBySku = new Map();
    relatedProductMap.forEach(candidate => {
      const skuKey = String(candidate.sku || '').trim().toLocaleUpperCase('pt-BR');
      if (!skuKey) return;
      const current = candidateProductsBySku.get(skuKey);
      if (!current || String(candidate.id) === String(product.id)) {
        candidateProductsBySku.set(skuKey, candidate);
      }
    });
    const candidateProducts = [...candidateProductsBySku.values()];
    if (candidateProducts.length > 20) {
      onNotice('A família contém mais de 20 produtos ou kits. Reduza as opções relacionadas antes de pedir a classificação por IA.', 'error');
      return false;
    }
    const getCandidateShopeePrice = candidate => {
      if (String(candidate.id) === String(product.id)) return values.price;

      const savedPrice = parseAmount(candidate.shopee);
      if (savedPrice !== null && savedPrice > 0) return savedPrice;

      const cost = parseAmount(candidate.custo);
      if (cost === null) return null;
      const calculation = calculateProduct({
        ...candidate,
        custo: cost,
        shopee: null,
        margens: { ...candidate.margens, shopee: margin },
      }, 'shopee', marketFees);
      return Number.isFinite(calculation.price) && calculation.price > 0
        ? calculation.price
        : null;
    };
    const skuFamily = skuVariation && Array.isArray(skuVariation.members)
      ? {
        type: 'color',
        baseSku: String(skuVariation.baseSku || ''),
        skus: [...new Set(skuVariation.members.map(member => String(member.sku || '').trim()).filter(Boolean))],
      }
      : null;

    const opened = window.open('about:blank', '_blank');
    if (!opened) {
      onNotice('O navegador bloqueou a nova guia do UpSeller. Permita pop-ups para este site.', 'error');
      return false;
    }
    opened.opener = null;

    const temporaryImagePaths = [];
    try {
      let preferredCategoryPath = [];
      let categoryPredictionError = '';
      let categoryPredictionReferences = [];
      let categoryPredictionSearchSummary = '';
      try {
        const productTitle = values.title.trim() || product.nome || '';
        const productDescription = values.description.trim() || product.descricao || '';
        onNotice('Aguardando o cálculo da categoria antes de abrir o UpSeller…');
        const prediction = await predictCategoryForProduct(product, {
          title: productTitle,
          description: productDescription,
          priority: true,
        });
        preferredCategoryPath = prediction.categoryPath;
        categoryPredictionReferences = prediction.similarListings || [];
        categoryPredictionSearchSummary = prediction.similarSearchSummary || '';
        categoryPredictionError = prediction.error;
        if (preferredCategoryPath.length && categoryPredictionError) {
          onNotice(categoryPredictionError, 'error');
        } else if (!preferredCategoryPath.length) {
          if (categoryPredictionError) {
            onNotice(
              `Não foi possível calcular a categoria antes de abrir; o UpSeller fará a busca normal. ${categoryPredictionError}`,
              'error',
            );
          } else {
            onNotice('Não achei uma categoria provável; o UpSeller fará a busca normal.');
          }
        }
      } catch (error) {
        categoryPredictionError = error.message || 'Não foi possível calcular a categoria provável.';
        onNotice(`Pré-classificação indisponível: ${categoryPredictionError} A busca seguirá no UpSeller.`, 'error');
      }
      setProducts(current => current.map(item => item.id === product.id
        ? {
          ...item,
          probableCategoryPath: preferredCategoryPath,
          categoryPredictionReferences,
          categoryPredictionSearchSummary,
          categoryPredictionError,
          categoryPredictionLoading: false,
        }
        : item));

      const referenceImageUrls = [];
      let imageReferenceFingerprint = null;
      try {
        imageReferenceFingerprint = await fingerprintReferenceImages(values.referenceImages);
      } catch (error) {
        onNotice(
          `Não foi possível preparar o reaproveitamento das imagens; esta solicitação seguirá sem cache. ${error.message || ''}`,
          'error',
        );
      }
      for (const referenceImage of values.referenceImages) {
        const uploaded = await uploadReferenceCrop(referenceImage);
        temporaryImagePaths.push(uploaded.path);
        referenceImageUrls.push(uploaded.url);
      }

      const payload = {
        title: values.title,
        description: values.description,
        price: values.price,
        listingPrice,
        promotionPrice,
        sku: product.sku || '',
        preferredCategoryPath,
        images: referenceImageUrls,
        imageReferenceFingerprint,
        temporaryImagePaths,
        skuFamily,
        relatedProducts: candidateProducts.map(candidate => {
          const shopeePrice = getCandidateShopeePrice(candidate);
          const variantListingPrice = getUpsellerListingPrice(shopeePrice);
          const variantPromotionPrice = getUpsellerPromotionPrice(shopeePrice);
          return {
            sku: String(candidate.sku || ''),
            title: String(candidate.nome || candidate.sku || ''),
            description: String(candidate.descricao || ''),
            image: candidate.img_path || candidate.img_path_secondary
              ? publicImageUrl(candidate.img_path || candidate.img_path_secondary)
              : '',
            parentSku: candidate.parent_product_id != null && candidate.kit_quantity != null
              ? products.find(item => String(item.id) === String(candidate.parent_product_id))?.sku || null
              : null,
            manuallyLinked: candidate.parent_product_id != null && candidate.kit_quantity == null,
            kitQuantity: candidate.parent_product_id != null
              && candidate.kit_quantity != null
              && Number.isFinite(Number(candidate.kit_quantity))
              && Number.isInteger(Number(candidate.kit_quantity))
              && Number(candidate.kit_quantity) >= 1
              && Number(candidate.kit_quantity) <= 10000
              ? Number(candidate.kit_quantity)
              : null,
            listingPrice: Number.isFinite(variantListingPrice)
              && variantListingPrice > 0
              && variantListingPrice <= 999999.99
              ? variantListingPrice
              : null,
            promotionPrice: Number.isFinite(variantPromotionPrice)
              && variantPromotionPrice > 0
              && variantPromotionPrice <= 999999.99
              ? variantPromotionPrice
              : null,
          };
        }),
        supabaseUrl: SUPABASE_URL,
        supabaseAnonKey: SUPABASE_KEY,
      };
      const url = new URL('https://app.upseller.com/pt/products/shopee/create');
      url.hash = new URLSearchParams({ 'zem-listing': JSON.stringify(payload) }).toString();
      opened.location.replace(url.href);
      const categoryMessage = preferredCategoryPath.length
        ? `Categoria provável: ${preferredCategoryPath.join(' > ')}.`
        : 'A categoria será classificada diretamente nas opções do UpSeller.';
      onNotice(`UpSeller aberto. ${categoryMessage} Gerando título, descrição e nove imagens.`);
      return true;
    } catch (error) {
      opened.close();
      const cleanupErrors = await removeImages(temporaryImagePaths);
      const cleanupWarning = cleanupErrors.length
        ? ` Não consegui remover os recortes temporários: ${cleanupErrors.join('; ')}.`
        : '';
      onNotice(`${error.message || 'Não consegui preparar as imagens selecionadas.'}${cleanupWarning}`, 'error');
      return false;
    }
  }

  async function savePrice(product, price) {
    const { error } = await supabase.from('products').update({ shopee: price }).eq('id', product.id);
    if (error) {
      onNotice(`Não foi possível salvar o preço: ${error.message}`, 'error');
      return false;
    }
    setProducts(current => current.map(item => item.id === product.id ? { ...item, shopee: price } : item));
    return true;
  }

  async function saveProductField(product, field, value) {
    const { error } = await supabase
      .from('products')
      .update({ [field]: value })
      .eq('id', product.id);
    if (error) {
      const fieldName = {
        nome: 'o nome',
        sku: 'o SKU',
        custo: 'o custo',
        descricao: 'a descrição',
        listing_created: 'o status de anúncio',
      }[field] || field;
      onNotice(`Não foi possível salvar ${fieldName}: ${error.message}`, 'error');
      return false;
    }
    setProducts(current => current
      .map(item => item.id === product.id
        ? {
          ...item,
          [field]: value,
          ...(field === 'nome' || field === 'descricao'
            ? {
              categoryPredictionKey: '',
              probableCategoryPath: undefined,
              categoryPredictionReferences: [],
              categoryPredictionSearchSummary: '',
              categoryPredictionError: '',
              categoryPredictionLoading: false,
            }
            : {}),
        }
        : item)
      .sort((a, b) => String(a.sku).localeCompare(String(b.sku))));
    const successMessage = field === 'listing_created'
      ? (value ? 'Item marcado como anúncio criado.' : 'Marcação de anúncio removida.')
      : `${{ nome: 'Nome', sku: 'SKU', custo: 'Custo', descricao: 'Descrição' }[field] || field} atualizado.`;
    onNotice(successMessage);
    return true;
  }

  async function saveProductMargin(product, percent) {
    const simulated = calculateProduct({
      ...product,
      shopee: null,
      margens: { ...product.margens, shopee: percent },
    }, 'shopee', marketFees);
    if (!Number.isFinite(simulated.price)) {
      onNotice('Não foi possível calcular um preço para essa porcentagem.', 'error');
      return false;
    }

    const margens = { ...product.margens, shopee: percent };
    const { error } = await supabase
      .from('products')
      .update({ shopee: simulated.price, margens })
      .eq('id', product.id);
    if (error) {
      onNotice(`Não foi possível salvar a porcentagem: ${error.message}`, 'error');
      return false;
    }

    setProducts(current => current.map(item => item.id === product.id
      ? { ...item, shopee: simulated.price, margens }
      : item));
    onNotice('Porcentagem e preço Shopee atualizados.');
    return true;
  }

  async function saveMarketplaceFees(records) {
    setFeesBusy(true);
    try {
      const { error } = await supabase
        .from('fees')
        .upsert(records, { onConflict: 'marketplace' });
      if (error) throw new Error(error.message);

      setMarketFees(current => ({
        ...current,
        ...Object.fromEntries(records.map(record => [
          record.marketplace,
          { com: record.com, fix: record.fix, imp: record.imp },
        ])),
      }));
      setFeesError('');
      onNotice('Taxas dos marketplaces atualizadas.');
      return true;
    } catch (error) {
      onNotice(`Não foi possível salvar as taxas: ${error.message || String(error)}`, 'error');
      return false;
    } finally {
      setFeesBusy(false);
    }
  }

  function addMarketplace(event) {
    const market = event.target.value;
    if (!market) return;
    setVisibleMarkets(current => current.includes(market) ? current : [...current, market]);
    setMarketToAdd('');
  }

  function hideMarketplace(market) {
    setVisibleMarkets(current => current.filter(key => key !== market));
  }

  async function saveNewProduct(values) {
    setAddBusy(true);
    try {
      let imagePath = null;
      if (values.imageBlob) imagePath = await uploadImage(values.imageBlob);
      const { data, error } = await supabase
        .from('products')
        .insert({
          container_id: id,
          nome: values.nome,
          descricao: values.descricao,
          sku: values.sku,
          custo: values.custo,
          shopee: null,
          img_path: imagePath,
          margens: { tiktok: DEFAULT_MARGIN, shopee: DEFAULT_MARGIN, ml: DEFAULT_MARGIN },
        })
        .select()
        .single();
      if (error) {
        if (imagePath) {
          const failures = await removeImages([imagePath]);
          if (failures.length) throw new Error(`Não foi possível salvar o produto: ${error.message}. Falha ao remover imagem: ${failures.join('; ')}`);
        }
        throw new Error(`Não foi possível salvar o produto: ${error.message}`);
      }
      setProducts(current => [...current, data].sort((a, b) => String(a.sku).localeCompare(String(b.sku))));
      onNotice('Produto adicionado.');
      return true;
    } catch (error) {
      onNotice(error.message || String(error), 'error');
      return false;
    } finally {
      setAddBusy(false);
    }
  }

  async function saveManualVariantParent(product, parentProduct) {
    if (variantLinkBusy) return false;
    if (scope !== 'container' || !id) {
      onNotice('A associação manual só está disponível dentro de um contêiner.', 'error');
      return false;
    }

    const currentProduct = products.find(item => String(item.id) === String(product.id));
    const currentParent = parentProduct
      ? products.find(item => String(item.id) === String(parentProduct.id))
      : null;
    if (
      !currentProduct
      || String(currentProduct.container_id) !== String(id)
      || currentProduct.kit_quantity != null
    ) {
      onNotice('Este item não pode ser associado como variação.', 'error');
      return false;
    }
    if (parentProduct && (
      !currentParent
      || String(currentParent.container_id) !== String(id)
      || currentParent.parent_product_id != null
      || currentParent.kit_quantity != null
      || String(currentParent.id) === String(currentProduct.id)
    )) {
      onNotice('Solte o item sobre um produto base válido do mesmo contêiner.', 'error');
      return false;
    }
    if (products.some(item =>
      String(item.parent_product_id) === String(currentProduct.id))) {
      onNotice('Desvincule primeiro os itens que já dependem deste produto.', 'error');
      return false;
    }
    if (
      parentProduct
      && String(currentProduct.parent_product_id) === String(currentParent.id)
    ) {
      return true;
    }

    setVariantLinkBusy(true);
    try {
      let query = supabase
        .from('products')
        .update({ parent_product_id: currentParent?.id || null })
        .eq('id', currentProduct.id)
        .eq('container_id', id);
      query = currentProduct.parent_product_id == null
        ? query.is('parent_product_id', null)
        : query.eq('parent_product_id', currentProduct.parent_product_id);

      const { data, error } = await query.select().single();
      if (error) throw new Error(error.message);

      setProducts(current => current.map(item =>
        String(item.id) === String(currentProduct.id)
          ? { ...item, ...data }
          : item));
      onNotice(parentProduct
        ? `${currentProduct.sku} vinculado manualmente a ${currentParent.sku}.`
        : `${currentProduct.sku} desvinculado do produto base.`);
      return true;
    } catch (error) {
      onNotice(`Não foi possível salvar a associação: ${error.message || String(error)}`, 'error');
      return false;
    } finally {
      setVariantLinkBusy(false);
    }
  }

  async function handleProductDrop(targetProduct, sourceId) {
    setDropTargetProductId(null);
    const sourceProduct = products.find(item => String(item.id) === String(sourceId));
    if (!sourceProduct) {
      onNotice('Não consegui identificar o item arrastado.', 'error');
      return;
    }
    await saveManualVariantParent(sourceProduct, targetProduct);
  }

  async function saveNewKit(product, values) {
    setKitBusy(true);
    try {
      const productMargin = product.shopee == null
        ? margin
        : calculateProduct(product, 'shopee', marketFees).margin;
      const margens = {
        tiktok: margin,
        shopee: productMargin,
        ml: margin,
      };
      const shopee = calculateProduct({
        custo: values.custo,
        shopee: null,
        margens,
      }, 'shopee', marketFees);
      if (!Number.isFinite(shopee.price)) {
        throw new Error('Não foi possível calcular o preço Shopee para este kit.');
      }

      const { data, error } = await supabase
        .from('products')
        .insert({
          container_id: id,
          parent_product_id: product.id,
          kit_quantity: values.kitQuantity,
          nome: values.nome,
          sku: values.sku,
          custo: values.custo,
          shopee: shopee.price,
          img_path: null,
          margens,
        })
        .select()
        .single();
      if (error) throw new Error(`Não foi possível criar o kit: ${error.message}`);

      setProducts(current => [...current, data]);
      setProductToKit(null);
      onNotice(`Kit criado. O preço Shopee foi calculado com margem de ${productMargin.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%.`);
      return true;
    } catch (error) {
      onNotice(error.message || String(error), 'error');
      return false;
    } finally {
      setKitBusy(false);
    }
  }

  async function deleteProduct() {
    const product = productToDelete;
    if (!product) return;
    setProductDeleteBusy(true);
    const removedProducts = products.filter(item =>
      item.id === product.id || String(item.parent_product_id) === String(product.id));
    const { error } = await supabase.from('products').delete().eq('id', product.id);
    if (error) {
      onNotice(`Não foi possível apagar o produto: ${error.message}`, 'error');
      setProductDeleteBusy(false);
      return;
    }
    setProducts(current => current.filter(item => !removedProducts.some(removed => removed.id === item.id)));
    setProductToDelete(null);
    setProductDeleteBusy(false);
    const imagePaths = removedProducts.flatMap(item => [item.img_path, item.img_path_secondary]).filter(Boolean);
    if (imagePaths.length) {
      const failures = await removeImages(imagePaths);
      if (failures.length) onNotice(`Produto apagado, mas não foi possível limpar a imagem: ${failures.join('; ')}`, 'error');
    }
  }

  async function deleteContainer() {
    setDeleteBusy(true);
    const { data: imageRows, error: imagesError } = await supabase
      .from('products')
      .select('img_path,img_path_secondary')
      .eq('container_id', id);
    if (imagesError) {
      setDeleteBusy(false);
      onNotice(`Não foi possível listar as imagens do contêiner: ${imagesError.message}`, 'error');
      return;
    }

    const { error } = await supabase.from('containers').delete().eq('id', id);
    if (error) {
      setDeleteBusy(false);
      onNotice(`Não foi possível apagar o contêiner: ${error.message}`, 'error');
      return;
    }

    const failures = await removeImages(
      (imageRows || []).flatMap(row => [row.img_path, row.img_path_secondary]),
    );
    setDeleteBusy(false);
    setDeleteOpen(false);
    await onContainersChanged();
    navigate('/produtos');
    if (failures.length) {
      onNotice(`Contêiner apagado, mas algumas imagens não puderam ser removidas: ${failures.join('; ')}`, 'error');
    } else {
      onNotice('Contêiner e produtos associados apagados.');
    }
  }

  function commitMargin() {
    const parsed = Number(marginInput);
    if (!Number.isFinite(parsed) || parsed <= 0 || parsed >= 100) {
      setMarginInput(String(margin));
      return;
    }
    setMargin(parsed);
    window.localStorage.setItem(`container-margin-${id || scope}`, String(parsed));
  }

  function renderProductGroup(group, indentLevel = 0) {
    const {
      product,
      kits,
      colorVariants,
      skuVariation,
      isManualVariant = false,
      manualVariantParentSku,
      listingType,
      relatedProducts,
    } = group;
    const productId = String(product.id);
    const hasChildProducts = products.some(item =>
      String(item.parent_product_id) === productId);
    const canDropProduct = scope === 'container'
      && product.parent_product_id == null
      && product.kit_quantity == null
      && !variantLinkBusy;
    const canDragProduct = scope === 'container'
      && product.kit_quantity == null
      && !hasChildProducts
      && !variantLinkBusy;
    const groupedProducts = group.groupedProducts || [product];
    const groupedProductNames = [...new Set(
      [product.nome, ...groupedProducts.map(item => item.nome)]
        .map(name => String(name || '').trim())
        .filter(Boolean),
    )];
    const costRange = costRangesBySku.get(
      String(product.sku || '').trim().toLocaleUpperCase('pt-BR'),
    );
    return (
      <Fragment key={product.id}>
        <ProductRow
          product={product}
          margin={margin}
          fees={marketFees}
          visibleMarkets={visibleMarkets}
          costRange={costRange}
          groupedProductCount={groupedProducts.length}
          groupedProductNames={groupedProductNames}
          hasVariants={kits.length > 0}
          indentLevel={indentLevel}
          skuVariation={skuVariation}
          isManualVariant={isManualVariant}
          manualVariantParentSku={manualVariantParentSku}
          canDragProduct={canDragProduct}
          isDraggingProduct={draggedProductId === productId}
          isDropTarget={canDropProduct
            && draggedProductId != null
            && draggedProductId !== productId
            && dropTargetProductId === productId}
          onStartProductDrag={() => setDraggedProductId(productId)}
          onEndProductDrag={() => {
            setDraggedProductId(null);
            setDropTargetProductId(null);
          }}
          onDragOverProduct={() => setDropTargetProductId(productId)}
          onDropProduct={canDropProduct ? handleProductDrop : undefined}
          onUnlinkManualVariant={isManualVariant
            ? variant => saveManualVariantParent(variant, null)
            : undefined}
          listingType={listingType}
          relatedProducts={relatedProducts}
          allowAddKit={scope === 'container'}
          onSavePrice={savePrice}
          onSaveField={saveProductField}
          onSaveMargin={saveProductMargin}
          onNotice={onNotice}
          onDelete={setProductToDelete}
          onViewImages={setViewingImages}
          onAddKit={setProductToKit}
          onCreateAd={createAd}
          onPredictCategory={predictCategoryForProduct}
          showListingStatus={scope === 'container'}
        />
        {kits.map(({ product: kit, relatedProducts: kitRelatedProducts }) => (
          <ProductRow
            key={kit.id}
            product={kit}
            margin={margin}
            fees={marketFees}
            visibleMarkets={visibleMarkets}
            isKit
            indentLevel={indentLevel + 1}
            skuVariation={skuVariation}
            listingType={listingType}
            relatedProducts={kitRelatedProducts}
            displayImagePath={product.img_path}
            displaySecondaryImagePath={product.img_path_secondary}
            onSavePrice={savePrice}
            onSaveField={saveProductField}
            onSaveMargin={saveProductMargin}
            onNotice={onNotice}
            onDelete={setProductToDelete}
            onViewImages={setViewingImages}
            onCreateAd={createAd}
            onPredictCategory={predictCategoryForProduct}
            showListingStatus={scope === 'container'}
          />
        ))}
        {colorVariants.map(variant => renderProductGroup(variant, indentLevel + 1))}
      </Fragment>
    );
  }

  if (scope === 'container' && loadingContainers) {
    return <PageRoot className="empty-state">Carregando contêiner…</PageRoot>;
  }
  if (scope === 'container' && !container) {
    return (
      <PageRoot className="empty-card">
        <h1>Contêiner não encontrado</h1>
        <p className="muted">Ele pode ter sido apagado ou o endereço está incorreto.</p>
        <Link className="btn" to="/produtos">Voltar aos produtos</Link>
      </PageRoot>
    );
  }

  return (
    <PageRoot className={embedded ? 'container-products-view' : undefined}>
      {!embedded && scope === 'container' && (
        <div className="breadcrumb"><Link to="/produtos">Produtos</Link><span>/</span><strong>{container.nome}</strong></div>
      )}
      <section className="page-heading detail-heading">
        <div>
          <p className="eyebrow">{scope === 'container' ? 'Contêiner' : 'Catálogo da empresa'}</p>
          <div className="container-title-row">
            <h1>
              {scope === 'container'
                ? container.nome
                : scope === 'unassigned' ? 'Sem contêiner' : 'Produtos'}
            </h1>
            {scope === 'container' && (
              <span
                className="container-completion"
                title={`${createdListingCount} de ${products.length} itens marcados como criados`}
                aria-label={`Conclusão do contêiner: ${containerCompletion}% (${createdListingCount} de ${products.length} itens)`}
                role="status"
              >
                {containerCompletion}% concluído
              </span>
            )}
          </div>
          <p className="muted">
            {scope === 'container'
              ? `${productCount} ${productCount === 1 ? 'produto' : 'produtos'}${kitCount > 0 ? ` · ${kitCount} ${kitCount === 1 ? 'kit' : 'kits'}` : ''}`
              : `${products.length} ${products.length === 1 ? 'produto cadastrado' : 'produtos cadastrados'}`}
          </p>
        </div>
        <div className="heading-actions">
          {scope === 'container' && (
            <button className="btn danger" type="button" onClick={() => setDeleteOpen(true)}>Apagar contêiner</button>
          )}
        </div>
      </section>

      {filtersToolbar}

      <section className="calculator-toolbar">
        <label className="search-field">
          <span aria-hidden="true">⌕</span>
          <input
            value={filter}
            onChange={event => setFilter(event.target.value)}
            placeholder="Buscar por nome ou SKU"
            aria-label="Buscar produtos"
          />
        </label>
        <label className="margin-control">
          Margem alvo
          <span className="margin-input">
            <input
              type="number"
              min="1"
              max="99"
              step="1"
              value={marginInput}
              onChange={event => setMarginInput(event.target.value)}
              onBlur={commitMargin}
              onKeyDown={event => {
                if (event.key === 'Enter') event.currentTarget.blur();
              }}
              aria-label="Margem de lucro alvo"
            />
            %
          </span>
        </label>
        <label className="marketplace-select">
          <span className="visually-hidden">Adicionar marketplace à tabela</span>
          <select
            value={marketToAdd}
            onChange={addMarketplace}
            aria-label="Adicionar marketplace"
          >
            <option value="">+ Marketplace</option>
            {PRICE_COLUMN_MARKETS
              .filter(market => !visibleMarkets.includes(market.key))
              .map(market => (
                <option key={market.key} value={market.key}>{market.name}</option>
              ))}
          </select>
        </label>
        <button
          className="btn ghost fees-settings-button"
          type="button"
          onClick={() => setFeesDialogOpen(true)}
        >
          Configurar taxas
        </button>
        <span className="fees-note">Preços calculados pela margem alvo e pelas taxas configuradas.</span>
      </section>

      {feesError && <p className="error-message" role="alert">{feesError}</p>}
      {pageError ? (
        <section className="empty-card" role="alert">
          <h2>Falha ao carregar produtos</h2>
          <p className="muted">{pageError}</p>
          <button className="btn" type="button" onClick={loadProducts}>Tentar novamente</button>
        </section>
      ) : loadingProducts ? (
        <p className="empty-state">Carregando produtos…</p>
      ) : products.length === 0 ? (
        <section className="empty-card">
          <h2>{scope === 'container' ? 'Este contêiner ainda não tem produtos' : 'Nenhum produto encontrado'}</h2>
          <p className="muted">
            {scope === 'container'
              ? 'Use “Adicionar produto” na barra superior ou importe um contêiner para começar.'
              : 'Use “Adicionar produto” na barra superior ou altere os filtros para visualizar o catálogo.'}
          </p>
        </section>
      ) : productGroups.length === 0 ? (
        <p className="empty-state">Nenhum produto encontrado para os filtros selecionados.</p>
      ) : (
        <div className="table-scroll">
          <table className="products-table">
            <thead>
              <tr>
                <th>Produto</th>
                <th>Custo</th>
                <th>Venda Shopee</th>
                <th>Lucro Shopee</th>
                {visibleMarkets.map(market => (
                  <th className="marketplace-heading" key={market}>
                    <span>Preço {MARKET_BY_KEY[market].name}</span>
                    <button
                      className="hide-marketplace-button"
                      type="button"
                      onClick={() => hideMarketplace(market)}
                      aria-label={`Ocultar preços de ${MARKET_BY_KEY[market].name}`}
                      title={`Ocultar ${MARKET_BY_KEY[market].name}`}
                    >
                      ×
                    </button>
                  </th>
                ))}
                <th><span className="visually-hidden">Ações</span></th>
              </tr>
            </thead>
            <tbody>
              {productGroups.map(group => renderProductGroup(group))}
            </tbody>
          </table>
        </div>
      )}

      {addProductOpen && (
        <ProductFormDialog
          busy={addBusy}
          onClose={() => onAddProductOpenChange(false)}
          onSave={saveNewProduct}
        />
      )}
      {feesDialogOpen && (
        <MarketplaceFeesDialog
          fees={marketFees}
          busy={feesBusy}
          onClose={() => setFeesDialogOpen(false)}
          onSave={saveMarketplaceFees}
        />
      )}
      {viewingImages && (
        <ImageViewer
          images={viewingImages}
          onClose={() => setViewingImages(null)}
        />
      )}
      {productToKit && (
        <KitFormDialog
          product={productToKit}
          existingSkus={products.map(product => product.sku)}
          busy={kitBusy}
          onClose={() => setProductToKit(null)}
          onSave={values => saveNewKit(productToKit, values)}
        />
      )}
      {deleteOpen && (
        <ConfirmDialog
          title="Apagar contêiner?"
          message={`O contêiner “${container.nome}” e todos os seus ${products.length} produtos serão apagados.`}
          busy={deleteBusy}
          onCancel={() => setDeleteOpen(false)}
          onConfirm={deleteContainer}
        />
      )}
      {productToDelete && (
        <ConfirmDialog
          title="Apagar produto?"
          message={productToDelete.kit_quantity != null
            ? `O kit “${productToDelete.nome || productToDelete.sku}” será removido do catálogo.`
            : `O produto “${productToDelete.nome || productToDelete.sku}”${products.some(item => String(item.parent_product_id) === String(productToDelete.id)) ? ' e seus itens vinculados' : ''} serão removidos do catálogo.`}
          busy={productDeleteBusy}
          onCancel={() => setProductToDelete(null)}
          onConfirm={deleteProduct}
          confirmLabel={productToDelete.kit_quantity != null ? 'Apagar kit' : 'Apagar produto'}
        />
      )}
    </PageRoot>
  );
}
