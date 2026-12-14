(() => {
  const STORE_OPTION_SELECTOR = [
    '[role="option"]',
    '.up-micro-select-item',
    '.up-micro-select-option',
    '.up-micro-select-dropdown-menu-item',
    'li',
    '[class*="option"]',
  ].join(', ');

  function getOptions(storeField, documentRef, fallbackSelector) {
    const combobox = storeField?.matches?.('input[role="combobox"]')
      ? storeField
      : storeField.querySelector?.('input[role="combobox"]')
        || documentRef.querySelector('#form_item_shopId[role="combobox"]');
    const controlledListId = combobox?.getAttribute('aria-controls')
      || combobox?.getAttribute('aria-owns');
    const controlledList = controlledListId && documentRef.getElementById(controlledListId);
    let candidates;

    if (controlledList) {
      candidates = [
        ...(controlledList.matches?.(STORE_OPTION_SELECTOR) ? [controlledList] : []),
        ...controlledList.querySelectorAll(STORE_OPTION_SELECTOR),
      ];
    } else {
      candidates = [
        ...documentRef.querySelectorAll(
          '.up-micro-select-dropdown:not(.up-micro-select-dropdown-hidden) .up-micro-select-item, '
          + '.up-micro-select-dropdown:not(.up-micro-select-dropdown-hidden) [role="option"]',
        ),
        ...documentRef.querySelectorAll(fallbackSelector),
      ];
    }

    return [...new Set(candidates)];
  }

  function findFirstEnabledOption(storeField, documentRef, isVisible, fallbackSelector) {
    return getOptions(storeField, documentRef, fallbackSelector).find(option =>
      isVisible(option)
      && option.getAttribute('aria-disabled') !== 'true'
      && !option.hasAttribute('disabled')
      && !option.classList.contains('up-micro-select-item-disabled')
      && !option.classList.contains('ant-select-item-option-disabled')
      && !option.classList.contains('ant-select-dropdown-menu-item-disabled'),
    );
  }

  globalThis.ZemStoreSelectUtils = { findFirstEnabledOption, getOptions };
})();
