// Música e efeitos sonoros sintetizados (Web Audio) — sem ficheiros, sem direitos de autor.
const Sound = (() => {
  let ctx = null, master = null, musicGain = null, sfxGain = null;
  let volume = 0.9; // volume geral (0–1); nos telemóveis dos alunos é mais baixo
  let forced = false;   // o formador desligou o som nos telemóveis de todos
  let muted = false, current = null, timerId = null, step = 0, nextTime = 0;
  try { muted = localStorage.getItem('aq_muted') === '1'; } catch {}

  function init() {
    // 'suspended' (sem toque ainda) ou 'interrupted' (iPhone: chamada, ecrã bloqueado…): volta a ligar
    if (ctx) { if (ctx.state !== 'running' && ctx.state !== 'closed') ctx.resume().catch(() => {}); return; }
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = muted || forced ? 0 : volume; master.connect(ctx.destination);
    const comp = ctx.createDynamicsCompressor(); comp.connect(master);
    musicGain = ctx.createGain(); musicGain.gain.value = 0.5; musicGain.connect(comp);
    sfxGain = ctx.createGain(); sfxGain.gain.value = 0.8; sfxGain.connect(comp);
  }
  // Os browsers dos telemóveis só deixam ligar o som num toque. Se o som foi criado sem toque (ex.: a página
  // voltou a entrar sozinha depois de recarregar) ou parou (ecrã bloqueado, chamada), o próximo toque volta a ligá-lo.
  const unlock = () => { if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') ctx.resume().catch(() => {}); };
  ['pointerdown', 'touchend', 'keydown', 'click'].forEach(ev => document.addEventListener(ev, unlock, { capture: true, passive: true }));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) unlock(); });
  const hz = n => 440 * Math.pow(2, (n - 69) / 12);

  function tone(dest, t, midi, dur, type = 'square', vol = 0.2, slideTo) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(hz(midi), t);
    if (slideTo != null) o.frequency.exponentialRampToValueAtTime(hz(slideTo), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05);
  }
  // som de marimba/pluck (seno com ataque curto)
  function pluck(dest, t, midi, dur, vol) {
    tone(dest, t, midi, dur, 'sine', vol);
    tone(dest, t, midi + 12, dur * 0.4, 'sine', vol * 0.3);
  }
  function bandNoise(dest, t, dur, vol, freq, q = 1) {
    if (!noiseBuf) noise(dest, t, 0.001, 0.0001);
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(dest); s.start(t, Math.random() * 0.3); s.stop(t + dur + 0.05);
  }
  let noiseBuf = null;
  function noise(dest, t, dur, vol = 0.15, hp = 6000) {
    if (!noiseBuf) {
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; f.type = 'highpass'; f.frequency.value = hp;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(dest); s.start(t); s.stop(t + dur);
  }
  function kick(dest, t, vol = 0.6) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.15);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + 0.25);
  }

  // ----- Faixas (16 passos por compasso) -----
  // Lobby: alegre, maior, saltitante
  const lobbyChords = [[60, 64, 67], [57, 60, 64], [65, 69, 72], [67, 71, 74]]; // C Am F G
  const lobbyMelody = [72, null, 76, null, 79, 76, null, 72, 74, null, 77, null, 76, null, 74, null];
  const tracks = {
    lobby: {
      bpm: 116,
      play(t, s) {
        const bar = Math.floor(s / 16) % 4, st = s % 16, ch = lobbyChords[bar];
        if (st % 4 === 0) kick(musicGain, t, 0.45);
        if (st % 4 === 2) noise(musicGain, t, 0.05, 0.08);
        if (st % 8 === 4) noise(musicGain, t, 0.12, 0.12, 2500);
        if (st % 2 === 0) tone(musicGain, t, ch[0] - 24, 0.18, 'triangle', 0.35);
        tone(musicGain, t, ch[st % 3] + 12, 0.09, 'square', 0.05);
        const m = lobbyMelody[st];
        if (m && bar % 2 === 0) tone(musicGain, t, m + (bar === 2 ? -3 : 0), 0.22, 'triangle', 0.14);
      },
    },
    // Pergunta: tensa, menor, mais rápida
    // Pergunta no ar: música de "pensar" leve e divertida (marimba + baixo + shaker)
    think: {
      bpm: 112,
      play(t, s) {
        const bar = Math.floor(s / 16) % 8, st = s % 16;
        const roots = [48, 45, 41, 43, 48, 45, 50, 43];            // C Am F G C Am Dm G
        const r = roots[bar];
        if (st % 8 === 0) kick(musicGain, t, 0.28);
        if (st % 2 === 1) noise(musicGain, t, 0.025, 0.035, 7000);   // shaker
        if (st % 8 === 4) noise(musicGain, t, 0.08, 0.06, 3000);     // snare suave
        if ([0, 3, 6, 10].includes(st)) pluck(musicGain, t, r - 12, 0.3, 0.22);
        const pent = [0, 2, 4, 7, 9, 12, 14, 16];
        const mel = [0, null, 2, 4, null, 3, 2, null, 5, null, 4, 2, null, 1, null, null];
        const m = mel[(st + (bar % 2) * 3) % 16];
        if (m != null) pluck(musicGain, t, r + 12 + pent[m], 0.25, 0.13);
        if (st === 0) [0, 4, 7].forEach(k => tone(musicGain, t, r + 12 + k, 1.6, 'sine', 0.025));
        if (st % 4 === 0) tone(musicGain, t, 100, 0.03, 'sine', 0.05);   // tic-tac discreto
      },
    },
    // Classificação/fim: festivo
    party: {
      bpm: 124,
      play(t, s) {
        const bar = Math.floor(s / 16) % 4, st = s % 16;
        const ch = [[65, 69, 72], [67, 71, 74], [64, 67, 71], [69, 72, 76]][bar];
        if (st % 4 === 0) kick(musicGain, t, 0.5);
        if (st % 4 === 2) noise(musicGain, t, 0.06, 0.1);
        if (st % 8 === 4) noise(musicGain, t, 0.15, 0.14, 2000);
        tone(musicGain, t, ch[0] - 24 + (st % 4 === 3 ? 12 : 0), 0.12, 'triangle', 0.3);
        if ([0, 3, 6, 10, 12].includes(st)) for (const n of ch) tone(musicGain, t, n, 0.14, 'square', 0.035);
        const mel = [76, null, 79, 81, null, 79, 76, null, 74, null, 76, null, 72, null, null, null];
        if (mel[st] && bar >= 2) tone(musicGain, t, mel[st] - (bar === 3 ? 0 : 2), 0.18, 'triangle', 0.14);
      },
    },
  };

  function scheduler() {
    const tr = tracks[current]; if (!tr) return;
    const stepDur = 60 / tr.bpm / 4;
    while (nextTime < ctx.currentTime + 0.12) { tr.play(nextTime, step); step++; nextTime += stepDur; }
  }

  // ----- Músicas do formador (🎵 Músicas no painel). Para cada momento (lobby / think / party): a música da app,
  // nenhuma, uma música (que se repete) ou uma playlist — as minhas músicas ('pl:mine') ou uma playlist pronta
  // ('pl:<id>'). Na playlist cada música toca até ao fim e entra a seguinte; de um momento para outro com a mesma
  // playlist a música continua, e ao voltar a uma playlist segue onde ia. -----
  let lib = { tracks: [], sel: {}, vol: 1, packs: [], shuffle: false };
  let pick = null, pickSel = null;              // o que está a tocar no momento `current` e a escolha de onde veio
  let fileEl = null, fileGain = null, fileGen = 0, gestureWait = false;
  const posMem = {};                            // onde ia cada ficheiro: ao voltar, continua em vez de recomeçar
  let yt = null, onError = null, errAt = 0;     // leitor do YouTube (só o painel do formador o tem)
  let prepare = null, relay = null, onNow = null, nowInfo = null;
  const PAGE = Math.random().toString(36).slice(2, 10);
  // volume dos ficheiros (0–1) e do YouTube (0–100) para soarem como a música da app (as músicas gravadas vêm muito mais altas)
  const FILE_LEVEL = 0.12, YT_LEVEL = 20;
  const ytLevel = () => muted ? 0 : Math.round(YT_LEVEL * lib.vol);
  const isPl = s => typeof s === 'string' && s.startsWith('pl:');
  const known = p => !p || !p.id || !!p.key || lib.tracks.some(t => t.id === p.id);

  // ---- playlists ----
  // as músicas da playlist, pela ordem da lista (as do YouTube entram na ordem, mas só tocam onde há leitor: no painel)
  function plAll(sel) {
    if (sel === 'pl:mine') return lib.tracks.filter(t => t.kind === 'file' || t.kind === 'yt');
    const p = (lib.packs || []).find(x => 'pl:' + x.id === sel);
    return p ? p.tracks.map(t => ({ kind: 'file', id: 'pk:' + t.key, key: t.key, title: t.title, src: t.src, pack: p.emoji + ' ' + p.name })) : [];
  }
  const bad = new Map();   // músicas que falharam há pouco (ficheiro estragado, sem internet…): a playlist salta-as uns minutos
  const playable = t => !(Date.now() - (bad.get(t.id) || 0) < 300000) && (t.kind === 'file' || (t.kind === 'yt' && !!yt));
  const shuffled = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  // onde vai a playlist (a ordem, a música e o segundo). Fica guardado neste browser: o 📺 e o painel continuam um do outro
  function plState(sel) {
    const ids = plAll(sel).map(t => t.id), sh = !!lib.shuffle;
    let st = null; try { st = JSON.parse(localStorage.getItem('aq_pl_' + sel)); } catch {}
    const ok = st && Array.isArray(st.order) && st.shuffle === sh && st.order.length === ids.length
      && (sh ? ids.every(id => st.order.includes(id)) : ids.every((id, k) => st.order[k] === id));
    if (!ok) {   // a lista mudou (músicas novas ou apagadas, outra ordem, baralhar): refaz a ordem e segue na música que ia
      const cur = st && Array.isArray(st.order) ? st.order[st.i] : null;
      let order = sh ? shuffled(ids) : ids, i = 0;
      if (cur && ids.includes(cur)) { if (sh) order = [cur, ...order.filter(x => x !== cur)]; else i = ids.indexOf(cur); }
      else if (st && !sh) i = Math.min(+st.i || 0, Math.max(0, ids.length - 1));
      st = { order, i, pos: cur && order[i] === cur ? +st.pos || 0 : 0, shuffle: sh };
    }
    if (!(st.i >= 0 && st.i < st.order.length)) st.i = 0;
    return st;
  }
  const plPut = (sel, st) => { try { localStorage.setItem('aq_pl_' + sel, JSON.stringify(st)); } catch {} };
  // a música atual da playlist (salta as que não dá para tocar aqui); null se nenhuma dá
  function plCur(sel) {
    const st = plState(sel), all = new Map(plAll(sel).map(t => [t.id, t]));
    for (let k = 0; k < st.order.length; k++) {
      const t = all.get(st.order[st.i]);
      if (t && playable(t)) { plPut(sel, st); return { ...t, pl: sel, pos: st.pos || 0 }; }
      st.i = (st.i + 1) % st.order.length; st.pos = 0;
    }
    return null;
  }
  function plNext(sel) {
    const st = plState(sel), n = st.order.length;
    if (!n) return;
    st.i++; st.pos = 0;
    if (st.i >= n) {   // chegou ao fim: volta ao princípio (se for baralhada, baralha outra vez sem repetir logo a última)
      st.i = 0;
      if (st.shuffle && n > 1) { const last = st.order[n - 1]; st.order = shuffled(st.order); if (st.order[0] === last) st.order.push(st.order.shift()); }
    }
    plPut(sel, st);
  }
  // guarda o segundo em que vai a música da playlist (se ainda for a atual)
  function plPos(t, sec) {
    if (!t || !t.pl || !(sec >= 0)) return;
    const st = plState(t.pl);
    if (st.order[st.i] === t.id) { st.pos = Math.floor(sec); plPut(t.pl, st); }
  }
  // a música acabou (ou ⏭): entra a seguinte
  function plAdvance(from) {
    if (!pick || !from || pick.id !== from.id || !current || !isPl(pickSel)) return;
    const name = current, s = pickSel;
    stopMusic(0); plNext(s); music(name);
  }
  // a seguir vem uma música de uma playlist pronta que ainda não está no computador: pede já ao servidor que a vá buscar
  function prefetchNext(t) {
    if (!t.pl || !prepare) return;
    const st = plState(t.pl), all = new Map(plAll(t.pl).map(x => [x.id, x]));
    const nx = all.get(st.order[(st.i + 1) % st.order.length]);
    if (nx && nx.key && !nx.src) prepare(nx.key).catch(() => {});
  }

  // o que a playlist faz nesta página: 'play', 'app' (não há nada que dê para tocar) ou 'none' (calada).
  // Toca (e avança) só onde o som sai: no painel, ou no 📺 / PowerPoint quando estão abertos. Uma playlist só de
  // vídeos do YouTube toca sempre no painel, como um vídeo sozinho (o 📺 não tem leitor do YouTube).
  function plMode(s) {
    const all = plAll(s), any = all.some(playable);
    if (all.length && !all.some(t => t.kind === 'file')) return yt ? (any ? 'play' : 'app') : 'none';
    return forced ? 'none' : any ? 'play' : 'app';
  }
  function choose(name) {
    const s = (lib.sel && lib.sel[name]) || 'app';
    if (s === 'app' || s === 'none') return { kind: s };
    if (isPl(s)) { const m = plMode(s); return m === 'play' ? plCur(s) || { kind: 'app' } : { kind: m }; }
    const t = lib.tracks.find(x => x.id === s);
    if (!t) return { kind: 'app' };
    if (t.kind === 'yt') return yt ? t : { kind: 'none' };   // o vídeo toca no painel do formador; aqui fica calado
    return t;
  }
  function appOn() {
    if (!tracks[current] || timerId) return;
    step = 0; nextTime = ctx.currentTime + 0.05;
    musicGain.gain.cancelScheduledValues(ctx.currentTime);
    musicGain.gain.setValueAtTime(0, ctx.currentTime);
    musicGain.gain.linearRampToValueAtTime(0.5 * lib.vol, ctx.currentTime + 0.6); // entra suave
    timerId = setInterval(scheduler, 25);
  }
  function appOff(fade) {
    clearInterval(timerId); timerId = null;
    if (ctx && fade) { const t = ctx.currentTime; musicGain.gain.cancelScheduledValues(t); musicGain.gain.setValueAtTime(musicGain.gain.value, t); musicGain.gain.linearRampToValueAtTime(0, t + fade); }
  }
  function startPick(p) {
    if (p.kind === 'app') appOn();
    else if (p.kind === 'file') { if (p.src) playFile(p); else prepFile(p); }
    else if (p.kind === 'yt') yt.play(p, ytLevel(), p.pl ? () => plAdvance(p) : null);
    announce();
  }
  // música de uma playlist pronta que ainda não está no computador: o servidor vai buscá-la (uns segundos);
  // se demorar, entretanto toca a música da app
  function prepFile(p) {
    if (!prepare) return fail(p.id, 'ainda não está no computador');
    const slow = setTimeout(() => { if (pick === p && current) appOn(); }, 3000);
    prepare(p.key).then(r => {
      clearTimeout(slow);
      if (!r || !r.src) throw new Error('');
      (lib.packs || []).forEach(x => x.tracks.forEach(t => { if (t.key === p.key) t.src = r.src; }));
      if (pick !== p || !current) return;
      p.src = r.src; appOff(0.6); playFile(p); announce();
    }).catch(() => { clearTimeout(slow); if (pick === p && current) { appOff(0.3); fail(p.id, 'não consegui descarregá-la (o computador do quiz tem internet?)'); } });
  }
  // a música não deu (ficheiro apagado, vídeo bloqueado, sem internet…): numa playlist passa à seguinte;
  // sozinha, fica a música da app neste momento. Avisa o formador (no máximo um aviso de vez em quando).
  function fail(id, why) {
    if (!pick || pick.id !== id || !current) return;
    const t = pick, name = current, s = pickSel;
    if (t.pl) { bad.set(t.id, Date.now()); stopMusic(0); plNext(s); music(name); }
    else { stopMusic(0); current = name; pick = { kind: 'app' }; pickSel = s; startPick(pick); }
    if (onError && Date.now() - errAt > 8000) { errAt = Date.now(); onError(t, why, !!t.pl); }
  }
  function playFile(t) {
    if (!fileEl) {
      fileEl = new Audio(); fileEl.preload = 'auto';
      fileGain = ctx.createGain(); fileGain.gain.value = 0;
      ctx.createMediaElementSource(fileEl).connect(fileGain); fileGain.connect(master);
      // numa playlist, quando uma música acaba entra a seguinte
      fileEl.addEventListener('ended', () => { if (pick && pick.kind === 'file' && pick.pl && fileEl.dataset.id === pick.id) plAdvance(pick); });
      fileEl.addEventListener('error', () => { if (pick && pick.kind === 'file' && fileEl.dataset.id === pick.id) fail(pick.id, 'o ficheiro não abriu'); });
      let savedAt = 0;   // vai guardando onde a música da playlist vai (para continuar no 📺 ou no painel)
      fileEl.addEventListener('timeupdate', () => { if (pick && pick.pl && fileEl.dataset.id === pick.id && Date.now() - savedAt > 2000) { savedAt = Date.now(); plPos(pick, fileEl.currentTime); } });
    }
    const my = ++fileGen, pos = t.pl ? t.pos : posMem[t.id];
    if (fileEl.dataset.id !== t.id) {
      if (fileEl.dataset.id) posMem[fileEl.dataset.id] = fileEl.currentTime;
      fileEl.dataset.id = t.id; fileEl.src = t.src;
      if (pos) fileEl.addEventListener('loadedmetadata', () => { if (fileEl.dataset.id === t.id && pos < fileEl.duration - 3) fileEl.currentTime = pos; }, { once: true });
    } else if (t.pl && pos && fileEl.duration && pos < fileEl.duration - 3 && Math.abs(fileEl.currentTime - pos) > 4) fileEl.currentTime = pos;   // tocou noutro ecrã entretanto
    fileEl.loop = !t.pl;   // sozinha repete-se; numa playlist passa à seguinte
    const g = fileGain.gain, now = ctx.currentTime;
    g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.linearRampToValueAtTime(FILE_LEVEL * lib.vol, now + 0.6);
    const pr = fileEl.play();
    if (pr) pr.catch(e => { if (my === fileGen && e && e.name === 'NotAllowedError') waitGesture(); });
    prefetchNext(t);
  }
  // o browser só deixa tocar depois de um clique ou tecla nesta página: tenta outra vez nessa altura
  function waitGesture() {
    if (gestureWait) return; gestureWait = true;
    const go = () => { gestureWait = false; ['pointerdown', 'keydown'].forEach(ev => removeEventListener(ev, go, true)); init();
      if (pick && pick.kind === 'file' && fileEl && fileEl.paused) fileEl.play().catch(() => {}); };
    ['pointerdown', 'keydown'].forEach(ev => addEventListener(ev, go, true));
  }
  function music(name) {
    init();
    const s = (lib.sel && lib.sel[name]) || 'app';
    if (current === name && pickSel === s && known(pick)) return;
    // o momento seguinte usa a mesma playlist que está a tocar: a música continua, sem parar
    if (current && isPl(s) && pickSel === s && pick && pick.pl === s && known(pick)) { current = name; return; }
    stopMusic();
    current = name; pickSel = s; pick = choose(name);
    startPick(pick);
  }
  // pára a música com um fade-out curto (não corta de repente)
  function stopMusic(fade = 0.5) {
    clearInterval(timerId); timerId = null; current = null;
    const was = pick; pick = null; pickSel = null;
    if (was && was.pl && was.kind === 'file' && fileEl && fileEl.dataset.id === was.id) plPos(was, fileEl.currentTime);
    if (ctx && fade) { const t = ctx.currentTime; musicGain.gain.cancelScheduledValues(t); musicGain.gain.setValueAtTime(musicGain.gain.value, t); musicGain.gain.linearRampToValueAtTime(0, t + fade); }
    if (fileEl && !fileEl.paused) {
      const my = ++fileGen, t = ctx.currentTime, g = fileGain.gain, f = fade || 0.05;
      g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0, t + f);
      setTimeout(() => { if (my === fileGen) fileEl.pause(); }, f * 1000 + 60);
    }
    if (yt && was && was.kind === 'yt') yt.stop(fade);
    if (was) announce();
  }
  // a lista de músicas mudou (no painel do formador): se mudou a do momento que está a tocar, troca já
  function setLibrary(v) {
    if (!v || !Array.isArray(v.tracks)) return;
    lib = { tracks: v.tracks, sel: v.sel || {}, vol: typeof v.vol === 'number' ? v.vol : 1, packs: Array.isArray(v.packs) ? v.packs : [], shuffle: !!v.shuffle };
    if (!ctx || !current) return;
    const stale = (lib.sel[current] || 'app') !== pickSel || !known(pick)
      || (isPl(pickSel) && !pick.id && plMode(pickSel) !== pick.kind);   // ex.: a playlist estava vazia e já tem músicas
    if (stale) { const name = current; stopMusic(0.3); music(name); return; }
    const now = ctx.currentTime;
    if (timerId) { musicGain.gain.cancelScheduledValues(now); musicGain.gain.setTargetAtTime(0.5 * lib.vol, now, 0.08); }
    if (pick.kind === 'file' && fileGain && pick.src) { fileGain.gain.cancelScheduledValues(now); fileGain.gain.setTargetAtTime(FILE_LEVEL * lib.vol, now, 0.08); }
    if (pick.kind === 'yt' && yt) yt.level(ytLevel());
  }
  // escolheu uma playlist pronta: pede já ao servidor a música por onde ela vai começar (e a seguinte), para não esperar
  function warm() {
    if (!prepare) return;
    new Set(Object.values(lib.sel || {}).filter(isPl)).forEach(sel => {
      const t = plCur(sel); if (!t) return;
      if (t.key && !t.src) prepare(t.key).catch(() => {});
      prefetchNext(t);
    });
  }
  // a página fecha (ex.: o separador 📺): guarda o segundo em que ia a playlist, para o painel continuar daí
  addEventListener('pagehide', () => {
    if (pick && pick.pl && pick.kind === 'file' && fileEl && fileEl.dataset.id === pick.id) plPos(pick, fileEl.currentTime);
    if (nowInfo && relay) relay({ t: 'now', now: null, from: PAGE });
  });
  // ⏭ passa à música seguinte da playlist, onde ela estiver a tocar (aqui, no 📺 ou no PowerPoint)
  function skip() {
    if (pick && pick.pl && current) plAdvance(pick);
    else if (relay) relay({ t: 'skip' });
  }
  // o que está a tocar (para a janela 🎵 do painel mostrar, também quando o som sai no 📺 ou no PowerPoint)
  function announce() {
    const p = current && pick && (pick.kind === 'file' || pick.kind === 'yt') ? pick : null;
    nowInfo = p ? { title: p.title, pl: p.pl || '', pack: p.pack || '', wait: p.kind === 'file' && !p.src } : null;
    if (onNow) onNow(nowInfo, 'here');
    if (relay) relay({ t: 'now', now: nowInfo, from: PAGE });
  }
  // recado de outro ecrã do formador (vem pelo servidor)
  function remote(m) {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'skip') { if (pick && pick.pl && current) plAdvance(pick); }
    else if (m.t === 'ask') { if (nowInfo && relay) relay({ t: 'now', now: nowInfo, from: PAGE }); }
    else if (m.t === 'now' && onNow) onNow(m.now || null, m.from || 'other');
  }

  const sfx = {
    // fim do tempo / todos responderam: sininho suave
    softEnd() {
      const t = ctx.currentTime;
      [[88, 0], [83, 0.18], [76, 0.36]].forEach(([n, d]) => { tone(sfxGain, t + d, n, 1.6, 'sine', 0.12); tone(sfxGain, t + d, n + 19, 0.6, 'sine', 0.02); });
    },
    // enquanto as barras da sondagem crescem: notas a subir + "swoosh" suave
    pollRise(sec = 1.4) {
      const t = ctx.currentTime, scale = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84];
      const n = 14;
      for (let i = 0; i < n; i++) pluck(sfxGain, t + i * sec / n, scale[Math.floor(i / n * scale.length)], 0.18, 0.07 + 0.05 * i / n);
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(220, t); o.frequency.exponentialRampToValueAtTime(660, t + sec);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.05, t + sec * 0.8); g.gain.exponentialRampToValueAtTime(0.0001, t + sec + 0.2);
      o.connect(g); g.connect(sfxGain); o.start(t); o.stop(t + sec + 0.3);
      tone(sfxGain, t + sec, 84, 0.5, 'sine', 0.12);
    },
    // revelar a resposta correta: brilho + acorde
    revealCorrect() {
      const t = ctx.currentTime;
      [84, 88, 91, 96, 100].forEach((n, i) => tone(sfxGain, t + i * 0.045, n, 0.3, 'sine', 0.08));
      [60, 64, 67, 72].forEach(n => { tone(sfxGain, t + 0.22, n, 1.4, 'triangle', 0.1); tone(sfxGain, t + 0.22, n + 12, 0.8, 'sine', 0.05); });
      kick(sfxGain, t + 0.22, 0.35); noise(sfxGain, t + 0.22, 0.5, 0.08, 6000);
    },
    // festa no pódio: aplausos + cornetas de festa + apito
    cheer(sec = 2.6) {
      const t = ctx.currentTime;
      for (let i = 0; i < 160; i++) { const d = Math.random() * sec; bandNoise(sfxGain, t + d, 0.04 + Math.random() * 0.05, 0.12 * (1 - d / sec * 0.6), 1500 + Math.random() * 2500, 2); }
      [[0.1, 62, 74], [0.35, 65, 77], [0.6, 67, 79]].forEach(([d, a, b]) => tone(sfxGain, t + d, a, 0.35, 'sawtooth', 0.06, b));
      tone(sfxGain, t + 1.0, 96, 0.12, 'sine', 0.1, 98); tone(sfxGain, t + 1.15, 96, 0.3, 'sine', 0.1, 93);
      [72, 76, 79, 84].forEach((n, i) => tone(sfxGain, t + 0.9 + i * 0.1, n, 0.4, 'square', 0.05));
    },
    pop() { const t = ctx.currentTime; tone(sfxGain, t, 76, 0.08, 'sine', 0.3, 88); tone(sfxGain, t + 0.06, 88, 0.1, 'sine', 0.2); },
    tick() { const t = ctx.currentTime; tone(sfxGain, t, 96, 0.04, 'square', 0.12); },
    tock() { const t = ctx.currentTime; tone(sfxGain, t, 84, 0.06, 'square', 0.18); },
    whoosh() { const t = ctx.currentTime; noise(sfxGain, t, 0.4, 0.25, 800); tone(sfxGain, t, 55, 0.35, 'sine', 0.3, 79); },
    gong() { const t = ctx.currentTime; [48, 55, 60, 64].forEach((n, i) => tone(sfxGain, t, n, 1.4, 'triangle', 0.18 - i * 0.03)); noise(sfxGain, t, 0.3, 0.2, 300); },
    correct() { const t = ctx.currentTime; [72, 76, 79, 84].forEach((n, i) => tone(sfxGain, t + i * 0.08, n, 0.25, 'triangle', 0.25)); },
    wrong() { const t = ctx.currentTime; tone(sfxGain, t, 52, 0.25, 'sawtooth', 0.18, 46); tone(sfxGain, t + 0.22, 46, 0.4, 'sawtooth', 0.18, 40); },
    // batata a rebentar: pancada grave + ruído que vai abafando + pedaços a cair
    explode() {
      const t = ctx.currentTime;
      if (!noiseBuf) noise(sfxGain, t, 0.001, 0.0001);
      const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = noiseBuf; s.loop = true; f.type = 'lowpass'; f.frequency.setValueAtTime(5000, t); f.frequency.exponentialRampToValueAtTime(110, t + 1.5);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.9, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.7);
      s.connect(f); f.connect(g); g.connect(sfxGain); s.start(t); s.stop(t + 1.8);
      const o = ctx.createOscillator(), og = ctx.createGain(); o.type = 'sine';
      o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(28, t + 0.7);
      og.gain.setValueAtTime(0.0001, t); og.gain.exponentialRampToValueAtTime(0.95, t + 0.01); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
      o.connect(og); og.connect(sfxGain); o.start(t); o.stop(t + 0.95);
      for (let i = 0; i < 20; i++) { const d = 0.15 + Math.random() * 1.2; bandNoise(sfxGain, t + d, 0.03 + Math.random() * 0.05, 0.13 * (1 - d / 1.5), 1200 + Math.random() * 3200, 3); }
    },
    sent() { const t = ctx.currentTime; tone(sfxGain, t, 79, 0.1, 'sine', 0.25); tone(sfxGain, t + 0.07, 86, 0.15, 'sine', 0.2); },
    fanfare() {
      const t = ctx.currentTime; const seq = [[67, 0, .15], [67, .15, .15], [67, .3, .15], [72, .45, .7], [76, 1.2, .2], [79, 1.4, .9]];
      seq.forEach(([n, d, l]) => { tone(sfxGain, t + d, n, l, 'square', 0.12); tone(sfxGain, t + d, n - 12, l, 'triangle', 0.2); });
      kick(sfxGain, t + .45); kick(sfxGain, t + 1.4); noise(sfxGain, t + 1.4, 0.6, 0.15, 3000);
    },
    drumroll(sec = 2.5) {
      const t = ctx.currentTime; const n = Math.floor(sec / 0.05);
      for (let i = 0; i < n; i++) noise(sfxGain, t + i * 0.05, 0.05, 0.04 + 0.12 * i / n, 1500);
      kick(sfxGain, t + sec, 0.8); noise(sfxGain, t + sec, 0.8, 0.25, 4000);
    },
  };
  function play(name, ...a) { if (forced) return; init(); if (sfx[name]) sfx[name](...a); }
  function setForcedOff(f) {
    if (forced === !!f) return;
    forced = !!f;
    if (master) master.gain.setTargetAtTime(muted || forced ? 0 : volume, ctx.currentTime, 0.05);
    // a playlist só avança onde o som sai: muda para o 📺 (ou volta para aqui) e continua onde ia
    if (current && isPl(pickSel) && plMode(pickSel) !== (pick && pick.id ? 'play' : pick && pick.kind)) { const name = current; stopMusic(0.2); music(name); }
  }

  function setMuted(m) {
    muted = m; try { localStorage.setItem('aq_muted', m ? '1' : '0'); } catch {}
    if (master) master.gain.setTargetAtTime(m || forced ? 0 : volume, ctx.currentTime, 0.05);
    if (yt && pick && pick.kind === 'yt') yt.level(ytLevel());
    $$('.mute-btn').forEach(b => b.textContent = m ? '🔇' : '🔊');
  }
  function setVolume(v) {
    volume = Math.max(0, Math.min(1, v));
    if (master && !muted && !forced) master.gain.setTargetAtTime(volume, ctx.currentTime, 0.05);
  }
  return { init, music, stopMusic, play, setMuted, setForcedOff, setVolume, isMuted: () => muted, isForced: () => forced, get current() { return current; },
    setLibrary, musicFailed: fail, setYouTube: h => { yt = h; }, onMusicError: f => { onError = f; }, get playing() { return pick; },
    skip, warm, remote, setPreparer: f => { prepare = f; }, setRelay: f => { relay = f; }, onNow: f => { onNow = f; }, get now() { return nowInfo; },
    ask: () => { if (onNow) onNow(nowInfo, 'here'); if (relay) relay({ t: 'ask' }); } };
})();

// Confettis simples em canvas
const Confetti = (() => {
  let cv, cx, parts = [], raf = null;
  function burst(n = 180) {
    if (!cv) {
      cv = document.createElement('canvas');
      Object.assign(cv.style, { position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 9999 });
      document.body.appendChild(cv); cx = cv.getContext('2d');
    }
    cv.width = innerWidth; cv.height = innerHeight;
    const colors = ['#ff6b6b', '#ffd93d', '#6bcb77', '#4d96ff', '#c77dff', '#ff9f1c'];
    for (let i = 0; i < n; i++) parts.push({
      x: innerWidth / 2 + (Math.random() - .5) * innerWidth * .6, y: innerHeight * .35,
      vx: (Math.random() - .5) * 16, vy: -Math.random() * 16 - 4, r: Math.random() * 6 + 4,
      c: colors[i % colors.length], a: Math.random() * 6, va: (Math.random() - .5) * .4, life: 0,
    });
    if (!raf) loop();
  }
  function loop() {
    cx.clearRect(0, 0, cv.width, cv.height);
    parts.forEach(p => { p.vy += .35; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.a += p.va; p.life++;
      cx.save(); cx.translate(p.x, p.y); cx.rotate(p.a); cx.fillStyle = p.c; cx.fillRect(-p.r, -p.r / 2, p.r * 2, p.r); cx.restore(); });
    parts = parts.filter(p => p.y < cv.height + 40 && p.life < 400);
    raf = parts.length ? requestAnimationFrame(loop) : (cx.clearRect(0, 0, cv.width, cv.height), null);
  }
  return { burst };
})();
