// Teste de avaliação no MODELO WORD do formador (.docx carregado na app): o cabeçalho, os logótipos e o rodapé
// ficam como estão; a app preenche a tabela (UFCD/Módulo, Ação, Formador(a), Nome Formando, Data, Nota),
// a cotação e põe as perguntas a seguir a «Parte I» (escolhas, espaços, jogos…) e a «Parte II» (respostas livres).
//  - corrigenda: as perguntas com as soluções marcadas;
//  - teste de um formando: as perguntas com as respostas que ESSE formando deu (sem as respostas certas).
const fs = require('fs');
const path = require('path');
const JSZip = require('jszip');
const Q = require('./questions');

const LET = 'ABCDEFGH';
const xe = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const norm = s => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9/]/g, '');
const textOf = xml => (xml.match(/<w:t(?:\s[^>]*)?>[^<]*<\/w:t>/g) || []).map(t => t.replace(/<[^>]+>/g, '')).join('')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');
const num = v => (Math.round(v * 100) / 100).toLocaleString('pt-PT', { maximumFractionDigits: 2 });

// ---- texto em Word ----
function run(t, o = {}) {
  const pr = (o.b ? '<w:b/>' : '') + (o.i ? '<w:i/>' : '') + (o.color ? `<w:color w:val="${o.color}"/>` : '') + (o.sz ? `<w:sz w:val="${o.sz}"/><w:szCs w:val="${o.sz}"/>` : '')
    + (o.u ? '<w:u w:val="single"/>' : '') + (o.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${o.fill}"/>` : '');
  return String(t).split('\n').map((line, k) => `<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ''}${k ? '<w:br/>' : ''}<w:t xml:space="preserve">${xe(line)}</w:t></w:r>`).join('');
}
function para(runs, o = {}) {
  const pr = (o.keep ? '<w:keepNext/>' : '') + `<w:spacing w:before="${o.before ?? 0}" w:after="${o.after ?? 60}"/>` + (o.ind ? `<w:ind w:left="${o.ind}"/>` : '') + (o.center ? '<w:jc w:val="center"/>' : '');
  return `<w:p><w:pPr>${pr}</w:pPr>${Array.isArray(runs) ? runs.join('') : runs}</w:p>`;
}
const BOX = '☐ ', TICK = '☒ ';
const LINE = '______________________________________________________________';

// ---- imagens das perguntas ----
function imgSize(buf) {
  if (buf.length > 24 && buf.readUInt32BE(0) === 0x89504e47) return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20), ext: 'png' };
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      const m = buf[i + 1], len = buf.readUInt16BE(i + 2);
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { w: buf.readUInt16BE(i + 7), h: buf.readUInt16BE(i + 5), ext: 'jpeg' };
      i += 2 + len;
    }
  }
  return null;   // (webp e outros: o Word antigo não os abre — fica só o texto)
}

class Doc {
  constructor(zip, uploads) { this.zip = zip; this.uploads = uploads; this.imgs = []; }
  image(src) {
    const m = /^\/uploads\/([\w.-]+)$/.exec(src || '');
    if (!m || !this.uploads) return '';
    const file = path.join(this.uploads, m[1]);
    if (!fs.existsSync(file)) return '';
    const buf = fs.readFileSync(file), sz = imgSize(buf);
    if (!sz || !sz.w || !sz.h) return '';
    const k = this.imgs.length + 1, id = 'rIdQz' + k, name = `quiz-img-${k}.${sz.ext === 'png' ? 'png' : 'jpeg'}`;
    this.imgs.push({ id, name, buf, ext: sz.ext });
    const EMU = 9525, maxW = 12 * 360000, maxH = 8 * 360000;   // até 12 × 8 cm
    let cx = sz.w * EMU, cy = sz.h * EMU; const f = Math.min(1, maxW / cx, maxH / cy); cx = Math.round(cx * f); cy = Math.round(cy * f);
    const pid = 9000 + k;
    return para(`<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${pid}" name="Imagem ${k}"/>`
      + `<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">`
      + `<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${pid}" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr>`
      + `<pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>`
      + `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>`
      + `</a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`, { ind: 360, after: 80, center: false });
  }
  async finish() {
    if (!this.imgs.length) return;
    const relsPath = 'word/_rels/document.xml.rels';
    let rels = await this.zip.file(relsPath).async('string');
    rels = rels.replace('</Relationships>', this.imgs.map(m => `<Relationship Id="${m.id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${m.name}"/>`).join('') + '</Relationships>');
    this.zip.file(relsPath, rels);
    this.imgs.forEach(m => this.zip.file('word/media/' + m.name, m.buf));
    let ct = await this.zip.file('[Content_Types].xml').async('string');
    for (const [ext, type] of [['png', 'image/png'], ['jpeg', 'image/jpeg']])
      if (!new RegExp(`Extension="${ext}"`, 'i').test(ct)) ct = ct.replace('<Types ', '<Types ').replace(/(<Types[^>]*>)/, `$1<Default Extension="${ext}" ContentType="${type}"/>`);
    this.zip.file('[Content_Types].xml', ct);
  }
}

// ---- uma pergunta: o enunciado e a resposta (mode 'key' = soluções; 'mine' = a resposta do formando, a = resposta guardada) ----
function questionXml(doc, q, n, mode, a) {
  const t = Q.typeOf(q), out = [], K = mode === 'key';
  const mark = (yes, txt, good) => para([run(yes ? TICK : BOX), run(txt, yes ? { b: true, color: K && good ? '1B5E20' : undefined } : {})], { ind: 360, after: 40 });
  const ans = (label, txt, o = {}) => out.push(para([run(label + ' ', { b: true, i: true, color: '555555' }), run(txt || '—', { b: true, color: K ? '1B5E20' : undefined, ...o })], { ind: 360, after: 60 }));
  const none = () => out.push(para(run('(sem resposta)', { i: true, color: '777777' }), { ind: 360 }));
  const text = t === 'fill' ? Q.displayText(q) : q.text;
  out.push(para([run(`${n}. `, { b: true }), run(text, { b: true })], { before: 160, after: 80, keep: true }));
  if (q.image && t !== 'hangman') out.push(doc.image(q.image));
  const v = a ? (a.option ?? a.value) : null;
  if (t === 'mc' || t === 'tf') {
    const corr = q.poll ? [] : q.correct || [];
    if (q.multi) out.push(para(run(`(escolher ${corr.length} opções)`, { i: true, color: '555555' }), { ind: 360 }));
    q.options.forEach((o, k) => out.push(mark(K ? corr.includes(k) : Array.isArray(v) ? v.includes(k) : v === k, `${LET[k]}) ${o}`, true)));
    if (K && q.poll) out.push(para(run('(votação: sem resposta certa)', { i: true, color: '777777' }), { ind: 360 }));
    if (!K && v == null) none();
  } else if (t === 'fill') {
    out.push(para([run('Palavras: ', { i: true, color: '555555' }), run(Q.wordBank(q).join(' · '), { i: true })], { ind: 360, after: 60 }));
    const words = K ? q.blanks : (Array.isArray(v) ? v : []);
    if (!K && !words.some(Boolean)) none();
    else { let k = 0; const parts = String(q.text).split(/\[\[[^\]]+?\]\]/); const runs = [];
      parts.forEach((p, i) => { runs.push(run(p)); if (i < parts.length - 1) { const w = words[k++]; runs.push(w ? run(w, { b: true, u: true, color: K ? '1B5E20' : undefined }) : run('________')); } });
      out.push(para([run(K ? 'Solução: ' : 'Resposta: ', { b: true, i: true, color: '555555' }), ...runs], { ind: 360 })); }
  } else if (t === 'match') {
    const vv = Array.isArray(v) ? v : [];
    if (!K && !vv.some(x => x != null)) none();
    q.pairs.forEach((p, i) => { const r = K ? p.right : vv[i] != null && q.pairs[vv[i]] ? q.pairs[vv[i]].right : '________';
      if (K || vv.some(x => x != null)) out.push(para([run(`${p.left} → `), run(r, { b: true, color: K ? '1B5E20' : undefined })], { ind: 360, after: 40 })); });
  } else if (t === 'rank') {
    const order = K ? (q.ordered ? q.options.map((_, k) => k) : null) : (Array.isArray(v) ? v : null);
    if (!K && !order) none();
    else if (!order) { q.options.forEach(o => out.push(para(run('☐ ' + o), { ind: 360, after: 40 }))); out.push(para(run('(ordem de opinião: sem resposta certa)', { i: true, color: '777777' }), { ind: 360 })); }
    else order.forEach((k, pos) => out.push(para([run(`${pos + 1}. `, { b: true }), run(k == null ? '________' : q.options[k], { b: K, color: K ? '1B5E20' : undefined })], { ind: 360, after: 40 })));
  } else if (t === 'open') {
    if (K) ans('Resposta modelo:', (q.accepted || []).length ? q.accepted.join(' / ') : 'validada pelo formador', {});
    else if (v) out.push(para(run(String(v)), { ind: 360 }));
    else out.push(para(run(LINE + '\n' + LINE + '\n' + LINE, { color: '999999' }), { ind: 360 }));
  } else if (t === 'number') {
    if (K) ans('Resposta:', String(q.answer)); else if (v != null) ans('Resposta:', Number(v).toLocaleString('pt-PT')); else none();
  } else if (t === 'scramble' || t === 'guess' || t === 'hangman') {
    out.push(para(run(t === 'guess' ? `Palavra secreta com ${Q.cwNorm ? Q.cwNorm(q.answer).length : String(q.answer).length} letras` + (q.hint ? ` · dica: ${q.hint}` : '') : t === 'hangman' ? 'Jogo da forca' + (q.hint ? ` · dica: ${q.hint}` : '') : 'Letras baralhadas', { i: true, color: '555555' }), { ind: 360, after: 40 }));
    if (K) ans('Palavra:', String(q.answer).toUpperCase());
    else if (!a) none();
    else if (t === 'scramble') ans('Resposta:', String(v || '').toUpperCase());
    else if (t === 'guess') ans('Tentativas:', (v || []).join(' → ') + (a.correct ? '  (descobriu a palavra)' : '  (não descobriu a palavra)'), { b: false });
    else ans('Letras:', (v || []).join(' ') + (a.correct ? '  (descobriu a palavra)' : '  (não descobriu a palavra)'), { b: false });
  } else if (t === 'cross') {
    const vv = Array.isArray(v) ? v : [];
    if (!K && !vv.some(Boolean)) none();
    q.cross.words.forEach((w, k) => { if (!K && !vv.some(Boolean)) return;
      out.push(para([run(`${w.n} ${w.dir === 'a' ? '→' : '↓'} ${w.clue}: `), run(K ? w.display.toUpperCase() : (vv[k] || '________'), { b: true, color: K ? '1B5E20' : undefined })], { ind: 360, after: 40 })); });
  } else if (t === 'spot') {
    if (K) ans('Solução:', Q.plainCorrect(q), { b: false });
    else if (a) ans('Resposta:', Q.plainAnswer(q, a).replace(/^Encontrou /, 'Marcou ').replace(/zona certa/, 'zona certa'), { b: false });
    else none();
  } else if (t === 'scale') {
    const N = q.scaleTo === 10 ? 10 : 5;
    out.push(para(run(Array.from({ length: N }, (_, k) => (!K && v === k + 1 ? TICK : BOX) + (k + 1)).join('   ')), { ind: 360 }));
  } else if (t === 'cloud') {
    if (!K) { if (v) ans('Resposta:', (v || []).join(', '), { b: false }); else none(); }
  }
  return out.join('');
}

// ---- modelo: preencher a tabela, a cotação e as duas partes ----
const FIELD = { ufcd: k => k.startsWith('ufcd'), acao: k => k === 'acao', formador: k => /^formador(a|\(a\))?$/.test(k), nome: k => k === 'nomeformando' || k === 'nomedoformando' || k === 'formando', data: k => k === 'data', nota: k => k === 'nota' };
function fieldOf(label) { const k = norm(label); for (const [f, test] of Object.entries(FIELD)) if (test(k)) return f; return null; }
function cellsOf(xml) { const out = []; const re = /<w:tc>[\s\S]*?<\/w:tc>|<w:tc\s[\s\S]*?<\/w:tc>/g; let m; while ((m = re.exec(xml))) out.push({ start: m.index, end: m.index + m[0].length, xml: m[0] }); return out; }
// o que o modelo tem escrito à frente de cada campo (para mostrar na app como valor por omissão)
function readFields(xml) {
  const cs = cellsOf(xml), out = {};
  cs.forEach((c, i) => { const f = fieldOf(textOf(c.xml)); if (f && !(f in out) && cs[i + 1]) out[f] = textOf(cs[i + 1].xml).trim(); });
  return out;
}
function setCell(cellXml, value, fallbackRpr) {
  const tcPr = (cellXml.match(/<w:tcPr>[\s\S]*?<\/w:tcPr>/) || [''])[0];
  const pPr = (cellXml.match(/<w:pPr>[\s\S]*?<\/w:pPr>/) || [''])[0].replace(/<w:rPr>[\s\S]*?<\/w:rPr>/, '');
  const rPr = (cellXml.match(/<w:r>\s*(<w:rPr>[\s\S]*?<\/w:rPr>)/) || [])[1] || fallbackRpr || '';
  return `<w:tc>${tcPr}<w:p>${pPr}<w:r>${rPr}<w:t xml:space="preserve">${xe(value)}</w:t></w:r></w:p></w:tc>`;
}
function fillFields(xml, vals) {
  const cs = cellsOf(xml); let rpr = '';
  cs.forEach((c, i) => { if (fieldOf(textOf(c.xml)) === 'ufcd' && cs[i + 1]) rpr = (cs[i + 1].xml.match(/<w:r>\s*(<w:rPr>[\s\S]*?<\/w:rPr>)/) || [])[1] || ''; });
  rpr = rpr.replace(/<w:b\/>|<w:bCs\/>|<w:color [^>]*\/>/g, '');
  const edits = [], done = new Set();
  cs.forEach((c, i) => { const f = fieldOf(textOf(c.xml)); if (!f || done.has(f) || !cs[i + 1] || vals[f] == null) return; done.add(f); edits.push({ c: cs[i + 1], v: vals[f] }); });
  edits.sort((x, y) => y.c.start - x.c.start).forEach(({ c, v }) => { xml = xml.slice(0, c.start) + setCell(c.xml, v, rpr) + xml.slice(c.end); });
  return xml;
}
// parágrafos de topo do corpo (fora das tabelas e das caixas de texto, que também têm parágrafos lá dentro)
function topParas(xml) {
  const body = xml.indexOf('<w:body>') + 8, out = [];
  const re = /<w:p(?=[\s>\/])[^>]*?(\/?)>|<\/w:p>|<w:tbl>|<\/w:tbl>/g; re.lastIndex = body;
  let m, pd = 0, td = 0, st = -1;
  while ((m = re.exec(xml))) {
    const tk = m[0];
    if (tk === '<w:tbl>') td++;
    else if (tk === '</w:tbl>') td--;
    else if (tk === '</w:p>') { pd--; if (!pd && !td && st >= 0) { out.push({ start: st, end: m.index + tk.length, xml: xml.slice(st, m.index + tk.length) }); st = -1; } }
    else if (m[1]) { if (!pd && !td) out.push({ start: m.index, end: m.index + tk.length, xml: tk }); }
    else { if (!pd && !td) st = m.index; pd++; }
  }
  return out;
}

async function render(template, uploads, { questions, mode, answerOf, fields, title }) {
  const zip = await JSZip.loadAsync(template);
  const f = zip.file('word/document.xml'); if (!f) throw new Error('O modelo não é um documento Word (.docx).');
  let xml = await f.async('string');
  if (!/xmlns:wp=/.test(xml)) xml = xml.replace('<w:document ', '<w:document xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" ');
  if (!/xmlns:r=/.test(xml)) xml = xml.replace('<w:document ', '<w:document xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ');
  const doc = new Doc(zip, uploads);
  xml = fillFields(xml, fields);
  const p1 = questions.filter(x => Q.typeOf(x.q) !== 'open'), p2 = questions.filter(x => Q.typeOf(x.q) === 'open');
  const graded = questions.filter(x => x.graded), each = graded.length ? 20 / graded.length : 0;
  const g1 = p1.filter(x => x.graded).length, g2 = p2.filter(x => x.graded).length;
  // as perguntas com a letra do modelo (a mais usada no documento) e um tamanho de letra parecido
  const most = re => { const c = {}; (xml.match(re) || []).forEach(m => c[m] = (c[m] || 0) + 1); return Object.entries(c).sort((a, b) => b[1] - a[1])[0]?.[0] || ''; };
  const rf = most(/<w:rFonts [^>]*\/>/g), sz = '<w:sz w:val="20"/><w:szCs w:val="20"/>';
  const styled = frag => frag.replace(/<w:r><w:rPr>([\s\S]*?)<\/w:rPr>/g, (m, pr) => `<w:r><w:rPr>${rf}${pr}${/<w:sz /.test(pr) ? '' : sz}</w:rPr>`).replace(/<w:r>(?=<w:t|<w:br)/g, `<w:r><w:rPr>${rf}${sz}</w:rPr>`);
  const xml1 = styled(p1.map((x, k) => questionXml(doc, x.q, k + 1, mode, answerOf(x))).join(''));
  const xml2 = styled(p2.map((x, k) => questionXml(doc, x.q, k + 1, mode, answerOf(x))).join(''));
  const paras = topParas(xml), ed = [];
  const find = test => paras.find(p => test(norm(textOf(p.xml))));
  const pI = find(k => k === 'partei'), pII = find(k => k === 'parteii');
  const cot = find(k => k.startsWith('partei') && k.includes('total'));
  if (cot) {
    const pPr = (cot.xml.match(/<w:pPr>[\s\S]*?<\/w:pPr>/) || [''])[0];
    const it = { i: true, sz: 20 };
    const runs = [run('Parte I', { ...it, b: true }), run(` – ${g1 ? `Questões 1 a ${p1.length}${g1 < p1.length ? ` (${g1} com cotação)` : ''} (${num(each)} valores cada)` : 'sem cotação'}`, it)];
    if (p2.length) runs.push(run('; ', it), run('Parte II', { ...it, b: true }), run(` – ${p2.length === 1 ? 'Questão 1' : `Questões 1 a ${p2.length}`} (${num(each)} valores cada)`, it));
    runs.push(run(' ', it), run('TOTAL – 20 valores', { ...it, b: true }));
    ed.push({ s: cot.start, e: cot.end, x: `<w:p>${pPr}${styled(runs.join(''))}</w:p>` });
  }
  if (pI) ed.push({ s: pI.end, e: pI.end, x: xml1 }); else if (!pII) ed.push({ s: xml.lastIndexOf('<w:sectPr'), e: xml.lastIndexOf('<w:sectPr'), x: xml1 + xml2 });
  if (pII) { if (p2.length) ed.push({ s: pII.end, e: pII.end, x: xml2 }); else ed.push({ s: pII.start, e: pII.end, x: '' }); if (!pI) ed.push({ s: pII.start, e: pII.start, x: xml1 }); }
  else if (pI && p2.length) ed.push({ s: pI.end, e: pI.end, x: para(run('Parte II', { b: true }), { center: true, before: 240, after: 120 }) + xml2 });
  ed.sort((x, y) => y.s - x.s || 0).forEach(({ s, e, x }) => { xml = xml.slice(0, s) + x + xml.slice(e); });
  // modelo com uma imagem de fundo do tamanho da página no cabeçalho (logótipos em cima e em baixo): nas páginas
  // seguintes o texto não pode ir por cima dos logótipos — margens maiores (e sem as linhas vazias do início da 1.ª página)
  const hdrs = Object.keys(zip.files).filter(n => /^word\/header\d*\.xml$/.test(n));
  let tall = false; for (const h of hdrs) { const hx = await zip.file(h).async('string'); if ((hx.match(/<wp:extent cx="\d+" cy="(\d+)"/g) || []).some(m => +m.match(/cy="(\d+)"/)[1] > 5000000)) tall = true; }
  if (tall) {
    // margem de cima maior; o que está preso a um sítio fixo da página (a tabela «Data / Rubrica / Nota») desce o mesmo
    let delta = 0;
    xml = xml.replace(/<w:pgMar ([^>]*)\/>/g, (m, a) => '<w:pgMar ' + a.replace(/w:top="(\d+)"/, (x, v) => { const nv = Math.max(+v, 2495); delta = Math.max(delta, nv - v); return `w:top="${nv}"`; }).replace(/w:bottom="(\d+)"/, (x, v) => `w:bottom="${Math.max(+v, 1985)}"`) + '/>');
    if (delta) xml = xml.replace(/<w:tblpPr [^>]*>/g, m => /w:vertAnchor="page"/.test(m) ? m.replace(/w:tblpY="(-?\d+)"/, (x, v) => `w:tblpY="${+v + delta}"`) : m);
  }
  zip.file('word/document.xml', xml);
  await doc.finish();
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

const dateTxt = d => new Date(d).toLocaleDateString('pt-PT', { day: '2-digit', month: '2-digit', year: 'numeric' });
const isGradedQ = q => Q.typeOf(q) !== 'potato' && Q.isGraded(q);

// corrigenda de um questionário (todas as perguntas, sem a batata quente)
async function buildKeyFromTemplate(template, uploads, quiz, fields) {
  const questions = quiz.questions.filter(q => Q.typeOf(q) !== 'potato').map(q => ({ q, graded: isGradedQ(q) || Q.typeOf(q) === 'open' }));
  return render(template, uploads, { questions, mode: 'key', answerOf: () => null, fields: { ...fields, nome: 'CORRIGENDA (soluções)', data: fields.data ?? '', nota: '20 valores' } });
}
// o teste de cada formando, com as respostas que deu (e a nota, se houver)
async function buildStudentFromTemplate(template, uploads, r, studentId, fields) {
  const p = r.players.find(x => x.studentId === studentId); if (!p) return null;
  const idx = r.asked.filter(i => r.questions[i] && Q.typeOf(r.questions[i]) !== 'potato');
  const questions = idx.map(i => ({ q: r.questions[i], i, graded: isGradedQ(r.questions[i]) || Object.values(r.answers[i] || {}).some(a => a.correct != null) }));
  const grade = Q.finalGrade(r.questions, r.answers, r.asked, studentId, 20);
  return render(template, uploads, { questions, mode: 'mine', answerOf: x => (r.answers[x.i] || {})[studentId] || null,
    fields: { ...fields, nome: p.name, data: fields.data || dateTxt(r.startedAt), nota: grade == null ? '' : num(grade) + ' valores' } });
}
async function templateFields(template) {
  const zip = await JSZip.loadAsync(template); const f = zip.file('word/document.xml');
  if (!f) throw new Error('O modelo não é um documento Word (.docx).');
  return readFields(await f.async('string'));
}
module.exports = { buildKeyFromTemplate, buildStudentFromTemplate, templateFields };
