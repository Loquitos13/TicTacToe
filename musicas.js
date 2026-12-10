// Músicas do formador: a música de cada momento do quiz (sala de espera, perguntas, classificação e fim).
// Só o formador mexe nisto (painel do formador). Três fontes:
//  - música livre do Openverse (Creative Commons e domínio público): o servidor procura e descarrega;
//  - ficheiros do próprio formador (MP3, M4A, OGG, WAV, FLAC, WEBM);
//  - vídeos do YouTube, tocados no leitor oficial do YouTube, no painel do formador (nada é descarregado).
// Cada momento pode ter uma música (que se repete), a música da app, nenhuma, ou uma playlist: «as minhas músicas»
// (pela ordem da lista) ou uma das playlists prontas (musicas-prontas.js), que tocam uma a seguir à outra.
// Guarda a lista em data/musicas.json e os ficheiros em data/uploads/musica/.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const PRONTAS = require('./musicas-prontas');

const OPENVERSE = (process.env.OPENVERSE_API || 'https://api.openverse.org/v1').replace(/\/+$/, '');
const UA = 'QuizAoVivo/1.0';   // nome genérico: os pedidos para fora não levam nada do formador
const MAX_BYTES = 30 * 1024 * 1024;
const MOMENTS = ['lobby', 'think', 'party'];
// sítios de onde o servidor aceita descarregar (os das músicas do Openverse); qualquer outro endereço é recusado
const HOSTS = ['jamendo.com', 'freesound.org', 'wikimedia.org', 'ccmixter.org'];
const hostOk = h => HOSTS.some(d => h === d || h.endsWith('.' + d));
const LIC = { cc0: 'CC0 (livre)', pdm: 'Domínio público', by: 'CC BY', 'by-sa': 'CC BY-SA', 'by-nd': 'CC BY-ND', 'by-nc': 'CC BY-NC', 'by-nc-sa': 'CC BY-NC-SA', 'by-nc-nd': 'CC BY-NC-ND', 'sampling+': 'Sampling+', 'nc-sampling+': 'NC Sampling+' };
const COMMERCIAL = ['cc0', 'pdm', 'by', 'by-sa', 'by-nd'];   // as que o Openverse conta como «uso comercial»
const PROVIDER = { jamendo: 'Jamendo', freesound: 'Freesound', wikimedia_audio: 'Wikimedia', ccmixter: 'ccMixter' };

// que tipo de áudio é, pelos primeiros bytes (não se confia no nome nem no tipo que o browser diz)
function audioExt(b) {
  if (!Buffer.isBuffer(b) || b.length < 12) return null;
  const s = (i, n) => b.toString('latin1', i, i + n);
  if (s(0, 3) === 'ID3') return 'mp3';
  if (b[0] === 0xff && (b[1] & 0xe0) === 0xe0) return (b[1] & 0x06) === 0 ? 'aac' : 'mp3';   // MPEG áudio / AAC (ADTS)
  if (s(0, 4) === 'OggS') return 'ogg';
  if (s(0, 4) === 'RIFF' && s(8, 4) === 'WAVE') return 'wav';
  if (s(0, 4) === 'fLaC') return 'flac';
  if (s(4, 4) === 'ftyp') return 'm4a';
  if (b.readUInt32BE(0) === 0x1a45dfa3) return 'webm';
  return null;
}
// id de um vídeo a partir do link (watch?v=, youtu.be/, shorts/, embed/, music.youtube.com) ou do próprio id
function youtubeId(s) {
  s = String(s || '').trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : 'https://' + s), h = u.hostname.replace(/^(www|m|music)\./, '');
    const id = h === 'youtu.be' ? u.pathname.slice(1).split('/')[0]
      : h === 'youtube.com' || h === 'youtube-nocookie.com' ? u.searchParams.get('v') || (u.pathname.match(/^\/(?:embed|shorts|live|v)\/([^/?#]+)/) || [])[1] : '';
    return /^[\w-]{11}$/.test(id || '') ? id : null;
  } catch { return null; }
}
const errMsg = e => e.wait != null || e.message === 'busy'
  ? `O Openverse limita as pesquisas feitas sem conta, e o limite foi atingido${e.wait ? ` (volta a dar daqui a ${e.wait > 5400 ? '~' + Math.round(e.wait / 3600) + ' h' : Math.max(1, Math.ceil(e.wait / 60)) + ' min'})` : ''}. Entretanto podes carregar ficheiros teus ou usar links do YouTube.`
  : e.status ? `O Openverse respondeu com um erro (${e.status}). Tenta daqui a pouco.`
  : 'Não consegui ligar ao Openverse. Verifica a ligação à internet do computador onde corre o quiz.';

module.exports = function musicas(app, { auth, DATA_DIR, UPLOADS, notify }) {
  const FILE = path.join(DATA_DIR, 'musicas.json'), DIR = path.join(UPLOADS, 'musica');
  fs.mkdirSync(DIR, { recursive: true });
  let store = { tracks: [], sel: {}, vol: 1 };
  try { if (fs.existsSync(FILE)) store = JSON.parse(fs.readFileSync(FILE, 'utf8')); }
  catch (e) {   // a lista de músicas não é essencial: guarda o ficheiro estragado à parte e começa uma lista nova
    const bak = FILE + '.estragado-' + Date.now(); try { fs.renameSync(FILE, bak); } catch {}
    console.error(`\n✗ ${FILE} estava estragado (${e.message}): ficou guardado como ${path.basename(bak)} e comecei uma lista de músicas nova.\n`);
    store = { tracks: [], sel: {}, vol: 1 };
  }
  store.tracks ||= []; store.sel ||= {}; if (typeof store.vol !== 'number') store.vol = 1;
  // «ao acaso (os meus ficheiros)» passou a ser a playlist das minhas músicas, baralhada
  MOMENTS.forEach(m => { store.sel[m] ||= 'app'; if (store.sel[m] === 'mix') { store.sel[m] = 'pl:mine'; store.shuffle = true; } });
  store.shuffle = !!store.shuffle;
  const save = () => { fs.writeFileSync(FILE + '.tmp', JSON.stringify(store, null, 2)); fs.renameSync(FILE + '.tmp', FILE); };
  const uid = () => crypto.randomBytes(6).toString('hex');
  const str = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
  // playlists prontas: cada música fica no computador (pronta-<nome>.mp3) depois de tocar uma vez (ou de «Descarregar já»)
  const packFile = k => 'pronta-' + k + '.mp3', packAt = k => path.join(DIR, packFile(k));
  const packTrack = k => { for (const p of PRONTAS.PACKS) { const t = p.tracks.find(x => x.key === k); if (t) return t; } return null; };
  const packs = () => PRONTAS.PACKS.map(p => ({ id: p.id, emoji: p.emoji, name: p.name, desc: p.desc,
    tracks: p.tracks.map(t => ({ key: t.key, title: t.title, dur: t.dur, src: fs.existsSync(packAt(t.key)) ? '/uploads/musica/' + packFile(t.key) : undefined })) }));
  const selOk = v => ['app', 'none', 'pl:mine'].includes(v) || (v.startsWith('pl:') && PRONTAS.PACKS.some(p => 'pl:' + p.id === v)) || store.tracks.some(t => t.id === v);
  const view = () => ({ tracks: store.tracks.map(t => ({ ...t, src: t.file ? '/uploads/musica/' + t.file : undefined, file: undefined })), sel: store.sel, vol: store.vol,
    shuffle: store.shuffle, packs: packs(), credit: PRONTAS.CREDIT, creditUrl: PRONTAS.LICENSE_URL });
  const changed = () => { save(); notify(view()); };
  const addFile = (buf, ext, info) => {
    const id = uid(), file = id + '.' + ext;
    fs.writeFileSync(path.join(DIR, file), buf);
    const t = { id, kind: 'file', file, title: str(info.title, 120) || 'Música', artist: str(info.artist, 120), dur: Math.max(0, Math.min(36000, Math.round(+info.dur || 0))), source: info.source, added: Date.now() };
    ['ov', 'lic', 'license', 'nc', 'provider', 'landing', 'attribution'].forEach(k => { if (info[k] != null && info[k] !== '') t[k] = typeof info[k] === 'string' ? str(info[k], 600) : info[k]; });
    store.tracks.push(t); changed();
    return { ...t, src: '/uploads/musica/' + file, file: undefined };
  };

  async function getJson(url) {
    const ac = new AbortController(), timer = setTimeout(() => ac.abort(), 20000);
    try {
      const r = await fetch(url, { signal: ac.signal, headers: { 'User-Agent': UA, Accept: 'application/json' } });
      if (r.status === 429) throw Object.assign(new Error('busy'), { wait: +r.headers.get('retry-after') || 0 });
      if (!r.ok) throw Object.assign(new Error('status'), { status: r.status });
      return await r.json();
    } finally { clearTimeout(timer); }
  }
  // descarrega a música (só de sítios da lista, também depois de redireções), no máximo 30 MB
  async function download(url, ok = hostOk) {
    const ac = new AbortController(), timer = setTimeout(() => ac.abort(), 120000);
    try {
      for (let hop = 0; hop < 6; hop++) {
        const u = new URL(url);
        if (u.protocol !== 'https:' || !ok(u.hostname)) throw Object.assign(new Error('host'), { user: 'Esta música vem de um sítio de onde não descarrego. Escolhe outra.' });
        const r = await fetch(u, { redirect: 'manual', signal: ac.signal, headers: { 'User-Agent': UA } });
        if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { url = new URL(r.headers.get('location'), u).href; continue; }
        if (!r.ok) throw Object.assign(new Error('status'), { user: `O sítio da música respondeu com um erro (${r.status}). Escolhe outra.` });
        const big = Object.assign(new Error('big'), { user: 'Esta música tem mais de 30 MB. Escolhe outra.' });
        if (+r.headers.get('content-length') > MAX_BYTES) throw big;
        const chunks = []; let n = 0;
        for await (const c of r.body) { n += c.length; if (n > MAX_BYTES) { ac.abort(); throw big; } chunks.push(c); }
        return Buffer.concat(chunks);
      }
      throw Object.assign(new Error('redirects'), { user: 'Não consegui descarregar esta música. Escolhe outra.' });
    } finally { clearTimeout(timer); }
  }

  const found = new Map();   // resultados recentes da pesquisa (id → registo), para acrescentar sem voltar a perguntar
  const remember = r => { found.set(r.id, r); if (found.size > 1000) found.delete(found.keys().next().value); };
  const result = r => ({ id: r.id, title: str(r.title, 120) || 'Sem título', artist: str(r.creator, 120), dur: Math.round((r.duration || 0) / 1000),
    lic: r.license, license: (LIC[r.license] || String(r.license || '').toUpperCase()) + (r.license_version && !['cc0', 'pdm'].includes(r.license) ? ' ' + r.license_version : ''),
    nc: !COMMERCIAL.includes(r.license), provider: PROVIDER[r.source] || PROVIDER[r.provider] || str(r.source, 40), url: r.url, landing: r.foreign_landing_url,
    attribution: r.attribution, inLib: store.tracks.some(t => t.ov === r.id) });

  app.get('/api/music', auth, (req, res) => res.json(view()));

  app.get('/api/music/search', auth, async (req, res) => {
    const q = str(req.query.q, 200);
    if (!q) return res.status(400).json({ error: 'Escreve o que procuras (ex.: piano, jazz, happy, relaxing).' });
    const page = Math.max(1, Math.min(20, parseInt(req.query.page, 10) || 1));
    const p = new URLSearchParams({ q, page: String(page), page_size: '20', category: 'music' });
    if (req.query.free === '1') p.set('license_type', 'commercial');
    try {
      const j = await getJson(`${OPENVERSE}/audio/?${p}`);
      const list = (j.results || []).filter(r => r && /^[0-9a-f-]{36}$/i.test(r.id) && r.url);
      list.forEach(remember);
      res.json({ results: list.map(result), more: page < (j.page_count || 0), total: j.result_count || 0 });
    } catch (e) { res.status(502).json({ error: errMsg(e) }); }
  });

  const busy = new Set();
  app.post('/api/music/openverse', auth, async (req, res) => {
    const id = String((req.body || {}).id || '');
    if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ error: 'Música inválida.' });
    if (store.tracks.some(t => t.ov === id) || busy.has(id)) return res.status(409).json({ error: 'Essa música já está na tua lista.' });
    busy.add(id);
    try {
      let r = found.get(id);
      if (!r) { try { r = await getJson(`${OPENVERSE}/audio/${id}/`); } catch (e) { return res.status(502).json({ error: errMsg(e) }); } }
      const info = result(r);
      const buf = await download(r.url), ext = audioExt(buf);
      if (!ext) return res.status(415).json({ error: 'O ficheiro desta música não é um formato que dê para tocar. Escolhe outra.' });
      res.json(addFile(buf, ext, { ...info, ov: id, source: 'openverse' }));
    } catch (e) {
      res.status(502).json({ error: e.user || (e.name === 'AbortError' ? 'A música demorou demasiado a descarregar. Tenta outra vez.' : 'Não consegui descarregar esta música. Tenta outra vez.') });
    } finally { busy.delete(id); }
  });

  // ficheiro do próprio formador (o corpo do pedido é o ficheiro; o nome vem no cabeçalho)
  app.post('/api/music/upload', auth, express.raw({ type: () => true, limit: MAX_BYTES }), (req, res) => {
    const buf = req.body;
    if (!Buffer.isBuffer(buf) || !buf.length) return res.status(400).json({ error: 'O ficheiro chegou vazio.' });
    const ext = audioExt(buf);
    if (!ext) return res.status(415).json({ error: 'Esse ficheiro não parece ser música (dá MP3, M4A, OGG, WAV, FLAC ou WEBM).' });
    let name = ''; try { name = decodeURIComponent(req.get('x-file-name') || ''); } catch {}
    const title = path.basename(name).replace(/\.[a-z0-9]{2,5}$/i, '').replace(/_+/g, ' ');
    res.json(addFile(buf, ext, { title, dur: req.get('x-duration'), source: 'file' }));
  });
  app.use('/api/music/upload', (err, req, res, next) => err && err.type === 'entity.too.large'
    ? res.status(413).json({ error: 'Esse ficheiro tem mais de 30 MB. Usa um MP3 (ocupa muito menos).' }) : next(err));

  // vídeo do YouTube: confirma que existe e que o dono deixa tocá-lo fora do YouTube (nada é descarregado)
  app.post('/api/music/youtube', auth, async (req, res) => {
    const id = youtubeId((req.body || {}).url);
    if (!id) return res.status(400).json({ error: 'Não reconheço esse link. Copia o endereço do vídeo no YouTube (ex.: https://www.youtube.com/watch?v=…).' });
    if (store.tracks.some(t => t.yt === id)) return res.status(409).json({ error: 'Esse vídeo já está na tua lista.' });
    let j;
    const ac = new AbortController(), timer = setTimeout(() => ac.abort(), 15000);
    try {
      const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id), { signal: ac.signal, headers: { 'User-Agent': UA } });
      if (r.status === 401 || r.status === 403) return res.status(422).json({ error: 'O dono deste vídeo não deixa tocá-lo fora do YouTube. Procura outra versão (ex.: «lyrics» ou «audio»).' });
      if (!r.ok) return res.status(404).json({ error: 'Não encontrei esse vídeo (pode ser privado ou ter sido apagado).' });
      j = await r.json();
    } catch { return res.status(502).json({ error: 'Não consegui confirmar o vídeo no YouTube. Verifica a ligação à internet do computador onde corre o quiz.' }); }
    finally { clearTimeout(timer); }
    const t = { id: uid(), kind: 'yt', yt: id, title: str(j.title, 120) || 'Vídeo do YouTube', artist: str(j.author_name, 120), source: 'youtube', added: Date.now() };
    store.tracks.push(t); changed(); res.json(t);
  });

  // música de cada momento ('app' = a música da aplicação, 'none' = sem música, 'pl:mine' = as minhas músicas,
  // 'pl:<id>' = uma playlist pronta, ou o id de uma música), baralhar as playlists e volume
  app.put('/api/music/sel', auth, (req, res) => {
    const b = req.body || {};
    for (const m of MOMENTS) if (m in b) { let v = String(b[m]); if (v === 'mix') { v = 'pl:mine'; store.shuffle = true; } if (selOk(v)) store.sel[m] = v; }
    if ('shuffle' in b) store.shuffle = !!b.shuffle;
    if ('vol' in b && Number.isFinite(+b.vol)) store.vol = Math.round(Math.max(0, Math.min(1.5, +b.vol)) * 100) / 100;   // até 150%
    changed(); res.json(view());   // (o painel pede logo a 1.ª música de cada playlist pronta escolhida, já pela ordem em que vai tocar)
  });

  // música de uma playlist pronta: descarrega-a (só do sítio das playlists prontas) se ainda não estiver no computador
  const preparing = new Map(), PACK_MAX = 400 * 1024 * 1024;
  let packNotifyT = null;
  function preparePack(key) {
    const t = packTrack(key), file = packAt(key);
    if (!t) return Promise.reject(Object.assign(new Error('nf'), { user: 'Essa música não existe.' }));
    if (fs.existsSync(file)) { const now = new Date(); fs.utimes(file, now, now, () => {}); return Promise.resolve(file); }   // usada agora (para a limpeza)
    if (preparing.has(key)) return preparing.get(key);
    const job = (async () => {
      const buf = await download(t.url, h => h === PRONTAS.HOST);
      if (audioExt(buf) !== 'mp3') throw Object.assign(new Error('fmt'), { user: 'O que veio do sítio da música não é um MP3. Tenta mais tarde.' });
      fs.writeFileSync(file + '.tmp', buf); fs.renameSync(file + '.tmp', file);
      prunePacks(key);
      clearTimeout(packNotifyT); packNotifyT = setTimeout(() => notify(view()), 300);   // a janela 🎵 mostra quantas já estão no computador
      return file;
    })().finally(() => preparing.delete(key));
    preparing.set(key, job);
    return job;
  }
  // no máximo ~400 MB de playlists prontas: se passar, apaga as que tocaram há mais tempo (voltam a vir se forem precisas)
  function prunePacks(keep) {
    try {
      const list = fs.readdirSync(DIR).filter(n => /^pronta-[a-z0-9-]+\.mp3$/.test(n)).map(n => ({ n, st: fs.statSync(path.join(DIR, n)) }));
      let total = list.reduce((x, f) => x + f.st.size, 0);
      for (const f of list.sort((a, b) => a.st.mtimeMs - b.st.mtimeMs)) {
        if (total <= PACK_MAX) break;
        if (f.n === packFile(keep)) continue;
        fs.rmSync(path.join(DIR, f.n), { force: true }); total -= f.st.size;
      }
    } catch {}
  }
  app.post('/api/music/pack/:key', auth, async (req, res) => {
    const key = String(req.params.key || '');
    if (!packTrack(key)) return res.status(404).json({ error: 'Essa música não existe.' });
    try { await preparePack(key); res.json({ src: '/uploads/musica/' + packFile(key) }); }
    catch (e) { res.status(502).json({ error: e.user || (e.name === 'AbortError' ? 'A música demorou demasiado a descarregar. Tenta outra vez.' : 'Não consegui descarregar esta música. O computador onde corre o quiz tem internet?') }); }
  });

  // mudar a ordem das minhas músicas (é a ordem da playlist)
  app.post('/api/music/:id/move', auth, (req, res) => {
    const i = store.tracks.findIndex(x => x.id === req.params.id), dir = (req.body || {}).dir === -1 ? -1 : 1;
    if (i < 0) return res.status(404).json({ error: 'Essa música já não existe.' });
    const j = i + dir;
    if (j >= 0 && j < store.tracks.length) [store.tracks[i], store.tracks[j]] = [store.tracks[j], store.tracks[i]];
    changed(); res.json(view());
  });
  app.put('/api/music/:id', auth, (req, res) => {
    const t = store.tracks.find(x => x.id === req.params.id);
    if (!t) return res.status(404).json({ error: 'Essa música já não existe.' });
    const title = str((req.body || {}).title, 120);
    if (title) t.title = title;
    changed(); res.json(t);
  });
  app.delete('/api/music/:id', auth, (req, res) => {
    const t = store.tracks.find(x => x.id === req.params.id);
    if (!t) return res.status(404).json({ error: 'Essa música já não existe.' });
    store.tracks = store.tracks.filter(x => x !== t);
    MOMENTS.forEach(m => { if (store.sel[m] === t.id) store.sel[m] = 'app'; });
    if (t.file) fs.rm(path.join(DIR, path.basename(t.file)), { force: true }, () => {});
    changed(); res.json({ ok: true });
  });

  return { view };
};
module.exports.audioExt = audioExt;
module.exports.youtubeId = youtubeId;
