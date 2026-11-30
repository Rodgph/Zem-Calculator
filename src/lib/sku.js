export const SKU_PREFIXES = ['WJ-', 'WL-', 'MJ-', 'TV-', 'ZEM-', 'ZH-'];

export function parseSkuColorVariation(sku) {
  const withoutKitSuffix = String(sku || '').trim().replace(/-KIT(?:-\d+)?$/i, '');
  const match = withoutKitSuffix.match(/^(.+-\d+)-([A-Z])$/i);
  return match
    ? { baseSku: match[1], letter: match[2].toLocaleUpperCase('pt-BR') }
    : null;
}

export function getSkuVariationMap(products) {
  const families = new Map();

  (products || []).forEach(product => {
    if (!product || product.parent_product_id != null) return;

    const sku = String(product.sku || '').trim();
    const colorVariation = parseSkuColorVariation(sku);
    const baseSku = colorVariation ? colorVariation.baseSku : sku;
    if (!/^.+-\d+$/i.test(baseSku)) return;

    const familyKey = baseSku.toLocaleUpperCase('pt-BR');
    let family = families.get(familyKey);
    if (!family) {
      family = { baseSku, members: new Map() };
      families.set(familyKey, family);
    }

    const skuKey = sku.toLocaleUpperCase('pt-BR');
    let member = family.members.get(skuKey);
    if (!member) {
      member = { letter: colorVariation?.letter || null, products: [] };
      family.members.set(skuKey, member);
    }
    member.products.push(product);
  });

  const variations = new Map();
  families.forEach(family => {
    if (family.members.size < 2) return;

    const letters = [...new Set(
      [...family.members.values()]
        .map(member => member.letter)
        .filter(Boolean),
    )].sort((left, right) => left.localeCompare(right, 'pt-BR'));
    const familyProducts = [...family.members.values()].flatMap(member => member.products);

    family.members.forEach(member => {
      member.products.forEach(product => {
        variations.set(String(product.id), member.letter
          ? {
            type: 'variant',
            baseSku: family.baseSku,
            letter: member.letter,
            letters,
            members: familyProducts,
          }
          : {
            type: 'base',
            baseSku: family.baseSku,
            letters,
            members: familyProducts,
          });
      });
    });
  });

  return variations;
}

export function skuCode(sku) {
  const suffix = String(sku || '').trim().match(/^[^-]+-(\d+)/);
  return suffix ? Number(suffix[1]) : null;
}

export function matchesSkuPrefix(sku, prefix) {
  return !prefix || String(sku || '').trim().toLocaleUpperCase('pt-BR').startsWith(prefix);
}

export function compareProductsByCode(left, right, direction = 1) {
  const leftCode = skuCode(left.sku);
  const rightCode = skuCode(right.sku);
  if (leftCode !== null && rightCode !== null && leftCode !== rightCode) {
    return (leftCode - rightCode) * direction;
  }
  if (leftCode !== null && rightCode === null) return -1;
  if (leftCode === null && rightCode !== null) return 1;
  return String(left.sku || '').localeCompare(String(right.sku || ''), 'pt-BR', {
    numeric: true,
    sensitivity: 'base',
  });
}
