import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import ConfirmDialog from './components/ConfirmDialog.jsx';
import ImportDialog from './components/ImportDialog.jsx';
import ProductsPage from './pages/ProductsPage.jsx';
import { supabase } from './lib/supabase.js';
import { downloadImageUrl, publicImageUrl, removeImages, uploadImage } from './lib/images.js';
import { DEFAULT_MARGIN } from './lib/pricing.js';
import { downloadContainerSpreadsheet, readContainerFile } from './lib/spreadsheet.js';
import {
  clearImportRecovery,
  loadImportRecovery,
  saveImportRecovery,
} from './lib/importRecovery.js';
import {
  createCategoryPredictionRecord,
  getCachedCategoryPrediction,
  getCategoryPredictionKey,
  loadLocalCategoryMap,
  requestCategoryPath,
  saveCategoryPrediction,
} from './lib/categoryPredictions.js';

async function mapWithConcurrency(items, limit, callback) {
  const results = new Array(items.length);
  let nextIndex = 0;
  let firstError;

  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (!firstError) {
      const index = nextIndex++;
      if (index >= items.length) return;
      try {
        results[index] = await callback(items[index], index);
      } catch (error) {
        firstError = error;
      }
    }
  });

  await Promise.all(workers);
  if (firstError) throw firstError;
  return results;
}

function isSpreadsheet(file) {
  return /\.(xlsx|xls|csv)$/i.test(file.name);
}

function getContainerName(file) {
  return file.name.replace(/\.(xlsx|xls|csv)$/i, '').trim();
}

function isNewerVersion(candidate, current) {
  const candidateParts = candidate.split('.').map(Number);
  const currentParts = current.split('.').map(Number);
  const length = Math.max(candidateParts.length, currentParts.length);
  for (let index = 0; index < length; index += 1) {
    const difference = (candidateParts[index] || 0) - (currentParts[index] || 0);
    if (difference) return difference > 0;
  }
  return false;
}

function isMissingCategoryPredictionColumn(error) {
  const message = String(error?.message || '').toLocaleLowerCase('pt-BR');
  return message.includes('category_prediction')
    && (
      message.includes('column')
      || message.includes('schema cache')
      || message.includes('does not exist')
    );
}

function NotFound() {
  return (
    <section className="card empty-page">
      <h2>Página não encontrada</h2>
      <Link className="btn" to="/produtos">Voltar aos produtos</Link>
    </section>
  );
}

function LegacyContainerRedirect() {
  const { id } = useParams();
  return <Navigate to={`/produtos?container=${encodeURIComponent(id)}`} replace />;
}

export default function App() {
  const [containers, setContainers] = useState([]);
  const [loadingContainers, setLoadingContainers] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState(null);
  const [importEntries, setImportEntries] = useState([]);
  const [importOpen, setImportOpen] = useState(false);
  const [importMinimized, setImportMinimized] = useState(false);
  const [importRecoveryChecking, setImportRecoveryChecking] = useState(true);
  const [importBusy, setImportBusy] = useState(false);
  const [importCancelling, setImportCancelling] = useState(false);
  const [importError, setImportError] = useState('');
  const [importProgress, setImportProgress] = useState(null);
  const [downloadingContainerId, setDownloadingContainerId] = useState(null);
  const [draggingFile, setDraggingFile] = useState(false);
  const [addProductOpen, setAddProductOpen] = useState(false);
  const [extensionStatus, setExtensionStatus] = useState({ state: 'checking', installed: '', latest: '' });
  const fileInput = useRef(null);
  const dragDepth = useRef(0);
  const importRecoveryRef = useRef(null);
  const importRecoveryWritesRef = useRef(Promise.resolve());
  const importRecoveryLoadRef = useRef(null);
  const importRunRef = useRef(false);
  const importCancelRequestedRef = useRef(false);
  const navigate = useNavigate();
  const location = useLocation();

  const refreshContainers = useCallback(async () => {
    setLoadingContainers(true);
    const { data, error } = await supabase
      .from('containers')
      .select('*')
      .order('created_at', { ascending: true });
    setLoadingContainers(false);
    if (error) {
      setLoadError(`Erro ao carregar contêineres: ${error.message}`);
      return [];
    }
    setLoadError('');
    setContainers(data || []);
    return data || [];
  }, []);

  async function downloadContainer(container) {
    if (!container || downloadingContainerId) return;
    setDownloadingContainerId(String(container.id));
    try {
      const products = [];
      let offset = 0;
      while (true) {
        const { data, error } = await supabase
          .from('products')
          .select('sku,nome,descricao,custo,shopee,img_path,img_path_secondary')
          .eq('container_id', container.id)
          .order('sku', { ascending: true })
          .order('id', { ascending: true })
          .range(offset, offset + 999);
        if (error) throw new Error(error.message);
        products.push(...(data || []));
        if (!data || data.length < 1000) break;
        offset += 1000;
      }
      await downloadContainerSpreadsheet(products, container.nome);
      notify(`Planilha do contêiner “${container.nome}” baixada.`);
    } catch (error) {
      notify(`Não foi possível baixar o contêiner: ${error.message || String(error)}`, 'error');
    } finally {
      setDownloadingContainerId(null);
    }
  }

  useEffect(() => {
    refreshContainers();
  }, [refreshContainers]);

  useEffect(() => {
    let active = true;
    let latestVersion = '';
    let installedVersion = '';
    let attempts = 0;
    let pingTimer;
    let timeoutTimer;
    const nonce = window.crypto.randomUUID();

    function updateStatus() {
      if (!active || !installedVersion || !latestVersion) return;
      setExtensionStatus({
        state: isNewerVersion(latestVersion, installedVersion) ? 'update' : 'installed',
        installed: installedVersion,
        latest: latestVersion,
      });
    }

    function handleExtensionStatus(event) {
      if (
        event.source !== window
        || event.origin !== window.location.origin
        || event.data?.type !== 'zem-extension-status'
        || event.data.nonce !== nonce
        || typeof event.data.version !== 'string'
      ) {
        return;
      }
      installedVersion = event.data.version;
      updateStatus();
    }

    window.addEventListener('message', handleExtensionStatus);
    fetch('/upseller-extension-version.json', { cache: 'no-store' })
      .then(response => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .then(manifest => {
        if (!active || typeof manifest.version !== 'string') return;
        latestVersion = manifest.version;
        updateStatus();
      })
      .catch(() => {
        if (active) setExtensionStatus({ state: 'unavailable', installed: installedVersion, latest: '' });
      });

    function ping() {
      if (!active || installedVersion || attempts >= 10) return;
      attempts += 1;
      window.postMessage({ type: 'zem-extension-ping', nonce }, window.location.origin);
      pingTimer = window.setTimeout(ping, 400);
    }
    ping();
    timeoutTimer = window.setTimeout(() => {
      if (active && !installedVersion) {
        setExtensionStatus(current => ({ ...current, state: 'missing' }));
      }
    }, 4500);

    return () => {
      active = false;
      window.removeEventListener('message', handleExtensionStatus);
      window.clearTimeout(pingTimer);
      window.clearTimeout(timeoutTimer);
    };
  }, []);

  function notify(message, type = 'success') {
    setNotice({ message, type });
    window.setTimeout(() => setNotice(null), 5000);
  }

  function openImport(files, append = false) {
    const selectedFiles = Array.from(files || []);
    const validFiles = selectedFiles.filter(isSpreadsheet);
    if (validFiles.length !== selectedFiles.length) {
      notify('Arquivos ignorados: use planilhas .xlsx, .xls ou .csv.', 'error');
    }
    if (!validFiles.length) return;

    const entries = validFiles.map(file => ({
      id: window.crypto.randomUUID(),
      file,
      name: getContainerName(file),
    }));
    setImportEntries(current => append
      ? [...current, ...entries]
      : entries);
    setImportError('');
    if (!append) {
      setImportProgress(null);
      setImportMinimized(false);
    }
    setImportOpen(true);
  }

  function persistImportRecovery(recovery, entriesToSave = null) {
    importRecoveryRef.current = recovery;
    const write = importRecoveryWritesRef.current
      .catch(() => {})
      .then(() => saveImportRecovery(recovery, entriesToSave));
    importRecoveryWritesRef.current = write;
    return write;
  }

  function ensureImportActive() {
    if (importCancelRequestedRef.current) {
      const error = new Error('Importação cancelada pelo usuário.');
      error.name = 'ImportCancelledError';
      throw error;
    }
  }

  function updateImportProgress(containerIndex, totalContainers, entry, fraction, status) {
    const boundedFraction = Math.max(0, Math.min(1, fraction));
    const overallPercent = Math.min(
      100,
      Math.round(((containerIndex + boundedFraction) / totalContainers) * 100),
    );
    const progress = {
      containerIndex: containerIndex + 1,
      totalContainers,
      fileName: entry.file.name,
      status,
      percent: overallPercent,
    };
    setImportProgress(progress);
    if (importRecoveryRef.current) {
      importRecoveryRef.current = { ...importRecoveryRef.current, progress };
    }
    return progress;
  }

  async function cleanupInterruptedImport(recovery, removeContainer = false) {
    if (!recovery?.currentContainerId) return;
    const { error: productsError } = await supabase
      .from('products')
      .delete()
      .eq('container_id', recovery.currentContainerId);
    if (productsError) {
      throw new Error(`Não foi possível limpar os produtos parciais: ${productsError.message}`);
    }

    if (removeContainer) {
      const { error: containerError } = await supabase
        .from('containers')
        .delete()
        .eq('id', recovery.currentContainerId);
      if (containerError) {
        throw new Error(`Não foi possível limpar o contêiner parcial: ${containerError.message}`);
      }
    }

    const preparedPaths = new Set((recovery.preparedProducts || [])
      .flatMap(product => [product?.img_path, product?.img_path_secondary])
      .filter(Boolean));
    const pathsToRemove = removeContainer
      ? recovery.uploadedImagePaths || []
      : (recovery.uploadedImagePaths || []).filter(path => !preparedPaths.has(path));
    const failures = await removeImages(pathsToRemove);
    if (failures.length) {
      throw new Error(`Não foi possível limpar imagens parciais: ${failures.join('; ')}`);
    }
    return removeContainer ? [] : [...preparedPaths];
  }

  async function importSingleContainer(entry, containerIndex, totalContainers) {
    const report = (fraction, status) => updateImportProgress(
      containerIndex,
      totalContainers,
      entry,
      fraction,
      status,
    );
    const previousRecovery = importRecoveryRef.current;
    let containerId = previousRecovery?.currentContainerId || window.crypto.randomUUID();
    const uploadedImagePaths = [...(previousRecovery?.uploadedImagePaths || [])];
    const preparedProducts = [...(previousRecovery?.preparedProducts || [])];

    try {
      const recovering = Boolean(previousRecovery?.currentContainerId);
      const progress = recovering && previousRecovery.progress
        ? {
          ...previousRecovery.progress,
          status: 'Retomando: lendo a planilha e conferindo os produtos já preparados...',
        }
        : report(0.02, 'Lendo planilha...');
      setImportProgress(progress);
      await persistImportRecovery({
        ...importRecoveryRef.current,
        progress,
        currentContainerId: containerId,
        uploadedImagePaths,
        preparedProducts,
      });
      ensureImportActive();
      const imported = await readContainerFile(entry.file);
      ensureImportActive();
      const createProgress = report(0.08, 'Verificando contêiner...');
      await persistImportRecovery({ ...importRecoveryRef.current, progress: createProgress });
      ensureImportActive();
      const { data: existingContainer, error: lookupError } = await supabase
        .from('containers')
        .select()
        .eq('id', containerId)
        .maybeSingle();
      ensureImportActive();
      if (lookupError) throw new Error(`Não foi possível verificar o contêiner: ${lookupError.message}`);
      let container = existingContainer;
      if (!container) {
        const { data, error: createError } = await supabase
          .from('containers')
          .insert({ id: containerId, nome: entry.name.trim() })
          .select()
          .single();
        ensureImportActive();
        if (createError) throw new Error(`Não foi possível criar o contêiner: ${createError.message}`);
        container = data;
      }

      const completedBeforeResume = preparedProducts.filter(Boolean).length;
      const prepProgress = report(
        0.1 + (0.35 * completedBeforeResume / imported.length),
        `Preparando produtos e imagens (${completedBeforeResume}/${imported.length})...`,
      );
      await persistImportRecovery({
        ...importRecoveryRef.current,
        progress: prepProgress,
        preparedProducts,
      });
      ensureImportActive();
      let completed = 0;
      const rows = await mapWithConcurrency(imported, 3, async (product, productIndex) => {
        ensureImportActive();
        if (preparedProducts[productIndex]) {
          completed += 1;
          report(
            0.1 + (0.35 * completed / imported.length),
            `Preparando produtos e imagens (${completed}/${imported.length})...`,
          );
          return preparedProducts[productIndex];
        }

        async function uploadProductImage(loader, url, label) {
          if (!loader && !url) return null;
          try {
            const imageFile = loader ? await loader() : await downloadImageUrl(url);
            ensureImportActive();
            const imagePath = `${window.crypto.randomUUID()}.jpg`;
            uploadedImagePaths.push(imagePath);
            await persistImportRecovery({
              ...importRecoveryRef.current,
              uploadedImagePaths: [...uploadedImagePaths],
            });
            ensureImportActive();
            await uploadImage(imageFile, imagePath);
            ensureImportActive();
            return imagePath;
          } catch (error) {
            throw new Error(`Imagem ${label} do SKU ${product.sku}: ${error.message || String(error)}`);
          }
        }

        const imagePath = await uploadProductImage(product.loadImage, product.imageUrl, 'principal');
        const secondaryImagePath = await uploadProductImage(
          product.loadImageSecondary,
          product.imageUrlSecondary,
          'secundária',
        );
        const preparedRow = {
          container_id: container.id,
          nome: product.nome,
          descricao: product.descricao,
          sku: product.sku,
          custo: product.custo,
          shopee: product.shopee,
          img_path: imagePath,
          img_path_secondary: secondaryImagePath,
          margens: { tiktok: DEFAULT_MARGIN, shopee: DEFAULT_MARGIN, ml: DEFAULT_MARGIN },
        };
        preparedProducts[productIndex] = preparedRow;
        completed += 1;
        const progress = report(
          0.1 + (0.35 * completed / imported.length),
          `Preparando produtos e imagens (${completed}/${imported.length})...`,
        );
        if (completed % 10 === 0 || completed === imported.length) {
          await persistImportRecovery({
            ...importRecoveryRef.current,
            progress,
            preparedProducts: [...preparedProducts],
          });
          ensureImportActive();
        }
        return preparedRow;
      });

      const categoryPredictions = new Map();
      let categoryPredictionFailures = 0;
      let categoryPredictionSetupError = '';
      try {
        const categoryMap = await loadLocalCategoryMap();
        ensureImportActive();
        const uniqueInputs = new Map();
        rows.forEach(product => {
          const imagePaths = [product.img_path, product.img_path_secondary].filter(Boolean);
          const key = getCategoryPredictionKey(product.nome, product.descricao, imagePaths);
          if (!uniqueInputs.has(key)) {
            uniqueInputs.set(key, {
              key,
              title: product.nome,
              description: product.descricao,
              imagePaths,
              imageUrls: imagePaths.map(publicImageUrl),
            });
          }
        });

        const inputs = [...uniqueInputs.values()];
        let calculated = 0;
        const categoryProgress = report(
          inputs.length ? 0.46 : 0.82,
          inputs.length
            ? `Buscando produtos semelhantes (0/${inputs.length})...`
            : 'Sem categorias para calcular; continuando...',
        );
        await persistImportRecovery({
          ...importRecoveryRef.current,
          progress: categoryProgress,
        });
        await mapWithConcurrency(inputs, 2, async input => {
          ensureImportActive();
          let prediction;
          try {
            prediction = getCachedCategoryPrediction(input.key);
            if (!prediction) {
              prediction = await requestCategoryPath(
                input.title,
                input.description,
                categoryMap,
                input.imageUrls,
              );
              ensureImportActive();
              saveCategoryPrediction(input.key, prediction);
              prediction = {
                ...prediction,
                error: prediction.categoryPath.length
                  ? ''
                  : 'Não foi possível confirmar uma categoria com confiança suficiente.',
                success: true,
              };
            }
          } catch (error) {
            if (error?.name === 'ImportCancelledError') throw error;
            categoryPredictionFailures += 1;
            prediction = {
              categoryPath: [],
              error: error.message || 'Não foi possível calcular a categoria provável.',
              success: false,
            };
          }
          categoryPredictions.set(input.key, prediction);
          calculated += 1;
          const progress = report(
            0.46 + (0.36 * calculated / inputs.length),
            `Buscando produtos semelhantes (${calculated}/${inputs.length})...`,
          );
          if (calculated % 5 === 0 || calculated === inputs.length) {
            await persistImportRecovery({ ...importRecoveryRef.current, progress });
            ensureImportActive();
          }
        });

        rows.forEach((product, index) => {
          const imagePaths = [product.img_path, product.img_path_secondary].filter(Boolean);
          const key = getCategoryPredictionKey(product.nome, product.descricao, imagePaths);
          const prediction = categoryPredictions.get(key);
          if (prediction?.success) {
            rows[index] = {
              ...product,
              category_prediction: createCategoryPredictionRecord(
                product.nome,
                product.descricao,
                prediction,
                imagePaths,
              ),
            };
          }
        });
      } catch (error) {
        if (error?.name === 'ImportCancelledError') throw error;
        categoryPredictionSetupError = error.message || 'Não foi possível iniciar a classificação de categorias.';
      }

      const savingProgress = report(0.86, 'Salvando produtos...');
      await persistImportRecovery({
        ...importRecoveryRef.current,
        progress: savingProgress,
      });
      ensureImportActive();
      let categoryPredictionColumnUnavailable = false;
      const batchCount = Math.ceil(rows.length / 500);
      for (let index = 0; index < rows.length; index += 500) {
        const batch = rows.slice(index, index + 500);
        const { error } = await supabase.from('products').insert(batch);
        ensureImportActive();
        if (error && isMissingCategoryPredictionColumn(error) && batch.some(row => row.category_prediction)) {
          categoryPredictionColumnUnavailable = true;
          const withoutPredictions = batch.map(({ category_prediction, ...product }) => product);
          const retry = await supabase.from('products').insert(withoutPredictions);
          ensureImportActive();
          if (retry.error) throw new Error(`Erro ao importar produtos: ${retry.error.message}`);
        } else if (error) {
          throw new Error(`Erro ao importar produtos: ${error.message}`);
        }
        const progress = report(
          0.86 + (0.14 * Math.ceil((index + batch.length) / 500) / batchCount),
          `Salvando produtos (${Math.min(index + batch.length, rows.length)}/${rows.length})...`,
        );
        await persistImportRecovery({ ...importRecoveryRef.current, progress });
        ensureImportActive();
      }

      const imageCount = rows.reduce(
        (total, product) => total + Number(Boolean(product.img_path)) + Number(Boolean(product.img_path_secondary)),
        0,
      );
      const warnings = [
        categoryPredictionColumnUnavailable
          ? 'As categorias foram calculadas, mas não foram salvas: aplique supabase-product-category-prediction.sql no Supabase.'
          : '',
        categoryPredictionSetupError
          ? `As categorias não foram calculadas: ${categoryPredictionSetupError}`
          : '',
        categoryPredictionFailures
          ? `${categoryPredictionFailures} categoria(s) não puderam ser calculadas.`
          : '',
      ].filter(Boolean);
      report(1, `Contêiner concluído: ${rows.length} produtos preparados.`);
      ensureImportActive();
      return {
        container,
        productCount: rows.length,
        imageCount,
        warnings,
      };
    } catch (error) {
      throw new Error(error.message || String(error));
    }
  }

  async function importContainer(entries, recoveryState = null) {
    if (importRunRef.current) return;
    if (!entries.length && !recoveryState) {
      setImportError('Selecione pelo menos uma planilha.');
      return;
    }
    if (entries.some(entry => !entry.name.trim())) {
      setImportError('Informe um nome para cada contêiner.');
      return;
    }

    importRunRef.current = true;
    importCancelRequestedRef.current = false;
    setImportCancelling(false);
    setImportBusy(true);
    setImportError('');
    setImportOpen(true);
    setImportMinimized(false);

    const previousRecovery = importRecoveryRef.current;
    const sameQueue = previousRecovery
      && entries.length > 0
      && previousRecovery.entries.length === entries.length
      && previousRecovery.entries.every((entry, index) => entry.id === entries[index].id);
    let recovery = recoveryState || {
      entries: entries.map(({ id, name, file }) => ({ id, name, file })),
      currentIndex: 0,
      totalContainers: entries.length,
      completedResults: sameQueue ? previousRecovery.completedResults || [] : [],
      currentContainerId: sameQueue ? previousRecovery.currentContainerId || null : null,
      uploadedImagePaths: sameQueue ? previousRecovery.uploadedImagePaths || [] : [],
      preparedProducts: sameQueue ? previousRecovery.preparedProducts || [] : [],
      progress: null,
    };
    const startingIndex = recovery.currentIndex || 0;
    const totalContainers = recovery.totalContainers || entries.length;
    const results = (recovery.completedResults || []).map(result => ({
      ...result,
      container: { id: result.containerId, nome: result.name },
    }));

    try {
      if (!recoveryState) {
        await persistImportRecovery(recovery, entries);
      } else {
        importRecoveryRef.current = recovery;
      }
      ensureImportActive();
      if (recovery.currentContainerId) {
        setImportProgress({
          containerIndex: startingIndex + 1,
          totalContainers,
          fileName: entries[startingIndex]?.file.name || '',
          percent: recovery.progress?.percent || 0,
          status: 'Retomando o contêiner e preservando os produtos já preparados...',
        });
        const preservedPaths = await cleanupInterruptedImport(recovery);
        recovery = {
          ...recovery,
          uploadedImagePaths: preservedPaths,
        };
        await persistImportRecovery(recovery);
        ensureImportActive();
      }

      const entriesToProcess = entries.slice(startingIndex);
      for (let index = 0; index < entriesToProcess.length; index += 1) {
        ensureImportActive();
        const entry = entriesToProcess[index];
        const containerIndex = startingIndex + index;
        try {
          const result = await importSingleContainer(entry, containerIndex, totalContainers);
          ensureImportActive();
          results.push(result);
          recovery = {
            ...importRecoveryRef.current,
            currentIndex: containerIndex + 1,
            currentContainerId: null,
            uploadedImagePaths: [],
            preparedProducts: [],
            completedResults: results.map(item => ({
              containerId: item.container.id,
              name: item.container.nome,
              productCount: item.productCount,
              imageCount: item.imageCount,
              warnings: item.warnings,
            })),
          };
          await persistImportRecovery(recovery);
          ensureImportActive();
          setImportEntries(entriesToProcess.slice(index + 1));
        } catch (error) {
          if (importCancelRequestedRef.current) throw error;
          const remainingEntries = entriesToProcess.slice(index);
          setImportEntries(remainingEntries);
          recovery = {
            ...importRecoveryRef.current,
            entries: remainingEntries,
            currentIndex: 0,
            totalContainers: remainingEntries.length,
          };
          await persistImportRecovery(recovery, remainingEntries);
          const importedBeforeFailure = results.length;
          throw new Error(
            `${entry.name}: ${error.message || String(error)}${
              importedBeforeFailure
                ? ` ${importedBeforeFailure} contêiner(es) anterior(es) já foram importados.`
                : ''
            }`,
          );
        }
      }

      recovery = {
        ...importRecoveryRef.current,
        currentIndex: totalContainers,
        currentContainerId: null,
        uploadedImagePaths: [],
        preparedProducts: [],
        completedResults: results.map(item => ({
          containerId: item.container.id,
          name: item.container.nome,
          productCount: item.productCount,
          imageCount: item.imageCount,
          warnings: item.warnings,
        })),
      };
      await persistImportRecovery(recovery);
      ensureImportActive();
      await refreshContainers();
      ensureImportActive();
      const lastContainer = results[results.length - 1]?.container;
      if (lastContainer) {
        navigate(`/produtos?container=${encodeURIComponent(lastContainer.id)}`);
      }
      const totalProducts = results.reduce((total, result) => total + result.productCount, 0);
      const totalImages = results.reduce((total, result) => total + result.imageCount, 0);
      const warnings = [...new Set(results.flatMap(result => result.warnings))];
      await clearImportRecovery();
      ensureImportActive();
      importRecoveryRef.current = null;
      setImportOpen(false);
      setImportMinimized(false);
      setImportEntries([]);
      setImportProgress(null);
      notify(
        `${results.length} contêiner(es) importado(s), ${totalProducts} produtos e ${totalImages} imagens.${
          warnings.length ? ` ${warnings.join(' ')}` : ''
        }`,
      );
    } catch (error) {
      if (importCancelRequestedRef.current) {
        try {
          await importRecoveryWritesRef.current.catch(() => {});
          if (importRecoveryRef.current?.currentContainerId) {
            await cleanupInterruptedImport(importRecoveryRef.current, true);
          }
          if (importRecoveryRef.current) await clearImportRecovery();
          importRecoveryRef.current = null;
          setImportOpen(false);
          setImportMinimized(false);
          setImportEntries([]);
          setImportProgress(null);
          setImportError('');
          notify('Importação cancelada e dados parciais removidos.');
        } catch (cleanupError) {
          setImportError(
            `O cancelamento foi solicitado, mas não consegui limpar todos os dados parciais: ${
              cleanupError.message || String(cleanupError)
            }`,
          );
          setImportMinimized(false);
        }
      } else {
        setImportError(error.message || String(error));
        setImportMinimized(false);
      }
    } finally {
      importCancelRequestedRef.current = false;
      setImportCancelling(false);
      setImportBusy(false);
      importRunRef.current = false;
    }
  }

  useEffect(() => {
    let active = true;
    if (!importRecoveryLoadRef.current) {
      importRecoveryLoadRef.current = loadImportRecovery();
    }
    importRecoveryLoadRef.current
      .then(async recovery => {
        if (!active) return;
        setImportRecoveryChecking(false);
        if (!recovery) return;
        importRecoveryRef.current = recovery;
        const remainingEntries = recovery.entries.slice(recovery.currentIndex || 0);
        setImportEntries(remainingEntries);
        setImportProgress(recovery.progress || null);
        setImportOpen(true);
        if (recovery.currentIndex >= recovery.totalContainers) {
          await clearImportRecovery();
          if (!active) return;
          importRecoveryRef.current = null;
          await refreshContainers();
          const lastResult = recovery.completedResults?.[recovery.completedResults.length - 1];
          if (lastResult?.containerId) {
            navigate(`/produtos?container=${encodeURIComponent(lastResult.containerId)}`);
          }
          setImportOpen(false);
          setImportEntries([]);
          setImportProgress(null);
          notify('Importação concluída antes da última atualização da tela.');
          return;
        }
        return importContainer(recovery.entries, recovery);
      })
      .catch(error => {
        if (!active) return;
        setImportRecoveryChecking(false);
        setImportOpen(true);
        setImportError(
          `Não foi possível recuperar a importação salva: ${error.message || String(error)}`,
        );
      });
    return () => {
      active = false;
    };
  }, []);

  async function cancelImport() {
    if (importRecoveryChecking || importCancelling) return;
    if (importBusy) {
      importCancelRequestedRef.current = true;
      setImportCancelling(true);
      setImportProgress(current => current
        ? { ...current, status: 'Cancelando: aguardando as operações em andamento...' }
        : current);
      return;
    }

    setImportCancelling(true);
    try {
      if (importRecoveryRef.current?.currentContainerId) {
        await cleanupInterruptedImport(importRecoveryRef.current, true);
      }
      if (importRecoveryRef.current) await clearImportRecovery();
      importRecoveryRef.current = null;
      setImportOpen(false);
      setImportMinimized(false);
      setImportEntries([]);
      setImportProgress(null);
      setImportError('');
    } catch (error) {
      setImportError(`Não foi possível cancelar e limpar a importação: ${error.message || String(error)}`);
    } finally {
      setImportCancelling(false);
    }
  }

  function handleDragEnter(event) {
    if (event.target.closest?.('.image-drop')) return;
    if (!Array.from(event.dataTransfer.types).includes('Files')) return;
    event.preventDefault();
    dragDepth.current += 1;
    setDraggingFile(true);
  }

  function handleDragLeave(event) {
    if (event.target.closest?.('.image-drop')) return;
    if (!Array.from(event.dataTransfer.types).includes('Files')) return;
    dragDepth.current -= 1;
    if (dragDepth.current <= 0) {
      dragDepth.current = 0;
      setDraggingFile(false);
    }
  }

  function handleDrop(event) {
    if (event.target.closest?.('.image-drop')) return;
    if (!Array.from(event.dataTransfer.types).includes('Files')) return;
    event.preventDefault();
    dragDepth.current = 0;
    setDraggingFile(false);
    if (importBusy) return;
    if (event.dataTransfer.files.length) openImport(event.dataTransfer.files, importOpen);
  }

  return (
    <div
      className="app-shell"
      onDragEnter={handleDragEnter}
      onDragOver={event => {
        if (!event.target.closest?.('.image-drop') && Array.from(event.dataTransfer.types).includes('Files')) event.preventDefault();
      }}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <header className="site-header">
        <Link className="brand" to="/produtos">
          <span className="brand-mark" aria-hidden="true">Z</span>
          <span>Preço e Margem</span>
        </Link>
        <nav className="main-nav" aria-label="Navegação principal">
          <Link
            className={`btn ghost${location.pathname === '/produtos' ? ' active' : ''}`}
            to="/produtos"
            aria-current={location.pathname === '/produtos' ? 'page' : undefined}
          >
            Produtos
          </Link>
          <div className="extension-manager">
            <span className={`extension-status ${extensionStatus.state}`} role="status" aria-live="polite">
              {extensionStatus.state === 'checking' ? 'Verificando extensão…'
                : extensionStatus.state === 'missing' ? 'Extensão não detectada ou antiga'
                  : extensionStatus.state === 'update' ? `Atualização ${extensionStatus.latest} disponível`
                    : extensionStatus.state === 'installed' ? `Extensão instalada · v${extensionStatus.installed}`
                      : 'Versão da extensão indisponível'}
            </span>
            <a
              className="btn ghost"
              href="/upseller-extension.zip"
              download
              title={extensionStatus.state === 'update'
                ? 'Extraia o ZIP por cima da pasta instalada e clique em Recarregar em chrome://extensions.'
                : 'Baixe e carregue a pasta extraída em chrome://extensions.'}
            >
              {extensionStatus.state === 'update' ? 'Baixar atualização'
                : extensionStatus.state === 'missing' ? 'Baixar/atualizar extensão'
                  : 'Baixar extensão'}
            </a>
          </div>
          <button className="btn" type="button" onClick={() => setAddProductOpen(true)}>
            + Adicionar produto
          </button>
          <button
            className="btn"
            type="button"
            onClick={() => fileInput.current?.click()}
            disabled={importBusy || importRecoveryChecking}
          >
            Importar contêiner
          </button>
          <input
            ref={fileInput}
            className="visually-hidden"
            type="file"
            accept=".xlsx,.xls,.csv"
            multiple
            onChange={event => {
              if (event.target.files?.length) openImport(event.target.files, importOpen);
              event.target.value = '';
            }}
          />
        </nav>
      </header>

      {notice && <p className={`notice ${notice.type}`} role="status">{notice.message}</p>}
      {loadError && <p className="notice error" role="alert">{loadError}</p>}

      <Routes>
        <Route path="/" element={<Navigate to="/produtos" replace />} />
        <Route path="/containers/:id" element={<LegacyContainerRedirect />} />
        <Route
          path="/produtos"
          element={
            <ProductsPage
              containers={containers}
              loadingContainers={loadingContainers}
              onContainersChanged={refreshContainers}
              onNotice={notify}
              onDownloadContainer={downloadContainer}
              downloadingContainerId={downloadingContainerId}
              addProductOpen={addProductOpen}
              onAddProductOpenChange={setAddProductOpen}
            />
          }
        />
        <Route path="*" element={<NotFound />} />
      </Routes>

      {draggingFile && <div className="file-drop-hint">Solte uma ou mais planilhas para importar contêineres</div>}
      {importOpen && !importMinimized && (
        <ImportDialog
          entries={importEntries}
          busy={importBusy}
          cancelling={importCancelling}
          cancelDisabled={importRecoveryChecking}
          error={importError}
          progress={importProgress}
          onCancel={cancelImport}
          onImport={importContainer}
          onAddFiles={files => openImport(files, true)}
          onChangeName={(id, name) => setImportEntries(current => current.map(entry =>
            entry.id === id ? { ...entry, name } : entry,
          ))}
          onRemove={id => setImportEntries(current => current.filter(entry => entry.id !== id))}
          onMinimize={() => setImportMinimized(true)}
        />
      )}
      {importOpen && importMinimized && (
        <aside className="import-progress-float" role="status" aria-live="polite">
          <div className="import-progress-float-heading">
            <strong>Importação em andamento</strong>
            <button className="btn ghost" type="button" onClick={() => setImportMinimized(false)}>
              Restaurar
            </button>
          </div>
          <progress
            className="import-progress-bar"
            max="100"
            value={importProgress?.percent || 0}
            aria-label="Progresso da importação de contêineres"
          />
          <p>
            {importProgress
              ? `Contêiner ${importProgress.containerIndex}/${importProgress.totalContainers}: ${importProgress.fileName}`
              : `${importEntries.length} contêiner(es) na fila`}
          </p>
          <span>{importProgress?.status || 'Preparando importação...'}</span>
          {importProgress && <b>{importProgress.percent}%</b>}
        </aside>
      )}
    </div>
  );
}
