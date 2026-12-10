// 🎵 Músicas — a janela só abre no painel do formador (nunca no ecrã de projeção nem no PowerPoint).
// Escolhe a música de cada momento do quiz: a música da app, uma playlist (as minhas músicas ou uma playlist pronta:
// tocam uma a seguir à outra e continuam de momento para momento) ou uma só música, que se repete.
// Procura música livre (Openverse), carrega ficheiros e acrescenta vídeos do YouTube. Os ficheiros tocam onde sai
// o som do quiz (no 📺 ecrã de projeção, se estiver aberto); os vídeos do YouTube tocam no leitor oficial do
// YouTube, num canto deste painel.
let musicLib = { tracks: [], sel: { lobby: 'app', think: 'app', party: 'app' }, vol: 1, packs: [], shuffle: false };
let musicRefresh = null;   // com a janela 🎵 aberta, volta a desenhar a lista quando ela muda
const musicDl = {};        // playlists prontas a descarregar agora (📥): id → { done, total }
function musicUpdate(v) {
  if (!v || !Array.isArray(v.tracks)) return;
  musicLib = v; Sound.setLibrary(v);
  musicCreditUpdate();
  if (musicRefresh) musicRefresh();
}
// com uma playlist pronta em uso, a sala de espera mostra o nome do autor das músicas (a licença CC BY pede-o)
function musicCredit() {
  const used = Object.values(musicLib.sel || {}).some(s => (musicLib.packs || []).some(p => s === 'pl:' + p.id));
  return used && musicLib.credit ? '🎵 Música: ' + musicLib.credit : '';
}
function musicCreditUpdate() { const el = document.getElementById('lobbyCredit'); if (el) { const c = musicCredit(); el.textContent = c; el.hidden = !c; } }
// o que está a tocar agora: aqui, no 📺 ecrã de projeção ou no PowerPoint (os outros ecrãs avisam pelo servidor)
let musicNow = null, musicNowFrom = null, musicNowCb = null;
function musicNowSet(n, from) {
  if (n) { musicNow = n; musicNowFrom = from; } else if (from === musicNowFrom) { musicNow = null; musicNowFrom = null; }
  if (musicNowCb) musicNowCb();
}

// Leitor do YouTube (o oficial, embutido), comandado por mensagens; aparece num canto do painel enquanto toca
const YTPlayer = (() => {
  const ORIGIN = 'https://www.youtube-nocookie.com';
  let dock = null, ifr = null, ready = false, queue = [], vid = null, vidLoop = true, track = null, onEnd = null, endSent = false;
  let want = false, played = false, ytMuted = true, vol = 0, fadeT = null, hs = null;
  const post = m => { try { if (ifr) ifr.contentWindow.postMessage(JSON.stringify(m), ORIGIN); } catch {} };
  const cmd = (func, args = []) => { if (ready) post({ event: 'command', func, args, id: 1, channel: 'widget' }); else queue.push([func, args]); };
  function build(id, loop) {
    if (!dock) {
      dock = document.createElement('div'); dock.id = 'ytDock'; dock.className = 'yt-dock noprint'; dock.hidden = true;
      dock.innerHTML = '<div class="yt-bar"><span class="yt-t"></span><button class="yt-x yt-n" title="Música seguinte da playlist">⏭</button><button class="yt-x yt-s" title="Parar esta música (volta a tocar no momento seguinte)">⏹ Parar</button></div>';
      document.body.appendChild(dock);
      dock.querySelector('.yt-s').onclick = () => stop(0.4);
      dock.querySelector('.yt-n').onclick = () => Sound.skip();
    }
    if (ifr) ifr.remove();
    clearInterval(hs); ready = false; queue = []; played = false; ytMuted = true; vol = 0; vid = id; vidLoop = loop;
    ifr = document.createElement('iframe');
    ifr.title = 'Leitor do YouTube'; ifr.allow = 'autoplay; encrypted-media'; ifr.referrerPolicy = 'strict-origin-when-cross-origin';
    // sozinho repete-se; numa playlist toca uma vez e entra a música seguinte
    const q = { enablejsapi: '1', autoplay: '1', mute: '1', rel: '0', playsinline: '1', origin: location.origin };
    if (loop) Object.assign(q, { loop: '1', playlist: id });
    ifr.src = `${ORIGIN}/embed/${encodeURIComponent(id)}?` + new URLSearchParams(q);
    ifr.addEventListener('load', () => { let n = 0; clearInterval(hs); hs = setInterval(() => { if (ready || ++n > 40) return clearInterval(hs); post({ event: 'listening', id: 1, channel: 'widget' }); }, 250); });
    dock.appendChild(ifr);
  }
  // o volume muda aos poucos (entra e sai suave, como a música da app)
  function fadeTo(to, sec, done) {
    clearInterval(fadeT);
    if (!ready) { vol = to; queue = queue.filter(([f]) => f !== 'setVolume'); queue.push(['setVolume', [Math.round(to)]]); if (done) done(); return; }
    const from = vol, steps = Math.max(1, Math.round(sec / 0.08)); let k = 0;
    fadeT = setInterval(() => { k++; vol = from + (to - from) * k / steps; cmd('setVolume', [Math.round(vol)]); if (k >= steps) { clearInterval(fadeT); if (done) done(); } }, 80);
  }
  // fica por cima da barra de botões de baixo (que muda de altura conforme o momento)
  let placeT = null;
  function place() {
    if (!dock || dock.hidden) return clearInterval(placeT);
    const c = document.querySelector('.controls'), top = c && c.getClientRects().length ? c.getBoundingClientRect().top : innerHeight;
    dock.style.bottom = Math.max(14, Math.round(innerHeight - top) + 10) + 'px';
  }
  function play(t, level, end) {
    want = true; track = t; onEnd = end || null; endSent = false;
    if (!ifr || vid !== t.yt || vidLoop !== !end) build(t.yt, !end);
    dock.querySelector('.yt-t').textContent = '🎵 ' + t.title;
    dock.querySelector('.yt-n').hidden = !end;
    dock.hidden = false; place(); clearInterval(placeT); placeT = setInterval(place, 700);
    cmd('unMute'); cmd('playVideo');
    fadeTo(level, 0.6);
  }
  function stop(fade = 0.5) {
    if (!want) return; want = false;
    fadeTo(0, fade || 0.05, () => { if (!want) { cmd('pauseVideo'); if (dock) dock.hidden = true; } });
  }
  function level(l) { if (want) fadeTo(l, 0.25); }
  addEventListener('message', e => {
    if (e.origin !== ORIGIN || !ifr || e.source !== ifr.contentWindow) return;
    let d; try { d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch { return; }
    if (!d || typeof d !== 'object') return;
    if (!ready && (d.event === 'onReady' || d.event === 'initialDelivery')) { ready = true; clearInterval(hs); queue.splice(0).forEach(([f, a]) => cmd(f, a)); }
    const info = d.info && typeof d.info === 'object' ? d.info : {};
    const ps = d.event === 'onStateChange' ? d.info : info.playerState;
    if (ps === 1) { played = true; endSent = false; }
    if (ps === 0 && want && onEnd && !endSent) { endSent = true; setTimeout(onEnd, 0); }   // acabou: a playlist passa à seguinte
    if (typeof info.muted === 'boolean') ytMuted = info.muted;
    if (d.event === 'onError') {
      const c = +d.info; want = false; clearInterval(fadeT); if (dock) dock.hidden = true;
      Sound.musicFailed(track && track.id, c === 101 || c === 150 || c === 153 ? 'o dono do vídeo não deixa tocá-lo fora do YouTube' : c === 100 ? 'o vídeo já não existe ou é privado' : 'o leitor do YouTube deu um erro');
    }
  });
  // o browser só deixa tocar com som depois de um clique nesta página: se ainda não deu, tenta outra vez no clique seguinte
  addEventListener('pointerdown', () => { if (want && ready && (!played || ytMuted)) { cmd('unMute'); cmd('playVideo'); } }, true);
  return { play, stop, level, get state() { return { want, ready, played, muted: ytMuted, vid, vol: Math.round(vol), shown: !!dock && !dock.hidden }; } };
})();

function musicDialog() {
  if (document.getElementById('mzDlg')) return;
  const d = document.createElement('div'); d.id = 'mzDlg';
  d.className = 'dlg'; d.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:100;display:grid;place-items:center;padding:16px';
  const MOM = [['lobby', '🚪 Sala de espera'], ['think', '🤔 Durante as perguntas'], ['party', '🏆 Classificação e fim']];
  const MAX = 30 * 1024 * 1024, prev = new Audio();
  let tabNow = 'free', results = [], page = 1, more = false, searching = false, searched = false, free = false, err = '', delArmed = null;
  try { free = localStorage.getItem('aq_mz_free') === '1'; tabNow = localStorage.getItem('aq_mz_tab') || 'free'; } catch {}
  const fmt = s => s > 0 ? `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}` : '';
  const inLib = id => musicLib.tracks.some(t => t.ov === id);
  const lic = x => x.license ? `<span class="mz-lic ${x.nc ? 'nc' : ''}" title="${esc(x.nc ? 'Só para uso não comercial' : 'Pode usar-se em formações pagas')}${x.attribution ? '\n' + esc(x.attribution) : ''}">${esc(x.license)}</span>` : '';
  const SRC = { openverse: '🌐 Música livre', file: '📁 Ficheiro teu', youtube: '▶️ YouTube' };
  d.innerHTML = `<div class="card mz" style="width:min(760px,100%);max-height:90vh;overflow:auto"><h2 style="margin-top:0">🎵 Músicas</h2>
    <p class="muted" style="margin-top:-6px">Escolhe a música de cada momento do quiz. Só tu vês esta janela. A música sai onde sai o som do quiz
      (no 📺 ecrã de projeção, se estiver aberto); os vídeos do YouTube tocam num canto deste painel.
      Numa <b>playlist</b> as músicas tocam uma a seguir à outra e continuam de um momento para o outro.</p>
    <h3>Quando toca o quê</h3><div id="mzMoments"></div><div id="mzNow"></div>
    <h3>🎶 Playlists prontas</h3><div id="mzPacks"></div>
    <h3>📃 As minhas músicas <small class="muted" style="font-weight:400">— a tua playlist</small></h3><div id="mzLib"></div>
    <h3>Acrescentar músicas</h3>
    <div class="mz-tabs"><button class="btn small" data-tab="free">🌐 Música livre</button><button class="btn small" data-tab="file">📁 Ficheiros teus</button><button class="btn small" data-tab="yt">▶️ YouTube</button></div>
    <div data-pane="free">
      <form id="mzSearch" class="row"><input type="text" id="mzQ" class="grow" maxlength="200" placeholder="Ex.: piano, jazz, happy, relaxing, upbeat (em inglês há mais)">
        <button class="btn small primary" id="mzGo">🔎 Procurar</button></form>
      <label class="mz-chk"><input type="checkbox" id="mzFree" ${free ? 'checked' : ''}> Só as que posso usar em formações pagas (sem «NC»)</label>
      <div id="mzRes"></div>
      <p class="mz-note">Músicas com licença Creative Commons ou de domínio público, do <b>Openverse</b> (Jamendo, Wikimedia, ccMixter, Freesound): gratuitas e legais.
        <b>CC BY</b> pede que digas o nome do autor (passa o rato pela licença para ver os créditos). <b>NC</b> = só para uso não comercial.</p>
    </div>
    <div data-pane="file">
      <p style="margin-top:0"><button class="btn small primary" id="mzPick">📁 Escolher ficheiros…</button> <span class="muted">MP3, M4A, OGG, WAV ou FLAC, até 30 MB cada.</span></p>
      <input type="file" id="mzFile" accept="audio/*,.mp3,.m4a,.aac,.ogg,.oga,.opus,.wav,.flac,.webm" multiple hidden>
      <p id="mzUpSt" class="mz-note"></p>
    </div>
    <div data-pane="yt">
      <form id="mzYtFind" class="row"><input type="text" id="mzYtQ" class="grow" maxlength="150" placeholder="1. Procura no YouTube (ex.: música para concentração)">
        <button class="btn small">Procurar no YouTube ↗</button></form>
      <form id="mzYtAddF" class="row" style="margin-top:8px"><input type="text" id="mzYt" class="grow" maxlength="300" placeholder="2. Cola aqui o link do vídeo (https://www.youtube.com/watch?v=…)">
        <button class="btn small primary" id="mzYtAdd">+ Acrescentar</button></form>
      <p class="mz-note">O vídeo toca no leitor do YouTube, num canto deste painel (nunca no ecrã de projeção), e pode ter anúncios.
        Alguns vídeos de música não deixam tocar fora do YouTube: o quiz avisa e podes procurar outra versão.</p>
    </div>
    <p style="text-align:right;margin-bottom:0"><button class="btn primary" id="closeDlg">Fechar</button></p></div>`;
  document.body.appendChild(d);

  // ---- ouvir antes (uma música de cada vez) ----
  const playIcons = () => $$('[data-prev]', d).forEach(b => { const on = !prev.paused && prev.dataset.u === b.dataset.prev; b.textContent = on ? '⏸' : '▶'; b.classList.toggle('on', on); });
  prev.onplay = prev.onpause = prev.onended = playIcons;
  prev.onerror = () => { if (prev.dataset.u) toast('Não deu para ouvir esta música aqui. Acrescenta-a e experimenta na tua lista.', 4500); prev.dataset.u = ''; playIcons(); };
  const bindPlay = el => $$('[data-prev]', el).forEach(b => b.onclick = () => {
    if (prev.dataset.u === b.dataset.prev && !prev.paused) return prev.pause();
    if (prev.dataset.u !== b.dataset.prev) { prev.dataset.u = b.dataset.prev; prev.src = b.dataset.prev; }
    prev.volume = 0.35; prev.play().catch(() => {});   // mais ou menos ao nível da música do quiz
  });

  // ---- momentos e volume (a estrutura faz-se uma vez; depois só se atualizam as opções e os valores,
  // para não estragar o deslizador enquanto o formador o arrasta) ----
  let vt = null;
  function renderMoments() {
    const el = $('#mzMoments', d);
    if (!el.firstChild) {
      el.innerHTML = `<div class="mz-moments"><label for="mzSel-all">✨ Em todos os momentos</label><select id="mzSel-all"></select>
        ${MOM.map(([m, label]) => `<label for="mzSel-${m}">${label}</label><select id="mzSel-${m}" data-mom="${m}"></select>`).join('')}
        <label for="mzVol">🔊 Volume da música</label><div class="mz-vol"><input type="range" id="mzVol" min="0" max="150" step="5"><b id="mzVolV"></b></div></div>
        <label class="mz-chk"><input type="checkbox" id="mzShuf"> 🔀 Baralhar as playlists (sem isto tocam pela ordem da lista)</label>
        <p class="mz-note" id="mzYtNote" hidden></p>`;
      $$('[data-mom]', el).forEach(s => s.onchange = () => setSel({ [s.dataset.mom]: s.value }));
      $('#mzSel-all', el).onchange = e => { const v = e.target.value; if (v) setSel({ lobby: v, think: v, party: v }); };
      $('#mzShuf', el).onchange = e => setSel({ shuffle: e.target.checked });
      $('#mzVol', el).oninput = e => { const v = +e.target.value / 100; $('#mzVolV', d).textContent = Math.round(v * 100) + '%'; Sound.setLibrary({ ...musicLib, vol: v });
        clearTimeout(vt); vt = setTimeout(() => setSel({ vol: v }), 350); };
    }
    const mine = musicLib.tracks, packs = musicLib.packs || [];
    const opts = `<option value="app">🎹 Música da app</option><option value="none">🔇 Sem música</option>
      <optgroup label="Playlists (uma música a seguir à outra)"><option value="pl:mine">📃 As minhas músicas (${mine.length})</option>
        ${packs.map(p => `<option value="pl:${esc(p.id)}">${p.emoji} ${esc(p.name)} (${p.tracks.length})</option>`).join('')}</optgroup>
      ${mine.length ? `<optgroup label="Uma só música (repete-se)">${mine.map(t => `<option value="${esc(t.id)}">${t.kind === 'yt' ? '▶️' : '🎵'} ${esc(t.title)}</option>`).join('')}</optgroup>` : ''}`;
    const vals = MOM.map(([m]) => musicLib.sel[m] || 'app'), same = vals.every(v => v === vals[0]);
    $$('[data-mom]', el).forEach((s, i) => { s.innerHTML = opts; s.value = vals[i]; if (s.selectedIndex < 0) s.value = 'app'; });
    const all = $('#mzSel-all', el);
    all.innerHTML = (same ? '' : '<option value="">— diferente em cada momento —</option>') + opts; all.value = same ? vals[0] : '';
    $('#mzShuf', el).checked = !!musicLib.shuffle;
    const vol = $('#mzVol', el);
    if (document.activeElement !== vol || !vt) { vol.value = Math.round(musicLib.vol * 100); $('#mzVolV', el).textContent = Math.round(musicLib.vol * 100) + '%'; }
    const ytInPl = vals.includes('pl:mine') && mine.some(t => t.kind === 'yt'), ytOne = vals.some(v => (mine.find(t => t.id === v) || {}).kind === 'yt');
    const note = $('#mzYtNote', el); note.hidden = !ytInPl && !ytOne;
    note.textContent = ytInPl ? '▶️ Os vídeos do YouTube da tua playlist tocam neste painel (num canto). Com o 📺 ecrã de projeção ou o PowerPoint abertos o som sai lá, e aí os vídeos são saltados.'
      : '▶️ Os vídeos do YouTube tocam neste painel (num canto), nunca no ecrã de projeção.';
  }
  const setSel = async b => { Sound.init(); try { musicUpdate(await api('PUT', '/api/music/sel', b)); Sound.warm(); } catch (e) { toast(e.message, 4500); } };

  // ---- o que está a tocar (aqui ou no 📺 / PowerPoint) e ⏭ ----
  function renderNow() {
    const el = $('#mzNow', d), n = musicNow;
    const from = n && (n.pack || (n.pl === 'pl:mine' ? '📃 As minhas músicas' : ''));
    el.innerHTML = n ? `<div class="mz-now"><span>${n.wait ? '⏳ A descarregar' : '▶ A tocar'}: <b>${esc(n.title)}</b>${from ? ` <small>· ${esc(from)}</small>` : ''}</span>
      ${n.pl ? '<button class="btn small" id="mzSkip" title="Passa à música seguinte da playlist">⏭ Seguinte</button>' : ''}</div>` : '';
    const b = $('#mzSkip', el); if (b) b.onclick = () => { Sound.init(); Sound.skip(); };
  }

  // ---- playlists prontas ----
  const mb = sec => Math.max(1, Math.round(sec * 40 / 1024));   // MP3 a 320 kbps: ~40 KB por segundo
  function renderPacks() {
    const el = $('#mzPacks', d), packs = musicLib.packs || [];
    if (!packs.length) { el.innerHTML = '<p class="muted" style="margin:0">Atualiza a aplicação para teres as playlists prontas.</p>'; return; }
    const open = new Set($$('details[data-pk]', el).filter(x => x.open).map(x => x.dataset.pk));
    el.innerHTML = `<div class="mz-packs">${packs.map(p => {
      const n = p.tracks.length, have = p.tracks.filter(t => t.src).length, job = musicDl[p.id];
      const min = Math.round(p.tracks.reduce((a, t) => a + (t.dur || 0), 0) / 60), miss = p.tracks.reduce((a, t) => a + (t.src ? 0 : t.dur || 0), 0);
      const used = MOM.filter(([m]) => musicLib.sel[m] === 'pl:' + p.id).map(([, l]) => l.split(' ')[0]).join('');
      return `<div class="mz-pack ${used ? 'on' : ''}">
        <div class="mz-pack-h"><span class="mz-pack-e">${p.emoji}</span><div class="mz-info"><b>${esc(p.name)}</b><small>${n} músicas · ${min} min${used ? ' · a usar em ' + used : ''}</small></div></div>
        <p class="mz-pack-d">${esc(p.desc)}</p>
        <div class="mz-pack-a">${have === n ? '<span class="mz-in">✓ Já está no computador</span>'
          : job ? `<span class="mz-note">📥 A descarregar ${Math.min(job.done + 1, job.total)} de ${job.total}…</span>`
          : `<button class="btn small" data-dl="${esc(p.id)}" title="Descarrega já as músicas que faltam: assim tocam logo, mesmo sem internet">📥 Descarregar já</button><small class="muted">≈ ${mb(miss)} MB${have ? ` · ${have} de ${n} já cá estão` : ''}</small>`}</div>
        <details data-pk="${esc(p.id)}" ${open.has(p.id) ? 'open' : ''}><summary>Ver as músicas</summary><div class="mz-list">${p.tracks.map(t => `<div class="mz-row">
          ${t.src ? `<button class="mz-play" data-prev="${esc(t.src)}" title="Ouvir">▶</button>` : `<button class="mz-play" data-prevk="${esc(t.key)}" title="Ouvir (primeiro descarrega-a)">▶</button>`}
          <div class="mz-info"><b title="${esc(t.title)}">${esc(t.title)}</b><small>${fmt(t.dur)}${t.src ? '' : ' · ainda não está no computador'}</small></div></div>`).join('')}</div></details>
      </div>`; }).join('')}</div>
      <p class="mz-note">Músicas de <b>Kevin MacLeod</b> (incompetech.com), com licença <a href="${esc(musicLib.creditUrl || 'https://creativecommons.org/licenses/by/4.0/deed.pt')}" target="_blank" rel="noopener">Creative Commons BY 4.0</a>:
        podem usar-se em formações, também pagas, desde que se diga o nome do autor — com uma destas playlists escolhida, o quiz mostra o crédito na sala de espera.
        Cada música vem da internet na primeira vez que toca (ou com 📥) e fica guardada no computador onde corre o quiz.</p>`;
    bindPlay(el); playIcons();
    $$('[data-prevk]', el).forEach(b => b.onclick = async () => {
      if (b.disabled) return; b.disabled = true; b.textContent = '⏳';
      try { const r = await api('POST', '/api/music/pack/' + encodeURIComponent(b.dataset.prevk)); prev.dataset.u = r.src; prev.src = r.src; prev.volume = 0.35; prev.play().catch(() => {}); }
      catch (e) { toast(e.message, 5000); b.disabled = false; b.textContent = '▶'; }
    });
    $$('[data-dl]', el).forEach(b => b.onclick = () => downloadPack(b.dataset.dl));
  }
  // 📥 descarrega já as músicas que faltam de uma playlist (uma de cada vez)
  async function downloadPack(id) {
    const p = (musicLib.packs || []).find(x => x.id === id); if (!p || musicDl[id]) return;
    const todo = p.tracks.filter(t => !t.src); if (!todo.length) return;
    musicDl[id] = { done: 0, total: todo.length }; renderPacks();
    let failed = 0;
    for (const t of todo) {
      try { t.src = (await api('POST', '/api/music/pack/' + encodeURIComponent(t.key))).src; }
      catch (e) { if (++failed === 1) toast(e.message, 6000); }
      musicDl[id].done++; if (musicRefresh) renderPacks();
    }
    delete musicDl[id]; if (musicRefresh) renderPacks();
    toast(failed ? `📥 ${p.name}: ${todo.length - failed} de ${todo.length} músicas descarregadas.` : `✅ ${p.name}: já está toda no computador.`, 5000);
  }

  // ---- a minha lista ----
  function renderLib() {
    const el = $('#mzLib', d);
    if (el.contains(document.activeElement) && document.activeElement.matches('.mz-title')) return;   // não estraga o nome que está a ser escrito
    const list = musicLib.tracks, n = list.length;   // a ordem da lista é a ordem da playlist
    el.innerHTML = !n ? '<p class="muted" style="margin:0">Ainda não tens músicas tuas: procura música livre, carrega ficheiros teus ou cola um link do YouTube (em baixo). Entretanto podes usar uma playlist pronta.</p>'
      : `<p class="mz-note" style="margin-top:0">Escolhe «📃 As minhas músicas» em cima e tocam ${musicLib.shuffle ? 'baralhadas (🔀 está ligado)' : 'por esta ordem'}. Muda a ordem com ↑ ↓.</p>
      <div class="mz-list">${list.map((t, i) => `<div class="mz-row">
        <span class="mz-n">${i + 1}</span>
        ${t.kind === 'yt' ? `<a class="mz-play" href="https://www.youtube.com/watch?v=${encodeURIComponent(t.yt)}" target="_blank" rel="noopener" title="Abrir no YouTube">↗</a>` : `<button class="mz-play" data-prev="${esc(t.src)}" title="Ouvir">▶</button>`}
        <div class="mz-info"><input type="text" class="mz-title" data-ren="${esc(t.id)}" value="${esc(t.title)}" maxlength="120" title="Muda o nome aqui">
          <small>${SRC[t.source] || ''}${t.artist ? ' · ' + esc(t.artist) : ''}${t.dur ? ' · ' + fmt(t.dur) : ''}${t.provider ? ` · ${t.landing ? `<a href="${esc(t.landing)}" target="_blank" rel="noopener">${esc(t.provider)}</a>` : esc(t.provider)}` : ''}</small></div>
        ${lic(t)}
        <span class="mz-mv"><button class="btn small" data-mv="${esc(t.id)}" data-dir="-1" ${i ? '' : 'disabled'} title="Tocar mais cedo">↑</button><button class="btn small" data-mv="${esc(t.id)}" data-dir="1" ${i < n - 1 ? '' : 'disabled'} title="Tocar mais tarde">↓</button></span>
        <button class="btn small ${delArmed === t.id ? 'danger' : ''}" data-del="${esc(t.id)}" title="Apagar">${delArmed === t.id ? 'Apagar?' : '🗑'}</button></div>`).join('')}</div>`;
    bindPlay(el); playIcons();
    $$('[data-mv]', el).forEach(b => b.onclick = async () => { b.disabled = true;
      try { musicUpdate(await api('POST', '/api/music/' + encodeURIComponent(b.dataset.mv) + '/move', { dir: +b.dataset.dir })); } catch (e) { toast(e.message, 4000); b.disabled = false; } });
    $$('[data-ren]', el).forEach(i => i.onchange = async () => { const title = i.value.trim(); if (!title) return renderLib();
      try { await api('PUT', '/api/music/' + encodeURIComponent(i.dataset.ren), { title }); } catch (e) { toast(e.message, 4000); } });
    $$('[data-ren]', el).forEach(i => i.onkeydown = e => { if (e.key === 'Enter') i.blur(); });
    $$('[data-del]', el).forEach(b => b.onclick = async () => {
      if (delArmed !== b.dataset.del) { delArmed = b.dataset.del; return renderLib(); }
      delArmed = null; const t = musicLib.tracks.find(x => x.id === b.dataset.del);
      if (t && prev.dataset.u === t.src) prev.pause();
      try { await api('DELETE', '/api/music/' + encodeURIComponent(b.dataset.del)); toast('🗑 Música apagada'); } catch (e) { toast(e.message, 4000); }
    });
  }

  // ---- procurar música livre (Openverse) ----
  function renderRes() {
    const el = $('#mzRes', d);
    if (err) { el.innerHTML = `<p class="mz-err">${esc(err)}</p>`; return; }
    if (!results.length) { el.innerHTML = searched ? '<p class="muted">Não encontrei nada. Experimenta outras palavras (em inglês há mais músicas).</p>' : ''; return; }
    el.innerHTML = `<div class="mz-list mz-res">${results.map(r => `<div class="mz-row">
      <button class="mz-play" data-prev="${esc(r.url)}" title="Ouvir">▶</button>
      <div class="mz-info"><b title="${esc(r.title)}">${esc(r.title)}</b><small>${esc(r.artist || 'autor desconhecido')}${r.dur ? ' · ' + fmt(r.dur) : ''} · ${r.landing ? `<a href="${esc(r.landing)}" target="_blank" rel="noopener">${esc(r.provider)}</a>` : esc(r.provider)}</small></div>
      ${lic(r)}
      ${inLib(r.id) ? '<span class="mz-in">✓ Na lista</span>' : `<button class="btn small primary" data-addov="${esc(r.id)}">+ Acrescentar</button>`}</div>`).join('')}</div>
      ${more ? '<p class="center"><button class="btn small" id="mzMore">Mais resultados</button></p>' : ''}`;
    bindPlay(el); playIcons();
    $$('[data-addov]', el).forEach(b => b.onclick = async () => {
      b.disabled = true; b.textContent = 'A descarregar…';
      try { const t = await api('POST', '/api/music/openverse', { id: b.dataset.addov }); toast(`✅ «${t.title}» está na tua lista`); renderRes(); }
      catch (e) { toast(e.message, 6000); b.disabled = false; b.textContent = '+ Acrescentar'; }
    });
    const m = $('#mzMore', el); if (m) m.onclick = () => search(page + 1);
  }
  async function search(p) {
    const q = $('#mzQ', d).value.trim();
    if (!q) return toast('Escreve o que procuras (ex.: piano, jazz, happy).');
    if (searching) return;
    searching = true; const go = $('#mzGo', d); go.disabled = true; go.textContent = 'A procurar…';
    try {
      const r = await api('GET', `/api/music/search?q=${encodeURIComponent(q)}&page=${p}${free ? '&free=1' : ''}`);
      results = p === 1 ? r.results : results.concat(r.results); more = r.more; page = p; err = '';
    } catch (e) { err = e.message; results = []; }
    searching = false; searched = true; go.disabled = false; go.textContent = '🔎 Procurar'; renderRes();
  }
  $('#mzSearch', d).onsubmit = e => { e.preventDefault(); search(1); };
  $('#mzFree', d).onchange = e => { free = e.target.checked; try { localStorage.setItem('aq_mz_free', free ? '1' : '0'); } catch {} if ($('#mzQ', d).value.trim()) search(1); };

  // ---- ficheiros meus ----
  $('#mzPick', d).onclick = () => $('#mzFile', d).click();
  $('#mzFile', d).onchange = async e => {
    const files = [...e.target.files]; e.target.value = '';
    const st = $('#mzUpSt', d);
    for (const f of files) {
      if (f.size > MAX) { toast(`«${f.name}» tem mais de 30 MB: usa um MP3 (ocupa muito menos).`, 5000); continue; }
      st.textContent = `A preparar «${f.name}»…`;
      const dur = await new Promise(res => { const a = new Audio(), u = URL.createObjectURL(f); let done = false;
        const end = v => { if (done) return; done = true; URL.revokeObjectURL(u); res(v); };
        a.preload = 'metadata'; a.onloadedmetadata = () => end(isFinite(a.duration) ? Math.round(a.duration) : 0); a.onerror = () => end(0); setTimeout(() => end(0), 5000); a.src = u; });
      await new Promise(res => {
        const x = new XMLHttpRequest(); x.open('POST', '/api/music/upload');
        x.setRequestHeader('x-host-token', PW); x.setRequestHeader('x-file-name', encodeURIComponent(f.name)); x.setRequestHeader('x-duration', String(dur));
        x.setRequestHeader('Content-Type', f.type || 'application/octet-stream');
        x.upload.onprogress = ev => { if (ev.lengthComputable) st.textContent = `A carregar «${f.name}»… ${Math.round(ev.loaded / ev.total * 100)}%`; };
        x.onload = () => { let j = {}; try { j = JSON.parse(x.responseText); } catch {}
          if (x.status === 200) toast(`✅ «${j.title}» está na tua lista`); else toast(j.error || 'Não consegui carregar o ficheiro.', 5000); res(); };
        x.onerror = () => { toast('A ligação falhou a meio do carregamento. Tenta outra vez.', 5000); res(); };
        x.send(f);
      });
    }
    st.textContent = '';
  };

  // ---- YouTube ----
  $('#mzYtFind', d).onsubmit = e => { e.preventDefault(); const q = $('#mzYtQ', d).value.trim();
    window.open('https://www.youtube.com/results?search_query=' + encodeURIComponent(q || 'música para quiz'), '_blank', 'noopener'); };
  $('#mzYtAddF', d).onsubmit = async e => {
    e.preventDefault(); const i = $('#mzYt', d), b = $('#mzYtAdd', d), url = i.value.trim();
    if (!url) return toast('Cola primeiro o link do vídeo.');
    b.disabled = true;
    try { const t = await api('POST', '/api/music/youtube', { url }); i.value = ''; toast(`✅ «${t.title}» está na tua lista`); }
    catch (er) { toast(er.message, 6500); }
    b.disabled = false;
  };

  const showTab = t => { tabNow = t; try { localStorage.setItem('aq_mz_tab', t); } catch {}
    $$('[data-tab]', d).forEach(b => b.classList.toggle('on', b.dataset.tab === t)); $$('[data-pane]', d).forEach(p => p.hidden = p.dataset.pane !== t); };
  $$('[data-tab]', d).forEach(b => b.onclick = () => showTab(b.dataset.tab));
  showTab(['free', 'file', 'yt'].includes(tabNow) ? tabNow : 'free');

  const close = () => { prev.pause(); prev.removeAttribute('src'); musicRefresh = null; musicNowCb = null; d.remove(); };
  d.onclick = e => { if (e.target === d || e.target.id === 'closeDlg') close(); };
  musicRefresh = () => { renderMoments(); renderNow(); renderPacks(); renderLib(); if (results.length) renderRes(); };
  musicNowCb = renderNow;
  musicRefresh();
  Sound.ask();   // pergunta ao 📺 / PowerPoint o que está a tocar
  api('GET', '/api/music').then(musicUpdate).catch(() => {});
}
