(() => {
  const STORE_FIELD_SELECTOR = '#basic > div.ant-card-body > div > form > div:nth-child(1) > div.ant-col.ant-col-15.ant-form-item-control-wrapper > div > span > div > div > div > div';
  const TITLE_FIELD_SELECTOR = '#basic > div.ant-card-body > div > form > div.my_product_name.ant-row.ant-form-item.ant-form-item-with-help > div.ant-col.ant-col-15.ant-form-item-control-wrapper > div > span > span.input_suffix_custom.ant-input-affix-wrapper > input';
  const DESCRIPTION_FIELD_SELECTOR = '#basic > div.ant-card-body > div > form > div.description_item.ant-row.ant-form-item > div.ant-col.ant-col-15.ant-form-item-control-wrapper > div > span > div > textarea';
  const VARIANT_BASE_SKU_FIELD_SELECTOR = '#basic > div.ant-card-body > div > form > div:nth-child(5) > div.ant-col.ant-col-15.ant-form-item-control-wrapper > div > span > input';
  const VARIANT_SELECT_ALL_HEADER_SELECTOR = '#sales > div.ant-card-body > div > div > div > div.variation_list_body > div > div.vxe-table--render-wrapper > div.vxe-table--main-wrapper > div.vxe-table--header-wrapper.body--wrapper > table > thead > tr > th.vxe-header--column.col_16 > div > span > div > label > span:nth-child(2)';
  const VARIANT_PRICE_BATCH_TRIGGER_SELECTOR = '#sales > div.ant-card-body > div > div > div > div.variation_list_body > div > div.vxe-table--render-wrapper > div.vxe-table--main-wrapper > div.vxe-table--header-wrapper.body--wrapper > table > thead > tr > th.vxe-header--column.col_11.col--right > div > span > div > button';
  const SALES_QUANTITY_FIELD_SELECTOR = '#sales > div.ant-card-body > div > form.my_form_model.mt_20.ant-form.ant-form-horizontal > div:nth-child(2) > div.ant-col.ant-col-15.ant-form-item-control-wrapper > div > span > div:nth-child(2) > div.ant-col.ant-col-18.ant-form-item-control-wrapper > div > span > div > span.my_input_number_box.style_type1 > div > div.ant-input-number-input-wrap > input';
  const PURCHASE_LIMIT_FIELD_SELECTOR = '#sales > div.ant-card-body > div > div > form > div.ant-row.ant-form-item.ant-form-item-with-help > div.ant-col.ant-col-20.ant-form-item-control-wrapper > div > span > div > div.ant-input-number-input-wrap > input';
  const PROMOTION_QUANTITY_FIELD_SELECTOR = '#sales > div.ant-card-body > div > div > form > div:nth-child(2) > div.ant-col.ant-col-20.ant-form-item-control-wrapper > div > span > div > div.ant-input-number-input-wrap > input';
  const LISTING_TYPE_CONTAINER_SELECTOR = '#sales > div.ant-card-body > div > form.my_form_model.mb_20.ant-form.ant-form-horizontal > div > div.ant-col.ant-col-15.ant-form-item-control-wrapper > div > span > div > div';
  const COLOR_VARIATION_TRIGGER_SELECTOR = '#sales > div.ant-card-body > div > div > form > div > div.ant-col.ant-col-20.ant-form-item-control-wrapper > div > span > div > div > div:nth-child(2) > button';
  const SIMPLE_LISTING_RADIO_SELECTOR = `${LISTING_TYPE_CONTAINER_SELECTOR} > label:nth-child(1) > span.ant-radio > input`;
  const VARIANT_LISTING_RADIO_SELECTOR = `${LISTING_TYPE_CONTAINER_SELECTOR} > label:nth-child(2) > span.ant-radio > input`;
  const CHECKED_LISTING_RADIO_SELECTOR = `${LISTING_TYPE_CONTAINER_SELECTOR} > label.ant-radio-wrapper-checked > span.ant-radio.ant-radio-checked > input`;
  const OPTION_SELECTOR = [
    '.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-dropdown-menu-item',
    '.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option',
    '.ant-select-dropdown:not(.ant-select-dropdown-hidden) [role="option"]',
    '[role="listbox"] [role="option"]',
  ].join(', ');
  const WAIT_TIMEOUT_MS = 15000;
  const FIELD_WAIT_TIMEOUT_MS = 45000;
  const CATEGORY_WAIT_TIMEOUT_MS = 30000;
  const MANUAL_CATEGORY_WAIT_TIMEOUT_MS = 5 * 60 * 1000;
  const IMAGE_LINK_WAIT_TIMEOUT_MS = 15000;
  const POLL_INTERVAL_MS = 200;
  const STATUS_ID = 'upseller-bridge-store-status';
  const LISTING_HASH_KEY = 'zem-listing';
  const LISTING_PANEL_ID = 'upseller-bridge-listing-panel';

  function isVisible(element) {
    const bounds = element.getBoundingClientRect();
    const style = window.getComputedStyle(element);
    return bounds.width > 0
      && bounds.height > 0
      && style.display !== 'none'
      && style.visibility !== 'hidden';
  }

  function findStoreField() {
    const directMatch = document.querySelector(STORE_FIELD_SELECTOR);
    if (directMatch && isVisible(directMatch)) return directMatch;

    const labelledFormItem = Array.from(document.querySelectorAll('.ant-form-item')).find(item => {
      const label = item.querySelector('label')?.textContent || '';
      return /loja|store/i.test(label);
    });
    const labelledSelector = labelledFormItem?.querySelector('.ant-select-selector, [role="combobox"]');
    if (labelledSelector && isVisible(labelledSelector)) return labelledSelector;

    const fallback = document.querySelector('#basic form .ant-select-selector, #basic form [role="combobox"]');
    return fallback && isVisible(fallback) ? fallback : null;
  }

  function findFirstEnabledOption() {
    return Array.from(document.querySelectorAll(OPTION_SELECTOR)).find(option =>
      isVisible(option)
      && option.getAttribute('aria-disabled') !== 'true'
      && !option.classList.contains('ant-select-item-option-disabled')
      && !option.classList.contains('ant-select-dropdown-menu-item-disabled'),
    );
  }

  function findPromotionSelect() {
    const formItem = Array.from(document.querySelectorAll('.ant-form-item')).find(item =>
      /promoção de desconto/i.test(item.textContent || ''),
    );
    const control = formItem?.querySelector(
      '.ant-select-selector, .ant-select-selection, [role="combobox"]',
    ) || formItem?.querySelector('input.ant-select-search__field[autocomplete="off"]');
    if (control && isVisible(control)) return control;

    const placeholder = Array.from(
      document.querySelectorAll('.ant-select-selection-placeholder, .ant-select-selection__placeholder'),
    ).find(element => /selecione uma promoção/i.test(element.textContent || ''));
    const select = placeholder?.closest('.ant-select');
    const fallback = select?.querySelector(
      '.ant-select-selector, .ant-select-selection, [role="combobox"], input.ant-select-search__field[autocomplete="off"]',
    );
    return fallback && isVisible(fallback) ? fallback : null;
  }

  function findFirstPromotionOption() {
    const promotionTime = Array.from(document.querySelectorAll('div.time.f_placeholder'))
      .find(isVisible);
    if (promotionTime) {
      return promotionTime.closest(
        '.ant-select-dropdown-menu-item, .ant-select-item-option, [role="option"]',
      ) || promotionTime.parentElement || promotionTime;
    }

    const option = Array.from(document.querySelectorAll(OPTION_SELECTOR)).find(option =>
      isVisible(option)
      && option.getAttribute('aria-disabled') !== 'true'
      && !option.classList.contains('ant-select-item-option-disabled')
      && !option.classList.contains('ant-select-dropdown-menu-item-disabled'),
    );
    return option || null;
  }

  function waitForElement(findElement, errorMessage, timeoutMs = WAIT_TIMEOUT_MS) {
    return new Promise((resolve, reject) => {
      const startedAt = Date.now();
      const interval = window.setInterval(() => {
        const element = findElement();
        if (element) {
          window.clearInterval(interval);
          resolve(element);
          return;
        }

        if (Date.now() - startedAt >= timeoutMs) {
          window.clearInterval(interval);
          reject(new Error(errorMessage));
        }
      }, POLL_INTERVAL_MS);
    });
  }

  function waitForOptionalElement(findElement, timeoutMs) {
    return new Promise(resolve => {
      const startedAt = Date.now();
      const interval = window.setInterval(() => {
        const element = findElement();
        if (element) {
          window.clearInterval(interval);
          resolve(element);
          return;
        }

        if (Date.now() - startedAt >= timeoutMs) {
          window.clearInterval(interval);
          resolve(null);
        }
      }, POLL_INTERVAL_MS);
    });
  }

  function setNativeValue(element, value) {
    const prototype = element instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
    const valueSetter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;
    if (!valueSetter) throw new Error('Não foi possível definir o valor do campo.');

    valueSetter.call(element, value);
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function findFormFieldByLabel(pattern, selector) {
    const formItem = Array.from(document.querySelectorAll('#basic .ant-form-item')).find(item => {
      const label = item.querySelector('label')?.textContent || '';
      return pattern.test(label);
    });
    return formItem?.querySelector(selector) || null;
  }

  function findListingTitleField() {
    return document.querySelector(TITLE_FIELD_SELECTOR)
      || document.querySelector('#basic .my_product_name input')
      || findFormFieldByLabel(/nome do anúncio/i, 'input');
  }

  function findListingSkuField() {
    const labelledField = findFormFieldByLabel(/sku|商品编码|商品货号/i, 'input');
    if (labelledField && isVisible(labelledField)) return labelledField;

    const candidates = Array.from(
      document.querySelectorAll('#basic input[type="text"].ant-input[maxlength="100"]'),
    ).filter(isVisible);
    return candidates.length === 1 ? candidates[0] : null;
  }

  function findListingDescriptionField() {
    return document.querySelector(DESCRIPTION_FIELD_SELECTOR)
      || document.querySelector('#basic .description_item textarea')
      || findFormFieldByLabel(/descrição/i, 'textarea');
  }

  function findSalesPriceField(labelPattern) {
    const sales = document.querySelector('#sales');
    if (!sales) return null;

    const fieldSelector = 'input[role="spinbutton"][aria-valuemin="0"][min="0"][step="1"].ant-input-number-input';
    const labels = Array.from(sales.querySelectorAll('label, .ant-form-item-label, .f_title'));
    for (const label of labels) {
      const labelText = (label.textContent || '').replace(/\s+/g, ' ').replace(/\*/g, '').trim();
      if (!labelPattern.test(labelText)) continue;

      const row = label.closest('.ant-form-item, .ant-row') || label.parentElement;
      const field = row?.querySelector(fieldSelector);
      if (field && isVisible(field)) return field;
    }
    return null;
  }

  function findSalesFieldByLabel(labelPattern) {
    const sales = document.querySelector('#sales');
    if (!sales) return null;

    const labels = Array.from(sales.querySelectorAll('label, .ant-form-item-label, .f_title'));
    for (const label of labels) {
      const labelText = (label.textContent || '').replace(/\s+/g, ' ').replace(/\*/g, '').trim();
      if (!labelPattern.test(labelText)) continue;

      const row = label.closest('.ant-form-item, .ant-row') || label.parentElement;
      const field = Array.from(row?.querySelectorAll('input[role="spinbutton"]') || [])
        .find(isVisible);
      if (field) return field;
    }
    return null;
  }

  function isImageLinkMenuItem(element) {
    const label = (element.textContent || '').replace(/\s+/g, ' ').trim();
    return /a partir de web/i.test(label);
  }

  function findImageLinkMenuItem() {
    const menuItem = Array.from(document.querySelectorAll('li, [role="menuitem"]'))
      .find(element => isVisible(element) && isImageLinkMenuItem(element));
    if (menuItem) return menuItem;

    return Array.from(document.querySelectorAll(
      'body > div > div > div > ul > li:nth-child(2)',
    )).find(isVisible) || null;
  }

  function findImageLinkDialog() {
    const textarea = Array.from(document.querySelectorAll('textarea.ant-input')).find(element =>
      isVisible(element) && /digite o link da imagem, um link por linha/i.test(element.placeholder || ''),
    );
    if (!textarea) return null;

    return {
      textarea,
      container: textarea.closest('.ant-modal, [role="dialog"]') || textarea.parentElement,
    };
  }

  function getAddedImageCount() {
    const text = document.querySelector('#images')?.textContent || '';
    const match = text.match(/\(?\s*(\d+)\s*\/\s*9\s*\)?/);
    return match ? Number(match[1]) : null;
  }

  function findImageMenuTrigger() {
    const imageLabel = /imagem|imagens|foto|fotos|image|images|photo|图片/i;
    const addImagesButton = Array.from(document.querySelectorAll(
      'button, [role="button"], .ant-dropdown-trigger, [aria-haspopup="menu"]',
    )).find(element =>
      isVisible(element)
      && !element.disabled
      && /adicionar imagens/i.test((element.textContent || '').replace(/\s+/g, ' ').trim()),
    );
    if (addImagesButton) {
      return addImagesButton.closest('.ant-dropdown-trigger, [aria-haspopup="menu"]')
        || addImagesButton;
    }

    const imageSection = document.querySelector('#images');
    const imageSectionControls = Array.from(
      imageSection?.querySelectorAll('.ant-dropdown-trigger, [aria-haspopup="menu"], button, [role="button"]') || [],
    ).filter(element => isVisible(element) && !element.disabled);
    const sectionDropdownTrigger = imageSectionControls.find(element =>
      /adicionar imagens/i.test(element.textContent?.trim() || ''),
    );
    if (sectionDropdownTrigger) return sectionDropdownTrigger;

    const imageFormItem = Array.from(document.querySelectorAll('#basic .ant-form-item')).find(item =>
      imageLabel.test([
        item.querySelector('label')?.textContent,
        item.textContent,
        item.getAttribute('aria-label'),
      ].filter(Boolean).join(' ')),
    );
    const candidates = Array.from(
      imageFormItem?.querySelectorAll('.ant-dropdown-trigger, [aria-haspopup="menu"], button, [role="button"]') || [],
    ).filter(element => isVisible(element) && !element.disabled);

    const dropdownTrigger = candidates.find(element =>
      element.classList.contains('ant-dropdown-trigger') || element.getAttribute('aria-haspopup') === 'menu',
    );
    if (dropdownTrigger) return dropdownTrigger;

    const namedTrigger = Array.from(document.querySelectorAll(
      '.ant-dropdown-trigger, [aria-haspopup="menu"], button, [role="button"]',
    )).find(element =>
      isVisible(element)
      && !element.disabled
      && imageLabel.test([
        element.textContent,
        element.getAttribute('aria-label'),
        element.getAttribute('title'),
      ].filter(Boolean).join(' ')),
    );
    return namedTrigger || null;
  }

  async function openImageLinkDialog() {
    let dialog = findImageLinkDialog();
    if (dialog) return dialog;

    let menuItem = findImageLinkMenuItem();
    if (!menuItem) {
      const trigger = findImageMenuTrigger();
      if (!trigger) {
        throw new Error('Não encontrei o menu de imagens do UpSeller. As imagens continuam disponíveis no painel para baixar.');
      }
      const hoverTarget = trigger.closest('.ant-dropdown-trigger, [aria-haspopup="menu"]') || trigger;
      hoverTarget.dispatchEvent(new MouseEvent('mouseover', {
        bubbles: true,
        cancelable: true,
        view: window,
      }));
      hoverTarget.dispatchEvent(new MouseEvent('mouseenter', {
        bubbles: false,
        cancelable: false,
        view: window,
      }));
      menuItem = await waitForOptionalElement(findImageLinkMenuItem, 800);
      if (!menuItem) {
        trigger.click();
      }
      menuItem = await waitForElement(
        findImageLinkMenuItem,
        'O menu de imagens não abriu no UpSeller.',
        IMAGE_LINK_WAIT_TIMEOUT_MS,
      );
    }

    menuItem.click();
    return waitForElement(
      findImageLinkDialog,
      'O campo de links de imagem não abriu no UpSeller.',
      IMAGE_LINK_WAIT_TIMEOUT_MS,
    );
  }

  async function addGeneratedImageByLink(url) {
    if (typeof url !== 'string' || !url.trim()) {
      throw new Error('O link da imagem gerada está vazio.');
    }

    let parsedUrl;
    try {
      parsedUrl = new URL(url);
    } catch {
      throw new Error('O link da imagem gerada é inválido.');
    }
    if (parsedUrl.protocol !== 'https:') {
      throw new Error('O link da imagem precisa usar HTTPS para ser adicionado ao UpSeller.');
    }

    const dialog = await openImageLinkDialog();
    const previousImageCount = getAddedImageCount();
    if (dialog.textarea.disabled || dialog.textarea.readOnly) {
      throw new Error('O campo de links de imagem está bloqueado no UpSeller.');
    }
    setNativeValue(dialog.textarea, url);

    const addButton = Array.from(dialog.container.querySelectorAll('button.ant-btn-primary')).find(button =>
      isVisible(button) && button.textContent?.trim() === 'Adicionar' && !button.disabled,
    );
    if (!addButton) {
      throw new Error('Não encontrei o botão “Adicionar” no formulário de links de imagem.');
    }
    addButton.click();
    await waitForElement(
      () => {
        if (!dialog.container.isConnected || !isVisible(dialog.container)) return true;
        const currentImageCount = getAddedImageCount();
        if (previousImageCount !== null && currentImageCount !== null) {
          return currentImageCount > previousImageCount ? true : null;
        }
        return dialog.textarea.value.trim() === '' ? true : null;
      },
      'O UpSeller não confirmou a inclusão da imagem.',
      IMAGE_LINK_WAIT_TIMEOUT_MS,
    );
  }

  function findCategoryModal() {
    return Array.from(document.querySelectorAll('.ant-modal, [role="dialog"]')).find(modal =>
      isVisible(modal)
      && modal.querySelector('.category_list')
      && /selecionar categoria/i.test(modal.textContent || ''),
    ) || null;
  }

  function findCategoryTrigger() {
    const formItem = Array.from(document.querySelectorAll('#basic .ant-form-item')).find(item => {
      const label = item.querySelector('label')?.textContent || '';
      return /categoria/i.test(label);
    });
    const formTrigger = Array.from(
      formItem?.querySelectorAll('button, [role="button"], .ant-select-selector, [tabindex="0"]') || [],
    ).find(element => isVisible(element) && !element.disabled);
    if (formTrigger) return formTrigger;

    return Array.from(document.querySelectorAll('button, [role="button"], .ant-btn')).find(element =>
      isVisible(element)
      && /^(selecionar categoria|categoria)$/i.test((element.textContent || '').trim()),
    ) || null;
  }

  async function openCategoryModal() {
    const existingModal = findCategoryModal();
    if (existingModal) return existingModal;

    const trigger = findCategoryTrigger();
    if (!trigger) {
      throw new Error('Não encontrei o campo de categoria. Abra “Selecionar Categoria” no formulário e tente novamente.');
    }
    trigger.click();
    return waitForElement(
      findCategoryModal,
      'O seletor de categorias não abriu no UpSeller.',
      CATEGORY_WAIT_TIMEOUT_MS,
    );
  }

  function findCategoryColumns(modal) {
    return Array.from(modal.querySelectorAll('.category_list .o_a')).filter(column =>
      isVisible(column) && column.querySelector('.category_column_list'),
    );
  }

  function getCategoryItems(column) {
    return Array.from(column.querySelectorAll('.category_column_list')).filter(item =>
      isVisible(item) && item.querySelector('.category_name'),
    );
  }

  function getCategoryColumnSignature(column) {
    return getCategoryItems(column).map(getCategoryName).join('\u0000');
  }

  function getCategoryName(item) {
    const name = item.querySelector('.category_name');
    return name?.getAttribute('title')?.trim() || name?.textContent?.trim() || '';
  }

  function categoryHasChildren(item) {
    return Boolean(item.querySelector('.category_name_icon, .icon_right_4'));
  }

  function requestCategoryChoice(port, path, candidates, candidatesHaveChildren = []) {
    return new Promise((resolve, reject) => {
      const requestId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const timeout = window.setTimeout(() => {
        cleanup();
        reject(new Error('A classificação da categoria demorou demais para responder.'));
      }, CATEGORY_WAIT_TIMEOUT_MS);
      const cleanup = () => {
        window.clearTimeout(timeout);
        port.onMessage.removeListener(onMessage);
        port.onDisconnect.removeListener(onDisconnect);
      };
      const onDisconnect = () => {
        cleanup();
        reject(new Error('A conexão com a extensão foi encerrada durante a seleção da categoria.'));
      };
      const onMessage = message => {
        if (message.type !== 'category-choice' || message.requestId !== requestId) return;
        cleanup();
        if (message.error) {
          reject(new Error(message.error));
          return;
        }
        resolve(message.optionIndex);
      };

      port.onMessage.addListener(onMessage);
      port.onDisconnect.addListener(onDisconnect);
      try {
        port.postMessage({
          type: 'category-options',
          requestId,
          path,
          candidates,
          candidatesHaveChildren,
        });
      } catch (error) {
        cleanup();
        reject(error);
      }
    });
  }

  function normalizeCategoryText(value) {
    return String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function productMentionsFaucet(product) {
    const productText = [product?.title, product?.description]
      .filter(value => typeof value === 'string')
      .join(' ')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
    return /\btorneiras?\b/.test(productText);
  }

  function getRootCategoryFallbackIndex(candidates, product) {
    if (!productMentionsFaucet(product)) return -1;

    return candidates.findIndex(candidate => normalizeCategoryText(candidate) === 'casa e decoracao');
  }

  async function waitForManualCategorySelection(modal, setStatus) {
    setStatus('Não encontrei uma categoria adequada automaticamente. Escolha a categoria correta no UpSeller e clique em “Selecionar” para continuar.');

    let confirmed = false;
    let cancelled = false;
    const handleClick = event => {
      const button = event.target.closest?.('button');
      if (!button || !modal.contains(button)) return;
      const label = (button.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
      if (label === 'selecionar') confirmed = true;
      if (label === 'cancelar') cancelled = true;
    };

    document.addEventListener('click', handleClick, true);
    try {
      const startedAt = Date.now();
      while (Date.now() - startedAt < MANUAL_CATEGORY_WAIT_TIMEOUT_MS) {
        if (!modal.isConnected || !isVisible(modal)) {
          if (confirmed) return { path: [], manuallySelected: true };
          if (cancelled) throw new Error('A seleção manual da categoria foi cancelada.');
          throw new Error('O seletor de categorias foi fechado sem confirmar uma categoria.');
        }
        await new Promise(resolve => window.setTimeout(resolve, POLL_INTERVAL_MS));
      }
      throw new Error('O tempo para confirmar a categoria manualmente expirou.');
    } finally {
      document.removeEventListener('click', handleClick, true);
    }
  }

  async function selectListingCategory(port, setStatus, product) {
    const modal = await openCategoryModal();
    const preferredCategoryPath = Array.isArray(product?.preferredCategoryPath)
      ? product.preferredCategoryPath
      : [];
    let followPreferredPath = true;
    let path = [];
    let depth = 0;
    const categoryHistory = [];
    const triedOptionsByDepth = new Map();
    const tryAlternateBranch = async failedDepth => {
      for (let parentDepth = failedDepth - 1; parentDepth >= 0; parentDepth -= 1) {
        const previous = categoryHistory[parentDepth];
        if (!previous) continue;

        let triedOptions = triedOptionsByDepth.get(parentDepth);
        if (!triedOptions) {
          triedOptions = new Set([previous.selectedName]);
          triedOptionsByDepth.set(parentDepth, triedOptions);
        }
        const alternativeIndexes = previous.candidates
          .map((candidate, index) => ({ candidate, index }))
          .filter(({ candidate }) => !triedOptions.has(candidate))
          .map(({ index }) => index);
        const alternatives = alternativeIndexes.map(index => previous.candidates[index]);
        if (!alternatives.length) continue;
        const alternativesHaveChildren = alternativeIndexes.map(index =>
          Boolean(previous.candidatesHaveChildren[index]),
        );
        const pathContainsHome = previous.pathBefore.some(part =>
          normalizeCategoryText(part) === 'casa e decoracao',
        );
        const faucetToolsIndex = productMentionsFaucet(product) && pathContainsHome
          ? alternatives.findIndex(candidate =>
            normalizeCategoryText(candidate).startsWith('ferramentas e melhorias para a'),
          )
          : -1;
        setStatus(faucetToolsIndex >= 0
          ? 'Torneiras não aparece em Banheiros; tentando Ferramentas e Melhorias para a Casa…'
          : `Nenhuma subcategoria adequada em “${previous.selectedName}”; procurando outro caminho…`);
        let alternativeIndex = faucetToolsIndex >= 0
          ? faucetToolsIndex
          : await requestCategoryChoice(
            port,
            previous.pathBefore,
            alternatives,
            alternativesHaveChildren,
          );
        if (alternativeIndex === null) {
          alternativeIndex = alternativesHaveChildren.findIndex(Boolean);
          if (alternativeIndex < 0) {
            alternatives.forEach(candidate => triedOptions.add(candidate));
            continue;
          }
          setStatus(`A IA continua buscando nas subcategorias de “${alternatives[alternativeIndex]}”…`);
        }
        if (!Number.isInteger(alternativeIndex) || alternativeIndex < 0 || alternativeIndex >= alternatives.length) {
          throw new Error('A IA retornou uma categoria alternativa que não está disponível.');
        }

        const alternativeName = alternatives[alternativeIndex];
        triedOptions.add(alternativeName);
        const parentColumn = findCategoryColumns(modal)[parentDepth];
        const alternativeItem = getCategoryItems(parentColumn).find(item =>
          getCategoryName(item) === alternativeName,
        );
        if (!alternativeItem) throw new Error('A categoria alternativa não está mais disponível no UpSeller.');

        const hasChildren = categoryHasChildren(alternativeItem);
        const nextColumnIndex = parentDepth + 1;
        const previousNextColumn = findCategoryColumns(modal)[nextColumnIndex] || null;
        const previousSignature = previousNextColumn
          ? getCategoryColumnSignature(previousNextColumn)
          : '';
        const clickedAt = Date.now();
        alternativeItem.click();
        path = [...previous.pathBefore, alternativeName];
        categoryHistory.length = parentDepth + 1;
        categoryHistory[parentDepth] = { ...previous, selectedName: alternativeName };
        setStatus(`Tentando categoria alternativa: ${path.join(' > ')}`);
        if (!hasChildren) return { hasChildren: false };
        if (parentDepth === 5) throw new Error('A categoria abriu mais níveis do que o esperado.');

        await waitForElement(
          () => {
            const nextColumn = findCategoryColumns(modal)[nextColumnIndex] || null;
            if (!nextColumn) return null;
            const changed = !previousNextColumn
              || nextColumn !== previousNextColumn
              || getCategoryColumnSignature(nextColumn) !== previousSignature;
            return changed || Date.now() - clickedAt >= 700 ? nextColumn : null;
          },
          'A categoria alternativa não abriu suas subcategorias.',
          CATEGORY_WAIT_TIMEOUT_MS,
        );
        return { hasChildren: true, nextDepth: nextColumnIndex };
      }
      return null;
    };

    while (depth < 6) {
      const columnIndex = depth;
      setStatus(`Classificando categoria — bloco ${depth + 1}…`);
      const column = await waitForElement(
        () => findCategoryColumns(modal)[columnIndex] || null,
        'Não encontrei uma coluna de categorias no seletor do UpSeller.',
        CATEGORY_WAIT_TIMEOUT_MS,
      );
      const items = getCategoryItems(column);
      const candidates = items.map(getCategoryName);
      const candidatesHaveChildren = items.map(categoryHasChildren);
      if (!candidates.length || candidates.some(candidate => !candidate)) {
        throw new Error('O UpSeller não apresentou opções de categoria válidas.');
      }

      const preferredCategory = followPreferredPath ? preferredCategoryPath[depth] : undefined;
      const preferredIndex = typeof preferredCategory === 'string'
        ? candidates.findIndex(candidate =>
          normalizeCategoryText(candidate) === normalizeCategoryText(preferredCategory),
        )
        : -1;
      let optionIndex;
      if (preferredIndex >= 0) {
        optionIndex = preferredIndex;
        setStatus(`Categoria provável: ${[...path, candidates[preferredIndex]].join(' > ')}`);
      } else {
        followPreferredPath = false;
        if (preferredCategory) {
          setStatus(`A categoria provável “${preferredCategory}” não apareceu nesta lista; procurando a melhor opção…`);
        } else {
          setStatus(`Classificando categoria — bloco ${depth + 1}…`);
        }
        optionIndex = await requestCategoryChoice(port, path, candidates, candidatesHaveChildren);
      }
      if (optionIndex === null) {
        const fallbackIndex = depth === 0 ? getRootCategoryFallbackIndex(candidates, product) : -1;
        if (fallbackIndex >= 0) {
          optionIndex = fallbackIndex;
          setStatus('Avaliando a categoria Casa e Decoração para a torneira e procurando a subcategoria mais adequada…');
        } else {
          const alternative = await tryAlternateBranch(depth);
          if (!alternative) {
            return await waitForManualCategorySelection(modal, setStatus);
          }
          if (!alternative.hasChildren) break;
          depth = alternative.nextDepth;
          continue;
        }
      }
      const selectedItem = items[optionIndex];
      if (!selectedItem) throw new Error('A opção de categoria escolhida não está mais disponível.');

      const selectedName = candidates[optionIndex];
      categoryHistory[depth] = {
        pathBefore: [...path],
        candidates,
        candidatesHaveChildren,
        selectedName,
      };
      let triedOptions = triedOptionsByDepth.get(depth);
      if (!triedOptions) {
        triedOptions = new Set();
        triedOptionsByDepth.set(depth, triedOptions);
      }
      triedOptions.add(selectedName);
      path.push(candidates[optionIndex]);
      setStatus(`Categoria do bloco ${depth + 1}: ${selectedName}`);
      const hasChildren = categoryHasChildren(selectedItem);
      const nextColumnIndex = columnIndex + 1;
      const previousNextColumn = findCategoryColumns(modal)[nextColumnIndex] || null;
      const previousSignature = previousNextColumn
        ? getCategoryColumnSignature(previousNextColumn)
        : '';
      const clickedAt = Date.now();
      selectedItem.click();
      if (!hasChildren) break;

      await waitForElement(
        () => {
          const nextColumn = findCategoryColumns(modal)[nextColumnIndex] || null;
          if (!nextColumn) return null;
          const changed = !previousNextColumn
            || nextColumn !== previousNextColumn
            || getCategoryColumnSignature(nextColumn) !== previousSignature;
          return changed || Date.now() - clickedAt >= 700 ? nextColumn : null;
        },
        'A subcategoria escolhida não abriu no UpSeller.',
        CATEGORY_WAIT_TIMEOUT_MS,
      );
      if (depth === 5) throw new Error('A categoria abriu mais níveis do que o esperado.');
      depth = nextColumnIndex;
    }

    const confirmButton = await waitForElement(
      () => Array.from(modal.querySelectorAll('button')).find(button =>
        isVisible(button)
        && !button.disabled
        && (button.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase() === 'selecionar',
      ) || null,
      'Não encontrei o botão “Selecionar” para confirmar a categoria.',
      CATEGORY_WAIT_TIMEOUT_MS,
    );
    if (modal.contains(document.activeElement)) document.activeElement.blur();
    confirmButton.click();
    await waitForElement(
      () => !modal.isConnected || !isVisible(modal) ? true : null,
      'O seletor de categorias não fechou após a confirmação.',
      CATEGORY_WAIT_TIMEOUT_MS,
    );
    return { path, manuallySelected: false };
  }

  async function selectFirstPromotion() {
    let promotionOption = findFirstPromotionOption();
    if (!promotionOption) {
      const promotionSelect = findPromotionSelect();
      if (!promotionSelect) {
        throw new Error('Não encontrei o seletor “Promoção de Desconto” no UpSeller.');
      }
      promotionSelect.click();
      promotionOption = await waitForElement(
        findFirstPromotionOption,
        'O menu de promoções não abriu ou não tem opções disponíveis.',
        WAIT_TIMEOUT_MS,
      );
    }

    promotionOption.click();
    await waitForElement(
      () => !isVisible(promotionOption) ? true : null,
      'Não foi possível selecionar a primeira promoção no UpSeller.',
      WAIT_TIMEOUT_MS,
    );
  }

  async function fillListingFields(title, description, sku) {
    const shouldFillSku = sku !== null;
    if (shouldFillSku && (typeof sku !== 'string' || !sku.trim())) {
      throw new Error('O SKU principal do produto não foi recebido do catálogo.');
    }
    if (shouldFillSku && sku.trim().length > 100) {
      throw new Error('O SKU do produto excede o limite de 100 caracteres do UpSeller.');
    }

    const fields = await waitForElement(() => {
      const titleField = findListingTitleField();
      const descriptionField = findListingDescriptionField();
      const skuField = shouldFillSku ? findListingSkuField() : null;
      return titleField && descriptionField && (!shouldFillSku || skuField)
        ? { titleField, descriptionField, skuField }
        : null;
    }, shouldFillSku
      ? 'Os campos de título, descrição e SKU não foram encontrados no formulário. Verifique se a página de criação da Shopee terminou de carregar.'
      : 'Os campos de título e descrição não foram encontrados no formulário. Verifique se a página de criação da Shopee terminou de carregar.',
    FIELD_WAIT_TIMEOUT_MS);

    if (fields.titleField.disabled || fields.titleField.readOnly
      || fields.descriptionField.disabled || fields.descriptionField.readOnly
      || (fields.skuField && (fields.skuField.disabled || fields.skuField.readOnly))) {
      throw new Error(shouldFillSku
        ? 'Os campos de título, descrição ou SKU estão bloqueados no UpSeller.'
        : 'Os campos de título ou descrição estão bloqueados no UpSeller.');
    }

    setNativeValue(fields.titleField, title);
    setNativeValue(fields.descriptionField, description);
    if (fields.skuField) setNativeValue(fields.skuField, sku.trim());
  }

  function normalizeColorLabel(value) {
    return String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLocaleLowerCase('pt-BR');
  }

  const STANDARD_COLOR_LABELS = new Map([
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
  ]);

  function findColorVariantCard() {
    return Array.from(document.querySelectorAll('#sales .my_card.variants_attr_card')).find(card => {
      const title = card.querySelector('.ant-card-head-title, .variants_attr_title, .variant_attr_title');
      if (title && normalizeColorLabel(title.textContent).startsWith('cor')) return true;

      const directTextHasColorTitle = Array.from(card.querySelectorAll('div, span, strong, label'))
        .some(element => Array.from(element.childNodes)
          .filter(node => node.nodeType === Node.TEXT_NODE)
          .some(node => normalizeColorLabel(node.textContent) === 'cor'));
      if (directTextHasColorTitle) return true;

      const firstBodyChild = card.querySelector('.ant-card-body')?.firstElementChild;
      return Boolean(firstBodyChild && normalizeColorLabel(firstBodyChild.textContent).startsWith('cor'));
    }) || null;
  }

  function findColorOption(card, colorName) {
    const target = normalizeColorLabel(colorName);
    const options = Array.from(card.querySelectorAll('.ant-checkbox-group li'));
    for (const option of options) {
      const label = option.querySelector('label');
      const checkbox = label?.querySelector('input[type="checkbox"]')
        || option.querySelector('input[type="checkbox"]');
      if (label && checkbox && normalizeColorLabel(label.textContent) === target) {
        return { label, checkbox };
      }
    }
    return null;
  }

  async function ensureColorVariantCard() {
    let card = findColorVariantCard();
    if (card) return card;

    const addVariantButton = document.querySelector(COLOR_VARIATION_TRIGGER_SELECTOR);
    if (!addVariantButton || !isVisible(addVariantButton) || addVariantButton.disabled) {
      throw new Error('Não encontrei o botão para adicionar o atributo de cor no UpSeller.');
    }
    addVariantButton.click();

    const colorChoice = await waitForElement(
      () => {
        const existingCard = findColorVariantCard();
        if (existingCard) return { card: existingCard };
        const choices = Array.from(document.querySelectorAll(
          '.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option, .ant-dropdown-menu-item, [role="option"], [role="menuitem"]',
        ));
        const choice = choices.find(option =>
          isVisible(option) && normalizeColorLabel(option.textContent) === 'cor',
        );
        return choice ? { choice } : null;
      },
      'O UpSeller não apresentou o atributo de variação “Cor”.',
      FIELD_WAIT_TIMEOUT_MS,
    );
    if (colorChoice.card) return colorChoice.card;

    colorChoice.choice.click();
    card = await waitForElement(
      findColorVariantCard,
      'O atributo “Cor” não foi adicionado no UpSeller.',
      FIELD_WAIT_TIMEOUT_MS,
    );
    return card;
  }

  async function addCustomColorOption(card, colorName) {
    const addOptionsButton = card.querySelector('.add_box button');
    if (!addOptionsButton || !isVisible(addOptionsButton) || addOptionsButton.disabled) {
      throw new Error(`Não encontrei “Adicionar Opções” para criar a cor ${colorName}.`);
    }
    addOptionsButton.click();

    const popover = await waitForElement(
      () => Array.from(document.querySelectorAll('.ant-popover')).find(item => {
        const input = item.querySelector('.ant-popover-inner input');
        return isVisible(item) && input && isVisible(input);
      }) || null,
      'O formulário para adicionar uma opção de cor não abriu.',
      FIELD_WAIT_TIMEOUT_MS,
    );
    const input = popover.querySelector('.ant-popover-inner input');
    const saveButton = popover.querySelector('.action_box .ml_8.d_ib button');
    if (!input || input.disabled || !saveButton || saveButton.disabled) {
      throw new Error(`O formulário para criar a cor ${colorName} está incompleto.`);
    }

    input.focus();
    setNativeValue(input, colorName);
    saveButton.click();
    await waitForElement(
      () => !popover.isConnected || !isVisible(popover) ? true : null,
      `O UpSeller não salvou a opção de cor ${colorName}.`,
      FIELD_WAIT_TIMEOUT_MS,
    );
  }

  async function configureColorVariants(variantProducts, variantColorOptions, setStatus, variantColorWarning) {
    const card = await ensureColorVariantCard();
    const variantSkus = new Set((variantProducts || []).map(candidate =>
      normalizeColorLabel(candidate.sku),
    ));
    const colorBySku = new Map();
    (variantColorOptions || []).forEach(option => {
      if (
        !option
        || typeof option.sku !== 'string'
        || typeof option.color !== 'string'
        || !option.color.trim()
        || typeof option.confidence !== 'number'
        || option.confidence < 0.75
        || !variantSkus.has(normalizeColorLabel(option.sku))
      ) return;
      colorBySku.set(normalizeColorLabel(option.sku), option.color.trim());
    });

    if (!colorBySku.size) {
      return variantColorWarning
        ? `O atributo Cor está pronto, mas revise as cores manualmente. ${variantColorWarning}`
        : 'O atributo Cor está pronto, mas a IA não identificou cores com confiança; revise as opções manualmente.';
    }

    const uniqueColors = [...new Set(colorBySku.values())];
    for (const detectedColor of uniqueColors) {
      const normalizedColor = normalizeColorLabel(detectedColor);
      const colorLabel = STANDARD_COLOR_LABELS.get(normalizedColor) || detectedColor;
      let currentCard = findColorVariantCard();
      let option = findColorOption(currentCard, colorLabel);

      if (!option) {
        setStatus(`A cor “${colorLabel}” não existe na lista padrão; criando a opção personalizada…`);
        await addCustomColorOption(currentCard, colorLabel);
        currentCard = await waitForElement(
          findColorVariantCard,
          'O cartão de opções de cor desapareceu após adicionar uma opção.',
          FIELD_WAIT_TIMEOUT_MS,
        );
        option = await waitForElement(
          () => findColorOption(currentCard, colorLabel),
          `O UpSeller não adicionou a opção de cor ${colorLabel}.`,
          FIELD_WAIT_TIMEOUT_MS,
        );
      }

      if (!option.checkbox.checked) {
        option.label.click();
        await waitForElement(
          () => option.checkbox.checked ? true : null,
          `O UpSeller não confirmou a seleção da cor ${colorLabel}.`,
          FIELD_WAIT_TIMEOUT_MS,
        );
      }
    }

    const missingSkus = [...variantSkus].filter(sku => !colorBySku.has(sku));
    const selectionStatus = missingSkus.length
      ? `Opções de cor selecionadas: ${uniqueColors.join(', ')}. Não foi possível identificar a cor de ${missingSkus.length} SKU(s); revise-os manualmente.`
      : `Opções de cor selecionadas: ${uniqueColors.join(', ')}.`;
    return variantColorWarning
      ? `${selectionStatus} ${variantColorWarning}`
      : selectionStatus;
  }

  async function fillVariantBaseSku(baseSku) {
    if (typeof baseSku !== 'string' || !baseSku.trim() || baseSku.trim().length > 100) {
      throw new Error('O SKU base da família de variações não é válido.');
    }

    const skuField = await waitForElement(() => {
      const exactField = document.querySelector(VARIANT_BASE_SKU_FIELD_SELECTOR);
      if (exactField && isVisible(exactField)) return exactField;
      const labelledField = findFormFieldByLabel(/sku principal|sku base/i, 'input');
      return labelledField && isVisible(labelledField) ? labelledField : null;
    }, 'Não encontrei o campo de SKU base das variações.', FIELD_WAIT_TIMEOUT_MS);
    if (skuField.disabled || skuField.readOnly) {
      throw new Error('O campo de SKU base está bloqueado no UpSeller.');
    }

    setNativeValue(skuField, baseSku.trim());
    const findFirstSkuSuggestion = () => {
      const exactSuggestion = document.querySelector(
        'body > div:nth-child(29) > div > div > ul > li:nth-child(1) > a',
      );
      if (exactSuggestion && isVisible(exactSuggestion)) return exactSuggestion;

      const fieldBounds = skuField.getBoundingClientRect();
      const suggestions = Array.from(document.querySelectorAll('body > div ul li a'))
        .filter(option => {
          if (!isVisible(option)) return false;
          const bounds = option.getBoundingClientRect();
          return bounds.bottom >= fieldBounds.top
            && bounds.top <= fieldBounds.bottom + 160
            && bounds.right >= fieldBounds.left - 40
            && bounds.left <= fieldBounds.right + 40;
        });
      return suggestions[0] || null;
    };
    const firstSuggestion = await waitForOptionalElement(findFirstSkuSuggestion, 5000);
    if (firstSuggestion) {
      firstSuggestion.click();
    } else {
      const variantRows = await waitForOptionalElement(
        () => Array.from(document.querySelectorAll(
          '#sales .variation_list_body .vxe-table--body-wrapper tbody tr, #sales .variation_list_body .vxe-body--row',
        )).find(isVisible) || null,
        5000,
      );
      if (!variantRows) {
        throw new Error('O UpSeller não apresentou uma sugestão nem gerou as linhas de variação para o SKU base.');
      }
    }

    await waitForElement(
      () => normalizeColorLabel(skuField.value) === normalizeColorLabel(baseSku) ? true : null,
      'O UpSeller não confirmou o SKU base selecionado.',
      FIELD_WAIT_TIMEOUT_MS,
    );
  }

  function getVariantSkuRows() {
    const table = document.querySelector('#sales .variation_list_body .vxe-table--main-wrapper');
    if (!table) return [];

    const headers = Array.from(table.querySelectorAll('.vxe-table--header-wrapper th'));
    const findColumn = pattern => {
      const index = headers.findIndex(item => pattern.test((item.textContent || '').trim()));
      const header = index >= 0 ? headers[index] : null;
      return {
        index,
        className: Array.from(header?.classList || [])
          .find(className => /^col_\d+$/.test(className)) || null,
      };
    };
    const colorColumn = findColumn(/^cor(?:\s|$)/i);
    const skuColumn = findColumn(/^sku(?:\s|$)/i);
    if (colorColumn.index < 0 || skuColumn.index < 0) return [];

    return Array.from(table.querySelectorAll('.vxe-table--body-wrapper tbody tr'))
      .filter(isVisible)
      .map(row => {
        const cells = Array.from(row.querySelectorAll('td'));
        const colorCell = (colorColumn.className && row.querySelector(`td.${colorColumn.className}`))
          || cells[colorColumn.index];
        const skuCell = (skuColumn.className && row.querySelector(`td.${skuColumn.className}`))
          || cells[skuColumn.index];
        const skuField = skuCell?.querySelector('input');
        const colorText = [
          colorCell?.textContent || '',
          ...Array.from(colorCell?.querySelectorAll('[title], [alt]') || [])
            .flatMap(element => [element.getAttribute('title') || '', element.getAttribute('alt') || '']),
        ].join(' ');
        return {
          color: normalizeColorLabel(colorText),
          skuField: skuField && isVisible(skuField) ? skuField : null,
        };
      });
  }

  function resolveVariantRowColor(rowColor, colorLabels) {
    if (!rowColor) return null;
    const matches = colorLabels.map(label => {
      const aliases = [...STANDARD_COLOR_LABELS]
        .filter(([, standard]) => normalizeColorLabel(standard) === label)
        .map(([alias]) => normalizeColorLabel(alias));
      aliases.push(label);
      const matchedAlias = aliases
        .filter(alias => ` ${rowColor} `.includes(` ${alias} `))
        .sort((left, right) => right.length - left.length)[0];
      return matchedAlias ? { label, length: matchedAlias.length } : null;
    }).filter(Boolean).sort((left, right) => right.length - left.length);
    return matches.length && (matches.length === 1 || matches[0].length > matches[1].length)
      ? matches[0].label
      : null;
  }

  function canonicalColorLabel(color) {
    const normalized = normalizeColorLabel(color);
    return normalizeColorLabel(STANDARD_COLOR_LABELS.get(normalized) || color);
  }

  async function fillVariantSkusByColor(variantProducts, variantColorOptions) {
    const productsBySku = new Map((variantProducts || [])
      .filter(candidate => typeof candidate?.sku === 'string' && candidate.sku.trim())
      .map(candidate => [normalizeColorLabel(candidate.sku), candidate.sku.trim()]));
    const colorsBySku = new Map();
    (variantColorOptions || []).forEach(option => {
      if (
        !option
        || typeof option.sku !== 'string'
        || typeof option.color !== 'string'
        || !option.color.trim()
        || typeof option.confidence !== 'number'
        || option.confidence < 0.75
        || !productsBySku.has(normalizeColorLabel(option.sku))
      ) return;
      const skuKey = normalizeColorLabel(option.sku);
      if (!colorsBySku.has(skuKey)) colorsBySku.set(skuKey, new Set());
      colorsBySku.get(skuKey).add(canonicalColorLabel(option.color));
    });

    const skusByColor = new Map();
    colorsBySku.forEach((colors, skuKey) => {
      if (colors.size !== 1) return;
      const color = [...colors][0];
      if (!skusByColor.has(color)) skusByColor.set(color, new Set());
      skusByColor.get(color).add(skuKey);
    });
    const uniqueSkuByColor = new Map(
      [...skusByColor].filter(([, skus]) => skus.size === 1)
        .map(([color, skus]) => [color, productsBySku.get([...skus][0])]),
    );
    const colorLabels = [...uniqueSkuByColor.keys()];
    const missingMappings = [...productsBySku.keys()].filter(sku => {
      const colors = colorsBySku.get(sku);
      return !colors || colors.size !== 1 || !uniqueSkuByColor.has([...colors][0]);
    });
    if (!colorLabels.length) {
      return 'SKUs das variantes não foram preenchidos: não há um mapeamento de cor confiável para os SKUs do catálogo; revise manualmente.';
    }

    const rows = await waitForOptionalElement(() => {
      const currentRows = getVariantSkuRows();
      return currentRows.length ? currentRows : null;
    }, 8000);
    if (!rows) {
      return 'Não encontrei as linhas de cor e SKU no UpSeller; revise os SKUs das variantes manualmente.';
    }

    const occurrencesByColor = new Map();
    let filled = 0;
    let unresolved = 0;
    let unmatchedColors = 0;
    let missingSkuFields = 0;
    for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
      const row = rows[rowIndex];
      const color = resolveVariantRowColor(row.color, colorLabels);
      const expectedSku = color ? uniqueSkuByColor.get(color) : null;
      if (!color || !expectedSku) {
        unmatchedColors += 1;
        unresolved += 1;
        continue;
      }
      if (!row.skuField) {
        missingSkuFields += 1;
        unresolved += 1;
        continue;
      }

      const occurrence = occurrencesByColor.get(color) || 0;
      occurrencesByColor.set(color, occurrence + 1);
      const findCurrentRow = () => {
        const matchingRows = getVariantSkuRows().filter(candidate =>
          resolveVariantRowColor(candidate.color, colorLabels) === color,
        );
        return matchingRows[occurrence] || null;
      };
      if (row.skuField.disabled || row.skuField.readOnly) {
        unresolved += 1;
        continue;
      }
      if (normalizeColorLabel(row.skuField.value) !== normalizeColorLabel(expectedSku)) {
        row.skuField.focus();
        setNativeValue(row.skuField, expectedSku);
        row.skuField.dispatchEvent(new Event('blur', { bubbles: true }));
      }

      await waitForElement(
        () => {
          const currentRow = findCurrentRow();
          return currentRow?.skuField
            && normalizeColorLabel(currentRow.skuField.value) === normalizeColorLabel(expectedSku)
            ? true
            : null;
        },
        `O UpSeller não confirmou o SKU ${expectedSku} para a cor ${color}.`,
        FIELD_WAIT_TIMEOUT_MS,
      );
      filled += 1;
    }

    const status = `SKUs associados à cor: ${filled} de ${rows.length} linha(s) preenchidas.`;
    const warnings = [];
    if (unmatchedColors) warnings.push(`${unmatchedColors} cor(es) sem mapeamento único para SKU`);
    if (missingSkuFields) warnings.push(`${missingSkuFields} campo(s) de SKU não encontrados na tabela`);
    if (unresolved) warnings.push('revise as linhas pendentes manualmente');
    if (missingMappings.length) warnings.push(`${missingMappings.length} SKU(s) do catálogo sem associação única de cor`);
    return warnings.length ? `${status} ${warnings.join('; ')}.` : status;
  }

  function isVariantSelectAllChecked(label) {
    const checkbox = label.querySelector('input[type="checkbox"]');
    return checkbox
      ? checkbox.checked
      : label.classList.contains('ant-checkbox-wrapper-checked')
        || Boolean(label.querySelector('.ant-checkbox-checked, .vxe-checkbox--checked'));
  }

  async function selectAllVariantRows() {
    const checkboxLabel = await waitForElement(() => {
      const target = document.querySelector(VARIANT_SELECT_ALL_HEADER_SELECTOR);
      return target && isVisible(target)
        ? target.closest('label')
        : null;
    }, 'Não encontrei o checkbox para selecionar todas as variações.', FIELD_WAIT_TIMEOUT_MS);
    if (!isVariantSelectAllChecked(checkboxLabel)) checkboxLabel.click();
    await waitForElement(
      () => isVariantSelectAllChecked(checkboxLabel) ? true : null,
      'O UpSeller não confirmou a seleção de todas as variações.',
      FIELD_WAIT_TIMEOUT_MS,
    );
  }

  function getVariantRegularPriceFields() {
    return Array.from(document.querySelectorAll(
      '#sales .variation_list_body .vxe-table--body-wrapper tbody tr td.col_11 input.ant-input-number-input, #sales .variation_list_body .vxe-table--body-wrapper tbody tr td.col_11 input',
    )).filter(field => isVisible(field) && !field.disabled && !field.readOnly);
  }

  function variantPricesMatch(fields, listingPrice) {
    const expectedCents = Math.round(listingPrice * 100);
    return fields.length > 0 && fields.every(field => {
      const value = Number(String(field.value).trim().replace(',', '.'));
      return Number.isFinite(value) && Math.round(value * 100) === expectedCents;
    });
  }

  async function setVariantRegularPrice(listingPrice) {
    if (
      typeof listingPrice !== 'number'
      || !Number.isFinite(listingPrice)
      || listingPrice <= 0
      || listingPrice > 999999.99
      || Math.round(listingPrice * 100) % 100 !== 99
    ) {
      throw new Error('O preço normal calculado para as variações é inválido.');
    }

    const batchButton = await waitForElement(() => {
      const button = document.querySelector(VARIANT_PRICE_BATCH_TRIGGER_SELECTOR);
      return button && isVisible(button) && !button.disabled ? button : null;
    }, 'Não encontrei a edição em lote do preço sem promoção.', FIELD_WAIT_TIMEOUT_MS);
    batchButton.click();

    const popover = await waitForElement(
      () => Array.from(document.querySelectorAll('.ant-popover')).find(item =>
        isVisible(item) && item.querySelector('.batch_edit_popover'),
      ) || null,
      'O formulário de edição em lote do preço não abriu.',
      FIELD_WAIT_TIMEOUT_MS,
    );
    const priceField = popover.querySelector(
      '.batch_edit_popover form input.ant-input-number-input, .batch_edit_popover form input',
    );
    const saveButton = popover.querySelector('.action_box .ml_8.d_ib button');
    if (!priceField || priceField.disabled || priceField.readOnly || !saveButton || saveButton.disabled) {
      throw new Error('O formulário de edição em lote não apresentou o campo de preço normal e o botão Salvar.');
    }

    priceField.focus();
    setNativeValue(priceField, listingPrice.toFixed(2));
    saveButton.click();
    await waitForElement(
      () => !popover.isConnected || !isVisible(popover) ? true : null,
      'O UpSeller não confirmou o preço normal das variações.',
      FIELD_WAIT_TIMEOUT_MS,
    );

    let priceFields = await waitForOptionalElement(() => {
      const fields = getVariantRegularPriceFields();
      return variantPricesMatch(fields, listingPrice) ? fields : null;
    }, 5000);
    if (priceFields) {
      await new Promise(resolve => window.setTimeout(resolve, 400));
      if (variantPricesMatch(getVariantRegularPriceFields(), listingPrice)) return;
    }

    priceFields = getVariantRegularPriceFields();
    if (priceFields.length === 0) {
      throw new Error('Não encontrei os preços das linhas de variação para confirmar o valor aplicado.');
    }

    for (const field of priceFields) {
      field.focus();
      setNativeValue(field, listingPrice.toFixed(2));
      field.dispatchEvent(new Event('blur', { bubbles: true }));
    }

    await waitForElement(
      () => variantPricesMatch(getVariantRegularPriceFields(), listingPrice) ? true : null,
      'O UpSeller não refletiu o preço normal em todas as linhas de variação.',
      FIELD_WAIT_TIMEOUT_MS,
    );
    await new Promise(resolve => window.setTimeout(resolve, 400));
    if (!variantPricesMatch(getVariantRegularPriceFields(), listingPrice)) {
      throw new Error('O UpSeller não manteve o preço normal nas linhas de variação.');
    }
  }

  async function selectListingType(listingMode) {
    const isVariantListing = listingMode === 'variants';
    const radioSelector = isVariantListing
      ? VARIANT_LISTING_RADIO_SELECTOR
      : SIMPLE_LISTING_RADIO_SELECTOR;
    const optionName = isVariantListing ? 'variantes' : 'anúncio simples';
    const option = await waitForElement(() => {
      const input = document.querySelector(radioSelector);
      const label = input?.closest('label');
      return input && label && isVisible(label) ? { input, label } : null;
    }, `Não encontrei a opção de ${optionName} no formulário do UpSeller.`, FIELD_WAIT_TIMEOUT_MS);
    const { input: radio, label } = option;

    if (radio.disabled) {
      throw new Error(`A opção de ${optionName} está bloqueada no UpSeller.`);
    }

    if (!radio.checked) label.click();
    await waitForElement(
      () => radio.checked && document.querySelector(CHECKED_LISTING_RADIO_SELECTOR) === radio
        ? true
        : null,
      `O UpSeller não confirmou a seleção de ${optionName}.`,
      FIELD_WAIT_TIMEOUT_MS,
    );
  }

  async function fillSalesZeroFields() {
    const fields = await waitForElement(() => {
      const exactQuantity = document.querySelector(SALES_QUANTITY_FIELD_SELECTOR);
      const exactPurchaseLimit = document.querySelector(PURCHASE_LIMIT_FIELD_SELECTOR);
      const exactPromotionQuantity = document.querySelector(PROMOTION_QUANTITY_FIELD_SELECTOR);
      const quantity = exactQuantity && isVisible(exactQuantity)
        ? exactQuantity
        : findSalesFieldByLabel(/^quantidade$/i);
      const purchaseLimit = exactPurchaseLimit && isVisible(exactPurchaseLimit)
        ? exactPurchaseLimit
        : findSalesFieldByLabel(/limite de compra/i);
      const promotionQuantity = exactPromotionQuantity && isVisible(exactPromotionQuantity)
        ? exactPromotionQuantity
        : findSalesFieldByLabel(/qtd\.?\s*de promoção|quantidade de promoção/i);
      return quantity && purchaseLimit && promotionQuantity
        ? [quantity, purchaseLimit, promotionQuantity]
        : null;
    }, 'Não encontrei os campos “Quantidade”, “Limite de Compra” e “Qtd. de Promoção” no UpSeller. Verifique os rótulos desses campos.', FIELD_WAIT_TIMEOUT_MS);

    if (fields.some(field => field.disabled || field.readOnly)) {
      throw new Error('O campo de quantidade ou limite de compra está bloqueado no UpSeller.');
    }

    fields.forEach(field => setNativeValue(field, '0'));
    await waitForElement(
      () => fields.every(field => Number(field.value.replace(',', '.')) === 0) ? true : null,
      'O UpSeller não confirmou os valores zero para quantidade e os dois limites de compra.',
    );
  }

  async function fillListingPrice(listingPrice, promotionPrice) {
    const prices = [listingPrice, promotionPrice];
    if (prices.some(price =>
      typeof price !== 'number'
      || !Number.isFinite(price)
      || price <= 0
      || price > 999999.99
      || Math.round(price * 100) % 100 !== 99,
    )) {
      throw new Error('Os preços calculados para o anúncio são inválidos.');
    }

    const fields = await waitForElement(() => {
      const regularPrice = findSalesPriceField(/^preço$/i);
      const discountedPrice = findSalesPriceField(/^preço com desconto$/i);
      return regularPrice && discountedPrice ? { regularPrice, discountedPrice } : null;
    }, 'Não encontrei os campos de preço normal e preço com desconto no UpSeller.', FIELD_WAIT_TIMEOUT_MS);

    if (
      fields.regularPrice.disabled || fields.regularPrice.readOnly
      || fields.discountedPrice.disabled || fields.discountedPrice.readOnly
    ) {
      throw new Error('Um dos campos de preço do anúncio está bloqueado no UpSeller.');
    }
    setNativeValue(fields.regularPrice, listingPrice.toFixed(2));
    setNativeValue(fields.discountedPrice, promotionPrice.toFixed(2));
  }

  function formatCurrency(value) {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    }).format(value);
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

  async function fillShippingDetails(details) {
    if (!isValidShippingDetails(details)) {
      throw new Error('A IA não retornou estimativas válidas de peso e dimensões.');
    }

    const fields = await waitForElement(() => {
      const weight = document.querySelector('#shopping input[role="spinbutton"][placeholder="Peso"]');
      const width = document.querySelector('#shopping input[role="spinbutton"][placeholder="Largura"]');
      const length = document.querySelector('#shopping input[role="spinbutton"][placeholder="Comprimento"]');
      const height = document.querySelector('#shopping input[role="spinbutton"][placeholder="Altura"]');
      const selectAllMethods = document.querySelector(
        '#shopping .vxe-table--header-wrapper th.col--checkbox .vxe-cell--checkbox[title="Selecionar Todos"]',
      );
      const selectAllMethodsIcon = selectAllMethods?.querySelector('.vxe-checkbox--icon');
      return weight && width && length && height && selectAllMethods && selectAllMethodsIcon
        ? { weight, width, length, height, selectAllMethods, selectAllMethodsIcon }
        : null;
    }, 'Não encontrei os campos de peso, dimensões e seleção de envio no UpSeller.', FIELD_WAIT_TIMEOUT_MS);

    if (
      fields.weight.disabled || fields.weight.readOnly
      || fields.width.disabled || fields.width.readOnly
      || fields.length.disabled || fields.length.readOnly
      || fields.height.disabled || fields.height.readOnly
      || !fields.selectAllMethodsIcon
      || fields.selectAllMethods.getAttribute('aria-disabled') === 'true'
    ) {
      throw new Error('Um ou mais campos de envio estão bloqueados no UpSeller.');
    }

    setNativeValue(fields.weight, String(Math.round(details.weightKg * 100) / 100));
    setNativeValue(fields.width, String(Math.ceil(details.widthCm)));
    setNativeValue(fields.length, String(Math.ceil(details.lengthCm)));
    setNativeValue(fields.height, String(Math.ceil(details.heightCm)));

    if (!fields.selectAllMethodsIcon.classList.contains('vxe-icon-checkbox-checked')) {
      fields.selectAllMethods.click();
      await waitForElement(
        () => fields.selectAllMethods.querySelector(
          '.vxe-checkbox--icon.vxe-icon-checkbox-checked',
        ) ? true : null,
        'Não foi possível selecionar todos os métodos de envio.',
      );
    }
  }

  function showStatus(message, isError = false) {
    document.getElementById(STATUS_ID)?.remove();
    const status = document.createElement('div');
    status.id = STATUS_ID;
    status.setAttribute('role', isError ? 'alert' : 'status');
    status.textContent = message;
    Object.assign(status.style, {
      position: 'fixed',
      top: '16px',
      right: '16px',
      zIndex: '2147483647',
      maxWidth: 'min(420px, calc(100vw - 32px))',
      padding: '12px 16px',
      border: `1px solid ${isError ? '#f87171' : '#4ade80'}`,
      borderRadius: '8px',
      color: '#f8fafc',
      background: isError ? '#7f1d1d' : '#14532d',
      boxShadow: '0 8px 24px rgba(0, 0, 0, .28)',
      font: '14px/1.4 system-ui, sans-serif',
    });
    document.body.append(status);
    window.setTimeout(() => status.remove(), 6000);
  }

  function readListingPayload() {
    const params = new URLSearchParams(window.location.hash.slice(1));
    const value = params.get(LISTING_HASH_KEY);
    if (!value) return null;

    history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    try {
      return JSON.parse(value);
    } catch {
      showStatus('Os dados do produto recebidos do catálogo estão inválidos.', true);
      return null;
    }
  }

  function createListingPanel() {
    document.getElementById(LISTING_PANEL_ID)?.remove();
    const host = document.createElement('div');
    host.id = LISTING_PANEL_ID;
    document.body.append(host);
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <style>
        :host { all: initial; }
        * { box-sizing: border-box; }
        .panel { position: fixed; z-index: 2147483646; top: 16px; right: 16px; display: flex; flex-direction: column; width: min(460px, calc(100vw - 32px)); max-height: calc(100vh - 32px); overflow: hidden; border: 1px solid #475569; border-radius: 12px; color: #e2e8f0; background: #111827; box-shadow: 0 16px 48px #0008; font: 14px/1.45 system-ui, sans-serif; }
        header { display: flex; align-items: center; justify-content: space-between; padding: 14px 16px; border-bottom: 1px solid #334155; }
        h2 { margin: 0; font-size: 16px; }
        .close { border: 0; color: #cbd5e1; background: transparent; font-size: 22px; cursor: pointer; }
        .body { display: grid; gap: 12px; padding: 14px 16px; overflow: auto; }
        .status { margin: 0; color: #93c5fd; }
        .error { color: #fca5a5; }
        .listing-mode { margin: -6px 0 0; color: #a7f3d0; font-size: 12px; }
        .listing-mode.variant { color: #fcd08a; }
        .price-status { margin: -8px 0 0; color: #a7f3d0; font-size: 12px; }
        .price-status.error { color: #fca5a5; }
        .shipping-status { margin: -8px 0 0; color: #a7f3d0; font-size: 12px; }
        .shipping-status.error { color: #fca5a5; }
        .image-progress { width: 100%; height: 12px; accent-color: #34d399; }
        .image-progress-label { margin: -8px 0 0; color: #94a3b8; font-size: 12px; }
        .image-insertion-status { margin: -8px 0 0; color: #a7f3d0; font-size: 12px; }
        .image-insertion-status.error { color: #fca5a5; }
        label { display: grid; gap: 5px; font-weight: 650; }
        textarea { width: 100%; padding: 9px; resize: vertical; border: 1px solid #475569; border-radius: 6px; color: #f8fafc; background: #1e293b; font: inherit; }
        .images { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
        figure { min-width: 0; margin: 0; }
        figure img { display: block; width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: 6px; background: #0f172a; }
        .image-placeholder { display: grid; width: 100%; aspect-ratio: 1; place-items: center; border-radius: 6px; color: #94a3b8; background: #0f172a; font-size: 12px; }
        .image-placeholder.error { color: #fca5a5; }
        .image-timing { display: block; padding-top: 4px; color: #94a3b8; font-size: 11px; text-align: center; }
        figure a { display: block; padding-top: 4px; color: #a7f3d0; font-size: 12px; text-align: center; }
        .actions { display: flex; flex-wrap: wrap; gap: 8px; }
        button { padding: 7px 10px; border: 1px solid #475569; border-radius: 6px; color: #e2e8f0; background: #1e293b; font: inherit; cursor: pointer; }
        button:hover { background: #334155; }
        .hint { margin: 0; color: #94a3b8; font-size: 12px; }
      </style>
      <section class="panel" role="region" aria-label="Anúncio gerado com IA">
        <header><h2>Rascunho do anúncio</h2><button class="close" type="button" aria-label="Fechar">×</button></header>
        <div class="body">
          <p class="status" role="status" aria-live="polite">Preparando a geração…</p>
          <p class="listing-mode" role="status" aria-live="polite">A IA analisará se o anúncio é simples ou tem opções.</p>
          <p class="price-status" role="status" aria-live="polite">Preço normal: Venda Shopee + R$ 35,00; preço promocional: Venda Shopee. Ambos ajustados para terminar em ,99.</p>
          <p class="shipping-status" role="status" aria-live="polite">Peso e dimensões são estimativas da IA; revise antes de publicar.</p>
          <progress class="image-progress" max="9" value="0" aria-label="Progresso da geração de imagens"></progress>
          <p class="image-progress-label" aria-live="polite">0 de 9 imagens geradas (0%)</p>
          <p class="image-insertion-status" role="status" aria-live="polite">As imagens serão geradas em paralelo e adicionadas após o preenchimento dos demais campos.</p>
          <label>Título<textarea class="title" rows="2" readonly></textarea></label>
          <label>Descrição<textarea class="description" rows="5" readonly></textarea></label>
          <div class="actions">
            <button class="copy-title" type="button">Copiar título</button>
            <button class="copy-description" type="button">Copiar descrição</button>
          </div>
          <p class="hint">Revise o conteúdo antes de usá-lo. Até três imagens são geradas em paralelo; cada link é enviado ao UpSeller assim que a respectiva imagem fica pronta. A geração pode levar alguns minutos e consome créditos da sua conta OpenAI.</p>
          <div class="images" aria-label="Imagens geradas"></div>
        </div>
      </section>
    `;
    let panelClosed = false;
    root.querySelector('.close').addEventListener('click', () => {
      panelClosed = true;
      if (imageTimerId !== null) window.clearInterval(imageTimerId);
      startedImages.clear();
      host.remove();
    });
    function panelStatus(message, isError = false) {
      const status = root.querySelector('.status');
      status.textContent = message;
      status.classList.toggle('error', isError);
    }

    function setListingDecision(decision) {
      const status = root.querySelector('.listing-mode');
      const variationLabels = {
        none: 'Anúncio simples',
        color: 'Variação de cor',
        quantity: 'Variação de quantidade',
        color_quantity: 'Variação de cor e quantidade',
      };
      const confidence = `${Math.round(decision.classificationConfidence * 100)}% de confiança`;
      status.classList.toggle('variant', decision.listingMode === 'variants');
      if (decision.listingMode === 'simple') {
        status.textContent = decision.classificationNote
          ? `IA sem evidência suficiente para opções; mantido como anúncio simples (${confidence}).`
          : `Classificação da IA: anúncio simples (${confidence}).`;
        return;
      }

      const catalogOptions = decision.variantProducts.map(candidate =>
        `${candidate.sku}${candidate.kitQuantity ? ` (${candidate.kitQuantity} un. no kit)` : ''}`,
      );
      const explicitOptions = decision.variantLabels.filter(label =>
        !catalogOptions.some(option => option.toLocaleLowerCase('pt-BR').includes(label.toLocaleLowerCase('pt-BR'))),
      );
      const options = [...catalogOptions, ...explicitOptions];
      status.textContent = `Classificação da IA: ${variationLabels[decision.variationType]} (${confidence}). Opções detectadas: ${options.join(', ')}.`;
    }

    const imageFigures = new Map();
    const startedImages = new Map();
    let imageTimerId = null;

    function formatDuration(seconds) {
      const minutes = Math.floor(seconds / 60).toString().padStart(2, '0');
      const remainingSeconds = Math.floor(seconds % 60).toString().padStart(2, '0');
      return `${minutes}:${remainingSeconds}`;
    }

    function getImageFigure(index) {
      if (imageFigures.has(index)) return imageFigures.get(index);

      const figure = document.createElement('figure');
      figure.dataset.imageIndex = String(index);
      const placeholder = document.createElement('div');
      placeholder.className = 'image-placeholder';
      placeholder.textContent = 'Aguardando…';
      const timing = document.createElement('figcaption');
      timing.className = 'image-timing';
      timing.textContent = `Imagem ${index + 1}: aguardando`;
      figure.append(placeholder, timing);

      const imageList = root.querySelector('.images');
      const nextFigure = Array.from(imageList.children).find(element =>
        Number(element.dataset.imageIndex) > index,
      );
      imageList.insertBefore(figure, nextFigure || null);
      imageFigures.set(index, figure);
      return figure;
    }

    function updateImageTimers() {
      if (panelClosed) return;
      const now = Date.now();
      startedImages.forEach((startedAt, index) => {
        const timing = imageFigures.get(index)?.querySelector('.image-timing');
        if (timing) {
          timing.textContent = `Imagem ${index + 1}: gerando há ${formatDuration((now - startedAt) / 1000)}`;
        }
      });
    }

    function stopImageTimerIfIdle() {
      if (startedImages.size === 0 && imageTimerId !== null) {
        window.clearInterval(imageTimerId);
        imageTimerId = null;
      }
    }

    function startImage(index) {
      if (panelClosed || !Number.isInteger(index) || index < 0 || index >= 9) return;

      const figure = getImageFigure(index);
      const placeholder = figure.querySelector('.image-placeholder');
      if (placeholder) placeholder.textContent = 'Gerando…';
      startedImages.set(index, Date.now());
      updateImageTimers();
      if (imageTimerId === null) imageTimerId = window.setInterval(updateImageTimers, 1000);
    }

    function finishImage(index, url, durationMs) {
      if (panelClosed || !Number.isInteger(index) || index < 0 || index >= 9) return;
      const figure = getImageFigure(index);
      figure.querySelector('.image-placeholder')?.remove();

      const image = document.createElement('img');
      image.src = url;
      image.alt = `Imagem gerada ${index + 1}`;
      const download = document.createElement('a');
      download.href = url;
      download.download = `anuncio-imagem-${index + 1}.jpg`;
      download.textContent = `Baixar ${index + 1}`;
      figure.prepend(image);
      figure.append(download);

      const elapsedSeconds = Number.isFinite(durationMs)
        ? durationMs / 1000
        : (Date.now() - (startedImages.get(index) || Date.now())) / 1000;
      figure.querySelector('.image-timing').textContent =
        `Imagem ${index + 1}: concluída em ${formatDuration(elapsedSeconds)}`;
      startedImages.delete(index);
      updateImageTimers();
      stopImageTimerIfIdle();
    }

    function failImage(index, durationMs) {
      if (panelClosed || !Number.isInteger(index) || index < 0 || index >= 9) return;
      const figure = getImageFigure(index);
      const placeholder = figure.querySelector('.image-placeholder');
      if (placeholder) {
        placeholder.textContent = 'Falha';
        placeholder.classList.add('error');
      }
      const elapsedSeconds = Number.isFinite(durationMs)
        ? durationMs / 1000
        : (Date.now() - (startedImages.get(index) || Date.now())) / 1000;
      figure.querySelector('.image-timing').textContent =
        `Imagem ${index + 1}: falhou após ${formatDuration(elapsedSeconds)}`;
      startedImages.delete(index);
      updateImageTimers();
      stopImageTimerIfIdle();
    }

    function setImageProgress(completed) {
      if (panelClosed) return;
      const count = Math.max(0, Math.min(9, completed));
      const percent = Math.round((count / 9) * 100);
      root.querySelector('.image-progress').value = count;
      root.querySelector('.image-progress-label').textContent =
        `${count} de 9 imagens geradas (${percent}%)`;
    }

    function setImageInsertionStatus(message, isError = false) {
      const status = root.querySelector('.image-insertion-status');
      status.textContent = message;
      status.classList.toggle('error', isError);
    }

    function setShippingStatus(message, isError = false) {
      const status = root.querySelector('.shipping-status');
      status.textContent = message;
      status.classList.toggle('error', isError);
    }

    function setPriceStatus(message, isError = false) {
      const status = root.querySelector('.price-status');
      status.textContent = message;
      status.classList.toggle('error', isError);
    }

    root.querySelector('.copy-title').addEventListener('click', async () => {
      const title = root.querySelector('.title').value;
      if (!title) return;
      try {
        await navigator.clipboard.writeText(title);
        panelStatus('Título copiado.');
      } catch {
        panelStatus('Não foi possível copiar o título. Selecione e copie o texto manualmente.', true);
      }
    });
    root.querySelector('.copy-description').addEventListener('click', async () => {
      const description = root.querySelector('.description').value;
      if (!description) return;
      try {
        await navigator.clipboard.writeText(description);
        panelStatus('Descrição copiada.');
      } catch {
        panelStatus('Não foi possível copiar a descrição. Selecione e copie o texto manualmente.', true);
      }
    });
    return {
      root,
      setStatus: panelStatus,
      setListingDecision,
      setPriceStatus,
      setShippingStatus,
      setImageProgress,
      setImageInsertionStatus,
      startImage,
      finishImage,
      failImage,
    };
  }

  function generateListing(product) {
    const panel = createListingPanel();
    const generatedImageUrls = new Array(9);
    const queuedImageIndexes = new Set();
    const imageInsertionErrors = [];
    let shippingFillPromise = Promise.resolve();
    let priceFillPromise = Promise.resolve();
    let imageInsertionQueue = Promise.resolve();
    let shippingFillStarted = false;
    let priceFillStarted = false;
    let imageInsertionReady = false;
    let imageInsertionReadinessStarted = false;
    let imagesInserted = 0;
    let priceFillError = '';
    let fillErrorMessage = '';
    let listingStarted = false;
    let imageGenerationFinished = false;
    let generationError = '';
    let finalizationStarted = false;
    function setPanelStatus(message, isError = false) {
      if (fillErrorMessage && !isError) return;
      panel.setStatus(message, isError);
    }

    function enqueueImageInsertion(index, url) {
      if (!imageInsertionReady || queuedImageIndexes.has(index)) return;
      queuedImageIndexes.add(index);
      panel.setImageInsertionStatus(
        `Imagem ${index + 1} pronta; ${queuedImageIndexes.size - imagesInserted - imageInsertionErrors.length} na fila de inserção.`,
      );
      imageInsertionQueue = imageInsertionQueue.then(async () => {
        panel.setImageInsertionStatus(`Adicionando imagem ${index + 1} ao UpSeller…`);
        try {
          await addGeneratedImageByLink(url);
          imagesInserted += 1;
          panel.setImageInsertionStatus(
            `${imagesInserted} de ${queuedImageIndexes.size} imagem(ns) adicionada(s) ao UpSeller.`,
          );
        } catch (error) {
          const errorMessage = error.message || 'Não foi possível adicionar a imagem ao UpSeller.';
          imageInsertionErrors.push({ index, message: errorMessage });
          panel.setImageInsertionStatus(`Imagem ${index + 1} não adicionada: ${errorMessage}`, true);
        }
      });
    }

    function enableImageInsertionWhenFormReady() {
      if (!shippingFillStarted || !priceFillStarted || imageInsertionReadinessStarted) return;
      imageInsertionReadinessStarted = true;
      Promise.all([shippingFillPromise, priceFillPromise]).then(() => {
        imageInsertionReady = true;
        panel.setImageInsertionStatus('Os demais campos foram preenchidos; adicionando as imagens prontas…');
        generatedImageUrls.forEach((url, index) => {
          if (typeof url === 'string') enqueueImageInsertion(index, url);
        });
        finalizeListing();
      }).catch(error => {
        panel.setImageInsertionStatus(
          error.message || 'Não foi possível iniciar a inserção das imagens.',
          true,
        );
      });
    }

    function finalizeListing() {
      if (
        !imageGenerationFinished
        || !imageInsertionReady
        || finalizationStarted
        || !listingStarted
        || fillErrorMessage
      ) return;
      finalizationStarted = true;
      (async () => {
        await Promise.all([imageInsertionQueue, shippingFillPromise, priceFillPromise]);
        const generatedCount = generatedImageUrls.filter(url => typeof url === 'string').length;
        if (generationError) {
          panel.setImageInsertionStatus(
            `${imagesInserted} de ${generatedCount} imagens geradas foram adicionadas ao UpSeller.`,
            imageInsertionErrors.length > 0,
          );
          panel.setStatus(
            `Geração interrompida: ${generatedCount} de 9 imagens geradas; ${imagesInserted} adicionadas. ${generationError}`,
            true,
          );
        } else if (imageInsertionErrors.length > 0) {
          const failedIndexes = imageInsertionErrors.map(({ index }) => index + 1).join(', ');
          panel.setImageInsertionStatus(
            `${imagesInserted} de 9 imagens adicionadas; falha nas imagens ${failedIndexes}.`,
            true,
          );
          panel.setStatus(
            `Geração concluída, mas ${imageInsertionErrors.length} imagem(ns) não foram inseridas automaticamente.`,
            true,
          );
        } else if (priceFillError) {
          setPanelStatus('Imagens adicionadas. O preço não foi preenchido; corrija-o manualmente no UpSeller.', true);
        } else {
          panel.setImageInsertionStatus('As nove imagens foram adicionadas ao UpSeller.');
          setPanelStatus('Anúncio pronto: título, descrição, SKU, preço e nove imagens preenchidos no UpSeller.');
        }
      })().catch(error => {
        panel.setStatus(error.message || 'Não foi possível concluir o preenchimento do anúncio.', true);
      });
    }

    try {
      const port = chrome.runtime.connect({ name: 'zem-listing' });
      port.onMessage.addListener(message => {
        if (message.type === 'status') setPanelStatus(message.message);
        if (message.type === 'listing') {
          listingStarted = true;
          panel.root.querySelector('.title').value = message.title;
          panel.root.querySelector('.description').value = message.description;
          panel.setListingDecision(message);
          if (message.listingMode === 'variants') {
            panel.setImageInsertionStatus('Não iniciada: primeiro vou preparar os campos comuns e selecionar a categoria para revelar as variantes.');
            (async () => {
              try {
                await selectListingType(message.listingMode);
                setPanelStatus('Variações detectadas. Preenchendo título e descrição comuns antes da categoria…');
                await fillListingFields(message.title, message.description, null);
                setPanelStatus('Dados comuns preenchidos. Selecionando categoria para revelar as opções…');
                const categorySelection = await selectListingCategory(port, setPanelStatus, {
                  title: message.title,
                  description: message.description,
                  preferredCategoryPath: product.preferredCategoryPath || [],
                });
                const colorStatus = ['color', 'color_quantity'].includes(message.variationType)
                  ? await configureColorVariants(
                    message.variantProducts,
                    message.variantColorOptions,
                    setPanelStatus,
                    message.variantColorWarning,
                  )
                  : 'As opções específicas de variação continuam para revisão manual.';
                const categoryStatus = categorySelection.manuallySelected
                  ? 'Categoria selecionada manualmente.'
                  : `Categoria selecionada (${categorySelection.path.join(' > ')}).`;
                setPanelStatus(`${categoryStatus} ${colorStatus}`);
                setPanelStatus('Preenchendo o SKU base e vinculando a primeira sugestão do UpSeller…');
                await fillVariantBaseSku(message.baseSku || message.sku);
                setPanelStatus('SKU base vinculado. Associando os SKUs reais às cores das variantes…');
                const skuStatus = message.variationType === 'color'
                  ? await fillVariantSkusByColor(message.variantProducts, message.variantColorOptions)
                  : 'Associação automática de SKU disponível somente para variantes exclusivamente de cor; revise os SKUs manualmente.';
                setPanelStatus(`${skuStatus} Selecionando todas as linhas…`);
                await selectAllVariantRows();
                setPanelStatus('Aplicando o preço normal a todas as variações…');
                await setVariantRegularPrice(message.listingPrice);
                panel.setPriceStatus(`Preço sem promoção de ${formatCurrency(message.listingPrice)} aplicado a todas as variações; revise antes de publicar.`);
                panel.setImageInsertionStatus('As imagens ainda não são geradas para anúncios com variantes; revise as cores selecionadas e os demais campos específicos.');
                setPanelStatus(`Variações preparadas. ${colorStatus} ${skuStatus}`);
              } catch (error) {
                const errorMessage = error.message || 'Não foi possível preparar o formulário de variantes.';
                panel.setStatus(errorMessage, true);
                showStatus(errorMessage, true);
              }
            })();
            return;
          }
          (async () => {
            try {
              setPanelStatus('Anúncio simples detectado. Gerando imagens em paralelo ao preenchimento do formulário…');
              await selectListingType(message.listingMode);
              await fillListingFields(message.title, message.description, message.sku);
              setPanelStatus('Título, descrição e SKU preenchidos. Selecionando categoria…');
              const categorySelection = await selectListingCategory(port, setPanelStatus, {
                title: message.title,
                description: message.description,
                preferredCategoryPath: product.preferredCategoryPath || [],
              });
              setPanelStatus('Categoria confirmada. Selecionando a primeira promoção…');
              await selectFirstPromotion();
              await fillSalesZeroFields();
              port.postMessage({ type: 'category-complete', path: categorySelection.path });
              setPanelStatus('Primeira promoção selecionada. Preenchendo preço e envio enquanto as imagens são geradas…');
            } catch (error) {
              const errorMessage = error.message || 'Não foi possível concluir o formulário.';
              fillErrorMessage = `A geração foi interrompida: ${errorMessage}`;
              panel.setStatus(fillErrorMessage, true);
              showStatus(errorMessage, true);
              port.postMessage({ type: 'category-error', message: errorMessage });
            }
          })();
        }
        if (message.type === 'image-start') {
          panel.startImage(message.index);
        }
        if (message.type === 'image') {
          if (Number.isInteger(message.index) && message.index >= 0 && message.index < 9) {
            generatedImageUrls[message.index] = message.url;
            enqueueImageInsertion(message.index, message.url);
          }
          panel.setImageProgress(generatedImageUrls.filter(url => typeof url === 'string').length);
          panel.finishImage(message.index, message.url, message.durationMs);
        }
        if (message.type === 'image-error') {
          panel.failImage(message.index, message.durationMs);
        }
        if (message.type === 'shipping-details') {
          shippingFillStarted = true;
          panel.setShippingStatus('Preenchendo peso e dimensões estimados; selecionando todos os métodos de envio…');
          shippingFillPromise = fillShippingDetails(message.shippingDetails)
            .then(() => {
              panel.setShippingStatus('Peso, dimensões e todos os métodos de envio preenchidos. Revise as estimativas antes de publicar.');
            })
            .catch(error => {
              const errorMessage = error.message || 'Não foi possível preencher peso, dimensões e envio.';
              panel.setShippingStatus(errorMessage, true);
              showStatus(errorMessage, true);
            });
          enableImageInsertionWhenFormReady();
        }
        if (message.type === 'listing-price') {
          priceFillStarted = true;
          panel.setPriceStatus('Preenchendo o preço normal e o preço com desconto…');
          priceFillPromise = fillListingPrice(message.listingPrice, message.promotionPrice)
            .then(() => {
              panel.setPriceStatus(
                `Preço normal: ${formatCurrency(message.basePrice)} + R$ 35,00 = ${formatCurrency(message.listingPrice)}; preço promocional: ${formatCurrency(message.basePrice)} ajustado para ${formatCurrency(message.promotionPrice)}. Revise antes de publicar.`,
              );
            })
            .catch(error => {
              priceFillError = error.message || 'Não foi possível preencher o preço do anúncio.';
              panel.setPriceStatus(priceFillError, true);
              showStatus(priceFillError, true);
            });
          enableImageInsertionWhenFormReady();
        }
        if (message.type === 'complete') {
          imageGenerationFinished = true;
          finalizeListing();
        }
        if (message.type === 'error') {
          if (!listingStarted) {
            setPanelStatus(message.message || 'Não foi possível gerar o anúncio.', true);
          } else if (!fillErrorMessage) {
            generationError = message.message || 'Não foi possível gerar todas as imagens.';
            imageGenerationFinished = true;
            finalizeListing();
          }
        }
      });
      port.postMessage({ type: 'generate', product });
    } catch (error) {
      setPanelStatus(error.message || 'Não foi possível iniciar a geração.', true);
    }
  }

  async function selectFirstStore() {
    const storeField = await waitForElement(
      findStoreField,
      'O seletor de loja não apareceu na página.',
    );
    storeField.click();

    const firstOption = await waitForElement(
      findFirstEnabledOption,
      'A lista abriu, mas não encontrei nenhuma loja disponível.',
    );
    const storeName = firstOption.textContent?.trim() || firstOption.getAttribute('title') || '';
    firstOption.click();
    showStatus(storeName ? `Loja selecionada: ${storeName}` : 'Primeira loja selecionada.');
  }

  let listingBootstrapStarted = false;
  let storeSelectionAttempted = false;
  let storeSelectionPromise = null;

  function ensureStoreSelected() {
    if (!storeSelectionPromise) {
      storeSelectionPromise = selectFirstStore().catch(error => {
        storeSelectionPromise = null;
        throw error;
      });
    }
    return storeSelectionPromise;
  }

  function startListingFromLocation() {
    if (!window.location.pathname.startsWith('/pt/products/shopee/create')) return false;

    const product = readListingPayload();
    if (!product) {
      if (!storeSelectionAttempted) {
        storeSelectionAttempted = true;
        ensureStoreSelected().catch(error => {
          console.error('[Upseller Bridge] Não foi possível selecionar a primeira loja:', error);
          showStatus(error.message || 'Não foi possível selecionar a primeira loja.', true);
        });
      }
      return false;
    }

    if (listingBootstrapStarted) return true;
    listingBootstrapStarted = true;
    showStatus('Anúncio recebido. Selecionando a loja…');
    ensureStoreSelected()
      .then(() => generateListing(product))
      .catch(error => {
        console.error('[Upseller Bridge] Não foi possível iniciar o anúncio:', error);
        showStatus(error.message || 'Não foi possível iniciar o anúncio.', true);
      });
    return true;
  }

  startListingFromLocation();
  window.addEventListener('hashchange', startListingFromLocation);
  window.addEventListener('popstate', startListingFromLocation);
  const bootstrapStartedAt = Date.now();
  const bootstrapInterval = window.setInterval(() => {
    if (
      startListingFromLocation()
      || Date.now() - bootstrapStartedAt >= 30000
    ) {
      window.clearInterval(bootstrapInterval);
    }
  }, POLL_INTERVAL_MS);
})();
