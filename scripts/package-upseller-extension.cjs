const fs = require('node:fs');
const path = require('node:path');
const JSZip = require('jszip');

const root = path.resolve(__dirname, '..');
const extensionPath = path.join(root, 'upseller-extension');
const publicPath = path.join(root, 'public');
const outputPath = path.join(publicPath, 'upseller-extension.zip');
const files = ['manifest.json', 'content.js', 'background.js', 'site-bridge.js', 'README.md'];

async function packageExtension() {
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
}

packageExtension().catch(error => {
  console.error(`Não foi possível empacotar a extensão: ${error.message}`);
  process.exitCode = 1;
});
