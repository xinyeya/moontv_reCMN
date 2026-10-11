const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
const output = path.join(root, 'public/assets/subtitles');
function copyTree(source, target) {
  fs.mkdirSync(target, { recursive: true });
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    const from = path.join(source, entry.name);
    const to = path.join(target, entry.name);
    if (entry.isDirectory()) copyTree(from, to);
    else if (entry.name.endsWith('.js')) {
      // Serve the library as native ESM, including its relative WASM assets.
      const js = fs
        .readFileSync(from, 'utf8')
        .replace(/(['"])(\.{1,2}\/[^'"\s]+)\1/g, (match, quote, specifier) =>
          /\.[a-z0-9]+$/i.test(specifier)
            ? match
            : `${quote}${specifier}.js${quote}`
        );
      fs.writeFileSync(to, js);
    } else if (
      /\.(wasm|woff2)$/.test(entry.name) ||
      /^(LICENSE|COPYRIGHT)/.test(entry.name)
    ) {
      fs.copyFileSync(from, to);
    }
  }
}
copyTree(
  path.dirname(require.resolve('jassub/package.json')) + '/dist',
  output + '/jassub'
);
const bitsub = path
  .dirname(require.resolve('libbitsub'))
  .replace(/[\\/]dist$/, '');
copyTree(bitsub + '/dist', output + '/bitsub/dist');
copyTree(bitsub + '/pkg', output + '/bitsub/pkg');
if (fs.existsSync(bitsub + '/LICENSE'))
  fs.copyFileSync(bitsub + '/LICENSE', output + '/bitsub/LICENSE');
console.log('Subtitle worker and WASM assets prepared.');
