import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import ConfirmDialog from './components/ConfirmDialog.jsx';
import ImportDialog from './components/ImportDialog.jsx';
import ProductsPage from './pages/ProductsPage.jsx';
import { supabase } from './lib/supabase.js';
import { downloadImageUrl, publicImageUrl, removeImages, uploadImage } from './lib/images.js';
import { DEFAULT_MARGIN } from './lib/pricing.js';
import { readContainerFile } from './lib/spreadsheet.js';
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
  const [pendingFile, setPendingFile] = useState(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importBusy, setImportBusy] = useState(false);
  const [importError, setImportError] = useState('');
  const [importStatus, setImportStatus] = useState('');
  const [draggingFile, setDraggingFile] = useState(false);
  const [addProductOpen, setAddProductOpen] = useState(false);
  const [extensionStatus, setExtensionStatus] = useState({ state: 'checking', installed: '', latest: '' });
  const fileInput = useRef(null);
  const dragDepth = useRef(0);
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

  function openImport(file) {
    if (!isSpreadsheet(file)) {
      notify('Use uma planilha .xlsx, .xls ou .csv.', 'error');
      return;
    }
    setPendingFile(file);
    setImportError('');
    setImportStatus('');
    setImportOpen(true);
  }

  async function importContainer(name) {
    if (!name) {
      setImportError('Informe o nome ou número do contêiner.');
      return;
    }
    setImportBusy(true);
    setImportError('');
    setImportStatus('Lendo planilha...');
    let containerId = null;
    const uploadedImagePaths = [];

    try {
      const imported = await readContainerFile(pendingFile);
      setImportStatus('Criando contêiner...');
      const { data: container, error: createError } = await supabase
        .from('containers')
        .insert({ nome: name })
        .select()
        .single();
      if (createError) throw new Error(`Não foi possível criar o contêiner: ${createError.message}`);
      containerId = container.id;

      let completed = 0;
      let rows = await mapWithConcurrency(imported, 3, async product => {
        async function uploadProductImage(loader, url, label) {
          if (!loader && !url) return null;
          try {
            const imageFile = loader ? await loader() : await downloadImageUrl(url);
            const imagePath = await uploadImage(imageFile);
            uploadedImagePaths.push(imagePath);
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
        completed += 1;
        setImportStatus(`Preparando produtos e imagens (${completed}/${imported.length})...`);
        return {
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
      });

      const categoryPredictions = new Map();
      let categoryPredictionFailures = 0;
      let categoryPredictionSetupError = '';
      try {
        const categoryMap = await loadLocalCategoryMap();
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
        if (inputs.length) setImportStatus(`Buscando semelhantes na Shopee e conferindo as evidências (0/${inputs.length})...`);
        await mapWithConcurrency(inputs, 2, async input => {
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
            categoryPredictionFailures += 1;
            prediction = {
              categoryPath: [],
              error: error.message || 'Não foi possível calcular a categoria provável.',
              success: false,
            };
          }
          categoryPredictions.set(input.key, prediction);
          calculated += 1;
          setImportStatus(`Buscando semelhantes na Shopee e conferindo as evidências (${calculated}/${inputs.length})...`);
        });

        rows = rows.map(product => {
          const imagePaths = [product.img_path, product.img_path_secondary].filter(Boolean);
          const key = getCategoryPredictionKey(product.nome, product.descricao, imagePaths);
          const prediction = categoryPredictions.get(key);
          return prediction?.success
            ? {
              ...product,
              category_prediction: createCategoryPredictionRecord(
                product.nome,
                product.descricao,
                prediction,
                imagePaths,
              ),
            }
            : product;
        });
      } catch (error) {
        categoryPredictionSetupError = error.message || 'Não foi possível iniciar a classificação de categorias.';
      }

      setImportStatus('Salvando produtos...');
      let categoryPredictionColumnUnavailable = false;
      for (let index = 0; index < rows.length; index += 500) {
        const batch = rows.slice(index, index + 500);
        const { error } = await supabase.from('products').insert(batch);
        if (error && isMissingCategoryPredictionColumn(error) && batch.some(row => row.category_prediction)) {
          categoryPredictionColumnUnavailable = true;
          const withoutPredictions = batch.map(({ category_prediction, ...product }) => product);
          const retry = await supabase.from('products').insert(withoutPredictions);
          if (retry.error) throw new Error(`Erro ao importar produtos: ${retry.error.message}`);
          continue;
        }
        if (error) throw new Error(`Erro ao importar produtos: ${error.message}`);
      }

      await refreshContainers();
      setImportOpen(false);
      setPendingFile(null);
      setImportStatus('');
      navigate(`/produtos?container=${encodeURIComponent(container.id)}`);
      const imageCount = rows.reduce(
        (total, product) => total + Number(Boolean(product.img_path)) + Number(Boolean(product.img_path_secondary)),
        0,
      );
      const categoryWarnings = [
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
      notify(`${imageCount
        ? `Contêiner importado com ${rows.length} produtos e ${imageCount} imagens.`
        : `Contêiner importado com ${rows.length} produtos.`}${categoryWarnings.length
        ? ` ${categoryWarnings.join(' ')}`
        : ''}`);
    } catch (error) {
      let message = error.message || String(error);
      if (containerId) {
        const cleanup = await supabase.from('containers').delete().eq('id', containerId);
        if (cleanup.error) {
          message += ` Não foi possível remover o contêiner incompleto: ${cleanup.error.message}`;
        } else {
          const failures = await removeImages(uploadedImagePaths);
          if (failures.length) message += ` Falha ao remover imagens enviadas: ${failures.join('; ')}`;
        }
      } else if (uploadedImagePaths.length) {
        const failures = await removeImages(uploadedImagePaths);
        if (failures.length) message += ` Falha ao remover imagens enviadas: ${failures.join('; ')}`;
      }
      setImportError(message);
    } finally {
      setImportBusy(false);
      setImportStatus('');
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
    const file = event.dataTransfer.files[0];
    if (file) openImport(file);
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
          <button className="btn" type="button" onClick={() => fileInput.current?.click()}>
            Importar contêiner
          </button>
          <input
            ref={fileInput}
            className="visually-hidden"
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={event => {
              const file = event.target.files?.[0];
              if (file) openImport(file);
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
              addProductOpen={addProductOpen}
              onAddProductOpenChange={setAddProductOpen}
            />
          }
        />
        <Route path="*" element={<NotFound />} />
      </Routes>

      {draggingFile && <div className="file-drop-hint">Solte a planilha para importar um contêiner</div>}
      {importOpen && pendingFile && (
        <ImportDialog
          file={pendingFile}
          busy={importBusy}
          error={importError}
          status={importStatus}
          onCancel={() => {
            setImportOpen(false);
            setPendingFile(null);
            setImportStatus('');
          }}
          onImport={importContainer}
        />
      )}
    </div>
  );
}
