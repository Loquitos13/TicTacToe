// Junta a página do formando da app (feedback.html + common.css/js + feedback-page.js) num só ficheiro
// e gera dist/worker.js para o Cloudflare.   Usar: node cloudflare/feedback-worker/build.js
const fs = require('fs'), path = require('path');
const P = path.join(__dirname, '../../public'), rd = f => fs.readFileSync(path.join(P, f), 'utf8');
let page = rd('feedback.html');
const inl = s => s.replace(/<\/script/gi, '<\\/script');
page = page.replace('<link rel="stylesheet" href="common.css">', () => `<style>${rd('common.css')}</style>`)
  .replace('<script src="common.js"></script>', () => `<script>${inl(rd('common.js'))}</script>`)
  .replace('<script src="feedback-page.js"></script>', () => `<script>${inl(rd('feedback-page.js'))}</script>`);
if (/src="(common|feedback-page)\.js"|href="common\.css"/.test(page)) throw new Error('a página mudou: não consegui juntar tudo');
const src = fs.readFileSync(path.join(__dirname, 'src.js'), 'utf8').replace('__PAGE__', () => JSON.stringify(page));
fs.mkdirSync(path.join(__dirname, 'dist'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'dist/worker.js'), src);
console.log('dist/worker.js', Math.round(src.length / 1024) + ' KB');
