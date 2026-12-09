// 🎵 Músicas — só no painel do formador (nunca no ecrã de projeção nem no PowerPoint).
// Escolhe a música de cada momento do quiz, procura música livre (Openverse), carrega ficheiros e acrescenta
// vídeos do YouTube. Os ficheiros tocam onde sai o som do quiz (no 📺 ecrã de projeção, se estiver aberto);
// os vídeos do YouTube tocam no leitor oficial do YouTube, num canto deste painel.
let musicLib = { tracks: [], sel: { lobby: 'app', think: 'app', party: 'app' }, vol: 1 };
let musicRefresh = null;   // com a janela 🎵 aberta, volta a desenhar a lista quando ela muda
function musicUpdate(v) {
  if (!v || !Array.isArray(v.tracks)) return;
  musicLib = v; Sound.setLibrary(v);
  if (musicRefresh) musicRefresh();
}

// Leitor do YouTube (o oficial, embutido), comandado por mensagens; aparece num canto do painel enquanto toca
const YTPlayer = (() => {
  const ORIGIN = 'https://www.youtube-nocookie.com';
  let dock = null, ifr = null, ready = false, queue = [], vid = null, track = null;
  let want = false, played = false, ytMuted = true, vol = 0, fadeT = null, hs = null;
  const post = m => { try { if (ifr) ifr.contentWindow.postMessage(JSON.stringify(m), ORIGIN); } catch {} };
  const cmd = (func, args = []) => { if (ready) post({ event: 'command', func, args, id: 1, channel: 'widget' }); else queue.push([func, args]); };
  function build(id) {
    if (!dock) {
      dock = document.createElement('div'); dock.id = 'ytDock'; dock.className = 'yt-dock noprint'; dock.hidden = true;
      dock.innerHTML = '<div class="yt-bar"><span class="yt-t"></span><button class="yt-x" title="Parar esta música (volta a tocar no momento seguinte)">⏹ Parar</button></div>';
      document.body.appendChild(dock);
      dock.querySelector('.yt-x').onclick = () => stop(0.4);
    }
    if (ifr) ifr.remove();
    clearInterval(hs); ready = false; queue = []; played = false; ytMuted = true; vol = 0; vid = id;
    ifr = document.createElement('iframe');
    ifr.title = 'Leitor do YouTube'; ifr.allow = 'autoplay; encrypted-media'; ifr.referrerPolicy = 'strict-origin-when-cross-origin';
    ifr.src = `${ORIGIN}/embed/${encodeURIComponent(id)}?` + new URLSearchParams({ enablejsapi: '1', autoplay: '1', mute: '1', loop: '1', playlist: id, rel: '0', playsinline: '1', origin: location.origin });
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
  function play(t, level) {
    want = true; track = t;
    if (!ifr || vid !== t.yt) build(t.yt);
    dock.querySelector('.yt-t').textContent = '🎵 ' + t.title;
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
    if ((d.event === 'onStateChange' ? d.info : info.playerState) === 1) played = true;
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
      (no 📺 ecrã de projeção, se estiver aberto); os vídeos do YouTube tocam num canto deste painel.</p>
    <h3>Quando toca o quê</h3><div id="mzMoments"></div>
    <h3>As minhas músicas</h3><div id="mzLib"></div>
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
      el.innerHTML = `<div class="mz-moments">${MOM.map(([m, label]) => `<label for="mzSel-${m}">${label}</label><select id="mzSel-${m}" data-mom="${m}"></select>`).join('')}
        <label for="mzVol">🔊 Volume da música</label><div class="mz-vol"><input type="range" id="mzVol" min="0" max="150" step="5"><b id="mzVolV"></b></div></div>
        <p class="mz-note" id="mzYtNote" hidden>▶️ Os vídeos do YouTube tocam neste painel (num canto), nunca no ecrã de projeção.</p>`;
      $$('[data-mom]', el).forEach(s => s.onchange = () => setSel({ [s.dataset.mom]: s.value }));
      $('#mzVol', el).oninput = e => { const v = +e.target.value / 100; $('#mzVolV', d).textContent = Math.round(v * 100) + '%'; Sound.setLibrary({ ...musicLib, vol: v });
        clearTimeout(vt); vt = setTimeout(() => setSel({ vol: v }), 350); };
    }
    const files = musicLib.tracks.filter(t => t.kind === 'file');
    $$('[data-mom]', el).forEach(s => {
      const cur = musicLib.sel[s.dataset.mom] || 'app';
      s.innerHTML = `<option value="app">🎹 Música da app</option>${files.length > 1 || cur === 'mix' ? '<option value="mix">🔀 Ao acaso (os meus ficheiros)</option>' : ''}<option value="none">🔇 Sem música</option>
        ${musicLib.tracks.length ? `<optgroup label="As minhas músicas">${musicLib.tracks.map(t => `<option value="${esc(t.id)}">${t.kind === 'yt' ? '▶️' : '🎵'} ${esc(t.title)}</option>`).join('')}</optgroup>` : ''}`;
      s.value = cur;
    });
    const vol = $('#mzVol', el);
    if (document.activeElement !== vol || !vt) { vol.value = Math.round(musicLib.vol * 100); $('#mzVolV', el).textContent = Math.round(musicLib.vol * 100) + '%'; }
    $('#mzYtNote', el).hidden = !MOM.some(([m]) => (musicLib.tracks.find(t => t.id === musicLib.sel[m]) || {}).kind === 'yt');
  }
  const setSel = async b => { Sound.init(); try { musicUpdate(await api('PUT', '/api/music/sel', b)); } catch (e) { toast(e.message, 4500); } };

  // ---- a minha lista ----
  function renderLib() {
    const el = $('#mzLib', d);
    if (el.contains(document.activeElement) && document.activeElement.matches('.mz-title')) return;   // não estraga o nome que está a ser escrito
    const list = musicLib.tracks.slice().sort((a, b) => (b.added || 0) - (a.added || 0));
    el.innerHTML = !list.length ? '<p class="muted" style="margin:0">Ainda não tens músicas tuas: procura música livre, carrega ficheiros teus ou cola um link do YouTube (em baixo). Até lá toca a música da app.</p>'
      : `<div class="mz-list">${list.map(t => `<div class="mz-row">
        ${t.kind === 'yt' ? `<a class="mz-play" href="https://www.youtube.com/watch?v=${encodeURIComponent(t.yt)}" target="_blank" rel="noopener" title="Abrir no YouTube">↗</a>` : `<button class="mz-play" data-prev="${esc(t.src)}" title="Ouvir">▶</button>`}
        <div class="mz-info"><input type="text" class="mz-title" data-ren="${esc(t.id)}" value="${esc(t.title)}" maxlength="120" title="Muda o nome aqui">
          <small>${SRC[t.source] || ''}${t.artist ? ' · ' + esc(t.artist) : ''}${t.dur ? ' · ' + fmt(t.dur) : ''}${t.provider ? ` · ${t.landing ? `<a href="${esc(t.landing)}" target="_blank" rel="noopener">${esc(t.provider)}</a>` : esc(t.provider)}` : ''}</small></div>
        ${lic(t)}
        <button class="btn small ${delArmed === t.id ? 'danger' : ''}" data-del="${esc(t.id)}" title="Apagar">${delArmed === t.id ? 'Apagar?' : '🗑'}</button></div>`).join('')}</div>`;
    bindPlay(el); playIcons();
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

  const close = () => { prev.pause(); prev.removeAttribute('src'); musicRefresh = null; d.remove(); };
  d.onclick = e => { if (e.target === d || e.target.id === 'closeDlg') close(); };
  musicRefresh = () => { renderMoments(); renderLib(); if (results.length) renderRes(); };
  musicRefresh();
  api('GET', '/api/music').then(musicUpdate).catch(() => {});
}
