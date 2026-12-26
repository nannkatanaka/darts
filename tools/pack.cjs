// Assemble a portable copy, without a server, a bundler or remote resources.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

const types = { '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.wav': 'audio/wav' };
function dataUrl(file) {
  const type = types[path.extname(file)];
  if (!type) throw new Error('Unknown asset type: ' + file);
  return 'data:' + type + ';base64,' + fs.readFileSync(path.join(root, file)).toString('base64');
}

const licenses = ['Anton', 'Barlow'].map(name => read('assets/fonts/' + name + '-LICENSE.txt'));
const styles = ['<style>', read('style.css'), '/*', ...licenses, '*/', '</style>'].join('\n');
const scripts = [];
const html = read('index.html')
  .replace(/<script defer src="([^"?]+)(?:\?[^"]+)?"><\/script>/g, (_, src) => {
    scripts.push(read(src));
    return '';
  })
  .replace(/<link rel="stylesheet" href="style\.css(?:\?[^"]+)?">/, () => styles)
  .replace(/(["'])(assets\/[\w./-]+)\1/g, (_, quote, file) => quote + dataUrl(file) + quote)
  .replace('</body>', () => '<script>\n' + scripts.join('\n') + '\n</script>\n</body>');

fs.mkdirSync(path.join(root, 'dist'), {recursive: true});
fs.writeFileSync(path.join(root, 'dist/DartsClub.html'), html);
