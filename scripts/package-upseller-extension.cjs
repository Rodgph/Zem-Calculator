const fs = require('node:fs');
const path = require('node:path');
const JSZip = require('jszip');

const root = path.resolve(__dirname, '..');
const extensionPath = path.join(root, 'upseller-extension');
const publicPath = path.join(root, 'public');
const outputPath = path.join(publicPath, 'upseller-extension.zip');
const categoryMapPath = path.join(publicPath, 'shopee-category-map.json');
const files = [
  'manifest.json',
  'variant-utils.js',
  'store-select-utils.js',
  'image-utils.js',
  'content.js',
  'background.js',
  'site-bridge.js',
  'README.md',
];

function normalizeCategoryName(value) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseCategoryNames(value) {
  const annotationStart = value.search(/\.\s+(?=(?:Caminho|O caminho|A associação|Associação|A lista|A captura)\b)/i);
  const list = annotationStart >= 0 ? value.slice(0, annotationStart) : value;
  return list.split(';')
    .map(name => name.trim().replace(/\.+$/, ''))
    .filter(Boolean);
}

function buildCategoryMap(markdown) {
  const map = {};
  const roots = markdown.match(/Categorias disponíveis neste primeiro bloco:\s*([^\r\n]+)/i);
  if (!roots) throw new Error('A lista de categorias raiz não foi encontrada em passo-a-passo.md.');
  map[''] = parseCategoryNames(roots[1]);

  markdown.split(/\r?\n/).forEach(line => {
    const match = line.match(/^\s*-\s+\*\*(.+?):\*\*\s*(.*?)\s*$/);
    if (!match) return;
    const parentPath = match[1].split(/\s*(?:→|->)\s*/).map(normalizeCategoryName);
    const children = parseCategoryNames(match[2]);
    if (!parentPath.length || !children.length) return;

    const key = parentPath.join(' > ');
    const existing = map[key] || [];
    const names = new Set(existing.map(normalizeCategoryName));
    map[key] = [...existing, ...children.filter(name => {
      const normalized = normalizeCategoryName(name);
      if (names.has(normalized)) return false;
      names.add(normalized);
      return true;
    })];
  });

  if (map[''].length < 20 || Object.keys(map).length < 50) {
    throw new Error('O mapeamento local de categorias está incompleto; confira passo-a-passo.md.');
  }
  return map;
}

async function packageExtension() {
  const categorySourcePath = path.join(root, 'passo-a-passo.md');
  if (!fs.existsSync(categorySourcePath)) {
    throw new Error(`Arquivo local de categorias não encontrado: ${categorySourcePath}`);
  }
  const categoryMap = buildCategoryMap(fs.readFileSync(categorySourcePath, 'utf8'));
  fs.mkdirSync(publicPath, { recursive: true });
  fs.writeFileSync(
    categoryMapPath,
    JSON.stringify(categoryMap),
    'utf8',
  );

  const zip = new JSZip();

  files.forEach(file => {
    const sourcePath = path.join(extensionPath, file);
    if (!fs.existsSync(sourcePath)) {
      throw new Error(`Arquivo necessário da extensão não encontrado: ${sourcePath}`);
    }
    zip.file(file, fs.readFileSync(sourcePath));
  });

  fs.mkdirSync(publicPath, { recursive: true });
  const archive = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 9 },
  });
  fs.writeFileSync(outputPath, archive);
  const manifest = JSON.parse(fs.readFileSync(path.join(extensionPath, 'manifest.json'), 'utf8'));
  fs.writeFileSync(
    path.join(publicPath, 'upseller-extension-version.json'),
    JSON.stringify({ version: manifest.version }),
  );
  console.log(`Pacote da extensão criado em ${path.relative(root, outputPath)}.`);
  console.log(`Mapa local do UpSeller preparado com ${Object.keys(categoryMap).length} caminhos.`);
}

packageExtension().catch(error => {
  console.error(`Não foi possível empacotar a extensão: ${error.message}`);
  process.exitCode = 1;
});
