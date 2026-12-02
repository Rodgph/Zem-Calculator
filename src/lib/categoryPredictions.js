import { supabase } from './supabase.js';

const CATEGORY_PREDICTION_CACHE_KEY = 'shopee-category-predictions-v3';
const CATEGORY_PREDICTION_CACHE_MAX_AGE = 30 * 24 * 60 * 60 * 1000;
const CATEGORY_PREDICTION_ALGORITHM_VERSION = 'shopee-search-v1';
let categoryMapPromise;
let categoryMapVersion = '';
let categoryPredictionCache = null;

function hashCategoryPredictionInput(value) {
  let first = 0x811c9dc5;
  let second = 0x9e3779b9;
  for (let index = 0; index < value.length; index += 1) {
    const character = value.charCodeAt(index);
    first = Math.imul(first ^ character, 0x01000193);
    second = Math.imul(second ^ character, 0x85ebca6b);
  }
  return `${(first >>> 0).toString(36)}-${(second >>> 0).toString(36)}`;
}

function normalizeCategoryPathPart(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getCategoryMapKey(path) {
  return path.map(normalizeCategoryPathPart).join(' > ');
}

function getCategoryPredictionCache() {
  if (categoryPredictionCache) return categoryPredictionCache;

  categoryPredictionCache = new Map();
  try {
    const saved = JSON.parse(window.localStorage.getItem(CATEGORY_PREDICTION_CACHE_KEY) || '{}');
    const now = Date.now();
    Object.entries(saved).forEach(([key, entry]) => {
      if (
        Array.isArray(entry?.categoryPath)
        && entry.categoryPath.length <= 6
        && entry.categoryPath.every(category =>
          typeof category === 'string' && category.trim() && category.length <= 200,
        )
        && Number.isFinite(entry?.savedAt)
        && now - entry.savedAt < CATEGORY_PREDICTION_CACHE_MAX_AGE
      ) {
        categoryPredictionCache.set(key, entry);
      }
    });
  } catch (error) {
    console.warn('Não foi possível ler o cache local de categorias:', error);
  }
  return categoryPredictionCache;
}

function normalizeImagePaths(imagePaths) {
  return Array.isArray(imagePaths)
    ? imagePaths.map(path => String(path || '').trim()).filter(Boolean).slice(0, 2)
    : [];
}

function normalizeSimilarListings(listings) {
  if (!Array.isArray(listings)) return [];
  return listings.flatMap(listing => {
    if (
      !listing
      || typeof listing.title !== 'string'
      || !listing.title.trim()
      || listing.title.length > 300
      || typeof listing.url !== 'string'
    ) return [];
    try {
      const url = new URL(listing.url);
      if (
        url.protocol !== 'https:'
        || (url.hostname !== 'shopee.com.br' && !url.hostname.endsWith('.shopee.com.br'))
      ) return [];
      return [{ title: listing.title.trim(), url: url.href }];
    } catch {
      return [];
    }
  }).slice(0, 5);
}

async function getFunctionErrorMessage(error, fallback) {
  const response = error?.context;
  if (response && typeof response.clone === 'function') {
    try {
      const body = await response.clone().json();
      const message = body?.error || body?.message;
      if (typeof message === 'string' && message.trim()) {
        return `HTTP ${response.status}: ${message.trim().slice(0, 500)}`;
      }
    } catch {
      // Fall back to the SDK error when the response is not JSON.
    }
  }
  return error?.message || fallback;
}

export function getCategoryPredictionInputKey(title, description, imagePaths = []) {
  return hashCategoryPredictionInput(JSON.stringify([
    CATEGORY_PREDICTION_ALGORITHM_VERSION,
    String(title || '').trim(),
    String(description || '').trim(),
    normalizeImagePaths(imagePaths),
  ]));
}

export async function loadLocalCategoryMap() {
  if (!categoryMapPromise) {
    categoryMapPromise = fetch(`${import.meta.env.BASE_URL}shopee-category-map.json`)
      .then(async response => {
        if (!response.ok) {
          throw new Error(`Não foi possível carregar o mapeamento local de categorias (HTTP ${response.status}).`);
        }
        const categoryMap = await response.json();
        if (
          !categoryMap
          || typeof categoryMap !== 'object'
          || Array.isArray(categoryMap)
          || !Array.isArray(categoryMap[''])
          || Object.values(categoryMap).some(children =>
            !Array.isArray(children)
            || children.some(child => typeof child !== 'string' || !child.trim() || child.length > 200),
          )
        ) {
          throw new Error('O mapeamento local de categorias está inválido.');
        }
        categoryMapVersion = hashCategoryPredictionInput(JSON.stringify(categoryMap));
        return categoryMap;
      })
      .catch(error => {
        categoryMapPromise = null;
        throw error;
      });
  }
  return categoryMapPromise;
}

export function getCategoryPredictionKey(title, description, imagePaths = []) {
  if (!categoryMapVersion) throw new Error('O mapeamento local de categorias ainda não foi carregado.');
  return hashCategoryPredictionInput(JSON.stringify([
    CATEGORY_PREDICTION_ALGORITHM_VERSION,
    categoryMapVersion,
    String(title || '').trim(),
    String(description || '').trim(),
    normalizeImagePaths(imagePaths),
  ]));
}

export function getCachedCategoryPrediction(key) {
  const entry = getCategoryPredictionCache().get(key);
  if (!entry) return null;
  return {
    categoryPath: entry.categoryPath,
    similarListings: normalizeSimilarListings(entry.similarListings),
    similarSearchSummary: typeof entry.similarSearchSummary === 'string'
      ? entry.similarSearchSummary.slice(0, 6000)
      : '',
    error: entry.categoryPath.length
      ? ''
      : 'Não foi possível confirmar uma categoria com confiança suficiente.',
    success: true,
  };
}

export function saveCategoryPrediction(key, prediction) {
  const cache = getCategoryPredictionCache();
  cache.delete(key);
  cache.set(key, {
    categoryPath: prediction.categoryPath,
    similarListings: normalizeSimilarListings(prediction.similarListings),
    similarSearchSummary: String(prediction.similarSearchSummary || '').slice(0, 6000),
    savedAt: Date.now(),
  });
  while (cache.size > 500) cache.delete(cache.keys().next().value);
  try {
    window.localStorage.setItem(
      CATEGORY_PREDICTION_CACHE_KEY,
      JSON.stringify(Object.fromEntries(cache)),
    );
  } catch (error) {
    console.warn('Não foi possível salvar o cache local de categorias:', error);
  }
}

export function createCategoryPredictionRecord(title, description, prediction, imagePaths = []) {
  if (!categoryMapVersion) throw new Error('O mapeamento local de categorias ainda não foi carregado.');
  return {
    categoryPath: prediction.categoryPath,
    similarListings: normalizeSimilarListings(prediction.similarListings),
    similarSearchSummary: String(prediction.similarSearchSummary || '').slice(0, 6000),
    inputKey: getCategoryPredictionInputKey(title, description, imagePaths),
    mapVersion: `${categoryMapVersion}:${CATEGORY_PREDICTION_ALGORITHM_VERSION}`,
  };
}

export function readStoredCategoryPrediction(product) {
  const stored = product?.category_prediction;
  const categoryPath = stored?.categoryPath;
  if (
    !Array.isArray(categoryPath)
    || categoryPath.length > 6
    || categoryPath.some(category =>
      typeof category !== 'string' || !category.trim() || category.length > 200,
    )
    || stored.inputKey !== getCategoryPredictionInputKey(
      product.nome,
      product.descricao,
      [product.img_path, product.img_path_secondary],
    )
    || stored.mapVersion !== `${categoryMapVersion}:${CATEGORY_PREDICTION_ALGORITHM_VERSION}`
  ) {
    return null;
  }

  return {
    key: getCategoryPredictionKey(
      product.nome,
      product.descricao,
      [product.img_path, product.img_path_secondary],
    ),
    categoryPath,
    similarListings: normalizeSimilarListings(stored.similarListings),
    similarSearchSummary: typeof stored.similarSearchSummary === 'string'
      ? stored.similarSearchSummary.slice(0, 6000)
      : '',
    error: categoryPath.length
      ? ''
      : 'Não foi possível confirmar uma categoria com confiança suficiente.',
    success: true,
  };
}

export async function requestCategoryPath(title, description, categoryMap, imageUrls = []) {
  const product = { title, description };
  const listing = { title, description };
  const categoryPath = [];
  const { data: searchEvidence, error: searchError } = await supabase.functions.invoke(
    'generate-listing',
    {
      body: {
        action: 'search-similar-shopee',
        product,
        images: imageUrls,
      },
    },
  );
  if (searchError) {
    throw new Error(await getFunctionErrorMessage(
      searchError,
      'Não foi possível buscar anúncios semelhantes na Shopee.',
    ));
  }
  if (
    typeof searchEvidence?.summary !== 'string'
    || !Array.isArray(searchEvidence?.similarListings)
  ) {
    throw new Error('A busca de anúncios semelhantes retornou dados inválidos.');
  }
  const similarListings = normalizeSimilarListings(searchEvidence.similarListings);
  const similarSearchSummary = searchEvidence.summary.slice(0, 6000);

  for (let depth = 0; depth < 6; depth += 1) {
    const candidates = categoryMap[getCategoryMapKey(categoryPath)] || [];
    if (!candidates.length) break;

    const candidatesHaveChildren = candidates.map(candidate =>
      (categoryMap[getCategoryMapKey([...categoryPath, candidate])] || []).length > 0,
    );
    const { data, error } = await supabase.functions.invoke('generate-listing', {
      body: {
        action: 'classify-category',
        product,
        listing,
        path: categoryPath,
        candidates,
        candidatesHaveChildren,
        images: imageUrls,
        similarSearchSummary,
        similarListings,
      },
    });
    if (error) {
      throw new Error(await getFunctionErrorMessage(
        error,
        'Falha ao classificar uma etapa da categoria.',
      ));
    }

    const optionIndex = data?.optionIndex;
    if (optionIndex === null) break;
    if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex >= candidates.length) {
      throw new Error('A classificação retornou uma opção de categoria inválida.');
    }
    if (depth === 5 && candidatesHaveChildren[optionIndex]) break;

    categoryPath.push(candidates[optionIndex]);
    if (!candidatesHaveChildren[optionIndex]) break;
  }

  return {
    categoryPath,
    similarListings,
    similarSearchSummary,
  };
}
