(() => {
  const STORE_FIELD_SELECTOR = '#basic > div.ant-card-body > div > form > div:nth-child(1) > div.ant-col.ant-col-15.ant-form-item-control-wrapper > div > span > div > div > div > div';
  const TITLE_FIELD_SELECTOR = '#basic > div.ant-card-body > div > form > div.my_product_name.ant-row.ant-form-item.ant-form-item-with-help > div.ant-col.ant-col-15.ant-form-item-control-wrapper > div > span > span.input_suffix_custom.ant-input-affix-wrapper > input';
  const DESCRIPTION_FIELD_SELECTOR = '#basic > div.ant-card-body > div > form > div.description_item.ant-row.ant-form-item > div.ant-col.ant-col-15.ant-form-item-control-wrapper > div > span > div > textarea';
  const VARIANT_BASE_SKU_FIELD_SELECTOR = '#basic > div.ant-card-body > div > form > div:nth-child(5) > div.ant-col.ant-col-15.ant-form-item-control-wrapper > div > span > input';
  const SALES_QUANTITY_FIELD_SELECTOR = '#sales > div.ant-card-body > div > form.my_form_model.mt_20.ant-form.ant-form-horizontal > div:nth-child(2) > div.ant-col.ant-col-15.ant-form-item-control-wrapper > div > span > div:nth-child(2) > div.ant-col.ant-col-18.ant-form-item-control-wrapper > div > span > div > span.my_input_number_box.style_type1 > div > div.ant-input-number-input-wrap > input';
  const PURCHASE_LIMIT_FIELD_SELECTOR = '#sales > div.ant-card-body > div > div > form > div.ant-row.ant-form-item.ant-form-item-with-help > div.ant-col.ant-col-20.ant-form-item-control-wrapper > div > span > div > div.ant-input-number-input-wrap > input';
  const PROMOTION_QUANTITY_FIELD_SELECTOR = '#sales > div.ant-card-body > div > div > form > div:nth-child(2) > div.ant-col.ant-col-20.ant-form-item-control-wrapper > div > span > div > div.ant-input-number-input-wrap > input';
  const LISTING_TYPE_CONTAINER_SELECTOR = '#sales > div.ant-card-body > div > form.my_form_model.mb_20.ant-form.ant-form-horizontal > div > div.ant-col.ant-col-15.ant-form-item-control-wrapper > div > span > div > div';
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
  const STORE_EXTRACTION_PARAM = 'zem-stores';
  const STORE_REQUEST_PARAM = 'zem-stores-request';
  const VARIANT_UTILS = globalThis.ZemVariantUtils;

  function isVisible(element) {
    const bounds = element.getBoundingClientRect();
    const style = window.getComputedStyle(element);
    return bounds.width > 0
      && bounds.height > 0
      && style.display !== 'none'
      && style.visibility !== 'hidden';
  }

  function findStoreField() {
    const microSelectInput = document.querySelector('#form_item_shopId[role="combobox"]');
    const microSelect = microSelectInput?.closest(
      '.up-micro-select-selector, .up-micro-select-selection, .up-micro-select',
    ) || microSelectInput;
    if (microSelect && isVisible(microSelect)) return microSelect;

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

  function describeError(error) {
    const message = typeof error?.message === 'string' ? error.message.trim() : '';
    if (message) return message;
    if (error?.stack) return `${error.name || 'Error'}: ${error.stack}`;
    if (typeof error === 'string' && error.trim()) return error.trim();
    return 'O UpSeller interrompeu a seleção da loja sem fornecer detalhes.';
  }

  function isOptionEnabled(option) {
    return option.getAttribute('aria-disabled') !== 'true'
      && !option.hasAttribute('disabled')
      && !option.classList.contains('up-micro-select-item-disabled')
      && !option.classList.contains('ant-select-item-option-disabled')
      && !option.classList.contains('ant-select-dropdown-menu-item-disabled');
  }

  function findFirstEnabledOption() {
    return Array.from(document.querySelectorAll(OPTION_SELECTOR)).find(option =>
      isVisible(option) && isOptionEnabled(option),
    );
  }

  function findFirstEnabledStoreOption(storeField) {
    return globalThis.ZemStoreSelectUtils.findFirstEnabledOption(
      storeField,
      document,
      isVisible,
      OPTION_SELECTOR,
    );
  }

  function getVisibleOptions(storeField = findStoreField()) {
    return globalThis.ZemStoreSelectUtils.getOptions(
      storeField,
      document,
      OPTION_SELECTOR,
      isVisible,
    ).filter(isVisible);
  }

  function getStoreDropdownDiagnostics(storeField) {
    const combobox = storeField?.matches?.('input[role="combobox"]')
      ? storeField
      : storeField?.querySelector?.('input[role="combobox"]')
        || document.querySelector('#form_item_shopId[role="combobox"]');
    const listId = combobox?.getAttribute('aria-controls')
      || combobox?.getAttribute('aria-owns')
      || '';
    const controlledList = listId ? document.getElementById(listId) : null;
    const options = globalThis.ZemStoreSelectUtils.getOptions(
      storeField,
      document,
      OPTION_SELECTOR,
      isVisible,
    );
    const rawUpsellerOptions = Array.from(
      document.querySelectorAll('.up-micro-select-item.up-micro-select-item-option'),
    );
    const visibleDropdowns = Array.from(
      document.querySelectorAll('.up-micro-select-dropdown'),
    ).filter(isVisible);

    return {
      ariaExpanded: combobox?.getAttribute('aria-expanded') || 'missing',
      comboboxFocused: document.activeElement === combobox,
      controlledListId: listId || 'missing',
      controlledListFound: Boolean(controlledList),
      controlledListVisible: controlledList ? isVisible(controlledList) : false,
      optionCount: options.length,
      visibleOptionCount: options.filter(isVisible).length,
      rawUpsellerOptionCount: rawUpsellerOptions.length,
      visibleRawUpsellerOptionCount: rawUpsellerOptions.filter(isVisible).length,
      visibleUpsellerDropdownCount: visibleDropdowns.length,
    };
  }

  function waitForStoreOption(storeField) {
    return waitForElement(
      () => findFirstEnabledStoreOption(storeField),
      'Não encontrei opções de loja no seletor do UpSeller.',
    ).catch(error => {
      console.error(
        '[Upseller Bridge] Diagnóstico do seletor de lojas:',
        JSON.stringify(getStoreDropdownDiagnostics(storeField)),
      );
      throw error;
    });
  }

  function isStoreDropdownOpen(storeField) {
    const combobox = storeField?.matches?.('input[role="combobox"]')
      ? storeField
      : storeField?.querySelector?.('input[role="combobox"]')
        || document.querySelector('#form_item_shopId[role="combobox"]');
    if (combobox?.getAttribute('aria-expanded') === 'true') return true;

    return Array.from(document.querySelectorAll(
      '[class*="up-micro-select-dropdown"], [role="listbox"], '
      + '.up-micro-select-item.up-micro-select-item-option',
    )).some(isVisible);
  }

  async function openStoreDropdown(storeField) {
    const combobox = storeField?.matches?.('input[role="combobox"]')
      ? storeField
      : storeField?.querySelector?.('input[role="combobox"]')
        || document.querySelector('#form_item_shopId[role="combobox"]');
    const trigger = combobox?.closest('.up-micro-select-selector') || storeField;

    trigger.dispatchEvent(new MouseEvent('mousedown', {
      bubbles: true,
      cancelable: true,
      view: window,
      button: 0,
      buttons: 1,
    }));

    const openedByMouseDown = await waitForOptionalElement(
      () => isStoreDropdownOpen(storeField) || null,
      800,
    );
    if (openedByMouseDown) return;

    if (combobox) {
      combobox.focus();
      combobox.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'ArrowDown',
        code: 'ArrowDown',
        bubbles: true,
        cancelable: true,
      }));
      const openedByKeyboard = await waitForOptionalElement(
        () => isStoreDropdownOpen(storeField) || null,
        800,
      );
      if (openedByKeyboard) return;
    }

    trigger.click();
  }

  function getOpenDropdown(storeField = findStoreField()) {
    const combobox = storeField?.matches?.('input[role="combobox"]')
      ? storeField
      : storeField?.querySelector?.('input[role="combobox"]');
    const listId = combobox?.getAttribute('aria-controls')
      || combobox?.getAttribute('aria-owns');
    const controlledList = listId && document.getElementById(listId);
    if (controlledList && isVisible(controlledList)) return controlledList;

    return Array.from(document.querySelectorAll(
      '.ant-select-dropdown:not(.ant-select-dropdown-hidden), '
      + '.up-micro-select-dropdown:not(.up-micro-select-dropdown-hidden), [role="listbox"]',
    )).find(isVisible) || null;
  }

  function getDropdownScroller(dropdown) {
    return dropdown?.querySelector(
      '.rc-virtual-list-holder, .ant-select-dropdown-menu, .ant-select-dropdown-content',
    ) || dropdown;
  }

  function normalizeStoreName(value) {
    return String(value || '').replace(/\s+/g, ' ').trim().toLocaleLowerCase('pt-BR');
  }

  function readStoreOption(option) {
    const name = (
      option.querySelector('.ant-select-item-option-content')?.textContent
      || option.textContent
      || option.getAttribute('title')
      || ''
    ).replace(/\s+/g, ' ').trim();
    if (!name) return null;

    const value = option.getAttribute('data-value')
      || option.getAttribute('title')
      || name;
    return {
      id: String(value),
      name,
      disabled: !isOptionEnabled(option),
    };
  }

  function collectStoreOptions(stores, storeField) {
    getVisibleOptions(storeField).forEach(option => {
      const store = readStoreOption(option);
      if (store) stores.set(store.id, store);
    });
  }

  async function scanStoreDropdown(onStep, storeField) {
    const dropdown = getOpenDropdown(storeField);
    const scroller = getDropdownScroller(dropdown);
    let wrapped = false;

    for (let step = 0; step < 60; step += 1) {
      const match = onStep?.();
      if (match) return match;

      if (!scroller || scroller.scrollHeight <= scroller.clientHeight + 1) break;
      const atBottom = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1;
      if (atBottom) {
        if (wrapped) break;
        wrapped = true;
        scroller.scrollTop = 0;
      } else {
        scroller.scrollTop = Math.min(
          scroller.scrollHeight,
          scroller.scrollTop + Math.max(80, scroller.clientHeight * 0.8),
        );
      }
      await new Promise(resolve => window.setTimeout(resolve, 120));
    }

    return onStep?.() || null;
  }

  async function extractStoreOptions() {
    const storeField = await waitForElement(
      findStoreField,
      'O seletor de loja não apareceu na página.',
      FIELD_WAIT_TIMEOUT_MS,
    );
    await openStoreDropdown(storeField);
    await waitForStoreOption(storeField);

    const stores = new Map();
    await scanStoreDropdown(() => {
      collectStoreOptions(stores, storeField);
      return null;
    }, storeField);
    return [...stores.values()];
  }

  function sendStoreResult(payload) {
    try {
      chrome.runtime.sendMessage(payload, () => {
        void chrome.runtime.lastError;
      });
    } catch {
      // The extension was reloaded or the page is closing.
    }
  }

  async function reportStoreOptions() {
    const requestId = new URL(window.location.href).searchParams.get(STORE_REQUEST_PARAM) || '';
    try {
      const stores = await extractStoreOptions();
      sendStoreResult({ type: 'zem-stores-result', requestId, stores });
    } catch (error) {
      sendStoreResult({
        type: 'zem-stores-result',
        requestId,
        error: error.message || 'Não foi possível extrair as lojas do UpSeller.',
      });
    }
  }

  function isStoreExtractionRequested() {
    try {
      return new URL(window.location.href).searchParams.get(STORE_EXTRACTION_PARAM) === '1';
    } catch {
      return false;
    }
  }

  function getRequestedStoreName() {
    try {
      const name = new URL(window.location.href).searchParams.get('zem-store');
      return typeof name === 'string' ? name.trim() : '';
    } catch {
      return '';
    }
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

  function setNativeInputValue(element, value) {
    const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    if (!valueSetter) throw new Error('Não foi possível definir o valor do campo numérico.');

    valueSetter.call(element, value);
    element.dispatchEvent(new InputEvent('input', {
      bubbles: true,
      inputType: 'insertText',
      data: value,
    }));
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

  function getMenuItemDistanceFromTrigger(menuItem, trigger) {
    const triggerBounds = trigger.getBoundingClientRect();
    const menuRoot = menuItem.closest('[role="menu"], .ant-dropdown, .ant-dropdown-menu, ul')
      || menuItem;
    const menuBounds = menuRoot.getBoundingClientRect();
    const horizontalGap = Math.max(
      0,
      menuBounds.left - triggerBounds.right,
      triggerBounds.left - menuBounds.right,
    );
    const verticalGap = Math.max(
      0,
      menuBounds.top - triggerBounds.bottom,
      triggerBounds.top - menuBounds.bottom,
    );
    return horizontalGap + verticalGap;
  }

  function findNearestMenuItem(items, trigger) {
    if (!items.length) return null;
    if (!trigger || items.length === 1) return items[0];
    return items.reduce((nearest, item) =>
      getMenuItemDistanceFromTrigger(item, trigger)
        < getMenuItemDistanceFromTrigger(nearest, trigger)
        ? item
        : nearest,
    );
  }

  function findImageLinkMenuItem(trigger = null) {
    const matchingItems = Array.from(document.querySelectorAll('li, [role="menuitem"]'))
      .filter(element => isVisible(element) && isImageLinkMenuItem(element));
    if (matchingItems.length) return findNearestMenuItem(matchingItems, trigger);

    const fallbackItems = Array.from(document.querySelectorAll('body > div > div > div > ul'))
      .filter(isVisible)
      .map(menu => Array.from(menu.children)[1])
      .filter(element => element && isVisible(element));
    return findNearestMenuItem(fallbackItems, trigger);
  }

  async function closeImageLinkDialog(dialog) {
    const closeButton = dialog.container.querySelector(
      '.ant-modal-close, [aria-label="Close"], [aria-label="Fechar"]',
    );
    if (!closeButton) {
      throw new Error('Não encontrei como fechar o diálogo anterior de imagem com segurança.');
    }
    closeButton.click();
    await waitForElement(
      () => findImageLinkDialog() ? null : true,
      'O diálogo anterior de imagem não fechou no UpSeller.',
      IMAGE_LINK_WAIT_TIMEOUT_MS,
    );
  }

  async function openImageLinkDialogFromTrigger(trigger) {
    const existingDialog = findImageLinkDialog();
    if (existingDialog) await closeImageLinkDialog(existingDialog);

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
    let menuItem = await waitForOptionalElement(
      () => findImageLinkMenuItem(trigger),
      800,
    );
    if (!menuItem) {
      trigger.click();
      menuItem = await waitForElement(
        () => findImageLinkMenuItem(trigger),
        'O menu da imagem da variante não abriu no UpSeller.',
        IMAGE_LINK_WAIT_TIMEOUT_MS,
      );
    }
    menuItem.click();
    return waitForElement(
      findImageLinkDialog,
      'O campo de links da imagem da variante não abriu no UpSeller.',
      IMAGE_LINK_WAIT_TIMEOUT_MS,
    );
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
    const dialog = await openImageLinkDialog();
    return submitImageLink(url, dialog);
  }

  async function addGeneratedVariantImageByLink(job, url) {
    const card = findVariantAttributeCard(job.attributeName);
    if (!card) throw new Error(`Não encontrei o atributo ${job.attributeName} no UpSeller.`);
    const previousImageCount = card.querySelectorAll('img').length;
    const trigger = await waitForElement(
      () => findVariantImageUploadTrigger(job),
      `Não encontrei o espaço da imagem para a variante ${job.optionLabel}.`,
      FIELD_WAIT_TIMEOUT_MS,
    );
    const dialog = await openImageLinkDialogFromTrigger(trigger);
    await submitImageLink(url, dialog, false, () => {
      const currentCard = findVariantAttributeCard(job.attributeName);
      return Boolean(currentCard && currentCard.querySelectorAll('img').length > previousImageCount);
    });
  }

  async function submitImageLink(url, dialog, trackListingImageCount = true, confirmAdded = null) {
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

    const previousImageCount = trackListingImageCount ? getAddedImageCount() : null;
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
        if (typeof confirmAdded === 'function' && confirmAdded()) return true;
        const currentImageCount = getAddedImageCount();
        if (trackListingImageCount && previousImageCount !== null && currentImageCount !== null) {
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
    if (!port) return Promise.resolve(null);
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
        if (!port) {
          throw new Error('Categoria provável não bateu com o UpSeller e a classificação automática por IA não está disponível neste modo. Selecione a categoria manualmente.');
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

  function findVariantAttributeCard(attributeName) {
    const aliases = VARIANT_UTILS.getUpSellerAttributeAliases(attributeName);
    return Array.from(document.querySelectorAll('#sales .my_card.variants_attr_card')).find(card => {
      const title = card.querySelector('.ant-card-head-title, .variants_attr_title, .variant_attr_title');
      const titleText = normalizeColorLabel(title?.textContent);
      if (aliases.some(alias => titleText === alias || titleText.startsWith(`${alias} `))) return true;

      const directTextHasColorTitle = Array.from(card.querySelectorAll('div, span, strong, label'))
        .some(element => Array.from(element.childNodes)
          .filter(node => node.nodeType === Node.TEXT_NODE)
          .some(node => aliases.includes(normalizeColorLabel(node.textContent))));
      if (directTextHasColorTitle) return true;

      const firstBodyChild = card.querySelector('.ant-card-body')?.firstElementChild;
      const bodyText = normalizeColorLabel(firstBodyChild?.textContent);
      return aliases.some(alias => bodyText === alias || bodyText.startsWith(`${alias} `));
    }) || null;
  }

  function findVariantOption(card, optionName, quantity = null) {
    const target = normalizeColorLabel(optionName);
    const options = Array.from(card.querySelectorAll('.ant-checkbox-group li'));
    for (const option of options) {
      const label = option.querySelector('label');
      const checkbox = label?.querySelector('input[type="checkbox"]')
        || option.querySelector('input[type="checkbox"]');
      const optionText = normalizeColorLabel(label?.textContent);
      if (
        label
        && checkbox
        && (optionText === target
          || (quantity !== null && VARIANT_UTILS.parseQuantity(label.textContent) === quantity))
      ) {
        return { label, checkbox };
      }
    }
    return null;
  }

  function findVariantImageUploadTrigger(job) {
    const card = findVariantAttributeCard(job.attributeName);
    if (!card) return null;
    const optionLabel = normalizeColorLabel(job.optionLabel);
    const optionItem = Array.from(
      card.querySelectorAll('.images_box .page_edit_img_container li'),
    ).find(item => {
      const caption = item.querySelector('p[title], p.text');
      return normalizeColorLabel(caption?.getAttribute('title') || caption?.textContent)
        === optionLabel;
    });
    const optionTrigger = optionItem?.querySelector(
      '.page_edit_img_item.ant-dropdown-trigger, .page_edit_img_item, .ant-dropdown-trigger',
    );
    if (optionTrigger && isVisible(optionTrigger) && !optionTrigger.disabled) return optionTrigger;

    const heading = Array.from(card.querySelectorAll('span, div, strong, label'))
      .find(element =>
        !element.children.length
        && normalizeColorLabel(element.textContent) === 'imagens de variantes',
      );
    if (!heading) return null;

    const captions = Array.from(card.querySelectorAll('span, div, strong, label, p'))
      .filter(element =>
        isVisible(element)
        && !element.children.length
        && normalizeColorLabel(element.textContent) === optionLabel
        && Boolean(heading.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING),
      );
    const triggerSelector = [
      '.ant-dropdown-trigger',
      '[aria-haspopup="menu"]',
      '.ant-upload-select',
      '.ant-upload',
      'button',
      '[role="button"]',
    ].join(', ');

    for (const caption of captions) {
      const captionBounds = caption.getBoundingClientRect();
      if (!captionBounds.width || !captionBounds.height) continue;
      const targetCenter = captionBounds.left + captionBounds.width / 2;
      const triggers = Array.from(card.querySelectorAll(triggerSelector))
        .filter(trigger =>
          isVisible(trigger)
          && !trigger.disabled
          && Boolean(heading.compareDocumentPosition(trigger) & Node.DOCUMENT_POSITION_FOLLOWING),
        )
        .map(trigger => {
          const bounds = trigger.getBoundingClientRect();
          const center = bounds.left + bounds.width / 2;
          const verticalDistance = Math.abs(bounds.bottom - captionBounds.top);
          const priority = trigger.matches('.ant-dropdown-trigger, [aria-haspopup="menu"]') ? 0 : 1;
          return {
            trigger,
            score: Math.abs(center - targetCenter) + verticalDistance,
            priority,
          };
        })
        .filter(candidate => candidate.score < 240)
        .sort((left, right) => left.score - right.score || left.priority - right.priority);
      if (triggers.length) return triggers[0].trigger;
    }
    return null;
  }

  async function ensureVariantAttributeCard(attributeName) {
    const findCard = () => findVariantAttributeCard(attributeName);
    const card = findCard();
    if (card) return card;

    const sales = document.querySelector('#sales');
    if (!sales) throw new Error('Não encontrei a seção de vendas do formulário do UpSeller.');
    const addAttributeButton = await waitForElement(
      () => findVariantFormButton('Adicionar Variante', sales),
      `Não encontrei o botão para adicionar o atributo ${attributeName} no UpSeller.`,
      FIELD_WAIT_TIMEOUT_MS,
    );
    addAttributeButton.click();
    await saveVariantFormValue(attributeName, `o atributo ${attributeName}`);
    return waitForElement(
      findCard,
      `O UpSeller não adicionou o atributo ${attributeName}.`,
      FIELD_WAIT_TIMEOUT_MS,
    );
  }

  async function addCustomVariantOption(card, optionName, attributeName) {
    const addOptionsButton = card.querySelector('.add_box button');
    if (!addOptionsButton || !isVisible(addOptionsButton) || addOptionsButton.disabled) {
      throw new Error(`Não encontrei “Adicionar Opções” para criar ${optionName} em ${attributeName}.`);
    }
    addOptionsButton.click();

    const popover = await waitForElement(
      () => Array.from(document.querySelectorAll('.ant-popover')).find(item => {
        const input = item.querySelector('.ant-popover-inner input');
        return isVisible(item) && input && isVisible(input);
      }) || null,
      `O formulário para adicionar uma opção de ${attributeName} não abriu.`,
      FIELD_WAIT_TIMEOUT_MS,
    );
    const input = popover.querySelector('.ant-popover-inner input');
    const saveButton = popover.querySelector('.action_box .ml_8.d_ib button');
    if (!input || input.disabled || !saveButton || saveButton.disabled) {
      throw new Error(`O formulário para criar ${optionName} em ${attributeName} está incompleto.`);
    }

    input.focus();
    setNativeValue(input, optionName);
    saveButton.click();
    await waitForElement(
      () => !popover.isConnected || !isVisible(popover) ? true : null,
      `O UpSeller não salvou ${optionName} em ${attributeName}.`,
      FIELD_WAIT_TIMEOUT_MS,
    );
  }

  async function configureColorVariants(
    variantProducts,
    variantColorOptions,
    setStatus,
    variantColorWarning,
  ) {
    const card = await ensureVariantAttributeCard('Cor');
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

    const uniqueColors = [...new Set(colorBySku.values())];
    if (!uniqueColors.length) {
      return variantColorWarning
        ? `O atributo Cor está pronto, mas revise as cores manualmente. ${variantColorWarning}`
        : 'O atributo Cor está pronto, mas a IA não identificou cores com confiança; revise as opções manualmente.';
    }
    for (const detectedColor of uniqueColors) {
      const normalizedColor = normalizeColorLabel(detectedColor);
      const colorLabel = STANDARD_COLOR_LABELS.get(normalizedColor) || detectedColor;
      let currentCard = findVariantAttributeCard('Cor');
      let option = findVariantOption(currentCard, colorLabel);

      if (!option) {
        setStatus(`A cor “${colorLabel}” não existe na lista padrão; criando a opção personalizada…`);
        await addCustomVariantOption(currentCard, colorLabel, 'Cor');
        currentCard = await waitForElement(
          () => findVariantAttributeCard('Cor'),
          'O cartão de opções de cor desapareceu após adicionar uma opção.',
          FIELD_WAIT_TIMEOUT_MS,
        );
        option = await waitForElement(
          () => findVariantOption(currentCard, colorLabel),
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

  async function configureQuantityVariants(variantProducts, variantLabels, setStatus) {
    const quantities = new Set((variantProducts || [])
      .filter(candidate => Number.isInteger(candidate?.kitQuantity))
      .map(candidate => candidate.kitQuantity));
    if ((variantProducts || []).some(candidate => candidate?.kitQuantity == null)) {
      quantities.add(1);
    }
    (variantLabels || []).forEach(label => {
      const quantity = VARIANT_UTILS.parseQuantity(label);
      if (quantity !== null) quantities.add(quantity);
    });

    const orderedQuantities = [...quantities].sort((left, right) => left - right);
    if (orderedQuantities.length < 2) {
      return 'O catálogo não forneceu duas quantidades distintas; configure os kits manualmente.';
    }

    let card = await ensureVariantAttributeCard('Quantidade');
    for (const quantity of orderedQuantities) {
      const label = `${quantity} ${quantity === 1 ? 'unidade' : 'unidades'}`;
      let option = findVariantOption(card, label, quantity);
      if (!option) {
        setStatus(`Adicionando a opção “${label}” ao atributo Quantidade…`);
        await addCustomVariantOption(card, label, 'Quantidade');
        card = await waitForElement(
          () => findVariantAttributeCard('Quantidade'),
          'O cartão de quantidade desapareceu após adicionar uma opção.',
          FIELD_WAIT_TIMEOUT_MS,
        );
        option = await waitForElement(
          () => findVariantOption(card, label, quantity),
          `O UpSeller não adicionou a opção ${label}.`,
          FIELD_WAIT_TIMEOUT_MS,
        );
      }

      if (!option.checkbox.checked) {
        option.label.click();
        await waitForElement(
          () => option.checkbox.checked ? true : null,
          `O UpSeller não confirmou a opção ${label}.`,
          FIELD_WAIT_TIMEOUT_MS,
        );
      }
    }
    return `Opções de quantidade selecionadas: ${orderedQuantities.join(', ')} unidade(s).`;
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

  function getVariantRows() {
    const table = document.querySelector('#sales .variation_list_body .vxe-table--main-wrapper');
    if (!table) return [];

    const headers = Array.from(table.querySelectorAll('.vxe-table--header-wrapper th'));
    const findColumn = pattern => {
      const index = headers.findIndex(item => pattern.test(normalizeColorLabel(item.textContent)));
      const header = index >= 0 ? headers[index] : null;
      return {
        index,
        className: Array.from(header?.classList || [])
          .find(className => /^col_\d+$/.test(className)) || null,
      };
    };
    const colorColumn = findColumn(/^cor(?:\s|$)/);
    const skuColumn = findColumn(/^sku(?:\s|$)/i);
    const priceColumn = findColumn(/^(?:preco(?:\s*\(|\s|$)|regular price|preco de venda|price(?:\s|$))/);
    const discountColumn = findColumn(/^preco\s+com\s+desconto(?:\s*\(|\s|$)/);
    const stockColumn = findColumn(/^quantidade(?:\s|\*|$)/);
    if (skuColumn.index < 0) return [];

    return Array.from(table.querySelectorAll('.vxe-table--body-wrapper tbody tr'))
      .filter(isVisible)
      .map(row => {
        const cells = Array.from(row.querySelectorAll('td'));
        const getCell = (column, fallbackClass = null) => {
          if (column.index >= 0) {
            return (column.className && row.querySelector(`td.${column.className}`))
              || cells[column.index]
              || null;
          }
          return fallbackClass ? row.querySelector(`td.${fallbackClass}`) : null;
        };
        const variantOptionCell = getCell(colorColumn, 'col_9') || cells[0] || null;
        const skuField = row.querySelector('textarea.sku_input, input.sku_input')
          || (skuColumn.className && row.querySelector(`td.${skuColumn.className} input, td.${skuColumn.className} textarea`))
          || cells[skuColumn.index]?.querySelector('input, textarea');
        const skuCell = skuField?.closest('td')
          || (skuColumn.className && row.querySelector(`td.${skuColumn.className}`))
          || cells[skuColumn.index];
        const priceCell = getCell(priceColumn)
          || skuCell?.nextElementSibling;
        const discountCell = getCell(discountColumn);
        const stockCell = getCell(stockColumn);
        const priceField = priceCell?.querySelector('input');
        const discountField = discountCell?.querySelector('input');
        const stockField = stockCell?.querySelector('input:not([type="checkbox"])');
        const colorText = [
          variantOptionCell?.textContent || '',
          ...Array.from(variantOptionCell?.querySelectorAll('[title], [alt]') || [])
            .flatMap(element => [element.getAttribute('title') || '', element.getAttribute('alt') || '']),
        ].join(' ');
        return {
          row,
          color: normalizeColorLabel(colorText),
          quantity: colorText,
          optionText: cells.map(cell => cell.textContent || '').join(' '),
          skuField: skuField && isVisible(skuField) ? skuField : null,
          priceField: priceField && isVisible(priceField) ? priceField : null,
          discountField: discountField && isVisible(discountField) ? discountField : null,
          stockField: stockField && isVisible(stockField) ? stockField : null,
        };
      });
  }

  function isVariantTableReady() {
    const table = document.querySelector('#sales .variation_list_body .vxe-table--main-wrapper');
    if (!table) return false;
    const loader = table.querySelector('.vxe-table--loading');
    if (!loader) return true;
    const style = window.getComputedStyle(loader);
    return !isVisible(loader) || style.opacity === '0';
  }

  async function ensureVariantGtinUnavailable() {
    const header = Array.from(document.querySelectorAll(
      '#sales .variation_list_body .vxe-table--header-wrapper th',
    )).find(item => normalizeColorLabel(item.textContent).includes('nao tenho agora'));
    const label = header?.querySelector('label');
    const checkbox = label?.querySelector('input[type="checkbox"]');
    if (!label || !checkbox || checkbox.disabled) {
      throw new Error('Não encontrei a opção “Não tenho agora” para o GTIN das variantes.');
    }
    if (!checkbox.checked) label.click();
    await waitForElement(
      () => checkbox.checked ? true : null,
      'O UpSeller não confirmou “Não tenho agora” para o GTIN das variantes.',
      FIELD_WAIT_TIMEOUT_MS,
    );
  }

  async function ensureSimpleGtinUnavailable() {
    const option = await waitForElement(() => {
      const sales = document.querySelector('#sales');
      if (!sales) return null;
      const label = Array.from(sales.querySelectorAll('label'))
        .find(candidate => normalizeColorLabel(candidate.textContent).includes('nao tenho agora'));
      const checkbox = label?.querySelector('input[type="checkbox"]')
        || (label?.htmlFor ? document.getElementById(label.htmlFor) : null);
      return label && checkbox instanceof HTMLInputElement
        ? { label, checkbox }
        : null;
    }, 'Não encontrei a opção “Não tenho agora” para o GTIN do anúncio simples.', FIELD_WAIT_TIMEOUT_MS);
    if (option.checkbox.disabled) {
      throw new Error('A opção “Não tenho agora” do GTIN está bloqueada no UpSeller.');
    }
    if (!option.checkbox.checked) option.label.click();
    await waitForElement(
      () => option.checkbox.checked ? true : null,
      'O UpSeller não confirmou “Não tenho agora” para o GTIN do anúncio simples.',
      FIELD_WAIT_TIMEOUT_MS,
    );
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

  function getVariantRowKey(row, variationType, colorLabels, attributeGroups = []) {
    if (variationType === 'attributes') {
      return VARIANT_UTILS.getVariantAttributeCombinationKey(row.optionText, attributeGroups);
    }
    const color = ['color', 'color_quantity'].includes(variationType)
      ? resolveVariantRowColor(row.color, colorLabels)
      : '';
    return VARIANT_UTILS.getCombinationKey(color, row.quantity, variationType);
  }

  function parseVariantPrice(value) {
    let text = String(value || '').trim().replace(/[^\d,.-]/g, '');
    if (!text) return null;
    if (text.lastIndexOf(',') > text.lastIndexOf('.')) {
      text = text.replace(/\./g, '').replace(',', '.');
    } else {
      text = text.replace(/,/g, '');
    }
    const price = Number(text);
    return Number.isFinite(price) ? price : null;
  }

  function pricesMatch(field, expectedPrice) {
    const currentPrice = parseVariantPrice(field?.value);
    return currentPrice !== null
      && Math.round(currentPrice * 100) === Math.round(expectedPrice * 100);
  }

  function normalizeVariantFormText(value) {
    return String(value || '')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^[+＋]\s*/, '')
      .toLocaleLowerCase('pt-BR');
  }

  function findVariantFormButton(label, scope = document) {
    const expectedLabel = normalizeVariantFormText(label);
    return Array.from(scope.querySelectorAll('button')).find(button =>
      isVisible(button)
      && !button.disabled
      && normalizeVariantFormText(button.textContent) === expectedLabel,
    ) || null;
  }

  function getVariantAttributeCards() {
    const sales = document.querySelector('#sales');
    return Array.from(sales?.querySelectorAll('.variants_attr_card') || [])
      .filter(isVisible);
  }

  function findVariantAttributeCardByName(name) {
    const expectedName = normalizeVariantFormText(name);
    return getVariantAttributeCards().find(card =>
      [
        card.querySelector('.ant-card-head-title, .variants_attr_title, .variant_attr_title')?.textContent,
        ...Array.from(card.querySelectorAll('div, span, strong, label'))
          .flatMap(element => Array.from(element.childNodes)
            .filter(node => node.nodeType === Node.TEXT_NODE)
            .map(node => node.textContent)),
        card.querySelector('.ant-card-body')?.firstElementChild?.textContent,
      ].some(text => normalizeVariantFormText(text) === expectedName),
    ) || null;
  }

  function findVariantFormPopoverInput() {
    return Array.from(document.querySelectorAll('.ant-popover input.ant-input'))
      .find(input => isVisible(input) && /^eg\s*:/i.test(input.placeholder || '')) || null;
  }

  async function saveVariantFormValue(value, label) {
    if (value.length > 30) {
      throw new Error(`O nome “${value}” excede o limite de 30 caracteres do UpSeller.`);
    }

    const input = await waitForElement(
      findVariantFormPopoverInput,
      `O campo para preencher ${label} não apareceu no UpSeller.`,
      FIELD_WAIT_TIMEOUT_MS,
    );
    if (input.disabled || input.readOnly) {
      throw new Error(`O campo para preencher ${label} está bloqueado no UpSeller.`);
    }
    const popover = input.closest('.ant-popover');
    if (!popover) {
      throw new Error(`Não encontrei o formulário aberto para salvar ${label}.`);
    }

    setNativeValue(input, value);
    await waitForElement(
      () => input.value.trim() === value ? true : null,
      `O UpSeller não confirmou o valor de ${label}.`,
      FIELD_WAIT_TIMEOUT_MS,
    );
    const saveButton = await waitForElement(
      () => findVariantFormButton('Salvar', popover),
      `Não encontrei o botão para salvar ${label}.`,
      FIELD_WAIT_TIMEOUT_MS,
    );
    saveButton.click();
    await waitForElement(
      () => !popover.isConnected || !isVisible(popover) ? true : null,
      `O UpSeller não confirmou o salvamento de ${label}.`,
      FIELD_WAIT_TIMEOUT_MS,
    );
  }

  async function createVariantAttributes(variantAttributes) {
    const groups = VARIANT_UTILS.buildVariantAttributeGroups(variantAttributes);
    if (!groups.length) {
      throw new Error('A IA não identificou atributos com opções distintas suficientes para criar variantes.');
    }
    if (groups.length > 2) {
      throw new Error(`O UpSeller permite no máximo dois atributos de variação neste fluxo; foram identificados ${groups.length}.`);
    }

    const sales = document.querySelector('#sales');
    if (!sales) {
      throw new Error('Não encontrei a seção de vendas do formulário do UpSeller.');
    }
    const initialAttributeCardCount = getVariantAttributeCards().length;

    for (const [groupIndex, group] of groups.entries()) {
      if (group.name.length > 30) {
        throw new Error(`O nome do atributo “${group.name}” excede o limite de 30 caracteres do UpSeller.`);
      }

      const getAttributeCard = () => findVariantAttributeCardByName(group.name);
      if (!getAttributeCard()) {
        if (initialAttributeCardCount > groupIndex) {
          throw new Error(`Já existe um atributo no UpSeller que não corresponde a “${group.name}”; não vou criar uma duplicata.`);
        }

        const cardIndex = getVariantAttributeCards().length;
        const addAttributeButton = await waitForElement(
          () => findVariantFormButton('Adicionar Variante', sales),
          'Não encontrei o botão Adicionar Variante no UpSeller.',
          FIELD_WAIT_TIMEOUT_MS,
        );
        addAttributeButton.click();
        await saveVariantFormValue(group.name, `o atributo ${group.name}`);
        await waitForElement(
          () => getVariantAttributeCards()[cardIndex] || null,
          `O UpSeller não criou o atributo ${group.name}.`,
          FIELD_WAIT_TIMEOUT_MS,
        );
      }

      for (const option of group.options) {
        let attributeCard = getAttributeCard();
        let variantOption = findVariantOption(attributeCard, option);
        if (!variantOption) {
          const addOptionButton = await waitForElement(
            () => {
              const card = getAttributeCard();
              return card ? findVariantFormButton('Adicionar Opções', card) : null;
            },
            `Não encontrei Adicionar Opções para o atributo ${group.name}.`,
            FIELD_WAIT_TIMEOUT_MS,
          );
          addOptionButton.click();
          await saveVariantFormValue(option, `a opção ${option} do atributo ${group.name}`);
          await waitForElement(
            () => {
              const card = getAttributeCard();
              return card && findVariantOption(card, option) ? true : null;
            },
            `O UpSeller não confirmou a opção ${option} do atributo ${group.name}.`,
            FIELD_WAIT_TIMEOUT_MS,
          );
          attributeCard = getAttributeCard();
          variantOption = findVariantOption(attributeCard, option);
        }
        if (!variantOption) {
          throw new Error(`Não encontrei a opção ${option} para selecionar no atributo ${group.name}.`);
        }
        if (!variantOption.checkbox.checked) {
          variantOption.label.click();
          await waitForElement(
            () => {
              const card = getAttributeCard();
              const currentOption = card && findVariantOption(card, option);
              return currentOption?.checkbox.checked ? true : null;
            },
            `O UpSeller não confirmou a seleção de ${option} no atributo ${group.name}.`,
            FIELD_WAIT_TIMEOUT_MS,
          );
        }
      }
    }

    await waitForElement(
      () => {
        if (!isVariantTableReady()) return null;
        const rows = getVariantRows();
        return rows.length ? rows : null;
      },
      'Os atributos foram salvos, mas o UpSeller não gerou as linhas de variação.',
      FIELD_WAIT_TIMEOUT_MS,
    );

    return groups;
  }

  async function fillVariantSkusAndPrices(
    variantProducts,
    variantColorOptions,
    variationType,
    variantAttributes = [],
  ) {
    const attributeMap = variationType === 'attributes'
      ? VARIANT_UTILS.buildVariantAttributeMap(variantProducts, variantAttributes)
      : null;
    if (variationType === 'attributes' && (!attributeMap.groups.length || attributeMap.groups.length > 2)) {
      throw new Error('Não foi possível mapear as combinações dos atributos para preencher SKUs e preços.');
    }
    const variantMap = attributeMap?.variants || VARIANT_UTILS.buildVariantMap(
      variantProducts,
      variantColorOptions,
      variationType,
    );
    const attributeGroups = attributeMap?.groups || [];
    const colorLabels = [...new Set((variantColorOptions || [])
      .filter(option => option?.confidence >= 0.75 && typeof option.color === 'string')
      .map(option => VARIANT_UTILS.canonicalColor(option.color)))];
    const rows = await waitForOptionalElement(() => {
      if (!isVariantTableReady()) return null;
      const currentRows = getVariantRows();
      return currentRows.length ? currentRows : null;
    }, FIELD_WAIT_TIMEOUT_MS);
    if (!rows) {
      return 'Não encontrei as linhas de SKU das variantes no UpSeller; revise os SKUs e preços manualmente.';
    }
    await waitForElement(
      () => {
        if (!isVariantTableReady()) return null;
        const currentRows = getVariantRows();
        return currentRows.length
          && currentRows.every(current => current.discountField && !current.discountField.disabled)
          ? true
          : null;
      },
      'O UpSeller não habilitou os preços com desconto após selecionar a promoção.',
      FIELD_WAIT_TIMEOUT_MS,
    );

    const occurrencesByKey = new Map();
    let skuFilled = 0;
    let priceFilled = 0;
    let discountFilled = 0;
    let stockZeroed = 0;
    let unresolved = 0;
    let missingPrices = 0;
    let missingDiscountPrices = 0;
    let missingFields = 0;
    for (const row of rows) {
      const rowKey = getVariantRowKey(row, variationType, colorLabels, attributeGroups);
      const occurrence = rowKey === null ? 0 : (occurrencesByKey.get(rowKey) || 0);
      if (rowKey !== null) occurrencesByKey.set(rowKey, occurrence + 1);
      const findCurrentRow = () => {
        const matchingRows = getVariantRows().filter(current =>
          getVariantRowKey(current, variationType, colorLabels, attributeGroups) === rowKey,
        );
        return matchingRows[occurrence] || null;
      };
      let currentRow = findCurrentRow();

      const color = ['color', 'color_quantity'].includes(variationType)
        ? resolveVariantRowColor(row.color, colorLabels)
        : '';
      const quantity = ['quantity', 'color_quantity'].includes(variationType)
        ? VARIANT_UTILS.parseQuantity(row.quantity)
        : 0;
      const candidate = variationType === 'attributes'
        ? VARIANT_UTILS.findUniqueVariantByAttributes(variantMap, row.optionText, attributeGroups)
        : VARIANT_UTILS.findUniqueVariant(variantMap, color, quantity, variationType);
      if (!candidate) {
        unresolved += 1;
        if (currentRow?.stockField && !currentRow.stockField.disabled && !currentRow.stockField.readOnly) {
          if (currentRow.stockField.value !== '0') {
            currentRow.stockField.focus();
            setNativeValue(currentRow.stockField, '0');
            currentRow.stockField.dispatchEvent(new Event('blur', { bubbles: true }));
          }
          await waitForElement(
            () => findCurrentRow()?.stockField?.value === '0' ? true : null,
            'O UpSeller não confirmou estoque zero para uma variante.',
            FIELD_WAIT_TIMEOUT_MS,
          );
          stockZeroed += 1;
        } else {
          missingFields += 1;
        }
        continue;
      }
      currentRow = findCurrentRow();
      if (!currentRow?.skuField || currentRow.skuField.disabled || currentRow.skuField.readOnly) {
        missingFields += 1;
        unresolved += 1;
        continue;
      }
      if (normalizeColorLabel(currentRow.skuField.value) !== normalizeColorLabel(candidate.sku)) {
        currentRow.skuField.focus();
        setNativeValue(currentRow.skuField, candidate.sku);
        currentRow.skuField.blur();
      }
      await waitForElement(
        () => {
          const updatedRow = findCurrentRow();
          return updatedRow?.skuField
            && normalizeColorLabel(updatedRow.skuField.value) === normalizeColorLabel(candidate.sku)
            ? true
            : null;
        },
        `O UpSeller não confirmou o SKU ${candidate.sku}.`,
        FIELD_WAIT_TIMEOUT_MS,
      );

      const price = typeof candidate.listingPrice === 'number'
        && Number.isFinite(candidate.listingPrice)
        && candidate.listingPrice > 0
        && candidate.listingPrice <= 999999.99
        && Math.round(candidate.listingPrice * 100) % 100 === 99
        ? candidate.listingPrice
        : null;
      const discountPrice = typeof candidate.promotionPrice === 'number'
        && Number.isFinite(candidate.promotionPrice)
        && candidate.promotionPrice > 0
        && candidate.promotionPrice <= 999999.99
        && Math.round(candidate.promotionPrice * 100) % 100 === 99
        ? candidate.promotionPrice
        : null;
      if (price === null) missingPrices += 1;
      if (discountPrice === null) missingDiscountPrices += 1;
      const canSetPrice = price !== null
        && currentRow.priceField
        && !currentRow.priceField.disabled
        && !currentRow.priceField.readOnly;
      const canSetDiscount = discountPrice !== null
        && currentRow.discountField
        && !currentRow.discountField.disabled
        && !currentRow.discountField.readOnly;
      if (price !== null && !canSetPrice) missingFields += 1;
      if (discountPrice !== null && !canSetDiscount) missingFields += 1;

      const setVariantPrice = async (fieldName, expectedPrice, label) => {
        let updatedRow = findCurrentRow();
        let field = updatedRow?.[fieldName];
        if (!field || field.disabled || field.readOnly) return false;
        if (!pricesMatch(field, expectedPrice)) {
          field.focus();
          setNativeInputValue(field, expectedPrice.toFixed(2));
          field.blur();
          await waitForElement(
            () => {
              if (!isVariantTableReady()) return null;
              updatedRow = findCurrentRow();
              return pricesMatch(updatedRow?.[fieldName], expectedPrice) ? true : null;
            },
            `O UpSeller não confirmou ${label} da opção ${candidate.sku}.`,
            FIELD_WAIT_TIMEOUT_MS,
          );
        }
        return true;
      };

      const priceWasSet = canSetPrice
        ? await setVariantPrice('priceField', price, 'o preço normal')
        : false;
      const discountWasSet = canSetDiscount
        ? await setVariantPrice('discountField', discountPrice, 'o preço com desconto')
        : false;
      if (canSetPrice && !priceWasSet) missingFields += 1;
      if (canSetDiscount && !discountWasSet) missingFields += 1;

      await waitForElement(
        () => {
          const updatedRow = findCurrentRow();
          return updatedRow?.skuField
            && normalizeColorLabel(updatedRow.skuField.value) === normalizeColorLabel(candidate.sku)
            && (!priceWasSet || (updatedRow.priceField && pricesMatch(updatedRow.priceField, price)))
            && (!discountWasSet || (updatedRow.discountField
              && pricesMatch(updatedRow.discountField, discountPrice)))
            ? true
            : null;
        },
        `O UpSeller não confirmou o SKU/preço da opção ${candidate.sku}.`,
        FIELD_WAIT_TIMEOUT_MS,
      );
      skuFilled += 1;
      if (canSetPrice) {
        priceFilled += 1;
      }
      if (canSetDiscount) {
        discountFilled += 1;
      }

      currentRow = findCurrentRow();
      if (currentRow?.stockField && !currentRow.stockField.disabled && !currentRow.stockField.readOnly) {
        if (currentRow.stockField.value !== '0') {
          currentRow.stockField.focus();
          setNativeValue(currentRow.stockField, '0');
          currentRow.stockField.dispatchEvent(new Event('blur', { bubbles: true }));
        }
        await waitForElement(
          () => {
            const updatedRow = findCurrentRow();
            return updatedRow?.stockField?.value === '0' ? true : null;
          },
          'O UpSeller não confirmou estoque zero para uma variante.',
          FIELD_WAIT_TIMEOUT_MS,
        );
        stockZeroed += 1;
      } else {
        missingFields += 1;
      }
    }

    await ensureVariantGtinUnavailable();
    const warnings = [];
    if (unresolved) warnings.push(`${unresolved} linha(s) sem combinação única de atributos/cores/quantidades`);
    if (missingPrices) warnings.push(`${missingPrices} opção(ões) sem preço normal calculado`);
    if (missingDiscountPrices) warnings.push(`${missingDiscountPrices} opção(ões) sem preço com desconto calculado`);
    if (missingFields) warnings.push(`${missingFields} campo(s) de SKU/preço/estoque indisponível(is)`);
    const summary = `SKUs: ${skuFilled}/${rows.length}; preços normais: ${priceFilled}/${rows.length}; descontos: ${discountFilled}/${rows.length}; estoques zerados: ${stockZeroed}/${rows.length}; GTIN marcado como indisponível.`;
    return warnings.length ? `${summary} Revise: ${warnings.join('; ')}.` : summary;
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

  async function fillVariantPurchaseLimitZero() {
    const purchaseLimit = await waitForElement(() => {
      const exactField = document.querySelector(PURCHASE_LIMIT_FIELD_SELECTOR);
      if (exactField instanceof HTMLInputElement && isVisible(exactField)) return exactField;
      return findSalesFieldByLabel(/limite de compra/i);
    }, 'Não encontrei o campo “Limite de Compra” para as variantes.', FIELD_WAIT_TIMEOUT_MS);
    if (purchaseLimit.disabled || purchaseLimit.readOnly) {
      throw new Error('O campo “Limite de Compra” está bloqueado no UpSeller.');
    }
    if (Number(purchaseLimit.value.replace(',', '.')) !== 0) {
      setNativeValue(purchaseLimit, '0');
    }
    await waitForElement(
      () => Number(purchaseLimit.value.replace(',', '.')) === 0 ? true : null,
      'O UpSeller não confirmou o limite de compra zero para as variantes.',
      FIELD_WAIT_TIMEOUT_MS,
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
        .variant-image-section { display: grid; gap: 8px; }
        .variant-image-section[hidden] { display: none; }
        .variant-image-section h3 { margin: 0; font-size: 13px; }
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
          <p class="image-progress-label" aria-live="polite">0 de 9 imagens prontas (0%)</p>
          <p class="image-insertion-status" role="status" aria-live="polite">As imagens serão geradas em paralelo e adicionadas após o preenchimento dos demais campos.</p>
          <label>Título<textarea class="title" rows="2" readonly></textarea></label>
          <label>Descrição<textarea class="description" rows="5" readonly></textarea></label>
          <div class="actions">
            <button class="copy-title" type="button">Copiar título</button>
            <button class="copy-description" type="button">Copiar descrição</button>
          </div>
          <p class="hint">Revise o conteúdo antes de usá-lo. Imagens padrão e de variantes podem ser processadas em paralelo; as imagens de variantes são geradas uma por vez. No máximo duas imagens ficam em processamento ao mesmo tempo. Imagens já prontas para o mesmo produto e opção são reutilizadas sem nova geração. Cada link é enviado ao UpSeller assim que a imagem fica pronta. Cada imagem tem limite total de 2 minutos, incluindo uma nova tentativa automática. Imagens novas consomem créditos da sua conta OpenAI.</p>
          <div class="images" aria-label="Imagens geradas"></div>
          <section class="variant-image-section" aria-label="Imagens das variantes" hidden>
            <h3>Imagens das Variantes</h3>
            <div class="variant-images images"></div>
          </section>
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
        attributes: 'Variação por atributos',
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
      const attributeDetails = (decision.variantAttributes || [])
        .map(record => `${record.sku}: ${record.attributes.map(attribute =>
          `${attribute.name}=${attribute.value}`,
        ).join(', ')}`);
      const attributesStatus = attributeDetails.length
        ? ` Atributos identificados por SKU: ${attributeDetails.join('; ')}.`
        : decision.variationType === 'attributes'
          ? ' A IA não confirmou valores de atributos suficientes para criar as opções automaticamente.'
          : '';
      status.textContent = `Classificação da IA: ${variationLabels[decision.variationType]} (${confidence}). Opções detectadas: ${options.join(', ')}.${attributesStatus}`;
    }

    const imageFigures = new Map();
    const variantImageFigures = new Map();
    const variantImageJobs = new Map();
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

    function startImage(index, attempt = 1) {
      if (panelClosed || !Number.isInteger(index) || index < 0 || index >= 9) return;

      const figure = getImageFigure(index);
      const placeholder = figure.querySelector('.image-placeholder');
      if (placeholder) {
        placeholder.textContent = attempt > 1 ? 'Reiniciando…' : 'Gerando…';
        placeholder.classList.remove('error');
      }
      figure.querySelector('.image-timing').textContent =
        attempt > 1 ? `Imagem ${index + 1}: nova tentativa` : '';
      startedImages.set(index, Date.now());
      updateImageTimers();
      if (imageTimerId === null) imageTimerId = window.setInterval(updateImageTimers, 1000);
    }

    function finishImage(index, url, durationMs, cacheHit = false, cacheWarning = '') {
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
      const timing = figure.querySelector('.image-timing');
      timing.textContent = cacheHit
        ? `Imagem ${index + 1}: reutilizada do cache`
        : cacheWarning
          ? `Imagem ${index + 1}: cache indisponível; imagem gerada`
          : `Imagem ${index + 1}: concluída em ${formatDuration(elapsedSeconds)}`;
      if (cacheWarning) timing.title = cacheWarning;
      startedImages.delete(index);
      updateImageTimers();
      stopImageTimerIfIdle();
    }

    function failImage(index, durationMs, errorMessage = '') {
      if (panelClosed || !Number.isInteger(index) || index < 0 || index >= 9) return;
      const figure = getImageFigure(index);
      const placeholder = figure.querySelector('.image-placeholder');
      if (placeholder) {
        placeholder.textContent = 'Falha';
        placeholder.classList.add('error');
        if (errorMessage) placeholder.title = errorMessage;
      }
      const elapsedSeconds = Number.isFinite(durationMs)
        ? durationMs / 1000
        : (Date.now() - (startedImages.get(index) || Date.now())) / 1000;
      const timing = figure.querySelector('.image-timing');
      timing.textContent = `Imagem ${index + 1}: falhou após ${formatDuration(elapsedSeconds)}`;
      if (errorMessage) timing.title = errorMessage;
      startedImages.delete(index);
      updateImageTimers();
      stopImageTimerIfIdle();
    }

    function setVariantImageJobs(jobs) {
      const section = root.querySelector('.variant-image-section');
      const imageList = root.querySelector('.variant-images');
      imageList.replaceChildren();
      variantImageFigures.clear();
      variantImageJobs.clear();
      (jobs || []).forEach(job => {
        if (
          typeof job?.id !== 'string'
          || typeof job.attributeName !== 'string'
          || typeof job.optionLabel !== 'string'
        ) return;
        const figure = document.createElement('figure');
        figure.dataset.variantImageId = job.id;
        figure.dataset.attributeName = job.attributeName;
        figure.dataset.optionLabel = job.optionLabel;
        const placeholder = document.createElement('div');
        placeholder.className = 'image-placeholder';
        placeholder.textContent = 'Aguardando…';
        const timing = document.createElement('figcaption');
        timing.className = 'image-timing';
        timing.textContent = `${job.attributeName}: ${job.optionLabel} — aguardando`;
        figure.append(placeholder, timing);
        imageList.append(figure);
        variantImageFigures.set(job.id, figure);
        variantImageJobs.set(job.id, job);
      });
      section.hidden = variantImageJobs.size === 0;
    }

    function startVariantImage(jobId, attempt = 1) {
      const job = variantImageJobs.get(jobId);
      const figure = variantImageFigures.get(jobId);
      if (!job || !figure) return;
      const placeholder = figure.querySelector('.image-placeholder');
      placeholder.textContent = attempt > 1 ? 'Reiniciando…' : 'Gerando…';
      placeholder.classList.remove('error');
      figure.querySelector('.image-timing').textContent =
        `${job.attributeName}: ${job.optionLabel} — ${attempt > 1 ? 'nova tentativa' : 'gerando'}`;
    }

    function finishVariantImage(jobId, url, durationMs, cacheHit = false, cacheWarning = '') {
      const job = variantImageJobs.get(jobId);
      const figure = variantImageFigures.get(jobId);
      if (!job || !figure) return;
      figure.querySelector('.image-placeholder')?.remove();
      const image = document.createElement('img');
      image.src = url;
      image.alt = `Imagem da variante ${job.attributeName}: ${job.optionLabel}`;
      const download = document.createElement('a');
      download.href = url;
      download.download = `variante-${jobId}.jpg`;
      download.textContent = `Baixar ${job.optionLabel}`;
      figure.prepend(image);
      figure.append(download);
      const elapsedSeconds = Number.isFinite(durationMs) ? durationMs / 1000 : 0;
      const timing = figure.querySelector('.image-timing');
      timing.textContent = cacheHit
        ? `${job.attributeName}: ${job.optionLabel} — reutilizada do cache`
        : cacheWarning
          ? `${job.attributeName}: ${job.optionLabel} — cache indisponível; imagem gerada`
          : `${job.attributeName}: ${job.optionLabel} — concluída em ${formatDuration(elapsedSeconds)}`;
      if (cacheWarning) timing.title = cacheWarning;
    }

    function failVariantImage(jobId, durationMs, errorMessage = '') {
      const job = variantImageJobs.get(jobId);
      const figure = variantImageFigures.get(jobId);
      if (!job || !figure) return;
      const placeholder = figure.querySelector('.image-placeholder');
      placeholder.textContent = 'Falha ao gerar';
      placeholder.classList.add('error');
      if (errorMessage) placeholder.title = errorMessage;
      const elapsedSeconds = Number.isFinite(durationMs) ? durationMs / 1000 : 0;
      const timing = figure.querySelector('.image-timing');
      timing.textContent =
        `${job.attributeName}: ${job.optionLabel} — falhou após ${formatDuration(elapsedSeconds)}`;
      if (errorMessage) timing.title = errorMessage;
    }

    function setImageProgress(completed) {
      if (panelClosed) return;
      const count = Math.max(0, Math.min(9, completed));
      const percent = Math.round((count / 9) * 100);
      root.querySelector('.image-progress').value = count;
      root.querySelector('.image-progress-label').textContent =
        `${count} de 9 imagens prontas (${percent}%)`;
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
      setVariantImageJobs,
      setImageInsertionStatus,
      startImage,
      finishImage,
      failImage,
      startVariantImage,
      finishVariantImage,
      failVariantImage,
    };
  }

  function generateListing(product) {
    const panel = createListingPanel();
    const generatedImageUrls = new Array(9);
    const queuedImageIndexes = new Set();
    const imageInsertionErrors = [];
    const variantImageJobs = new Map();
    const generatedVariantImageUrls = new Map();
    const queuedVariantImageIds = new Set();
    const variantImageGenerationErrors = [];
    const variantImageInsertionErrors = [];
    let shippingFillPromise = Promise.resolve();
    let priceFillPromise = Promise.resolve();
    let imageInsertionQueue = Promise.resolve();
    let shippingFillStarted = false;
    let priceFillStarted = false;
    let variantFillPending = false;
    let imageInsertionReady = false;
    let imageInsertionReadinessStarted = false;
    let imagesInserted = 0;
    let variantImagesReady = false;
    let variantImagesInserted = 0;
    let priceFillError = '';
    let shippingFillError = '';
    let fillErrorMessage = '';
    let listingStarted = false;
    let listingMode = 'simple';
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

    function enqueueVariantImageInsertion(job, url) {
      if (
        !imageInsertionReady
        || !variantImagesReady
        || queuedVariantImageIds.has(job.id)
      ) return;
      queuedVariantImageIds.add(job.id);
      imageInsertionQueue = imageInsertionQueue.then(async () => {
        panel.setImageInsertionStatus(
          `Adicionando imagem da variante ${job.optionLabel} (${job.attributeName})…`,
        );
        try {
          await addGeneratedVariantImageByLink(job, url);
          variantImagesInserted += 1;
          panel.setImageInsertionStatus(
            `${variantImagesInserted} imagem(ns) de variante adicionada(s) ao UpSeller.`,
          );
        } catch (error) {
          const message = error.message || `Não foi possível adicionar a imagem de ${job.optionLabel}.`;
          variantImageInsertionErrors.push({ ...job, message });
          panel.setImageInsertionStatus(
            `Imagem da variante ${job.optionLabel} não adicionada: ${message}`,
            true,
          );
        }
      });
    }

    function enqueueReadyVariantImages() {
      if (!imageInsertionReady || !variantImagesReady) return;
      generatedVariantImageUrls.forEach((url, jobId) => {
        const job = variantImageJobs.get(jobId);
        if (job && typeof url === 'string') enqueueVariantImageInsertion(job, url);
      });
    }

    function enableImageInsertionWhenFormReady() {
      if (
        !shippingFillStarted
        || !priceFillStarted
        || variantFillPending
        || fillErrorMessage
        || imageInsertionReadinessStarted
      ) return;
      imageInsertionReadinessStarted = true;
      Promise.all([shippingFillPromise, priceFillPromise]).then(() => {
        imageInsertionReady = true;
        panel.setImageInsertionStatus('Os demais campos foram preenchidos; adicionando as imagens prontas…');
        generatedImageUrls.forEach((url, index) => {
          if (typeof url === 'string') enqueueImageInsertion(index, url);
        });
        enqueueReadyVariantImages();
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
          const variantGenerationSummary = variantImageGenerationErrors.length
            ? ` Falha ao gerar imagem(ns) de variante: ${[...new Set(
              variantImageGenerationErrors.map(({ optionLabel }) => optionLabel),
            )].join(', ')}.`
            : '';
          const variantInsertionSummary = variantImageInsertionErrors.length
            ? ` Falha ao inserir imagem(ns) de variante: ${[...new Set(
              variantImageInsertionErrors.map(({ optionLabel }) => optionLabel),
            )].join(', ')}.`
            : '';
          panel.setImageInsertionStatus(
            `${imagesInserted} de ${generatedCount} imagens gerais geradas foram adicionadas ao UpSeller.${variantGenerationSummary}${variantInsertionSummary}`,
            imageInsertionErrors.length > 0
              || variantImageGenerationErrors.length > 0
              || variantImageInsertionErrors.length > 0,
          );
          panel.setStatus(
            `Geração concluída com falhas: ${generatedCount} de 9 imagens gerais; ${imagesInserted} adicionadas.${variantGenerationSummary}${variantInsertionSummary} ${generationError}`,
            true,
          );
        } else if (
          imageInsertionErrors.length > 0
          || variantImageGenerationErrors.length > 0
          || variantImageInsertionErrors.length > 0
        ) {
          const failedIndexes = imageInsertionErrors.map(({ index }) => index + 1).join(', ');
          const failedGenerationOptions = [...new Set(
            variantImageGenerationErrors.map(({ optionLabel }) => optionLabel),
          )].join(', ');
          const failedInsertionOptions = [...new Set(
            variantImageInsertionErrors.map(({ optionLabel }) => optionLabel),
          )].join(', ');
          const insertionReasons = [
            imageInsertionErrors[0]?.message,
            variantImageInsertionErrors[0]?.message,
          ].filter(Boolean);
          const insertionReason = [...new Set(insertionReasons)].join(' ');
          const insertionWarnings = [];
          if (imageInsertionErrors.length) {
            insertionWarnings.push(
              `${imagesInserted} de 9 imagens gerais adicionadas; falha nas imagens ${failedIndexes}`,
            );
          }
          if (variantImageGenerationErrors.length) {
            insertionWarnings.push(
              `falha ao gerar imagem de variante: ${failedGenerationOptions}`,
            );
          }
          if (variantImageInsertionErrors.length) {
            insertionWarnings.push(
              `${variantImagesInserted} imagem(ns) de variante adicionada(s); falha ao inserir: ${failedInsertionOptions}`,
            );
          }
          panel.setImageInsertionStatus(
            `${insertionWarnings.join('; ')}.${insertionReason ? ` Motivo: ${insertionReason.slice(0, 240)}` : ''}`,
            true,
          );
          panel.setStatus(
            insertionReason
              ? `Anúncio preparado, mas algumas imagens falharam ao adicionar: ${insertionReason.slice(0, 180)}`
              : failedGenerationOptions
                ? `Não foi possível gerar imagens para estas variantes: ${failedGenerationOptions}.`
              : 'Anúncio preparado, mas algumas imagens precisam ser adicionadas manualmente.',
            true,
          );
        } else if (priceFillError) {
          setPanelStatus('Imagens adicionadas. O preço não foi preenchido; corrija-o manualmente no UpSeller.', true);
        } else if (shippingFillError) {
          panel.setImageInsertionStatus('Imagens adicionadas; revise manualmente peso, dimensões e envio.', true);
          setPanelStatus(`Anúncio parcialmente preparado: ${shippingFillError}`, true);
        } else if (listingMode === 'variants') {
          const variantImageSummary = variantImageJobs.size
            ? `, ${variantImagesInserted} imagem(ns) correspondente(s) às variantes`
            : '';
          setPanelStatus(
            `Anúncio pronto: título, descrição, variantes, envio, nove imagens${variantImageSummary} preenchidas no UpSeller.`,
          );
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
          listingMode = message.listingMode;
          (message.variantImageJobs || []).forEach(job => {
            if (
              typeof job?.id === 'string'
              && typeof job.attributeName === 'string'
              && typeof job.optionLabel === 'string'
            ) variantImageJobs.set(job.id, job);
          });
          panel.setVariantImageJobs(message.variantImageJobs || []);
          panel.root.querySelector('.title').value = message.title;
          panel.root.querySelector('.description').value = message.description;
          panel.setListingDecision(message);
          if (message.listingMode === 'variants') {
            variantFillPending = true;
            panel.setImageInsertionStatus('Preparando as variantes antes de inserir as imagens do anúncio…');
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
                setPanelStatus('Categoria confirmada. Selecionando a primeira promoção para habilitar os descontos das variantes…');
                await selectFirstPromotion();
                await fillVariantPurchaseLimitZero();
                const colorStatus = ['color', 'color_quantity'].includes(message.variationType)
                  ? await configureColorVariants(
                    message.variantProducts,
                    message.variantColorOptions,
                    setPanelStatus,
                    message.variantColorWarning,
                  )
                  : '';
                const quantityStatus = ['quantity', 'color_quantity'].includes(message.variationType)
                  ? await configureQuantityVariants(
                    message.variantProducts,
                    message.variantLabels,
                    setPanelStatus,
                  )
                  : '';
                const categoryStatus = categorySelection.manuallySelected
                  ? 'Categoria selecionada manualmente.'
                  : `Categoria selecionada (${categorySelection.path.join(' > ')}).`;
                const attributeDetails = (message.variantAttributes || [])
                  .map(record => `${record.sku}: ${record.attributes.map(attribute =>
                    `${attribute.name}=${attribute.value}`,
                  ).join(', ')}`);
                const attributesStatus = attributeDetails.length
                  ? `Atributos identificados por SKU: ${attributeDetails.join('; ')}.`
                  : message.variationType === 'attributes'
                    ? 'A IA não confirmou valores de atributos suficientes para criar as opções automaticamente.'
                    : '';
                setPanelStatus([categoryStatus, colorStatus, quantityStatus, attributesStatus].filter(Boolean).join(' '));
                if (message.variationType === 'attributes') {
                  setPanelStatus('Criando os atributos e as opções identificados pela IA no UpSeller…');
                  await createVariantAttributes(message.variantAttributes);
                  setPanelStatus(`Atributos e opções criados (${message.variantAttributes.length} SKUs analisados).`);
                }
                setPanelStatus('Preenchendo o SKU base e vinculando a primeira sugestão do UpSeller…');
                await fillVariantBaseSku(message.baseSku || message.sku);
                setPanelStatus('SKU base vinculado. Associando SKUs e preços às combinações confirmadas…');
                const skuStatus = await fillVariantSkusAndPrices(
                  message.variantProducts,
                  message.variantColorOptions,
                  message.variationType,
                  message.variantAttributes,
                );
                variantImagesReady = true;
                enqueueReadyVariantImages();
                panel.setPriceStatus(`Preço normal calculado por SKU e kit. ${skuStatus}`);
                priceFillStarted = true;
                priceFillPromise = Promise.resolve();
                setPanelStatus(`Variantes preparadas. ${[colorStatus, quantityStatus, attributesStatus, skuStatus].filter(Boolean).join(' ')} O envio e as imagens continuam em paralelo.`);
              } catch (error) {
                const errorMessage = error.message || 'Não foi possível preparar o formulário de variantes.';
                fillErrorMessage = `A preparação das variantes foi interrompida: ${errorMessage}`;
                panel.setStatus(errorMessage, true);
                showStatus(errorMessage, true);
              } finally {
                variantFillPending = false;
                enableImageInsertionWhenFormReady();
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
              await ensureSimpleGtinUnavailable();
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
          panel.startImage(message.index, message.attempt);
        }
        if (message.type === 'image') {
          if (Number.isInteger(message.index) && message.index >= 0 && message.index < 9) {
            generatedImageUrls[message.index] = message.url;
            enqueueImageInsertion(message.index, message.url);
          }
          panel.setImageProgress(generatedImageUrls.filter(url => typeof url === 'string').length);
          panel.finishImage(
            message.index,
            message.url,
            message.durationMs,
            message.cacheHit === true,
            message.cacheWarning || '',
          );
        }
        if (message.type === 'image-error') {
          panel.failImage(message.index, message.durationMs, message.message);
          panel.setImageInsertionStatus(
            `Imagem ${message.index + 1} falhou: ${(message.message || 'erro sem detalhes').slice(0, 180)}`,
            true,
          );
        }
        if (message.type === 'variant-image-start') {
          panel.startVariantImage(message.jobId, message.attempt);
          setPanelStatus(`Gerando imagem da variante ${message.optionLabel}…`);
        }
        if (message.type === 'variant-image') {
          if (typeof message.jobId === 'string' && typeof message.url === 'string') {
            generatedVariantImageUrls.set(message.jobId, message.url);
            panel.finishVariantImage(
              message.jobId,
              message.url,
              message.durationMs,
              message.cacheHit === true,
              message.cacheWarning || '',
            );
            enqueueReadyVariantImages();
          }
        }
        if (message.type === 'variant-image-error') {
          const error = {
            jobId: message.jobId,
            attributeName: message.attributeName || '',
            optionLabel: message.optionLabel || message.jobId || 'opção',
            message: message.message || 'Falha ao gerar a imagem da variante.',
          };
          variantImageGenerationErrors.push(error);
          panel.failVariantImage(error.jobId, message.durationMs, error.message);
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
              shippingFillError = errorMessage;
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

  async function findStoreOptionByName(storeName, storeField = findStoreField()) {
    const normalizedName = normalizeStoreName(storeName);
    if (!normalizedName) return null;

    const exact = await scanStoreDropdown(() => getVisibleOptions(storeField).find(option => {
      if (!isOptionEnabled(option)) return false;
      return normalizeStoreName(readStoreOption(option)?.name) === normalizedName;
    }) || null, storeField);
    if (exact) return exact;

    // Fallback: match parcial (nome pode vir com sufixos/espaços diferentes no UpSeller)
    return scanStoreDropdown(() => getVisibleOptions(storeField).find(option => {
      if (!isOptionEnabled(option)) return false;
      const optionName = normalizeStoreName(readStoreOption(option)?.name);
      return optionName.includes(normalizedName) || normalizedName.includes(optionName);
    }) || null, storeField);
  }

  async function selectStore(storeName = '') {
    const storeField = await waitForElement(
      findStoreField,
      'O seletor de loja não apareceu na página.',
    );
    await openStoreDropdown(storeField);
    await waitForStoreOption(storeField);

    const option = storeName
      ? await findStoreOptionByName(storeName, storeField)
      : findFirstEnabledStoreOption(storeField);
    if (!option) {
      const available = [...new Set(getVisibleOptions(storeField).map(o => readStoreOption(o)?.name).filter(Boolean))].slice(0, 8);
      const hint = available.length ? ` Lojas visíveis: ${available.join(', ')}.` : '';
      throw new Error(`A loja “${storeName}” não apareceu no seletor do UpSeller.${hint}`);
    }

    const selectedName = readStoreOption(option)?.name
      || option.textContent?.trim()
      || option.getAttribute('title')
      || storeName;
    option.click();
    showStatus(selectedName ? `Loja selecionada: ${selectedName}` : 'Loja selecionada.');
  }

  let listingBootstrapStarted = false;
  let storeSelectionAttempted = false;
  let storeSelectionPromise = null;
  let storeSelectionKey = '';

  function ensureStoreSelected(storeName = '') {
    const selectionKey = normalizeStoreName(storeName);
    if (!storeSelectionPromise || storeSelectionKey !== selectionKey) {
      storeSelectionKey = selectionKey;
      storeSelectionPromise = selectStore(storeName).catch(error => {
        if (storeSelectionKey === selectionKey) storeSelectionPromise = null;
        throw error;
      });
    }
    return storeSelectionPromise;
  }

  async function prefillListingDraft(product) {
    const title = typeof product?.title === 'string' ? product.title.trim() : '';
    const description = typeof product?.description === 'string' ? product.description.trim() : '';
    const sku = typeof product?.sku === 'string' ? product.sku.trim() : '';
    const listingPrice = Number(product?.listingPrice);
    const promotionPrice = Number(product?.promotionPrice);
    const shippingDetails = product?.shippingDetails;
    const listingImageUrls = Array.isArray(product?.listingImageUrls)
      ? product.listingImageUrls.filter(url => typeof url === 'string' && url.trim())
      : (typeof product?.listingImageUrl === 'string' && product.listingImageUrl.trim()
        ? [product.listingImageUrl.trim()]
        : []);
    const preferredCategoryPath = Array.isArray(product?.preferredCategoryPath)
      ? product.preferredCategoryPath
      : [];
    const analysis = product?.variantAnalysis && typeof product.variantAnalysis === 'object'
      ? product.variantAnalysis
      : null;
    const relatedProducts = Array.isArray(product?.relatedProducts) ? product.relatedProducts : [];
    const selectedRelatedProduct = relatedProducts.find(candidate =>
      String(candidate?.sku || '').trim().toLocaleUpperCase('pt-BR') === sku.toLocaleUpperCase('pt-BR'),
    );
    const baseSku = (product?.skuFamily && typeof product.skuFamily.baseSku === 'string' && product.skuFamily.baseSku.trim())
      || (typeof selectedRelatedProduct?.parentSku === 'string' && selectedRelatedProduct.parentSku.trim())
      || sku;
    const hasVariantAnalysis = Boolean(
      analysis
      && analysis.listingMode === 'variants'
      && ['color', 'quantity', 'color_quantity', 'attributes'].includes(analysis.variationType)
      && Array.isArray(analysis.variantProducts)
      && analysis.variantProducts.length > 0,
    );

    if (!title || !description) {
      throw new Error('O título ou a descrição recebidos estão vazios.');
    }

    showStatus(hasVariantAnalysis ? 'Variações/kit detectados. Preenchendo título e descrição…' : 'Preenchendo título e descrição…');
    await selectListingType(hasVariantAnalysis ? 'variants' : 'simple');
    await fillListingFields(title, description, hasVariantAnalysis ? null : (sku || null));

    let categoryPath = [];
    let categoryPort = null;
    try {
      if (product?.supabaseAnonKey && product?.supabaseUrl) {
        categoryPort = chrome.runtime.connect({ name: 'zem-listing' });
        categoryPort.postMessage({ type: 'category-prefill-init', product });
      }
    } catch {
      categoryPort = null;
    }
    try {
      showStatus('Selecionando a categoria…');
      const categorySelection = await selectListingCategory(categoryPort, showStatus, {
        title,
        description,
        preferredCategoryPath,
      });
      categoryPath = Array.isArray(categorySelection?.path) ? categorySelection.path : [];
    } catch (error) {
      showStatus(error.message || 'Não foi possível selecionar a categoria automaticamente.', true);
    } finally {
      try { categoryPort?.disconnect(); } catch {}
    }

    try {
      showStatus('Selecionando a promoção…');
      await selectFirstPromotion();
    } catch (error) {
      showStatus(error.message || 'Não foi possível selecionar a promoção.', true);
    }

    let variantStatus = '';
    if (hasVariantAnalysis) {
      try {
        showStatus('Configurando variações/kit…');
        await fillVariantPurchaseLimitZero();
        const colorStatus = ['color', 'color_quantity'].includes(analysis.variationType)
          ? await configureColorVariants(
            analysis.variantProducts,
            Array.isArray(analysis.variantColorOptions) ? analysis.variantColorOptions : [],
            showStatus,
            typeof analysis.variantColorWarning === 'string' ? analysis.variantColorWarning : '',
          )
          : '';
        const quantityStatus = ['quantity', 'color_quantity'].includes(analysis.variationType)
          ? await configureQuantityVariants(
            analysis.variantProducts,
            Array.isArray(analysis.variantLabels) ? analysis.variantLabels : [],
            showStatus,
          )
          : '';
        let attributesStatus = '';
        if (analysis.variationType === 'attributes') {
          showStatus('Criando atributos/opções das variações…');
          await createVariantAttributes(Array.isArray(analysis.variantAttributes) ? analysis.variantAttributes : []);
          attributesStatus = `Atributos criados (${(analysis.variantAttributes || []).length} SKUs).`;
        }
        showStatus('Vinculando SKU base e preços das variações…');
        await fillVariantBaseSku(baseSku);
        const skuStatus = await fillVariantSkusAndPrices(
          analysis.variantProducts,
          Array.isArray(analysis.variantColorOptions) ? analysis.variantColorOptions : [],
          analysis.variationType,
          Array.isArray(analysis.variantAttributes) ? analysis.variantAttributes : [],
        );
        variantStatus = [colorStatus, quantityStatus, attributesStatus, skuStatus].filter(Boolean).join(' ');
      } catch (error) {
        showStatus(error.message || 'Não foi possível preencher as variações/kit.', true);
      }
    } else {
      if (sku) {
        try {
          await fillSalesZeroFields();
          await ensureSimpleGtinUnavailable();
        } catch (error) {
          showStatus(error.message || 'Não foi possível ajustar os campos de venda/GTIN.', true);
        }
      }
      if (
        Number.isFinite(listingPrice) && listingPrice > 0
        && Number.isFinite(promotionPrice) && promotionPrice > 0
      ) {
        try {
          showStatus('Preenchendo preço…');
          await fillListingPrice(listingPrice, promotionPrice);
        } catch (error) {
          showStatus(error.message || 'Não foi possível preencher o preço.', true);
        }
      }
    }

    if (shippingDetails && typeof shippingDetails === 'object') {
      try {
        showStatus('Preenchendo peso, dimensões e envio…');
        await fillShippingDetails(shippingDetails);
      } catch (error) {
        showStatus(error.message || 'Não foi possível preencher peso/dimensões/envio.', true);
      }
    }

    if (listingImageUrls.length) {
      for (let i = 0; i < listingImageUrls.length; i += 1) {
        const url = listingImageUrls[i];
        try {
          showStatus(`Adicionando imagem do anúncio (${i + 1}/${listingImageUrls.length})…`);
          await addGeneratedImageByLink(url);
        } catch (error) {
          showStatus(error.message || `Não foi possível adicionar a imagem ${i + 1} ao anúncio.`, true);
        }
      }
    }

    // Imagens por variante/kit/cor: usar as já geradas no modal (não gerar no UpSeller)
    const variantImages = Array.isArray(product?.variantImages) ? product.variantImages : [];
    if (variantImages.length) {
      for (let i = 0; i < variantImages.length; i += 1) {
        const vi = variantImages[i];
        if (!vi || typeof vi.url !== 'string' || !vi.url.trim()) continue;
        try {
          showStatus(`Adicionando imagem da variação ${vi.optionLabel || vi.attributeName || i + 1} (${i + 1}/${variantImages.length})…`);
          await addGeneratedVariantImageByLink(vi, vi.url);
        } catch (error) {
          showStatus(error.message || `Não foi possível adicionar a imagem da variação ${vi.optionLabel || ''}.`, true);
        }
      }
    }

    const categoryMessage = categoryPath.length
      ? ` Categoria: ${categoryPath.join(' > ')}.`
      : '';
    const modeMessage = hasVariantAnalysis
      ? `Variações/kit preenchidos${variantStatus ? ` (${variantStatus})` : ''}.`
      : `Título, descrição${sku ? ', SKU' : ''}, preço, envio e imagem preenchidos.`;
    showStatus(`${modeMessage}${categoryMessage} Revise antes de publicar.`);
  }

  function startListingFromLocation() {
    if (!window.location.pathname.startsWith('/pt/products/shopee/create')) return false;

    const product = readListingPayload();
    if (!product) {
      const requestedStoreName = getRequestedStoreName();
      if (!storeSelectionAttempted) {
        storeSelectionAttempted = true;
        if (requestedStoreName) {
          showStatus(`Selecionando a loja ${requestedStoreName}…`);
        }
        ensureStoreSelected(requestedStoreName).catch(error => {
          const details = describeError(error);
          console.error('[Upseller Bridge] Não foi possível selecionar a loja:', details, error);
          showStatus(`Não foi possível selecionar a loja: ${details}`, true);
        });
      }
      return false;
    }

    if (listingBootstrapStarted) return true;
    listingBootstrapStarted = true;
    const storeName = (typeof product.store === 'string' && product.store.trim())
      || getRequestedStoreName();
    const isPrefillOnly = product?.prefillOnly === true
      || (!product?.supabaseAnonKey && !Array.isArray(product?.images));
    showStatus(
      storeName
        ? `Anúncio recebido. Selecionando a loja ${storeName}…`
        : 'Anúncio recebido. Selecionando a loja…',
    );
    ensureStoreSelected(storeName)
      .then(() => (isPrefillOnly ? prefillListingDraft(product) : generateListing(product)))
      .catch(error => {
        const details = describeError(error);
        console.error('[Upseller Bridge] Não foi possível iniciar o anúncio:', details, error);
        showStatus(`Não foi possível iniciar o anúncio: ${details}`, true);
      })
      .finally(() => {
        if (isPrefillOnly) {
          try { chrome.runtime.sendMessage({ type: 'zem-listing-prefill-complete' }); } catch {}
        }
      });
    return true;
  }

  if (isStoreExtractionRequested()) {
    reportStoreOptions();
  } else {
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
  }
})();
