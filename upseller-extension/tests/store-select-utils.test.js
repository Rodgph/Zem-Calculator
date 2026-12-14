const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(
  path.join(__dirname, '..', 'store-select-utils.js'),
  'utf8',
);
const sandbox = {};
vm.runInNewContext(source, sandbox);
const { findFirstEnabledOption } = sandbox.ZemStoreSelectUtils;

function option({ disabled = false, role = null, className = '', text = 'Loja' } = {}) {
  const classes = new Set(className.split(/\s+/).filter(Boolean));
  const attributes = new Map();
  if (disabled) attributes.set('disabled', '');
  if (role) attributes.set('role', role);
  return {
    classList: { contains: name => classes.has(name) },
    getAttribute: name => attributes.get(name) || null,
    hasAttribute: name => attributes.has(name),
    textContent: text,
  };
}

function storeField(controlsId) {
  return {
    matches: selector => selector === 'input[role="combobox"]',
    getAttribute: name => name === 'aria-controls' ? controlsId : null,
  };
}

test('finds enabled UpSeller shop options through the combobox aria-controls list', () => {
  const disabledOption = option({ disabled: true, className: 'up-micro-select-item' });
  const enabledOption = option({ className: 'up-micro-select-item' });
  const list = {
    querySelectorAll: () => [disabledOption, enabledOption],
  };
  const documentRef = {
    getElementById: id => id === 'form_item_shopId_list' ? list : null,
    querySelectorAll: () => [],
  };

  assert.equal(
    findFirstEnabledOption(storeField('form_item_shopId_list'), documentRef, () => true, ''),
    enabledOption,
  );
});

test('finds shop entries with UpSeller item classes and menuitem roles', () => {
  const menuOption = option({
    role: 'menuitem',
    className: 'up-micro-select-dropdown-item',
  });
  const list = { querySelectorAll: () => [menuOption] };
  const documentRef = {
    getElementById: id => id === 'form_item_shopId_list' ? list : null,
    querySelectorAll: () => [],
  };

  assert.equal(
    findFirstEnabledOption(storeField('form_item_shopId_list'), documentRef, () => true, ''),
    menuOption,
  );
});

test('returns only options from the shop list when collecting available stores', () => {
  const shopOption = option({ className: 'up-micro-select-item' });
  const unrelatedOption = option({ className: 'up-micro-select-item' });
  const list = { querySelectorAll: () => [shopOption] };
  const documentRef = {
    getElementById: () => list,
    querySelectorAll: () => [unrelatedOption],
  };

  const options = sandbox.ZemStoreSelectUtils.getOptions(
    storeField('form_item_shopId_list'),
    documentRef,
    '',
  );
  assert.equal(options.length, 1);
  assert.equal(options[0], shopOption);
});

test('does not select an unrelated dropdown when the controlled shop list is empty', () => {
  const unrelatedOption = option({ className: 'up-micro-select-item' });
  const list = { querySelectorAll: () => [] };
  const documentRef = {
    getElementById: () => list,
    querySelectorAll: selector => selector.includes('.up-micro-select-dropdown')
      ? []
      : [unrelatedOption],
  };

  assert.equal(
    findFirstEnabledOption(storeField('form_item_shopId_list'), documentRef, () => true, ''),
    undefined,
  );
});

test('finds UpSeller dropdown entries when the controlled list has no option children', () => {
  const dropdownOption = option({
    role: 'menuitem',
    className: 'up-micro-select-dropdown-menu-item',
  });
  const list = { querySelectorAll: () => [] };
  const documentRef = {
    getElementById: () => list,
    querySelectorAll: selector => selector.includes('.up-micro-select-dropdown')
      ? [dropdownOption]
      : [],
  };

  assert.equal(
    findFirstEnabledOption(storeField('form_item_shopId_list'), documentRef, () => true, ''),
    dropdownOption,
  );
});

test('finds UpSeller dropdown entries when aria-controls does not resolve', () => {
  const dropdownOption = option({
    className: 'up-micro-select-dropdown-menu-item',
  });
  const documentRef = {
    getElementById: () => null,
    querySelectorAll: selector => selector.includes('.up-micro-select-dropdown')
      ? [dropdownOption]
      : [],
  };

  assert.equal(
    findFirstEnabledOption(storeField('missing-list'), documentRef, () => true, ''),
    dropdownOption,
  );
});

test('finds the actual UpSeller item-option class without a dropdown wrapper', () => {
  const dropdownOption = option({
    className: 'up-micro-select-item up-micro-select-item-option',
  });
  const documentRef = {
    getElementById: () => null,
    querySelectorAll: selector => selector.includes(
      '.up-micro-select-item.up-micro-select-item-option',
    ) ? [dropdownOption] : [],
  };

  assert.equal(
    findFirstEnabledOption(storeField('missing-list'), documentRef, () => true, ''),
    dropdownOption,
  );
});

test('uses visible UpSeller options when aria-controls points to a hidden stale list', () => {
  const hiddenControlledOption = option({
    className: 'up-micro-select-item up-micro-select-item-option',
  });
  const visibleDropdownOption = option({
    className: 'up-micro-select-item up-micro-select-item-option',
  });
  const list = { querySelectorAll: () => [hiddenControlledOption] };
  const documentRef = {
    getElementById: () => list,
    querySelectorAll: selector => selector.includes(
      '.up-micro-select-item.up-micro-select-item-option',
    ) ? [visibleDropdownOption] : [],
  };

  assert.equal(
    findFirstEnabledOption(
      storeField('form_item_shopId_list'),
      documentRef,
      candidate => candidate === visibleDropdownOption,
      '',
    ),
    visibleDropdownOption,
  );
});

test('keeps the existing Ant Design option fallback when no controlled list is available', () => {
  const legacyOption = option({ role: 'option', className: 'ant-select-item-option' });
  const documentRef = {
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: selector => selector.includes('.up-micro-select-dropdown')
      ? []
      : [legacyOption],
  };

  assert.equal(
    findFirstEnabledOption(storeField(''), documentRef, () => true, '.ant-select [role="option"]'),
    legacyOption,
  );
});
