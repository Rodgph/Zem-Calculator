(() => {
  const STORE_OPTION_SELECTOR = [
    '[role="option"]',
    '[role="menuitem"]',
    '.up-micro-select-item',
    '.up-micro-select-option',
    '.up-micro-select-dropdown-menu-item',
    '[data-value]',
    '[data-key]',
    'button',
    'li',
    '[class*="option"]',
    '[class*="item"]',
  ].join(', ');
  const UPSELLER_DROPDOWN_OPTION_SELECTOR = [
    '.up-micro-select-item.up-micro-select-item-option',
    '.up-micro-select-dropdown [role="option"]',
    '.up-micro-select-dropdown [role="menuitem"]',
    '.up-micro-select-dropdown [class*="option"]',
    '.up-micro-select-dropdown [class*="item"]',
  ].join(', ');

  function getUpsellerDropdownOptions(documentRef) {
    return [...documentRef.querySelectorAll(UPSELLER_DROPDOWN_OPTION_SELECTOR)];
  }

  function getOptions(storeField, documentRef, fallbackSelector, isVisible = () => true) {
    const combobox = storeField?.matches?.('input[role="combobox"]')
      ? storeField
      : storeField?.querySelector?.('input[role="combobox"]')
        || documentRef.querySelector('#form_item_shopId[role="combobox"]');
    const controlledListId = combobox?.getAttribute('aria-controls')
      || combobox?.getAttribute('aria-owns');
    const controlledList = controlledListId && documentRef.getElementById(controlledListId);
    let candidates;

    if (controlledList) {
      const controlledCandidates = [
        ...(controlledList.matches?.(STORE_OPTION_SELECTOR) ? [controlledList] : []),
        ...controlledList.querySelectorAll(STORE_OPTION_SELECTOR),
      ];
      const hasVisibleControlledOption = controlledCandidates.some(option =>
        isVisible(option)
        && Boolean(option.textContent?.trim() || option.getAttribute('title')?.trim()),
      );
      if (hasVisibleControlledOption) {
        candidates = controlledCandidates;
      } else {
        candidates = getUpsellerDropdownOptions(documentRef);
      }
    } else {
      candidates = [
        ...getUpsellerDropdownOptions(documentRef),
        ...documentRef.querySelectorAll(fallbackSelector),
      ];
    }

    return [...new Set(candidates)];
  }

  function findFirstEnabledOption(storeField, documentRef, isVisible, fallbackSelector) {
    return getOptions(storeField, documentRef, fallbackSelector, isVisible).find(option =>
      isVisible(option)
      && Boolean(option.textContent?.trim() || option.getAttribute('title')?.trim())
      && option.getAttribute('aria-disabled') !== 'true'
      && !option.hasAttribute('disabled')
      && !option.classList.contains('up-micro-select-item-disabled')
      && !option.classList.contains('ant-select-item-option-disabled')
      && !option.classList.contains('ant-select-dropdown-menu-item-disabled'),
    );
  }

  globalThis.ZemStoreSelectUtils = { findFirstEnabledOption, getOptions };
})();
