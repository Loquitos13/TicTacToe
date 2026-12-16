// Volume baixo nos telemóveis: o formador não controla o som dos dispositivos dos alunos
Sound.setVolume(0.2);
muteButton();
// 📱 Som: o interruptor do formador manda. Ao ligar, também tira o 🔇 que o formando tenha carregado;
// enquanto está desligado, o botão mostra 🔇 e explica porquê (antes mostrava 🔊 e um toque trocava o 🔇 pessoal às escondidas).
let phSnd = null;
function phoneSoundUi() {
  $$('.mute-btn').forEach(b => {
    b.textContent = Sound.isForced() || Sound.isMuted() ? '🔇' : '🔊';
    b.title = Sound.isForced() ? 'O formador desligou o som' : 'Som';
  });
}
function phoneSound(on) {
  if (phSnd !== null && on && !phSnd && Sound.isMuted()) Sound.setMuted(false);
  if (on && phSnd === false) Sound.init();
  phSnd = on; Sound.setForcedOff(!on); phoneSoundUi();
}
$$('.mute-btn').forEach(b => b.onclick = () => {
  if (Sound.isForced()) { toast('🔇 O formador desligou o som dos telemóveis'); return; }
  Sound.init(); Sound.setMuted(!Sound.isMuted()); phoneSoundUi();
});
const app = $('#app');
// código da sessão: vem no QR code (?c=XXXXXX) ou é escrito à mão
const CODE = (new URLSearchParams(location.search).get('c') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const socket = io({ auth: { role: 'player', code: CODE } });
function send(ev, ...args) {
  const cb = args.pop();
  if (!socket.connected) return cb({ error: 'Sem ligação. Verifica a rede e tenta outra vez.', net: true });
  socket.timeout(8000).emit(ev, ...args, (err, res) => cb(err ? { error: 'O servidor não respondeu. Tenta outra vez.', net: true } : (res || {})));
}
let roster = null, state = null, lastKey = '', timerRaf = null;
let joinStep = { kind: 'form' }; // form | notFound | rejoin
let typed = '';
const stored = () => { try { return JSON.parse(localStorage.getItem('aq_me') || 'null'); } catch { return null; } };
const store = v => { try { v ? localStorage.setItem('aq_me', JSON.stringify(v)) : localStorage.removeItem('aq_me'); } catch {} };

// a ligação caiu e voltou: o ecrã fica como estava (com o que se estava a escrever) enquanto o telemóvel volta a entrar
let stale = false;
socket.on('connect', () => { stale = !!state; });
socket.on('roster', r => {
  roster = r;
  const me = stored();
  // (📚 a sessão pode ter passado entretanto a outro questionário: continua a ser a mesma sessão)
  if (r.session && me && (me.sessionId === r.session.id || (r.session.runs || []).includes(me.sessionId)) && (!state || stale)) return reclaim(me);
  if (stale) { stale = false; state = null; }   // a sessão fechou (ou mudou) enquanto estava sem ligação
  if (!state) render();
});
socket.on('state', s => { phoneSound(!(s.session && s.session.settings && s.session.settings.phoneSound === false)); if (!s.session) { state = null; roster = { session: null }; stopCamera(); render(); return; } teamNotice(state, s); repNotice(state, s); runNotice(state, s); s.__at = Date.now(); s.__pt = performance.now();
  if (typeof s.now === 'number') srvClock = { now: s.now, at: s.__pt, wall: s.__at };
  if (s.exam && s.me) exAdopt(s); if (state && state.session && !s.qNotStarted && !state.qNotStarted && !!s.qPaused !== !!state.qPaused && s.session.phase === 'question' && state.session.phase === 'question' && s.session.qIndex === state.session.qIndex) toast(s.qPaused ? '⏸ O formador parou o tempo' : '▶ O tempo voltou a contar', 2500); state = s; render(); pauseVeil();
  exReady = !!s.me; if (exReady && exPending()) exPushAll(); exNet(); exMaybeDone(); });
// tempo parado (a pergunta abre parada até o formador carregar em ▶ Começar): véu por cima da pergunta
function pauseVeil() {
  // palavras cruzadas: vão guardando palavra a palavra, por isso a pergunta continua "aberta" depois de guardar
  const cw = !!(state && state.question && state.question.type === 'cross');
  const inQ = !!(state && state.session && state.session.phase === 'question' && state.question && state.question.type !== 'potato' && (!state.answered || cw));
  const html = !inQ ? '' : state.qPaused ? (state.qNotStarted ? '<div>⏳</div><b>Lê a pergunta…</b><span>O formador ainda não pôs o tempo a contar.</span>' : '<div>⏸</div><b>Tempo parado</b><span>Espera pelo formador…</span>')
    : state.rep && !state.rep.me && !cw ? `<div>🎤</div><b>Responde ${esc(state.rep.name)}</b><span>É quem responde pela tua equipa nesta atividade. Discutam e ajudem a escolher!</span>` : '';
  let v = document.getElementById('pauseVeil');
  if (!html) { if (v) v.parentNode.removeChild(v); }
  else { if (!v) { v = document.createElement('div'); v.id = 'pauseVeil'; document.body.appendChild(v); } if (v.dataset.h !== html) { v.dataset.h = html; v.innerHTML = html; } }
  // representante: faixa a lembrar que a resposta conta para a equipa toda
  const bOn = inQ && state.rep && state.rep.me && !state.qPaused;
  let b = document.getElementById('repBanner');
  if (!bOn) { if (b) b.parentNode.removeChild(b); return; }
  if (!b) { b = document.createElement('div'); b.id = 'repBanner'; b.textContent = '🎤 Respondes pela tua equipa: a tua resposta conta para todos!'; document.body.appendChild(b); }
}
// modo do representante: avisa quem responde e quando a equipa já respondeu
function repNotice(old, s) {
  if (!s.session) return;
  const same = !!(old && old.session && old.session.qIndex === s.session.qIndex);
  // (nas palavras cruzadas o representante vai guardando palavra a palavra: os colegas veem a grelha a encher)
  if (same && !old.answered && s.answered && s.byRep && !(s.question && s.question.type === 'cross')) toast(`🎤 ${s.byRep} respondeu pela equipa`, 3500);
  const ph = s.session.phase;
  if (s.rep && s.rep.me && (ph === 'ready' || ph === 'question') && !(same && old.rep && old.rep.me)) { toast('🎤 É a tua vez: respondes pela tua equipa!', 4000); navigator.vibrate && navigator.vibrate([80, 50, 80]); }
}
// 📚 o formador passou a outro questionário na mesma sessão: continuas dentro (o telemóvel guarda a sessão nova)
function runNotice(old, s) {
  if (!s.session || !s.me) return;
  const m = stored();
  if (m && m.studentId === s.me.studentId && m.sessionId !== s.session.id) store({ ...m, sessionId: s.session.id });
  if (old && old.session && old.me && old.me.studentId === s.me.studentId && old.session.id !== s.session.id) {
    toast(`📚 Novo questionário: «${s.session.quizTitle}»`, 5000); Sound.play('whoosh'); navigator.vibrate && navigator.vibrate([60, 40, 60]);
  }
}
// o formador formou, refez ou desfez as equipas a meio da sessão
function teamNotice(old, s) {
  if (!old || !old.me || !s.me || old.me.studentId !== s.me.studentId) return;
  const a = old.me.team ? old.me.team.id : null, b = s.me.team ? s.me.team.id : null;
  if (a === b) return;
  document.querySelectorAll('.toast.team-note').forEach(t => t.parentNode.removeChild(t));   // o aviso novo substitui o anterior
  if (b == null) toast('🙋 Agora respondes individualmente', 4500);
  else toast(`${s.me.team.emoji} Agora estás na Equipa ${s.me.team.name}` + ((s.me.teammates || []).length ? ' com ' + s.me.teammates.slice(0, 4).join(', ') + (s.me.teammates.length > 4 ? '…' : '') : ''), 5500);
  const ts = document.querySelectorAll('.toast'); if (ts.length) ts[ts.length - 1].classList.add('team-note');
  Sound.play('whoosh'); navigator.vibrate && navigator.vibrate([60, 40, 60]);
}
socket.on('reload', () => { state = null; joinStep = { kind: 'form' }; store(null); });
socket.on('released', why => { state = null; store(null); joinStep = { kind: 'form' }; toast(why === 'moved' ? 'Entraste com o teu nome noutro separador ou telemóvel: continua lá.' : 'O formador libertou o teu lugar. Para voltar, usa o código de reentrada que ele te der.', 6000); render(); });
// o servidor pergunta se este telemóvel ainda está cá (alguém está a tentar entrar com o mesmo nome)
// (só responde se a app estiver à vista: um separador esquecido em segundo plano não prende o nome)
socket.on('alive', ack => { if (typeof ack === 'function' && document.visibilityState === 'visible') ack(true); });

function joined(res, quiet) {
  if (res.error) {
    // no formulário do nome, a explicação fica escrita por baixo do campo (não desaparece)
    if (joinStep.kind === 'form' && !(state && state.me)) { joinStep = { kind: 'form', msg: res.error }; lastKey = ''; render(); setTimeout(() => { const n = $('#nm'); if (n) { n.focus(); n.select(); } }, 60); return; }
    toast(res.error, 5000); lastKey = ''; render(); return;
  }
  store({ sessionId: res.sessionId, studentId: res.studentId, token: res.token });
  joinStep = { kind: 'form' };
  if (!quiet) Sound.play('pop');
}
// mesmo dispositivo: volta a entrar sozinho com o token guardado
function reclaim(me) {
  const back = stale;
  socket.emit('player:claim', { studentId: me.studentId, token: me.token }, res => { stale = false; if (res.error) { state = null; store(null); render(); } else joined(res, back); });
}
function join() {
  Sound.init();
  send('player:join', { name: typed }, res => {
    if (res.notFound) { joinStep = { kind: 'notFound' }; return render(); }
    joined(res);
  });
}

const logo = () => `<div class="logo">🎯 <span>Quiz</span></div>
  <p class="center" style="margin:4px 0 0;opacity:.9">${roster.session.courseName ? esc(roster.session.courseName) + ' · ' : ''}${esc(roster.session.quizTitle)}</p>`;

function codeForm(msg) {
  return set('code' + msg, `<div class="logo">🎯 <span>Quiz</span></div>
    <form class="middle" id="codeForm" autocomplete="off"><div class="big-emoji">🔑</div>
      <h1 style="font-size:1.5em">Código da sessão</h1>
      <p>${msg}</p>
      <input class="search code-in" id="cd" maxlength="6" placeholder="ex.: K7P4QX" autocapitalize="characters" enterkeyhint="go" required>
      <button class="btn primary" style="width:100%;font-size:1.15em">Continuar</button></form>`, () => {
    $('#codeForm').onsubmit = e => { e.preventDefault(); const c = $('#cd').value.toUpperCase().replace(/[^A-Z0-9]/g, ''); if (c) location.search = '?c=' + c; };
  });
}

function render() {
  cancelAnimationFrame(timerRaf);
  // 💬 o formador passou a sessão para o questionário de feedback: os telemóveis vão para lá (uma vez; depois fica o botão)
  const fb = state && state.session ? state.session.feedback : roster && roster.session && roster.session.feedback;
  if (fb && fb.code) return renderFeedback(fb);
  if (state && state.session) return renderGame();
  exOverlay(''); document.body.classList.remove('exam-on');
  if (!CODE) return codeForm('Lê o QR code no ecrã do formador ou escreve o código que aparece por baixo dele.');
  if (!roster) return;
  if (!roster.session) {
    if (roster.badCode) return codeForm(`O código <b>${esc(CODE)}</b> não corresponde a nenhuma sessão aberta. Lê de novo o QR code ou confirma o código.`);
    return set('wait', `<div class="logo">🎯 <span>Quiz</span></div>
      <div class="middle"><div class="big-emoji wiggle">🎮</div><h1>Quase lá!</h1><p>À espera que o formador abra a sessão<span class="dots"></span></p></div>`);
  }
  if (joinStep.kind === 'notFound') {
    return set('nf' + typed, logo() + `<div class="middle"><div class="big-emoji">🤔</div>
      <h1 style="font-size:1.4em">Não encontrámos “${esc(typed)}” na lista da turma</h1>
      <p>Escreve o teu <b>nome completo</b>, tal como está na inscrição.<br>Se estiver certo, fala com o formador.</p>
      <button class="btn primary" id="retry">✏️ Corrigir o nome</button></div>`, () => {
      $('#retry').onclick = () => { joinStep = { kind: 'form' }; render(); };
    });
  }
  if (joinStep.kind === 'rejoin') {
    return set('rejoin', logo() + `<form class="middle" id="rjForm" autocomplete="off"><div class="big-emoji">🔢</div>
      <h1 style="font-size:1.4em">Código de reentrada</h1><p>O formador vê-o no ecrã dele quando liberta o teu nome.</p>
      <input class="search code-in" id="rjc" inputmode="numeric" maxlength="6" placeholder="000000" required>
      <button class="btn primary" style="width:100%">Voltar ao meu lugar</button>
      <button type="button" class="btn ghost" id="retry">← Voltar</button></form>`, () => {
      $('#rjForm').onsubmit = e => { e.preventDefault(); send('player:rejoin', { rejoin: $('#rjc').value }, joined); };
      $('#retry').onclick = () => { joinStep = { kind: 'form' }; render(); };
    });
  }
  if (roster.session.anonymous) {
    // questionário anónimo: não se pede o nome
    return set('anon', logo() + `<div class="middle"><div class="big-emoji wiggle">🕶️</div>
      <h1 style="font-size:1.6em">Questionário anónimo</h1>
      <p>Não precisas de dizer quem és: as tuas respostas não ficam associadas ao teu nome — nem o formador sabe quem respondeu o quê.</p>
      <button class="btn primary" id="anonGo" style="width:100%;font-size:1.15em">Entrar 🚀</button></div>`, () => {
      $('#anonGo').onclick = () => { Sound.init(); send('player:join', { name: '' }, joined); };
    });
  }
  set('form' + (joinStep.msg || ''), logo() + `<form class="middle" id="joinForm" autocomplete="off">
      ${joinStep.msg ? '' : '<div class="big-emoji wiggle">👋</div>'}
      <h1 style="font-size:1.6em">Escreve o teu nome completo</h1>
      <input class="search" id="nm" name="nome" placeholder="Nome completo" maxlength="80" autocapitalize="words" enterkeyhint="go" required value="${esc(typed)}">
      ${joinStep.msg ? `<p class="join-err" role="alert">⚠️ ${esc(joinStep.msg)}</p>` : ''}
      <button class="btn primary" style="width:100%;font-size:1.15em">Entrar 🚀</button>
      <button type="button" class="btn ghost" id="rj" style="font-size:.9em">Mudei de telemóvel: tenho um código de reentrada</button>
    </form>`, () => {
    const nm = $('#nm');
    nm.oninput = () => typed = nm.value;
    $('#joinForm').onsubmit = e => { e.preventDefault(); typed = nm.value.trim(); if (typed) join(); };
    $('#rj').onclick = () => { joinStep = { kind: 'rejoin' }; render(); };
    setTimeout(() => nm.focus(), 50);
  });
}

// só redesenha quando algo muda (evita cintilar)
function set(key, html, bind) {
  if (key === lastKey) return;
  closeZoom();   // outra pergunta ou outra fase: fecha a imagem ampliada
  lastKey = key; app.innerHTML = html; bind && bind();
}
// Imagem da pergunta: num telemóvel fica pequena (e a página não deixa ampliar com dois dedos).
// Tocar nela abre-a em grande, no tamanho real (até 3 × a largura do ecrã): desliza-se para ver o resto e fecha-se no ✕.
// A dica «toca para ampliar» só aparece quando a imagem está mesmo reduzida.
const qimgHtml = src => `<img class="qimg" src="${esc(src)}" alt=""><div class="qimg-hint" hidden>🔍 Toca na imagem para a ver em grande</div>`;
function closeZoom() { const z = document.getElementById('imgZoom'); if (z) z.remove(); }
document.addEventListener('load', e => {
  const im = e.target;
  if (im && im.matches && im.matches('img.qimg') && im.naturalWidth > im.clientWidth * 1.15 && im.nextElementSibling) im.nextElementSibling.hidden = false;
}, true);
document.addEventListener('click', e => {
  const im = e.target && e.target.closest && e.target.closest('img.qimg');
  if (!im) return;
  closeZoom();
  const z = document.createElement('div'); z.id = 'imgZoom'; z.className = 'zoom-ov';
  const exOn = !!(state && state.session && state.session.phase === 'exam');   // avaliação: o relógio continua à vista
  z.innerHTML = `<div class="zoom-top">${exOn ? '<b class="ex-clock" data-exclock></b>' : ''}<span>Desliza para ver a imagem toda</span><button class="zoom-x" aria-label="Fechar">✕</button></div><div class="zoom-sc"><img alt=""></div>`;
  const big = z.querySelector('.zoom-sc img');
  const fit = () => { const W = z.querySelector('.zoom-sc').clientWidth; big.style.width = Math.round(Math.max(W, Math.min(big.naturalWidth, W * 3))) + 'px'; };
  big.onload = fit; big.src = im.getAttribute('src');
  document.body.appendChild(z);
  if (big.complete && big.naturalWidth) fit();
  z.querySelector('.zoom-x').onclick = closeZoom;
});

function header() {
  const m = state.me;
  if (state.session.settings.anonymous) return `<div class="bar"><span class="avatar sm" style="background:#334155">🕶</span><span class="name">Anónimo</span>${m.score == null ? '' : `<span class="score" id="score">${m.score} pts</span>`}</div>`;
  return `<div class="bar">${avatar(m, 'sm')}<span class="name">${esc(m.name)}</span>${m.team ? `<span class="team-chip" style="--tc:${m.team.color}" title="Equipa ${esc(m.team.name)}">${m.team.emoji}</span>` : ''}${m.score == null ? '' : `<span class="score" id="score">${m.score} pts</span>`}</div>`;
}
// cartão da equipa (sala de espera, ranking e fim)
function teamCard(big, lobby) {
  const m = state.me, t = m.team; if (!t) return '';
  const pos = m.teamPosition && !lobby ? `<div style="font-size:${big ? 1.5 : 1.2}em;margin-top:4px">${m.teamPosition <= 3 ? ['🥇', '🥈', '🥉'][m.teamPosition - 1] : '🏅'} <b>${m.teamPosition}º</b> lugar de ${m.teamOf}${m.teamScore != null ? ` · ${m.teamScore} pts` : ''}</div>` : '';
  return `<div class="team-card pop-in" style="--tc:${t.color}"><div class="team-name">${t.emoji} Equipa ${esc(t.name)}</div>
    ${lobby ? `<div class="team-mates">${m.teammates && m.teammates.length ? 'com ' + m.teammates.map(esc).join(', ') : 'Por agora estás sozinho(a) nesta equipa'}</div>` : ''}${lobby && m.isRep ? `<div class="team-mates">🎤 És o representante: ${state.session.settings.repRotate === false ? 'respondes tu pela equipa' : 'começas tu a responder pela equipa'}</div>` : ''}${pos}</div>`;
}

let prevPhase = '';
function renderGame() {
  renderGameInner();
  const sc = $('#score'); if (sc && state.me.score != null) sc.textContent = state.me.score + ' pts';
}
function renderGameInner() {
  const s = state.session, ph = s.phase;
  const pk = ph + s.qIndex;
  const changed = pk !== prevPhase; prevPhase = pk;
  if (ph === 'lobby' && needPhotoStep()) return renderPhotoStep();
  if (ph === 'exam') { stopCamera(); return renderExam(); }
  clearInterval(exClock); clearInterval(exPollT); examFlush = null; exOverlay(''); exLocked = false;
  document.body.classList.remove('exam-on'); document.documentElement.style.scrollPaddingTop = '';
  if (ph !== 'lobby') stopCamera();
  if (ph === 'lobby') {
    if (s.settings.anonymous) return set('lobby-anon' + s.id, header() + `<div class="middle"><div class="big-emoji bounce">🕶️</div><h1>Estás dentro! 🎉</h1>
      <p>Participas de forma <b>anónima</b>.<br>Olha para o ecrã do formador — o questionário vai começar<span class="dots"></span></p></div>`);
    return set('lobby' + s.id + state.me.studentId + (state.me.photo || '') + JSON.stringify([state.me.team, state.me.teammates, state.me.isRep]), header() + `<div class="middle">${avatar(state.me, 'xl bounce')}<h1>Olá, ${esc(state.me.name.split(' ')[0])}! 🎉</h1>${teamCard(true, true)}<p style="margin:4px 0 0;opacity:.85">📝 ${esc(s.quizTitle)}</p><p>Estás dentro. Olha para o ecrã do formador.<br>${s.settings.final ? 'A avaliação vai começar' : 'O jogo vai começar'}<span class="dots"></span></p>
      <button class="btn ghost" id="notMe" style="margin-top:10px">Não sou ${esc(state.me.name)}</button></div>`, () => {
      $('#notMe').onclick = () => send('player:leave', res => {
        if (res && res.error) return toast(res.error, 4500);
        store(null); state = null; joinStep = { kind: 'form' }; typed = ''; lastKey = ''; render();
      });
    });
  }
  const timedMode = s.settings.mode !== 'manual'; // por tempo ou totalmente automático
  const showRank = s.settings.rankEach;
  if (ph === 'ready') {
    set('ready' + s.qIndex, header() + qmeta() + `<div class="middle"><h1 class="slide-up">Prepara-te! 🧠</h1>
      ${state.question.hidden ? onScreenNote : `<div class="qtext pop-in" style="width:100%">${esc(state.question.text)}</div>`}
      <div class="ready-n" id="rn">3</div></div>`);
    const end = performance.now() + state.remainingMs - Math.max(0, Date.now() - (state.__at || Date.now()));
    const tick = () => { const el = $('#rn'); if (!el) return; el.textContent = Math.max(1, Math.ceil((end - performance.now()) / 1000)); if (end > performance.now()) timerRaf = requestAnimationFrame(tick); };
    tick();
    return;
  }
  if (ph === 'question') {
    const q = state.question;
    if (q.type === 'potato') return renderPotato(s);
    if (state.answered && q.type === 'hangman') {
      const h = state.hang || { wrong: 0, mask: '' };
      return set('sent' + s.qIndex, header() + qmeta() + `<div class="middle"><div class="hm-wrap">${hangmanSvg(h.wrong, q.maxWrong, h.solved)}</div>
        <h1>${h.solved ? `Acertaste${h.wrong ? ` com ${h.wrong} erro${h.wrong > 1 ? 's' : ''}` : ' sem erros'}! 🎉` : 'Não foi desta…'}</h1>${hangWordHtml(h.mask)}
        <p>${h.solved ? 'Boa! Aguarda pelos outros' : 'Olha para o ecrã: a palavra vai ser revelada'}<span class="dots"></span></p></div>`);
    }
    if (state.answered && (q.type === 'guess')) {
      const g = state.guess || { tries: [] };
      return set('sent' + s.qIndex, header() + qmeta() + `<div class="middle"><div class="big-emoji pop-in">${g.solved ? '🎉' : '😵'}</div>
        <h1>${g.solved ? `Acertaste à ${g.tries.length}ª!` : 'Não foi desta…'}</h1>${guessBoardHtml(q, g.tries, '', false, g.tries.length - 1)}
        <p>${g.solved ? 'Boa! Aguarda pelos outros' : 'Olha para o ecrã: a palavra vai ser revelada'}<span class="dots"></span></p></div>`);
    }
    if (state.answered && q.type !== 'cross') {
      const revealLater = (s.settings.revealMode || 'each') !== 'each';
      const t = q.multi ? 'multi' : q.type || 'mc', mineV = t === 'mc' || t === 'tf' ? state.myOption : state.myValue;
      return set('sent' + s.qIndex, header() + qmeta() + `<div class="middle"><div class="big-emoji pop-in">${revealLater || isOpinion(q) ? '✅' : '🤞'}</div><h1>Resposta enviada!</h1>
        ${t === 'mc' || t === 'tf' ? `<div class="ans opt-${state.myOption}" style="min-height:auto;width:100%"><span class="letter">${LETTERS[state.myOption]}</span>${esc(q.options[state.myOption] || '')}</div>` : `<div class="correct-box" style="width:100%">${answerSummary(q, mineV)}</div>`}
        <p>${revealLater || isOpinion(q) || t === 'open' ? 'Aguarda a próxima pergunta' : 'Vamos ver se acertaste'}<span class="dots"></span></p></div>`);
    }
    const t = q.type || 'mc';
    // palavras cruzadas no modo do representante: os colegas veem a grelha da equipa a ser preenchida (só ver)
    const cwTeam = t === 'cross' && state.rep && !state.rep.me;
    const w = cwTeam ? null : answerWidget(q, t === 'cross' ? state.myValue : null, false);
    const hint = { mc: '👆 Escolhe a tua resposta', tf: '👆 Verdadeiro ou falso?', scale: '👆 Escolhe de 1 a 5', fill: '✏️ Completa os espaços', open: '✍️ Escreve a tua resposta',
      cloud: `☁️ Escreve até ${q.words || 3} palavra${(q.words || 3) > 1 ? 's' : ''}`, rank: '🔢 Toca nas opções pela ordem: 1º, 2º, 3º…', scramble: '🔤 Toca nas letras pela ordem para formar a palavra', guess: `🟩 Adivinha a palavra de ${q.len} letras`, hangman: '🪢 Escolhe letras — cada erro e o boneco perde uma peça!', cross: '✏️ Toca numa pista (ou numa casa) e escreve a palavra', number: '🔢 Escolhe o número', match: '🔗 Para cada item, toca na letra certa', spot: (q.spots || 1) > 1 ? `🎯 Encontra os ${q.spots} sítios na imagem` : '🎯 Toca no sítio certo da imagem' }[t];
    if (cwTeam) set('cwt' + s.qIndex + JSON.stringify([state.myValue, state.rep.name, state.myFin]), header() + qmeta() + `${q.hidden ? onScreenNote : `<div class="qtext">${esc(q.text)}</div>`}
      ${timedMode ? '<div class="timebar"><div id="tb"></div></div>' : ''}${crossTeamHtml(q, state.myValue, state.rep.name, state.myFin)}`);
    else set('q' + s.qIndex, header() + qmeta() + `${q.hidden ? onScreenNote : t === 'fill' && q.parts ? '' : `<div class="qtext slide-up">${esc(q.text)}</div>`}${q.image && t !== 'spot' && t !== 'hangman' ? qimgHtml(q.image) : ''}
      ${timedMode ? '<div class="timebar"><div id="tb"></div></div>' : `<p class="center" style="margin:10px 0;opacity:.85">${hint}</p>`}
      ${w.html}`, () => {
      w.bind((value, btn, meta, done) => {
        // palavras cruzadas: guarda sem sair da grelha (o widget mostra o estado e continua a deixar escrever)
        if (done) return send('player:answer', { value, meta }, res => { if (!(res && res.error) && state) { state.answered = true; state.myValue = value; } done(res || {}); });
        $$('#app button').forEach(x => x.disabled = true);
        send('player:answer', { value, meta }, res => {
          if (res && res.error) { toast(res.error); $$('#app button').forEach(x => x.disabled = false); return; }
          Sound.play('sent'); navigator.vibrate && navigator.vibrate(40);
          state.answered = true; if ((t === 'mc' && !q.multi) || t === 'tf') state.myOption = value; else state.myValue = value; render();
        });
      });
    });
    if (!timedMode) return;
    if (state.qPaused) { const tb = $('#tb'); if (tb) tb.style.transform = `scaleX(${state.remainingMs / (q.time * 1000)})`; return; }
    const end = performance.now() + state.remainingMs - Math.max(0, Date.now() - (state.__at || Date.now())), total = q.time * 1000;   // (desde que o estado chegou)
    const tick = () => { const tb = $('#tb'); if (!tb) return; const r = Math.max(0, end - performance.now()); tb.style.transform = `scaleX(${r / total})`; if (r > 0) timerRaf = requestAnimationFrame(tick); };
    tick();
    return;
  }
  // batata quente: no fim do jogo mostra como ficaram os grupos (o ranking vem a seguir, como nas outras perguntas)
  if ((ph === 'closed' || ph === 'reveal') && state.question && state.question.type === 'potato' && state.potato) {
    const P = state.potato, me = P.myGroup || {};
    return set('potend' + s.qIndex + ph, header() + qmeta() + `<div class="middle"><div class="big-emoji pop-in">🥔</div><h1>Fim da batata quente!</h1>
      <div class="pot-scores">${P.groups.map((g, i) => `<div class="${g.id === me.id ? 'me' : ''}"><span>${i + 1}.º ${g.emoji} ${esc(g.name)}</span><b>${g.score} pts</b></div>`).join('')}</div>
      <p>Aguarda<span class="dots"></span></p></div>`);
  }
  if (ph === 'closed') {
    if (!lastKey.startsWith('closed' + s.qIndex)) Sound.play('softEnd');
    return set('closed' + s.qIndex + state.answered, header() + qmeta() + `<div class="middle"><div class="big-emoji wiggle">${timedMode ? '⏰' : '🔒'}</div><h1>${timedMode ? 'Tempo esgotado!' : 'Respostas fechadas!'}</h1>
      <p>${state.answered ? 'A tua resposta foi registada ✅' : 'Não respondeste a tempo 😬'}<br>${s.settings.showPoll === false ? 'Aguarda' : '📊 Olha para o ecrã: vem aí a sondagem'}<span class="dots"></span></p></div>`);
  }
  if ((ph === 'reveal' || ph === 'leaderboard') && (s.settings.revealMode || 'each') !== 'each') {
    const atEnd = !!s.settings.revealEnd;
    return set('rv-hidden' + s.qIndex, header() + qmeta() + `<div class="middle"><div class="result none pop-in">
      <div class="big-emoji">${state.answered ? '📨' : '😴'}</div>
      <h2>${state.answered ? 'Resposta registada' : 'Sem resposta'}</h2>
      ${state.answered ? `<div class="correct-box">A tua resposta: ${state.myOption != null ? optLabel(state.question.options, state.myOption) : answerSummary(state.question, state.myValue)}</div>` : ''}
      <p style="margin-top:12px">${atEnd ? 'As respostas corretas são mostradas no fim do quiz. 🤫' : 'Nesta avaliação as respostas corretas não são mostradas.'}</p>
      </div><p>Aguarda a próxima pergunta<span class="dots"></span></p></div>`);
  }
  if (ph === 'leaderboard' && (state.board || []).length) {
    // ecrã próprio do ranking: a lista de toda a gente, com o boneco do formando a dançar na sua linha
    const m = state.me, mine = state.board.find(r => r.me) || {};
    set('lb' + s.qIndex + JSON.stringify(state.board.map(r => [r.pos, r.score])), header() + qmeta() + `<div class="lb-wrap">
      <h1 class="slide-up" style="margin:4px 0">🏆 Classificação</h1>
      ${m.team ? teamCard(false) : ''}
      <p class="lb-me-sum pop-in">Estás em <b>${ordinal(mine.pos)}</b> lugar${mine.score != null ? ` com <b>${mine.score}</b> pontos` : ''}${m.of ? ` · ${m.of} participantes` : ''}</p>
      ${boardHtml(true)}</div>`, () => { const me = $('.lb-row.me'); if (me) me.scrollIntoView({ block: 'center', behavior: 'smooth' }); });
    return;
  }
  if ((ph === 'reveal' || ph === 'leaderboard') && state.answered && (state.graded === false || state.wasCorrect == null)) {
    // escala (opinião) ou resposta livre por avaliar: não há certo/errado agora
    const q = state.question, sc = isOpinion(q);
    set('rev-neutral' + s.qIndex + ph, header() + qmeta() + `<div class="middle"><div class="result none pop-in">
      <div class="big-emoji">${q.type === 'cloud' ? '☁️' : q.type === 'rank' ? '🔢' : sc ? '⭐' : '📝'}</div><h2>${sc ? 'Obrigado pela tua opinião!' : 'Resposta registada'}</h2>
      <div class="correct-box">${answerSummary(q, state.myValue)}</div>
      ${sc ? '' : '<p style="margin-top:10px">O formador vai avaliar a tua resposta.</p>'}</div>${ph === 'leaderboard' ? rankBox() : ''}</div>`);
    return;
  }
  if (ph === 'reveal' || ph === 'leaderboard') {
    const q = state.question, t = q.type || 'mc';
    const cls = !state.answered ? 'none' : state.wasCorrect ? 'ok' : ((t === 'fill' || t === 'rank' || t === 'cross' || t === 'match' || t === 'spot') && state.right) || (t === 'number' && state.points > 0) ? 'part' : 'bad';
    const sol = state.solution || {};
    const solHtml = t === 'fill' ? `Palavras certas:<br>${(sol.blanks || []).map((w, i) => `${i + 1}. ${esc(w)}`).join('<br>')}`
      : t === 'open' ? `Resposta modelo:<br>${(sol.accepted || []).map(esc).join(' · ')}`
      : t === 'rank' ? `Ordem certa:<br>${(sol.order || []).map((o, k) => `${k + 1}. ${esc(o)}`).join('<br>')}`
      : t === 'number' ? `A resposta era:<br><b style="font-size:1.6em">${esc(String(sol.answer))}</b>${state.answered ? `<br><small>Escolheste ${esc(String(state.myValue))}</small>` : ''}`
      : t === 'match' ? `Ligações certas:<br>${(sol.pairs || []).map(p => `${esc(p.left)} → <b>${esc(p.right)}</b>`).join('<br>')}`
      : t === 'spot' ? `${(sol.zones || []).length > 1 ? 'Os sítios certos estão marcados' : 'A zona certa está marcada'} a verde:${spotHtml(q, state.myValue, sol.zones)}`
      : t === 'hangman' ? `A palavra era:<br><b style="font-size:1.4em;letter-spacing:.08em">${esc(String(sol.answer || '').toUpperCase())}</b>`
      : t === 'guess' ? `A palavra era:<br><b style="font-size:1.4em;letter-spacing:.08em">${esc(String(sol.answer || '').toUpperCase())}</b>`
      : t === 'scramble' ? `A palavra era:<br><b style="font-size:1.4em;letter-spacing:.08em">${esc(String(sol.answer || '').toUpperCase())}</b>`
      : t === 'cross' ? `Solução:<br>${(sol.words || []).map((w, k) => `${w.n}${w.dir === 'a' ? '→' : '↓'} ${esc(w.display.toUpperCase())} ${(state.myValue || [])[k] === w.word ? '✓' : '✗'}`).join('<br>')}`
      : `Resposta correta:<br>${(state.correct || []).map(i => optLabel(q.options, i)).join('<br>')}`;
    const key = 'rev' + s.qIndex + ph;
    const isNew = !lastKey.startsWith('rev' + s.qIndex);
    set(key, header() + qmeta() + `<div class="middle"><div class="result ${cls} ${isNew ? (state.wasCorrect ? 'pop-in' : 'shake') : ''}">
      <div class="big-emoji">${!state.answered ? '😴' : state.wasCorrect ? '🎉' : '😅'}</div>
      <h2>${!state.answered ? 'Sem resposta' : state.wasCorrect ? 'Certo!' : t === 'fill' && state.right ? `${state.right} de ${q.blanks} certas` : t === 'rank' && state.right ? `${state.right} de ${q.items.length} no lugar certo` : t === 'cross' && state.right ? `${state.right} de ${q.cross.words.length} palavras certas` : t === 'match' && state.right ? `${state.right} de ${q.lefts.length} ligações certas` : t === 'spot' && state.right ? `Encontraste ${state.right} de ${q.spots}` : t === 'number' && state.points > 0 ? 'Quase!' : 'Errado'}</h2>
      ${state.points ? `<div style="font-size:1.5em;font-weight:700">+${state.points} pontos</div>` : ''}
      ${!state.wasCorrect ? `<div class="correct-box">${solHtml}</div>` : ''}
      ${sol.explain ? `<p class="explain">💡 ${esc(sol.explain)}</p>` : ''}
      </div>${ph === 'leaderboard' ? rankBox() : ''}</div>`);
    if (isNew) { Sound.play(state.wasCorrect ? 'correct' : 'wrong'); if (state.wasCorrect) Confetti.burst(80); navigator.vibrate && navigator.vibrate(state.wasCorrect ? [40, 60, 40] : 200); }
    return;
  }
  if (ph === 'end') {
    const m = { ...state.me };
    // sem perguntas com resposta certa (ex.: inquérito de satisfação) não faz sentido mostrar pontos
    if (state.gradedTotal === 0) { m.score = null; m.position = null; m.correct = null; }
    // 🎓 avaliação final: sem pontos nem lugares, só a nota e quantas acertou (se o formador mostrar as respostas certas)
    const finCorrect = s.settings.final && m.score == null && m.correct != null;
    const isNew = !lastKey.startsWith('end');
    const podium = s.settings.finalPodium && m.position != null && m.position <= 5;
    const held = !!(state.exam && state.exam.held);
    set('end' + JSON.stringify([m.score, m.position, m.correct, m.teamPosition, (state.review || []).map(r => r.ok), state.grade, held]) + exEndKey(), header() + `<div class="middle">${podium ? `<div class="pop-in">${dancer(m, ['jump', 'disco', 'wave', 'sway', 'robot'][m.position - 1], ['#ffd93d', '#e5e7eb', '#f4a261', '#7dd3fc', '#c4b5fd'][m.position - 1], m.position === 1)}</div>` : s.settings.anonymous ? '<div class="big-emoji pop-in">🕶️</div>' : avatar(m, 'xl pop-in')}<h1>Terminou! 🏁</h1>
      ${m.score != null || m.position != null || state.grade != null || finCorrect ? `<div class="card" style="width:100%">
        ${m.score != null ? `<div style="font-size:2.4em;font-weight:700">${m.score} pts</div><div class="muted">${m.correct} de ${state.gradedTotal ?? s.total} respostas certas</div>` : ''}
        ${state.grade != null ? `<div class="grade-box pop-in">Nota<br><b class="${state.gradeScale === 'q' ? 'qual' : ''}">${String(state.grade).replace('.', ',')}${state.gradeScale === 100 ? '%' : ''}</b>${state.gradeScale === 20 ? '<small> / 20</small>' : ''}</div>` : ''}
        ${finCorrect ? `<div class="fin-correct">✅ ${m.correct} de ${state.gradedTotal ?? s.total} respostas certas</div>` : ''}
        ${m.position != null && (s.settings.finalPodium || showRank) ? `<div style="font-size:1.4em;margin-top:8px">${m.position <= 3 ? ['🥇', '🥈', '🥉'][m.position - 1] : '🏅'} ${m.position}º lugar</div>` : ''}</div>` : ''}
      ${m.team && m.teamPosition ? teamCard(true) : ''}
      ${state.exam ? exEndHtml() : ''}
      ${(state.board || []).length && m.position != null ? `<h2 style="margin:10px 0 0">🏆 Classificação final</h2>${boardHtml(false)}` : ''}
      ${state.review ? rvHtml() : ''}
      ${held ? '<p class="muted">⏳ A confirmar as tuas respostas…</p>' : (!state.review || !state.review.some(r => r.graded || r.ok != null)) && m.score == null ? `<div class="result none" style="margin-top:6px"><div class="big-emoji">📨</div><h2>Respostas enviadas!</h2>
        <p>Respondeste a ${state.answeredCount ?? 0} de ${s.total} perguntas. As tuas respostas foram registadas.</p></div>` : ''}
      <p>Obrigado por participares!</p></div>`);
    if (isNew) { Sound.play('fanfare'); Confetti.burst(200); }
  }
}
// 🎓 fim com as respostas certas: os números das perguntas com a cor do resultado (verde certa, laranja em parte,
// vermelho errada ou sem resposta); tocar num número mostra essa pergunta com a resposta certa e a que se deu (só ver)
let rvIdx = 0;
const rvCls = r => r.ok === true ? (r.credit != null && r.credit < 1 ? 'part' : 'ok') : r.ok === false || r.mine == null ? (r.mine != null && (r.right > 0 || r.credit > 0) ? 'part' : 'bad') : 'na';
const RV_TXT = { ok: '✅ Certa', part: '🟠 Em parte certa', bad: '❌ Errada', na: '📝 Sem resposta certa' };
const rvSolTxt = r => r.type === 'scale' ? '⭐ Escala de opinião' : r.type === 'cloud' ? '☁️ Nuvem de palavras' : r.type === 'number' ? '✅ ' + esc(String(r.solution.answer)) : r.type === 'match' ? '✅ ' + (r.solution.pairs || []).map(p => `${esc(p.left)} → ${esc(p.right)}`).join(' · ') : r.type === 'spot' ? '🎯 ' + ((r.solution.zones || []).length > 1 ? `${r.solution.zones.length} zonas marcadas na imagem` : 'Zona marcada na imagem') : r.type === 'scramble' || r.type === 'guess' || r.type === 'hangman' ? '✅ ' + esc(String(r.solution.answer || '').toUpperCase()) : r.type === 'cross' ? '✅ ' + (r.solution.words || []).map(w => `${w.n}${w.dir === 'a' ? '→' : '↓'} ${esc(w.display.toUpperCase())}`).join(' · ') : r.type === 'rank' ? ((r.solution.order || []).length ? '✅ ' + r.solution.order.map((o, k) => `${k + 1}. ${esc(o)}`).join(' · ') : '🔢 Ranking de opinião') : r.type === 'fill' ? '✅ ' + (r.solution.blanks || []).map(esc).join(' · ') : r.type === 'open' ? '📝 Validada pelo formador' + ((r.solution.accepted || []).length ? ' · modelo: ' + r.solution.accepted.map(esc).join(' · ') : '') : '✅ ' + r.correct.map(k => optLabel(r.options, k)).join(' | ');
function rvHtml() {
  const R = state.review, n = R.length; rvIdx = Math.max(0, Math.min(n - 1, rvIdx));
  const r = R[rvIdx], c = rvCls(r), cnt = k => R.filter(x => rvCls(x) === k).length;
  const mc = !r.type || r.type === 'mc' || r.type === 'tf';
  const opts = mc ? `<div class="rv-opts">${(r.options || []).map((o, k) => { const good = (r.correct || []).includes(k), mine = Array.isArray(r.mine) ? r.mine.includes(k) : r.mine === k;
    return `<div class="rv-opt ${good ? 'good' : mine ? 'wrong' : ''}"><span class="letter">${LETTERS[k]}</span><span class="t">${esc(o)}</span>${good ? '<b>✓ certa</b>' : ''}${mine ? `<i>${good ? '· a tua' : '✗ a tua'}</i>` : ''}</div>`; }).join('')}</div>` : '';
  const img = r.image && r.type !== 'spot' ? qimgHtml(r.image) : r.type === 'spot' && r.image ? spotHtml({ image: r.image, spots: (r.solution.zones || []).length }, Array.isArray(r.mine) ? r.mine : [], r.solution.zones) : '';
  return `<div id="rvBox" style="width:100%"><h2 style="margin:12px 0 2px">As respostas corretas</h2>
    <p class="rv-tip">Toca num número para ver a pergunta.</p>
    <div class="ex-chips rv-chips">${R.map((x, i) => `<button class="ex-chip rv-${rvCls(x)} ${i === rvIdx ? 'cur' : ''}" data-rv="${i}">${i + 1}</button>`).join('')}</div>
    <div class="rv-legend">${['ok', 'part', 'bad', 'na'].filter(k => cnt(k)).map(k => `<span class="rv-${k}"><i></i>${cnt(k)} ${{ ok: cnt(k) === 1 ? 'certa' : 'certas', part: 'em parte', bad: cnt(k) === 1 ? 'errada' : 'erradas', na: 'sem resposta certa' }[k]}</span>`).join('')}</div>
    <div class="rv-card rv-${c}">
      <div class="qmeta"><span>Pergunta ${rvIdx + 1} de ${n}</span><span class="rv-badge">${r.mine == null && c !== 'na' ? '❌ Não respondeste' : RV_TXT[c]}</span></div>
      ${r.text ? `<div class="qtext">${esc(r.text)}</div>` : ''}${img}
      ${mc ? opts + (r.mine == null ? '<p class="rv-m">Não respondeste a esta pergunta.</p>' : '')
        : `<div class="rv-box good"><small>Resposta certa</small><div>${rvSolTxt(r)}</div></div>
           <div class="rv-box ${c}"><small>A tua resposta</small><div>${r.mine == null ? 'Não respondeste' : esc(r.mineText || '')} ${c === 'ok' ? '✓' : c === 'na' ? '' : c === 'part' ? '' : '✗'}</div></div>`}
      ${r.solution && r.solution.explain ? `<p class="explain">💡 ${esc(r.solution.explain)}</p>` : ''}
    </div></div>`;
}
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-rv]'); if (!b || !state || !state.review) return; rvIdx = +b.dataset.rv; const box = $('#rvBox'); if (box) box.outerHTML = rvHtml(); });
const ordinal = n => n + '.º';
// lista da classificação; dance = o formando aparece como boneco a dançar na sua linha
function boardHtml(dance) {
  return `<div class="lb-list">${state.board.map((r, i) => `<div class="lb-row ${r.me ? 'me' : ''} slide-up" style="animation-delay:${Math.min(i, 15) * 40}ms">
    <span class="lb-pos">${r.pos <= 3 ? ['🥇', '🥈', '🥉'][r.pos - 1] + ' ' : ''}${ordinal(r.pos)}</span>
    ${r.me && dance ? `<div class="lb-dancer">${dancer({ ...state.me, photo: r.photo || state.me.photo }, r.pos === 1 ? 'jump' : 'disco', '#7c3aed', r.pos === 1)}</div>` : avatar(r, 'sm')}
    <span class="lb-name">${esc(r.name)}${r.me ? ' <small>(tu)</small>' : ''}</span>
    ${r.score != null ? `<span class="lb-pts">${r.score} pts</span>` : ''}</div>`).join('')}</div>`;
}
function rankBox() {
  const m = state.me;
  if (m.team) return teamCard(false) + (m.position ? `<p style="margin:6px 0 0;opacity:.85">Tu: ${m.position}º lugar de ${m.of}</p>` : '');
  return m.position <= 5
    ? `<div class="pop-in" style="display:flex;align-items:center;gap:12px">${dancer(m, 'wave', '#ffd93d', m.position === 1)}<p style="font-size:1.3em;margin:0">Estás no <b>Top 5</b>!<br><b style="font-size:1.6em">${m.position}º</b> lugar 🎉</p></div>`
    : `<p style="font-size:1.2em">Estás em <b>${m.position}º</b> lugar de ${m.of}</p>`;
}
// ---------- Fotografia opcional (depois do nome, antes da sala de espera) ----------
let photo = { step: 'ask', data: null, stream: null, fallback: false };
const photoKey = () => 'aq_photo_' + state.session.id + '_' + state.me.studentId;
function needPhotoStep() {
  if (state.session.settings.anonymous) return false; // anónimo: sem fotografia
  if (state.me.photo) return false;            // já tem fotografia (do formador ou tirada agora)
  try { if (localStorage.getItem(photoKey())) return false; } catch {}
  return photo.step !== 'done';
}
function photoDone() { stopCamera(); photo.step = 'done'; try { localStorage.setItem(photoKey(), '1'); } catch {} lastKey = ''; render(); }
function stopCamera() { if (photo.stream) { photo.stream.getTracks().forEach(t => t.stop()); photo.stream = null; } }

async function startCamera() {
  photo.step = 'camera'; photo.fallback = false; lastKey = ''; render();
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('sem câmara');
    photo.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 720 } }, audio: false });
    const v = $('#cam'); if (!v) return stopCamera();
    v.srcObject = photo.stream; await v.play().catch(() => {});
    $('#shoot').disabled = false;
  } catch (e) {
    // sem permissão ou ligação sem HTTPS: usa a câmara do telemóvel através do seletor de ficheiros
    photo.fallback = true; lastKey = ''; render();
  }
}
function capture() {
  const v = $('#cam'); if (!v || !v.videoWidth) return;
  const size = 360, m = Math.min(v.videoWidth, v.videoHeight);
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d');
  g.translate(size, 0); g.scale(-1, 1); // igual ao que a pessoa vê (espelho)
  g.drawImage(v, (v.videoWidth - m) / 2, (v.videoHeight - m) / 2, m, m, 0, 0, size, size);
  photo.data = c.toDataURL('image/jpeg', 0.85);
  stopCamera(); Sound.play('sent'); photo.step = 'preview'; lastKey = ''; render();
}
// escolher uma fotografia guardada no telemóvel/computador (galeria / ficheiros)
const galleryBtn = (id, label, cls = 'btn ghost') => `<label class="${cls}" style="text-align:center;${cls === 'btn' ? 'width:100%' : ''}">${label}<input type="file" accept="image/*,.heic,.heif" id="${id}" hidden></label>`;
function bindFile(id) {
  const inp = $('#' + id); if (!inp) return;
  inp.onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { photo.data = await resizeImage(f, 360); }
    catch { e.target.value = ''; return toast('Não foi possível abrir esta imagem. Experimenta outra fotografia.', 4500); }
    stopCamera(); photo.step = 'preview'; lastKey = ''; render();
  };
}
function renderPhotoStep() {
  const name = esc(state.me.name.split(' ')[0]);
  if (photo.step === 'ask') {
    return set('ph-ask', header() + `<div class="middle">
      <div class="ph-demo">${dancer(state.me, 'wave', '#ffd93d')}</div>
      <h1 style="font-size:1.5em">Olá, ${name}! Queres pôr a tua fotografia?</h1>
      <p>Assim o teu boneco aparece com a tua cara em vez das iniciais. É opcional e só é usada nesta sessão.</p>
      <button class="btn primary" id="phYes" style="width:100%">📷 Tirar fotografia</button>
      ${galleryBtn('phGal', '📁 Escolher da galeria', 'btn')}
      <button class="btn ghost" id="phNo">Agora não</button></div>`, () => {
      $('#phYes').onclick = () => { Sound.init(); startCamera(); };
      bindFile('phGal');
      $('#phNo').onclick = photoDone;
    });
  }
  if (photo.step === 'camera') {
    if (photo.fallback) {
      return set('ph-fb', header() + `<div class="middle"><div class="big-emoji">📷</div>
        <h1 style="font-size:1.4em">Abre a câmara do telemóvel</h1>
        <p>Não foi possível usar a câmara dentro da página. Toca no botão para tirar a fotografia com a câmara do telemóvel.</p>
        <label class="btn primary" style="width:100%;text-align:center">📸 Abrir câmara<input type="file" accept="image/*,.heic,.heif" capture="user" id="phFile" hidden></label>
        ${galleryBtn('phGal', '📁 Escolher da galeria', 'btn')}
        <button class="btn ghost" id="phNo">Continuar sem fotografia</button></div>`, () => {
        bindFile('phFile'); bindFile('phGal');
        $('#phNo').onclick = photoDone;
      });
    }
    return set('ph-cam', header() + `<div class="middle">
      <h1 style="font-size:1.3em">Centra a cara no círculo</h1>
      <div class="cam-frame"><video id="cam" playsinline muted autoplay></video><div class="cam-ring"></div></div>
      <button class="btn primary shoot" id="shoot" disabled>📸 Tirar</button>
      ${galleryBtn('phGal', '📁 Escolher da galeria')}
      <button class="btn ghost" id="phNo">Continuar sem fotografia</button></div>`, () => {
      $('#shoot').onclick = capture;
      bindFile('phGal');
      $('#phNo').onclick = photoDone;
    });
  }
  if (photo.step === 'preview') {
    return set('ph-prev' + photo.data.length, header() + `<div class="middle">
      <h1 style="font-size:1.4em">Assim vais aparecer</h1>
      <div class="prev-row">
        <img class="prev-circle pop-in" src="${photo.data}" alt="A tua fotografia">
        <div class="retake-col">
          <button class="btn ghost retake" id="phAgain">🔄<br>Repetir</button>
          ${galleryBtn('phGal', '📁<br>Galeria', 'btn ghost retake')}
        </div>
      </div>
      <div class="ph-demo small">${dancer({ name: state.me.name, photo: photo.data }, 'disco', '#7dd3fc')}</div>
      <button class="btn primary" id="phUse" style="width:100%">✅ Usar esta fotografia</button>
      <button class="btn ghost" id="phNo">Não quero fotografia</button></div>`, () => {
      $('#phAgain').onclick = startCamera;
      bindFile('phGal');
      $('#phNo').onclick = () => { photo.data = null; photoDone(); };
      $('#phUse').onclick = () => {
        $('#phUse').disabled = true;
        send('player:photo', photo.data, res => {
          if (res && res.error) { $('#phUse').disabled = false; return toast(res.error, 4000); }
          Sound.play('pop'); photoDone();
        });
      };
    });
  }
}

// ---------- Modo tempo total: todas as perguntas, ao seu ritmo ----------
// A avaliação só fecha quando acaba o tempo (ou quando o formador a termina): até lá, mesmo depois de entregar, volta-se
// a qualquer pergunta e muda-se a resposta. O relógio está sempre à vista (barra fixa no topo).
let exIdx = 0, exConfirm = false, exClock = null, exWarned = false, exEndFlushed = false;
let exGen = 0, exLocked = false, exReturned = '', exPollT = null;
// tempo que passou desde um instante (pt = performance.now() e wall = Date.now() desse instante). Com o ecrã bloqueado o
// telemóvel adormece e o relógio interno do browser pode parar (ao acordar, o relógio da avaliação mostrava tempo a mais);
// o relógio da hora do telemóvel não para, mas pode ser acertado para trás. Conta o maior dos dois. Se a hora do telemóvel
// saltar para a frente, o relógio chega a 0:00 cedo demais, pergunta ao servidor e continua (exLock → exResync).
const sinceMs = (pt, wall) => Math.max(0, performance.now() - pt, Date.now() - wall);
// relógio do servidor (para datar as respostas guardadas sem rede)
let srvClock = null;
const serverNow = () => srvClock ? srvClock.now + sinceMs(srvClock.at, srvClock.wall) : Date.now();

// ---------- nada se perde: fila de respostas neste telemóvel ----------
// Cada resposta (e cada alteração) fica logo guardada neste telemóvel e segue para o servidor. Sem rede, fica na fila
// (sobrevive a recarregar a página) e é enviada quando a ligação volta — até a que foi dada antes do fim do tempo, se
// a rede só voltar depois. O que está a meio numa pergunta (ex.: espaços por preencher) também fica guardado aqui.
//   p: respostas por enviar { pergunta: { v: valor, m: sinais de escrita, t: hora do servidor, n: nº de ordem } }
//   d: rascunhos (o que está no ecrã e ainda não foi guardado)
const EXK = 'aq_ex:';
let exBox = null, exBoxKey = '', exReady = false, exSent = {}, exRetryT = null, exLastSent = {}, exLost = 0;
function exBoxFor(sid, stu) {
  const k = EXK + sid + ':' + stu;
  if (exBoxKey !== k) {
    exBoxKey = k; exBox = null; exSent = {}; exLastSent = {}; exLost = 0;
    try { exBox = JSON.parse(localStorage.getItem(k) || 'null'); } catch {}
    if (!exBox || typeof exBox !== 'object') exBox = {};
    exBox.p = exBox.p || {}; exBox.d = exBox.d || {}; exBox.n = exBox.n || 0;
    // caixas de outras avaliações: fora (as que ainda tinham respostas por enviar ficam 2 dias)
    try { for (let i = localStorage.length - 1; i >= 0; i--) { const o = localStorage.key(i); if (!o || !o.startsWith(EXK) || o === k) continue;
      const b = JSON.parse(localStorage.getItem(o) || 'null'); if (!b || !Object.keys(b.p || {}).length || Date.now() - (b.ts || 0) > 2 * 864e5) localStorage.removeItem(o); } } catch {}
  }
  return exBox;
}
function exSaveBox() { if (!exBoxKey || !exBox) return; try { exBox.ts = Date.now(); localStorage.setItem(exBoxKey, JSON.stringify(exBox)); } catch {} }
const exPending = () => exBox ? Object.keys(exBox.p).length : 0;
const exSig = v => JSON.stringify(v ?? null);
// junta os sinais de escrita de duas gravações que ainda não chegaram ao servidor
function exMergeMeta(a, b) {
  if (!a) return b || null; if (!b) return a;
  const src = [b.pasteSource, a.pasteSource].find(x => x && x !== 'formatado') || b.pasteSource || a.pasteSource || null;
  return { pasted: a.pasted + b.pasted, keys: a.keys + b.keys, ms: a.ms + b.ms, typingMs: a.typingMs + b.typingMs, hidden: a.hidden + b.hidden, pasteSource: src };
}
// estado novo do servidor: o que ainda vai a caminho conta já como guardado
function exAdopt(s) {
  const box = exBoxFor(s.session.id, s.me.studentId), ex = s.exam;
  ex.srv = { ...ex.mine };
  for (const [i, e] of Object.entries(box.p)) ex.mine[i] = e.v;
  if (ex.ended && Object.keys(box.d).length) { box.d = {}; exSaveBox(); }   // acabou: os rascunhos já não contam
}
// só dá para guardar quando está completa (as outras ficam no telemóvel até lá)
function exSendable(q, v) {
  if (v == null) return false;
  if (q.type === 'fill') return Array.isArray(v) && v.length === q.blanks && v.some(Boolean);   // a meio também se guarda
  if (q.type === 'rank') return Array.isArray(v) && v.length === (q.items || []).length;
  if (q.type === 'match') return Array.isArray(v) && v.length === (q.lefts || []).length && v.some(x => x != null);
  return true;
}
// rascunho da pergunta i (o que está no ecrã); igual ao que está guardado ou vazio = não há rascunho
function exSetDraft(i, d) {
  if (!exBox || !state || !state.exam) return;
  const had = i in exBox.d;
  if (d == null || exSig(d) === exSig(state.exam.mine[i])) delete exBox.d[i]; else exBox.d[i] = d;
  if (had || i in exBox.d) exSaveBox();
}
// guarda a resposta da pergunta i: no telemóvel já, e no servidor logo que possível
function exCommit(i, v, meta, explicit) {
  if (!state || !state.exam || exLocked) return;
  const sig = exSig(v), prev = exBox.p[i];
  if (sig === exSig(state.exam.mine[i]) && (!prev || exSig(prev.v) === sig)) {
    if (prev && meta) { prev.m = exMergeMeta(prev.m, meta); exSaveBox(); }
  } else {
    exBox.p[i] = { v, m: exMergeMeta(prev && prev.m, meta), t: Math.round(serverNow()), n: ++exBox.n };
    state.exam.mine[i] = v;
  }
  exLastSent[i] = sig;
  delete exBox.d[i]; exSaveBox();
  exPush(i); exPatch();
  if (!explicit) return;
  Sound.play('sent'); navigator.vibrate && navigator.vibrate(30);
  exGen++;
  // passa sozinho para a próxima pergunta ainda sem resposta
  const nextFree = state.exam.questions.findIndex((_, k) => k > i && state.exam.mine[k] == null);
  if (nextFree >= 0) setTimeout(() => { if (exIdx === i && !exConfirm) { exIdx = nextFree; render(); } }, 350);
  render();
}
function exPushAll() { if (exBox) Object.keys(exBox.p).forEach(i => exPush(+i)); }
function exPush(i) {
  const e = exBox && exBox.p[i];
  if (!e || !exReady || !socket.connected || exSent[i] === e.n) return;
  if (!state || !state.session || exBoxKey !== EXK + state.session.id + ':' + state.me.studentId) return;
  exSent[i] = e.n;
  send('player:examAnswer', { q: i, value: e.v, meta: e.m || undefined, t: e.t }, res => {
    if (exSent[i] === e.n) delete exSent[i];
    // sem rede, sem resposta, ainda não identificado ou a avaliação a fechar neste instante: tenta outra vez
    if (res.net || res.closed === 'wait' || res.error === 'Não identificado') { exRetry(); exNet(); return; }
    const cur = exBox.p[i], same = cur && cur.n === e.n;
    if (same) delete exBox.p[i];
    if (res.error) {
      // o servidor não aceitou: volta ao que lá estava; o que estava no ecrã fica como rascunho neste telemóvel
      if (same && state && state.exam) {
        if (state.exam.srv[i] != null) state.exam.mine[i] = state.exam.srv[i]; else delete state.exam.mine[i];
        if (!res.closed && exBox.d[i] === undefined) exBox.d[i] = e.v;
      }
      if (res.closed) exLost++; else if (same) toast(res.error, 3500);
    } else if (state && state.exam) state.exam.srv[i] = e.v;
    exSaveBox(); exNet(); exPatch(); if (res.closed && state && state.session.phase === 'end') render();
    exMaybeDone();
  });
}
// fim da avaliação: o servidor só manda a nota e as respostas certas depois de este telemóvel ter enviado o que tinha
// na fila (ou ao fim de 30 s a tentar). Até lá, o ecrã do fim mostra a lista com o estado das perguntas.
let exDoneT = 0, exHeldT = 0;
function exMaybeDone() {
  const ex = state && state.exam;
  if (!ex || !ex.ended || !ex.held) { exHeldT = 0; return; }
  if (!exReady || !socket.connected) return;
  if (exPending()) { if (!exHeldT) exHeldT = Date.now(); if (Date.now() - exHeldT < 30000) return; }
  if (Date.now() - exDoneT < 4000) return;
  exDoneT = Date.now(); send('player:examDone', () => {});
}
function exRetry() { clearTimeout(exRetryT); exRetryT = setTimeout(() => { exRetryT = null; exPushAll(); if (exPending()) exRetry(); }, 3000); }
// espera que a fila esvazie (para entregar): ok = tudo no servidor
function exWhenSynced(cb, t0 = Date.now()) {
  if (!exPending()) return cb(true);
  if (!socket.connected || Date.now() - t0 > 10000) return cb(false);
  exPushAll(); setTimeout(() => exWhenSynced(cb, t0), 200);
}
// linha da ligação, por baixo do relógio (e no ecrã do fim)
function exNetHtml() {
  const n = exPending(), off = !socket.connected;
  if (off) return `<div class="ex-sync off">📵 <b>Sem ligação.</b> ${state && state.session.phase === 'end' ? `${n ? `${n === 1 ? 'Uma resposta está guardada' : n + ' respostas estão guardadas'} neste telemóvel e ${n === 1 ? 'é enviada' : 'são enviadas'}` : 'As tuas respostas estão guardadas e seguem'} assim que a ligação voltar. Não feches esta página.` : 'Continua a responder: fica tudo guardado neste telemóvel e é enviado quando a ligação voltar.'}</div>`;
  if (n) return `<div class="ex-sync">⏳ A enviar ${n === 1 ? 'uma resposta guardada' : n + ' respostas guardadas'} neste telemóvel…</div>`;
  return '';
}
function exNet() {
  const el = $('#exSync'); if (el) { const h = exNetHtml(); if (el.dataset.h !== h) { el.dataset.h = h; el.innerHTML = h; } }
  if (exLocked) exOverlay(exLockHtml());
  const es = $('#exEndSync'); if (es) { const h = exNetHtml(); if (es.dataset.h !== h) { es.dataset.h = h; es.innerHTML = h; } }
}
// sem rede: o que ia a caminho volta a ser enviado quando o telemóvel voltar a entrar
socket.on('disconnect', () => { exReady = false; exSent = {}; exNet(); });

// ecrã por cima de tudo quando o tempo acaba (até chegar o ecrã do fim)
function exOverlay(html) {
  let o = document.getElementById('exOver');
  if (!html) { if (o) o.remove(); return; }
  if (!o) { o = document.createElement('div'); o.id = 'exOver'; o.setAttribute('role', 'alert'); document.body.appendChild(o); }
  if (o.dataset.h !== html) { o.dataset.h = html; o.innerHTML = html; }
}
const exLockHtml = () => `<div class="big-emoji">⏰</div><h1>Acabou o tempo!</h1>${!socket.connected
  ? `<p>📵 Sem ligação. As tuas respostas estão guardadas neste telemóvel e vão ser enviadas assim que a ligação voltar.<br><b>Não feches esta página.</b></p>`
  : exPending() ? '<p>A guardar as tuas respostas…</p>' : '<p>As tuas respostas estão guardadas.</p>'}`;
function exLock() {
  if (exLocked) return;
  if (examFlush) examFlush();   // o que estava no ecrã
  exLocked = true; clearInterval(exPollT);
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  exPushAll(); exOverlay(exLockHtml());
  exResync();   // confirma com o servidor (se a hora do telemóvel estava adiantada, ainda há tempo e volta às perguntas)
}
// O telemóvel voltou a acender (ecrã desbloqueado, voltou à app, a rede voltou): pede o estado ao servidor para acertar
// o relógio. Depois de dormir, a ligação pode parecer ligada sem estar (e o browser só dá por isso ao fim de quase um
// minuto): se o servidor não responder em 5 s, volta a ligar já (o telemóvel volta a entrar sozinho, nada se perde).
let exSyncPt = -1e9, exSyncWall = 0;
function exResync() {
  if (!state || !state.session || state.session.phase !== 'exam' || !state.me) return;
  if (sinceMs(exSyncPt, exSyncWall) < 2000) return;
  exSyncPt = performance.now(); exSyncWall = Date.now();
  if (!socket.connected) return;   // já está a voltar a ligar sozinho (e o estado chega quando voltar a entrar)
  socket.timeout(5000).emit('player:sync', err => { if (err && socket.connected) { socket.disconnect(); socket.connect(); } });
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) exResync(); });
['pageshow', 'focus', 'online'].forEach(ev => window.addEventListener(ev, exResync));
// o formador deu mais tempo: volta a desenhar a pergunta (e a guardar sozinho)
function exUnlock() { exLocked = false; exOverlay(''); exGen++; setTimeout(() => { if (state && state.exam && !state.exam.ended) render(); }, 0); }

function exClockStart() {
  clearInterval(exClock);
  if (!state.exam || state.exam.ended) return;
  // o tempo que faltava quando o estado chegou, menos o que já passou desde então (mudar de pergunta volta a desenhar o
  // ecrã com o mesmo estado: sem isto, o relógio voltava atrás a cada mudança e a gravação antes do fim chegava tarde)
  // (o tempo que passou conta também o que o telemóvel esteve a dormir com o ecrã bloqueado: ver sinceMs)
  const rem0 = state.exam.remainingMs, pt0 = state.__pt != null ? state.__pt : performance.now(), wall0 = state.__at || Date.now();
  const left = () => rem0 - sinceMs(pt0, wall0);
  if (exLocked && left() > 1000) exUnlock();   // o formador deu mais tempo (ou a hora do telemóvel estava adiantada)
  const f = () => {
    const r = Math.max(0, left()), m = Math.floor(r / 60000), sec = Math.floor(r / 1000) % 60;
    $$('#exClock, [data-exclock]').forEach(el => { el.textContent = `⏳ ${m}:${String(sec).padStart(2, '0')}`; el.classList.toggle('hurry', r < 60000); });
    if (r < 60000 && r > 0 && !exWarned) { exWarned = true; toast('Falta menos de 1 minuto! ⏰', 3500); Sound.play('tock'); navigator.vibrate && navigator.vibrate(200); }
    // mesmo antes de acabar: guarda o que estiver por guardar na pergunta aberta (as respostas fecham no fim do tempo)
    if (r < 3000) { if (!exEndFlushed && examFlush && r > 0) { exEndFlushed = true; examFlush(); } } else exEndFlushed = false;
    if (r <= 0) exLock();
  };
  f(); exClock = setInterval(f, 250);
}
// estado de cada pergunta na avaliação, pelo que está guardado: 'full' (completa), 'part' (incompleta: palavras cruzadas
// com palavras por preencher, imagem com menos sítios do que os pedidos, palavra secreta ou forca começada — ou recomeçada —
// e por acabar, ou uma resposta a meio que ainda não dá para guardar) ou null (não respondida).
// final: no fim do tempo conta só o que ficou guardado.
function exStatus(i, final) {
  const ex = state.exam, q = ex.questions[i], v = ex.mine[i];
  const w = q.type === 'guess' ? (ex.guess || {})[i] : q.type === 'hangman' ? (ex.hang || {})[i] : null;
  if (w && !w.done && (w.retry || (w.tries || w.letters || []).length)) return 'part';
  const d = final || ex.ended || !exBox ? null : exBox.d[i];
  if (d != null && (v == null || !exSendable(q, d))) return 'part';
  if (v == null) return null;
  if (q.type === 'cross') return q.cross.words.every((wd, k) => String((Array.isArray(v) && v[k]) || '').length >= wd.len) ? 'full' : 'part';
  if (q.type === 'spot') return Array.isArray(v) && v.length / 2 >= (q.spots || 1) ? 'full' : 'part';
  if (q.type === 'fill' || q.type === 'match') return Array.isArray(v) && v.every(x => x != null && x !== '') ? 'full' : 'part';
  if (q.type === 'mc' && q.multi) return Array.isArray(v) && v.length >= q.multi ? 'full' : 'part';
  return 'full';
}
// o ícone (.ex-ico) é um círculo cheio, meio cheio ou vazio, desenhado no CSS (não depende da letra do telemóvel)
const EX_ST = { full: { one: 'Completa', many: 'completas' }, part: { one: 'Incompleta', many: 'incompletas' }, none: { one: 'Não respondida', many: 'não respondidas' } };
const exMetaTxt = i => { const ex = state.exam, q = ex.questions[i], w = q.type === 'guess' ? (ex.guess || {})[i] : q.type === 'hangman' ? (ex.hang || {})[i] : null, s = exStatus(i);
  const wait = exBox && exBox.p[i] ? ' · ⏳ a enviar' : '';
  return (w && w.retry && !w.done ? '🔄 recomeçada' : s === 'full' ? '✅ completa' : s === 'part' ? '🟠 incompleta' : '') + (s ? wait : ''); };
const exDoneTxt = () => { const ex = state.exam, n = ex.questions.length, done = Object.keys(ex.mine).length; return `<b>${done}/${n}</b><span class="ex-done-l"> respondidas</span>`; };
// barra fixa no topo: relógio, quantas respondidas e o estado da ligação
const exTop = () => `<div class="ex-top" id="exTop"><span id="exClock" class="ex-clock">⏳</span><span class="ex-done" id="exDone">${exDoneTxt()}</span><div id="exSync" class="ex-sync-box"></div></div>`;
// resumo (pílulas) + lista com o estado de cada pergunta; go = tocar numa pergunta volta a ela
function exListHtml(st, go) {
  const n = st.length, cnt = k => st.filter(s => s === k).length;
  const qLabel = q => esc(q.text || QTYPE_LABEL[q.type] || 'Pergunta');   // texto escondido nos telemóveis: o tipo
  const tag = go ? 'button' : 'div';
  return `<div class="ex-sum">${['full', 'part', 'none'].filter(k => cnt(k)).map(k => `<span class="ex-st st-${k}"><i class="ex-ico"></i>${cnt(k)} ${cnt(k) === 1 ? EX_ST[k].one.toLowerCase() : EX_ST[k].many}</span>`).join('')}</div>
    <div class="ex-list">${state.exam.questions.map((q, i) => `<${tag} class="ex-row st-${st[i]} ${go ? '' : 'ro'}" ${go ? `data-go="${i}" title="Voltar à pergunta ${i + 1}"` : ''}>
      <span class="ex-n">${i + 1}</span><span class="ex-t">${qLabel(q)}</span><span class="ex-st"><i class="ex-ico"></i>${EX_ST[st[i]].one}</span></${tag}>`).join('')}</div>
    ${cnt('full') === n ? '<p class="ex-tip">🎉 Todas as perguntas estão completas.</p>' : ''}`;
}
// no fim (ecrã «Terminou»): a lista com o estado de cada pergunta, como ficou guardada
function exEndHtml() {
  const st = state.exam.questions.map((_, i) => exStatus(i, true) || 'none');
  return `<div class="ex-review ex-final">${state.review ? '' : `<h2>📋 As tuas respostas</h2>${exListHtml(st, false)}`}
    <div id="exEndSync">${exNetHtml()}</div>${exLost ? `<p class="ex-tip">⚠️ ${exLost === 1 ? 'Uma resposta dada sem rede não chegou' : exLost + ' respostas dadas sem rede não chegaram'} a tempo de ser guardada${exLost === 1 ? '' : 's'}.</p>` : ''}</div>`;
}
const exEndKey = () => state.exam ? state.exam.questions.map((_, i) => exStatus(i, true) || 'none').join(',') + '|' + exPending() + '|' + exLost + '|' + socket.connected : '';
// iPhone (e alguns Android) com o teclado aberto, ou com zoom: o browser pode deslizar só a parte visível do ecrã, e a
// barra presa ao topo da página ficaria escondida por cima dela. A barra do relógio acompanha a parte visível.
const exVV = window.visualViewport;
function exFollow() {
  const t = document.getElementById('exTop'); if (!t || !exVV) return;
  const cur = +(t.dataset.ty || 0), base = t.getBoundingClientRect().top - cur;
  const ty = Math.max(0, Math.round(exVV.offsetTop - base));
  if (ty !== cur) { t.dataset.ty = ty; t.style.transform = ty ? `translateY(${ty}px)` : ''; }
}
if (exVV) { exVV.addEventListener('resize', exFollow); exVV.addEventListener('scroll', exFollow); window.addEventListener('scroll', exFollow, { passive: true }); }
// cores dos números, estado da pergunta aberta, contagem e ligação, sem voltar a desenhar a pergunta que está a ser respondida
function exPatch() {
  if (!state || !state.exam) return;
  exFollow();
  $$('.ex-chips .ex-chip[data-go]').forEach(b => { const k = +b.dataset.go, s = exStatus(k); b.classList.toggle('done', s === 'full'); b.classList.toggle('part', s === 'part'); });
  const ms = $('#exMetaSt'); if (ms) ms.textContent = exMetaTxt(exIdx);
  const dn = $('#exDone'); if (dn) dn.innerHTML = exDoneTxt();
  exNet();
}
// guarda o que está no ecrã (mudar de pergunta, sair da app, mesmo antes do fim, entregar)
let examFlush = null;
document.addEventListener('visibilitychange', () => { if (document.hidden && examFlush && state && state.session.phase === 'exam') { examFlush(); exSaveBox(); } });
window.addEventListener('pagehide', () => { if (examFlush && state && state.session.phase === 'exam') examFlush(); exSaveBox(); });
function renderExam() {
  const ex = state.exam, n = ex.questions.length;
  document.documentElement.style.scrollPaddingTop = '76px';   // o que ganha o foco não fica escondido debaixo do relógio
  document.body.classList.add('exam-on');
  if (exReturned && exReturned !== state.session.id) exReturned = '';
  const back = i => { exReturned = state.session.id; exConfirm = false; if (i != null) exIdx = i; send('player:unsubmit', () => {}); render(); };
  if (ex.submitted && !exReturned) {
    // entregue: a avaliação continua aberta até ao fim do tempo — o estado de cada pergunta; tocar numa volta a ela
    clearInterval(exPollT); examFlush = null;
    const st = ex.questions.map((_, i) => exStatus(i) || 'none');
    set('ex-sent' + st.join(','), header() + exTop() + `<div class="ex-review"><div class="ex-sent-h"><span class="big-emoji pop-in">📨</span><h1>Entregue!</h1></div>
      <p class="ex-tip">A avaliação continua aberta até o tempo acabar: podes voltar a qualquer pergunta e mudar a resposta. Toca numa pergunta para voltar a ela.</p>
      ${exListHtml(st, true)}
      <button class="btn ghost" id="exUnsubmit">✏️ Voltar às respostas</button></div>`, () => {
      $$('[data-go]').forEach(b => b.onclick = () => back(+b.dataset.go));
      $('#exUnsubmit').onclick = () => back();
    });
    exPatch(); return exClockStart();
  }
  if (exConfirm) {
    // antes de entregar: o estado de cada pergunta (completa, incompleta, não respondida); tocar numa volta a ela
    clearInterval(exPollT); examFlush = null;
    const st = ex.questions.map((_, i) => exStatus(i) || 'none');
    set('ex-confirm' + st.join(','), header() + exTop() + `<div class="ex-review"><h1>📨 Entregar as respostas?</h1>
      ${exListHtml(st, true)}
      ${st.every(s => s === 'full') ? '' : '<p class="ex-tip">Toca numa pergunta para voltar a ela.</p>'}
      <p class="ex-tip">A avaliação só termina quando o tempo acabar. Até lá, mesmo depois de entregar, podes voltar a qualquer pergunta e mudar a resposta.</p>
      <button class="btn primary" id="exSubmit" style="width:100%">✅ Entregar</button>
      <button class="btn ghost" id="exBack">← Voltar às perguntas</button></div>`, () => {
      $$('[data-go]').forEach(b => b.onclick = () => { exIdx = +b.dataset.go; exConfirm = false; render(); });
      $('#exBack').onclick = () => { exConfirm = false; render(); };
      const sb = $('#exSubmit');
      sb.onclick = () => {
        if (sb.disabled) return;
        if (!socket.connected) return toast('📵 Sem ligação. As respostas estão guardadas neste telemóvel: entrega quando a ligação voltar.', 4500);
        sb.disabled = true;
        exWhenSynced(ok => {
          if (!ok) { sb.disabled = false; return toast('Ainda há respostas por enviar. Verifica a rede e tenta outra vez.', 4000); }
          send('player:submit', res => {
            sb.disabled = false;
            if (res && res.error) return toast(res.error, 3500);
            exReturned = ''; exConfirm = false; if (state && state.exam) state.exam.submitted = true;
            Sound.play('fanfare'); render();
          });
        });
      };
    });
    exPatch(); return exClockStart();
  }
  exIdx = Math.max(0, Math.min(n - 1, exIdx));
  const q = ex.questions[exIdx];
  const ws = q.type === 'guess' ? (ex.guess || {})[exIdx] : q.type === 'hangman' ? (ex.hang || {})[exIdx] : null;   // palavra (adivinha, forca)
  // a resposta que aparece: o rascunho (o que estava no ecrã), senão a que está guardada
  const draft0 = exBox && exBox.d[exIdx] !== undefined ? exBox.d[exIdx] : undefined;
  const exW = answerWidget(q, draft0 !== undefined ? draft0 : ex.mine[exIdx], true);
  set('ex' + exIdx + '|' + ((ws && ws.retry) || 0) + '|' + exGen, header() + exTop() + `
    <div class="ex-chips">${ex.questions.map((_, i) => `<button class="ex-chip ${i === exIdx ? 'cur' : ''}" data-go="${i}">${i + 1}</button>`).join('')}</div>
    <div class="qmeta"><span>Pergunta ${exIdx + 1} de ${n}</span><span id="exMetaSt"></span></div>
    ${(q.type === 'fill' && q.parts) ? '' : `<div class="qtext">${esc(q.text)}</div>`}${q.image && q.type !== 'spot' && q.type !== 'hangman' ? qimgHtml(q.image) : ''}
    ${exW.html}
    ${exIdx < n - 1 ? `<button class="btn ghost ex-submit-link" id="exEnd">Entregar</button>` : `<div class="ex-nav"><button class="btn primary" id="exEnd">Rever e entregar ✅</button></div>`}`, () => {
    const at = exIdx, root = $('.ex-chips');
    // guarda o que está no ecrã, se mudou e já dá para guardar (senão fica só no telemóvel, como rascunho)
    const flush = examFlush = () => {
      if (!exW.draft || !state || !state.exam || exLocked) return;
      const d = exW.draft(), sig = exSig(d);
      exSetDraft(at, d);
      if (d != null && exSendable(q, d) && sig !== exSig(state.exam.mine[at]) && sig !== exLastSent[at]) exCommit(at, d, exW.takeMeta ? exW.takeMeta() : null, false);
    };
    const go = i => { flush(); exIdx = i; render(); };
    $$('[data-go]').forEach(b => b.onclick = () => go(+b.dataset.go));
    // entregar: primeiro guarda a pergunta aberta, para o resumo já mostrar o estado certo dela
    $$('#exEnd').forEach(b => b.onclick = () => { flush(); exConfirm = true; render(); });
    exW.bind((opt, btn, meta) => exCommit(at, opt, meta, true));
    // guardar sozinho: o que muda no ecrã fica logo como rascunho neste telemóvel e, quando se para de mexer
    // (pouco mais de 1 s), é guardado como resposta (se já der para guardar)
    clearInterval(exPollT);
    if (exW.draft) {
      let last = exSig(exW.draft()), changedAt = draft0 !== undefined ? Date.now() : 0;
      exPollT = setInterval(() => {
        if (!root.isConnected || exLocked) return clearInterval(exPollT);
        const d = exW.draft(), sig = exSig(d);
        if (sig !== last) { last = sig; changedAt = Date.now(); exSetDraft(at, d); exPatch(); return; }
        if (changedAt && Date.now() - changedAt >= 1200) { changedAt = 0; flush(); }
      }, 400);
    }
  });
  exPatch();
  exClockStart();
}

function renderFeedback(fb) {
  exOverlay(''); document.body.classList.remove('exam-on'); clearInterval(exPollT);
  const url = '/f/' + encodeURIComponent(fb.code), key = 'fbGo:' + fb.code + ':' + fb.at;
  let gone = false; try { gone = !!sessionStorage.getItem(key); } catch {}
  set('fb' + key + gone, `<div class="logo">🎯 <span>Quiz</span></div><div class="middle"><div class="big-emoji pop-in">💬</div>
    <h1>${esc(fb.title || 'Feedback da formação')}</h1>
    <p>${gone ? 'Se já respondeste, obrigado! Podes fechar esta página.' : 'A tua opinião é anónima e ajuda a melhorar a formação.'}</p>
    <a class="btn primary" id="fbGo" href="${url}" style="width:100%;text-align:center">💬 ${gone ? 'Abrir o questionário outra vez' : 'Responder ao questionário'}</a></div>`, () => {
    $('#fbGo').onclick = () => { try { sessionStorage.setItem(key, '1'); } catch {} };
    if (!gone) setTimeout(() => { try { sessionStorage.setItem(key, '1'); } catch {} if ($('#fbGo')) location.href = url; }, 1500);
  });
}
const isOpinion = q => { const t = (q && q.type) || 'mc'; return t === 'scale' || t === 'cloud' || (t === 'rank' && !q.ordered) || (t === 'mc' && !!q.poll); };
const optLabel = (opts, i) => opts && opts[i] ? `${LETTERS[i]}) ${esc(opts[i])}` : LETTERS[i];
const onScreenNote = `<div class="on-screen pop-in">👀 A pergunta e as opções estão no <b>ecrã do formador</b>.<br>Responde aqui com a letra.</div>`;

// Origem do texto colado, pelos metadados da área de transferência (versão HTML que acompanha o texto).
// Só guarda o nome da origem; o HTML em si nunca é enviado.
function pasteOrigin(html) {
  if (!html) return null;
  const h = html.toLowerCase();
  if (/data-start="\d+"[^>]*data-end="\d+"/.test(h) || h.includes('chatgpt') || h.includes('data-message-author-role') || h.includes('markdown prose')) return 'chatgpt';
  if (h.includes('gemini') || h.includes('model-response') || h.includes('markdown-main-panel')) return 'gemini';
  if (h.includes('claude.ai') || h.includes('font-claude') || h.includes('standard-markdown')) return 'claude';
  if (h.includes('copilot') || h.includes('cib-serp') || h.includes('ac-textblock')) return 'copilot';
  if (h.includes('perplexity')) return 'perplexity';
  if (h.includes('deepseek')) return 'deepseek';
  return 'formatado'; // copiado de uma página / app com formatação
}
// quantas vezes o formando saiu da app (mudou de separador/app) — usado nos sinais das respostas livres
let hiddenCount = 0;
document.addEventListener('visibilitychange', () => { if (document.hidden) hiddenCount++; });
// Desenha a forma de responder conforme o tipo. cur = resposta atual (modo tempo total).
// Devolve { html, bind(onAnswer) }; onAnswer(valor) recebe o índice, o número, as palavras ou o texto.
// avaliação final: palavra falhada (adivinha, forca) → «Recomeçar a palavra» (tentativas novas, a mesma palavra).
// Pode recomeçar-se até acabar o tempo; acertar depois de recomeçar vale metade.
const retryHtml = (exam, done, solved, rn) => !exam ? '' : done && !solved
  ? `<div class="w-retry"><p>Podes recomeçar esta palavra até acabar o tempo, com tentativas novas. Se acertares depois de recomeçar, vale metade.</p><button class="btn primary" id="wRetry">🔄 Recomeçar a palavra</button></div>`
  : !done && rn ? `<p class="w-retry-note">🔄 Recomeçaste esta palavra: se acertares, vale metade.</p>` : '';
const NET_WORD = '📵 Sem ligação: este jogo precisa de rede. Responde às outras perguntas e volta a esta quando a ligação voltar.';
function bindRetry(at) {
  const b = $('#wRetry'); if (!b) return;
  b.onclick = () => {
    if (b.disabled) return; b.disabled = true;
    send('player:retryWord', { q: at }, res => {
      b.disabled = false;
      if (!res || res.error) return toast(res && res.net ? NET_WORD : (res && res.error) || 'Erro', res && res.net ? 5000 : 3500);
      const q = state.exam.questions[at];
      if (q.type === 'hangman') (state.exam.hang ||= {})[at] = { letters: [], wrong: 0, mask: (q.shape || []).map(n => '_'.repeat(n)).join(' '), done: false, solved: false, retry: res.retry };
      else (state.exam.guess ||= {})[at] = { tries: [], done: false, solved: false, retry: res.retry, hint: res.hint || null };
      Sound.play('pop'); navigator.vibrate && navigator.vibrate(30);
      render();
    });
  };
}
function answerWidget(q, cur, exam) {
  const t = q.type || 'mc';
  if (t === 'scale') return {
    html: `<div class="scale-btns ${q.scaleTo === 10 ? 'ten' : ''}">${Array.from({ length: q.scaleTo === 10 ? 10 : 5 }, (_, i) => i + 1).map((n, i) => `<button class="ans opt-${i} pop-in ${cur === n ? 'sel' : cur != null ? 'unsel' : ''}" style="animation-delay:${i * 60}ms" data-v="${n}">${n}</button>`).join('')}</div>
      ${q.scaleMin || q.scaleMax ? `<div class="scale-labels"><span>1 = ${esc(q.scaleMin)}</span><span>${q.scaleTo === 10 ? 10 : 5} = ${esc(q.scaleMax)}</span></div>` : ''}`,
    bind: on => $$('.scale-btns .ans').forEach(b => b.onclick = () => on(+b.dataset.v, b)),
  };
  if (t === 'cloud') {
    const n = q.words || 3, vals = Array.isArray(cur) ? cur : [];
    return {
      draft: () => { const w = $$('.cloud-w').map(x => x.value.trim()).filter(Boolean); return w.length ? w : null; },
      html: `<div class="cloud-in">${Array.from({ length: n }, (_, i) => `<input class="search cloud-w" maxlength="30" autocomplete="off" autocapitalize="none" enterkeyhint="${i < n - 1 ? 'next' : 'send'}" placeholder="${n > 1 ? `Palavra ${i + 1}${i ? ' (opcional)' : ''}` : 'A tua palavra'}" value="${esc(vals[i] || '')}">`).join('')}</div>
        <button class="btn primary" id="cloudSend" style="width:100%;margin-top:4px">${exam ? '💾 Guardar resposta' : '☁️ Enviar'}</button>`,
      bind: on => {
        const ins = $$('.cloud-w');
        ins.forEach((el, i) => el.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); if (ins[i + 1]) ins[i + 1].focus(); else $('#cloudSend').click(); } });
        $('#cloudSend').onclick = () => { const w = ins.map(x => x.value.trim()).filter(Boolean); if (!w.length) return toast('Escreve pelo menos uma palavra.'); on(w, $('#cloudSend')); };
      },
    };
  }
  if (t === 'guess') {
    // adivinha a palavra: cada tentativa vai ao servidor, que devolve as cores (a palavra não está no telemóvel)
    const g0 = exam ? ((state.exam.guess || {})[exIdx] || { tries: [] }) : (state.guess || { tries: [] });
    let tries = g0.tries.slice(), done = !!g0.done, solved = !!g0.solved, typed = '', busy = false;
    const L = q.len, at = exam ? exIdx : null, rn = exam ? g0.retry || 0 : 0;   // rn: quantas vezes recomeçou a palavra (avaliação final)
    const keyState = () => { const st = {}, rk = { r: 1, y: 2, g: 3 }; tries.forEach(tr => [...tr.word].forEach((ch, i) => { const c = tr.colors[i]; if (!st[ch] || rk[c] > rk[st[ch]]) st[ch] = c; })); return st; };
    const msg = () => done ? (solved ? (rn ? '🎉 Acertaste depois de recomeçar (vale metade)' : `🎉 Acertaste à ${tries.length}ª tentativa!`) : exam ? '😵 Não acertaste esta palavra' : '😵 Acabaram as tentativas')
      : `Tentativa ${tries.length + 1} de ${q.maxTries}${rn ? ' · recomeçada' : ''}`;
    const kb = () => { const st = keyState();
      return ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM⌫'].map(row => `<div class="kb-row">${[...row].map(k => {
        const label = k === '⏎' ? 'OK' : k, cls = k === '⏎' ? 'wide go' : k === '⌫' ? 'wide' : (st[k] || '');
        return `<button class="kb-k ${cls}" data-k="${k}" ${done ? 'disabled' : ''}>${label}</button>`; }).join('')}</div>`).join('')
        + (done ? '' : `<button class="btn primary kb-ok ${typed.length === L ? '' : 'wait'}" data-k="⏎">${typed.length === L ? '✅ OK — experimentar esta palavra' : `✅ OK · faltam ${L - typed.length} letra${L - typed.length > 1 ? 's' : ''}`}</button>`); };
    return {
      html: `<div id="gwHint" class="gw-hint" ${g0.hint ? '' : 'hidden'}>💡 Dica: ${esc(g0.hint || '')}</div><div id="gw">${guessBoardHtml(q, tries, typed, !done)}</div><p class="gw-msg" id="gwMsg">${msg()}</p><div id="wRetryBox">${retryHtml(exam, done, solved, rn)}</div><div class="kb" id="kb">${kb()}</div>`,
      bind: () => {
        let flipRow = -1;   // linha a animar (só a que acabou de ser enviada, uma vez)
        const paint = () => { const b = $('#gw'); if (!b) return; b.innerHTML = guessBoardHtml(q, tries, typed, !done, flipRow); flipRow = -1; $('#kb').innerHTML = kb(); $('#gwMsg').textContent = msg(); $('#wRetryBox').innerHTML = retryHtml(exam, done, solved, rn); bindRetry(at); bindKeys(); };
        const tryWord = () => {
          if (typed.length < L) { const row = $('#gw .gw-row.cur'); if (row) { row.classList.remove('shake'); void row.offsetWidth; row.classList.add('shake'); } return toast(`A palavra tem ${L} letras`); }
          busy = true;
          send('player:guess', { q: at, word: typed }, res => {
            busy = false;
            if (!res || res.error) return toast(exam && res && res.net ? NET_WORD : (res && res.error) || 'Erro', exam && res && res.net ? 5000 : 3500);
            tries.push({ word: typed, colors: res.colors }); typed = ''; done = res.done; solved = res.solved; flipRow = tries.length - 1;
            Sound.play(res.solved ? 'correct' : res.done ? 'wrong' : 'pop'); navigator.vibrate && navigator.vibrate(res.solved ? [40, 60, 40] : 30);
            if (res.solved) Confetti.burst(80);
            const hb = $('#gwHint'); if (hb && res.hint && hb.hidden) { hb.textContent = '💡 Dica: ' + res.hint; hb.hidden = false; hb.classList.add('pop-in'); toast('💡 Apareceu uma dica!', 2500); }
            paint();
            if (!done) return;
            if (exam) {
              state.exam.mine[at] = tries.map(x => x.word); (state.exam.guess ||= {})[at] = { ...g0, tries, done, solved };
              // acertou: passa à próxima sem resposta; falhou: fica aqui (pode recomeçar a palavra agora ou mais tarde)
              setTimeout(() => { if (exIdx !== at) return; if (solved) { const nf = state.exam.questions.findIndex((_, i) => i > at && state.exam.mine[i] == null); if (nf >= 0) exIdx = nf; } render(); }, 1600);
            } else {
              // só se ainda for esta palavra: se o formador já passou à atividade seguinte, não a dá como respondida
              const mine = state.guess = { tries, done, solved };
              setTimeout(() => { if (state && state.guess === mine) { state.answered = true; render(); } }, 1600);
            }
          });
        };
        const press = k => { if (done || busy) return; if (k === '⌫') typed = typed.slice(0, -1); else if (k === '⏎') return tryWord(); else if (typed.length < L) typed += k; paint(); };
        const bindKeys = () => $$('#kb .kb-k, #kb .kb-ok').forEach(b => b.onclick = () => press(b.dataset.k));
        bindKeys(); bindRetry(at);
        // teclado físico (computador / teclado bluetooth)
        if (window._gwKey) document.removeEventListener('keydown', window._gwKey);
        window._gwKey = e => { if (!$('#gw') || e.ctrlKey || e.metaKey || e.altKey) return; const k = e.key === 'Enter' ? '⏎' : e.key === 'Backspace' ? '⌫' : cwNorm(e.key); if (k.length === 1 || k === '⏎' || k === '⌫') { e.preventDefault(); press(k); } };
        document.addEventListener('keydown', window._gwKey);
      },
    };
  }
  if (t === 'hangman') {
    // forca: cada letra vai ao servidor (a palavra não está no telemóvel); a cada erro o boneco perde uma peça
    const h0 = exam ? ((state.exam.hang || {})[exIdx] || null) : state.hang;
    const at = exam ? exIdx : null, max = q.maxWrong || 7, rn = exam && h0 ? h0.retry || 0 : 0;
    let letters = h0 ? h0.letters.slice() : [], wrong = h0 ? h0.wrong : 0, mask = h0 ? h0.mask : (q.shape || []).map(n => '_'.repeat(n)).join(' ');
    let done = !!(h0 && h0.done), solved = !!(h0 && h0.solved), busy = false, fresh = null, reveal = '';
    // na avaliação final a palavra não aparece quando se perde (dá para recomeçar)
    const msg = () => done ? (solved ? (rn ? '🎉 Acertaste depois de recomeçar (vale metade)' : `🎉 Acertaste${wrong ? ` com ${wrong} erro${wrong > 1 ? 's' : ''}` : ' sem erros'}!`)
      : exam ? '😵 O boneco ficou completo: não acertaste' : `😵 Era «${reveal || '…'}»`) : `Erros: ${wrong} de ${max}${rn ? ' · recomeçada' : ''}`;
    const kb = () => ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'].map(row => `<div class="kb-row">${[...row].map(k => {
      const used = letters.includes(k), hit = used && mask.includes(k);
      return `<button class="kb-k ${used ? (hit ? 'g' : 'r') : ''}" data-k="${k}" ${used || done ? 'disabled' : ''}>${k}</button>`; }).join('')}</div>`).join('');
    // com imagem (ex.: um sinal de segurança como pista), a imagem fica ao lado do boneco: o teclado continua à vista
    const draw = () => `<div class="hm-wrap">${hangmanSvg(wrong, max, solved, fresh)}</div>`;
    const box = () => `${q.image ? `<div class="hm-top">${draw()}<img class="hm-sign" src="${esc(q.image)}" alt=""></div>` : draw()}${hangWordHtml(mask)}<p class="gw-msg">${msg()}</p>${retryHtml(exam, done, solved, rn)}<div class="kb" id="hmKb">${kb()}</div>`;
    return {
      html: `<div id="hmBox">${box()}</div>`,
      bind: () => {
        const paint = () => { const b = $('#hmBox'); if (!b) return; b.innerHTML = box(); fresh = null; bindKeys(); bindRetry(at); };
        const press = k => {
          if (done || busy || letters.includes(k)) return;
          busy = true;
          send('player:hangman', { q: at, letter: k }, res => {
            busy = false;
            if (!res || res.error) return toast(exam && res && res.net ? NET_WORD : (res && res.error) || 'Erro', exam && res && res.net ? 5000 : 3000);
            letters = res.letters; mask = res.mask; done = res.done; solved = res.solved; if (!res.hit) fresh = res.wrong; wrong = res.wrong; reveal = res.answer ? res.answer.toUpperCase() : reveal;
            Sound.play(res.solved ? 'correct' : res.done ? 'wrong' : res.hit ? 'pop' : 'softEnd'); navigator.vibrate && navigator.vibrate(res.hit ? 25 : [60, 40, 60]);
            if (res.solved) Confetti.burst(80);
            paint();
            if (!done) return;
            if (exam) {
              state.exam.mine[at] = letters; (state.exam.hang ||= {})[at] = { ...(h0 || {}), letters, wrong, mask, done, solved };
              setTimeout(() => { if (exIdx !== at) return; if (solved) { const nf = state.exam.questions.findIndex((_, i) => i > at && state.exam.mine[i] == null); if (nf >= 0) exIdx = nf; } render(); }, 1800);
            } else {
              const mine = state.hang = { letters, wrong, mask, done, solved };   // (como na adivinha: só se ainda for esta palavra)
              setTimeout(() => { if (state && state.hang === mine) { state.answered = true; render(); } }, 1800);
            }
          });
        };
        const bindKeys = () => $$('#hmKb .kb-k').forEach(b => b.onclick = () => press(b.dataset.k));
        bindKeys(); bindRetry(at);
        if (window._hmKey) document.removeEventListener('keydown', window._hmKey);
        window._hmKey = e => { if (!$('#hmBox') || e.ctrlKey || e.metaKey || e.altKey) return; const k = cwNorm(e.key); if (k.length === 1 && /[A-Z]/.test(k)) { e.preventDefault(); press(k); } };
        document.addEventListener('keydown', window._hmKey);
      },
    };
  }
  if (t === 'scramble') {
    // toca nas letras pela ordem; tocar numa casa preenchida devolve a letra
    const tiles = q.tiles || [], shape = q.shape || [tiles.length], total = shape.reduce((a, b) => a + b, 0);
    let picked = [];   // índices das letras usadas, pela ordem
    if (typeof cur === 'string') { const want = [...cur.toUpperCase()].filter(ch => /\p{L}/u.test(ch)); const used = new Set(); want.forEach(ch => { const i = tiles.findIndex((x, k) => !used.has(k) && x === ch); if (i >= 0) { used.add(i); picked.push(i); } }); }
    const word = () => { let k = 0; return shape.map(n => picked.slice(k, k += n).map(i => tiles[i]).join('')).join(' '); };
    const html = () => { let k = 0;
      return `<div class="scr-slots">${shape.map(n => `<div class="scr-word">${Array.from({ length: n }, () => { const idx = k++, i = picked[idx]; return `<button class="scr-slot ${i != null ? 'on' : ''}" data-s="${idx}">${i != null ? esc(tiles[i]) : ''}</button>`; }).join('')}</div>`).join('')}</div>
        <div class="scr-tiles">${tiles.map((ch, i) => `<button class="scr-t ${picked.includes(i) ? 'used' : ''}" data-t="${i}" ${picked.includes(i) ? 'disabled' : ''}>${esc(ch)}</button>`).join('')}</div>`; };
    return {
      draft: () => picked.length === total ? word() : null,
      html: `<div id="scrBox">${html()}</div><div class="row" style="margin-top:12px;flex-wrap:nowrap"><button class="btn ghost" id="scrReset" style="flex:none">↺ Limpar</button>
        <button class="btn primary" id="scrSend" style="flex:1" ${picked.length === total ? '' : 'disabled'}>${exam ? '💾 Guardar' : '📨 Enviar'}</button></div>`,
      bind: on => {
        const refresh = () => { $('#scrBox').innerHTML = html(); bindIt(); $('#scrSend').disabled = picked.length !== total; };
        const bindIt = () => {
          $$('.scr-t').forEach(b => b.onclick = () => { if (picked.length >= total) return; picked.push(+b.dataset.t); Sound.play('pop'); refresh(); });
          $$('.scr-slot').forEach(b => b.onclick = () => { const k = +b.dataset.s; if (picked[k] != null) { picked.splice(k, 1); refresh(); } });
        };
        bindIt();
        $('#scrReset').onclick = () => { picked = []; refresh(); };
        $('#scrSend').onclick = () => on(word(), $('#scrSend'));
      },
    };
  }
  if (t === 'cross') {
    const cw = q.cross, vals = Array.isArray(cur) ? cur.map(v => v || '') : cw.words.map(() => '');
    let active = vals.findIndex(v => !v); if (active < 0) active = 0;
    const gridHtml = () => { const m = {}; crossCellsOf(cw.words[active]).forEach(k => m[k] = 'on'); return crossGridHtml(cw, crossLetters(cw, vals), m, 'phone'); };
    const cluesHtml = () => cw.words.map((w, k) => `<div class="cw-q ${k === active ? 'on' : ''} ${vals[k].length === w.len ? 'done' : ''}" data-k="${k}">
      <div class="cw-q-t"><b>${w.n}${w.dir === 'a' ? ' ➡' : ' ⬇'}</b> ${w.clue ? esc(w.clue) : 'Pista no ecrã do formador'} <small>(${w.len} letras)</small></div>
      <input class="cw-in" data-k="${k}" maxlength="${w.len}" autocomplete="off" autocorrect="off" autocapitalize="characters" spellcheck="false" enterkeyhint="next" value="${esc(vals[k])}" placeholder="${'·'.repeat(w.len)}"></div>`).join('');
    const full = v => v.filter((x, k) => x.length === cw.words[k].len).length, N = cw.words.length;
    // «Terminei» (fora da avaliação final): diz ao formador que acabou; por tempo, a pergunta fecha mais cedo quando todos
    // terminarem. Até fechar continuam a poder corrigir — mudar uma palavra depois de terminar volta a pô-la «a preencher».
    let fin = !exam && !!(state && state.myFin);
    const savedTxt = v => fin ? '🏁 Terminaste! Viste algum erro? Toca na palavra e escreve por cima (dá até as respostas fecharem).'
      : full(v) === N ? `✅ Guardado: ${N} de ${N} palavras. Revê-as e carrega em «Terminei» quando acabares — até lá podes corrigir qualquer uma.`
      : `✅ Guardado: ${full(v)} de ${N} palavras. Podes continuar e mudar palavras até as respostas fecharem.`;
    const btnTxt = () => exam ? '💾 Guardar' : fin ? '🏁 Terminado' : '✅ Terminei';
    const hasCur = !exam && Array.isArray(cur) && cur.some(Boolean);
    return {
      draft: () => vals.some(Boolean) ? vals.slice() : null,
      html: `<div class="cw-wrap" id="cwGrid" style="--cols:${cw.cols}">${gridHtml()}</div>${exam ? '' : `<p class="cw-status" id="cwStatus">${hasCur ? savedTxt(vals) : '💾 Cada palavra fica guardada assim que a completas. Para mudar uma palavra, toca nela e escreve por cima. No fim, carrega em «Terminei».'}</p>`}<div class="cw-list">${cluesHtml()}</div>
        <button class="btn primary" id="cwSend" style="width:100%;margin-top:12px">${btnTxt()}</button>`,
      bind: on => {
        // guardar (fora da avaliação final): sem confirmar nem bloquear; repete sozinho se falhar (rede, tempo parado)
        let lastSent = JSON.stringify([vals, fin]), busy = false, again = false, saveT = null, fails = 0;
        const box = $('#cwGrid'), alive = () => document.body.contains(box);
        const status = h => { const el = $('#cwStatus'); if (el) el.innerHTML = h; };
        const save = force => {
          clearTimeout(saveT); saveT = null;
          if (exam || !alive()) return;
          if (!vals.some(Boolean)) { if (force) toast('Escreve pelo menos uma palavra.'); return; }
          const sig = JSON.stringify([vals, fin]);
          if (sig === lastSent) { if (force) { status(savedTxt(vals)); toast('✅ Está tudo guardado'); } return; }
          if (busy) { again = true; return; }
          busy = true; status('⏳ A guardar…');
          const sent = vals.slice(), sentFin = fin;
          on(sent, $('#cwSend'), sentFin ? { fin: 1 } : null, res => {
            busy = false;
            if (!alive()) return;
            if (res.error) {
              status('⚠️ ' + esc(res.error) + (fails < 40 ? ' — volto a tentar sozinho.' : ''));
              if (force) toast(res.error);
              if (fails++ < 40) saveT = setTimeout(save, 3000);
              return;
            }
            fails = 0; lastSent = JSON.stringify([sent, sentFin]); if (state) state.myFin = sentFin;
            if (force) { Sound.play('sent'); navigator.vibrate && navigator.vibrate(40); }
            status(savedTxt(sent));
            if (again) { again = false; save(); }
          });
        };
        const paint = () => { $('#cwGrid').innerHTML = gridHtml(); $$('.cw-q').forEach(d => { const k = +d.dataset.k; d.classList.toggle('on', k === active); d.classList.toggle('done', vals[k].length === cw.words[k].len); }); bindGrid(); };
        // voltar a uma palavra: se já está completa fica toda selecionada, e o que escreverem substitui-a
        const selAll = inp => { try { inp.setSelectionRange(0, inp.value.length); } catch {} };
        const go = k => { const inp = $(`.cw-in[data-k="${k}"]`); if (!inp) return; inp.focus(); if (vals[k].length === cw.words[k].len) selAll(inp); };
        const bindGrid = () => $$('#cwGrid .cw-cell').forEach(c => c.onclick = () => {
          // casa da grelha: vai para a palavra que passa por ela (se houver duas, alterna)
          const ws = cw.words.map((w, k) => crossCellsOf(w).includes(c.dataset.rc) ? k : -1).filter(k => k >= 0);
          const k = ws.length > 1 && ws.includes(active) ? ws[(ws.indexOf(active) + 1) % ws.length] : ws[0];
          if (k != null) { active = k; paint(); go(k); }
        });
        $$('.cw-in').forEach(inp => {
          const k = +inp.dataset.k;
          inp.onfocus = () => { if (active !== k) { active = k; paint(); } };
          // toque numa palavra completa: seleciona-a toda, mesmo que o cursor já lá esteja (acabaram de a escrever e
          // viram o erro) — senão o que escrevessem não entrava (a palavra já está cheia). Tocar outra vez, com ela
          // toda selecionada, já põe o cursor onde tocarem (para corrigir só uma letra: apagar e escrever).
          inp.onpointerdown = () => { inp._all = document.activeElement === inp && inp.value.length > 0 && inp.selectionStart === 0 && inp.selectionEnd === inp.value.length; };
          inp.onclick = () => { if (!inp._all && vals[k].length === cw.words[k].len) selAll(inp); inp._all = true; };
          inp.oninput = () => {
            const v = cwNorm(inp.value).slice(0, cw.words[k].len);
            if (inp.value !== v) inp.value = v;
            // a corrigir depois de «Terminei»: deixa de estar terminado (não fecha a meio da correção)
            if (fin && v !== vals[k]) { fin = false; refreshBtn(); status('✏️ A corrigir… Quando acabares, carrega outra vez em «Terminei».'); }
            vals[k] = v; paint();
            if (v.length === cw.words[k].len) { const nx = vals.findIndex((x, j) => j > k && x.length < cw.words[j].len); if (nx >= 0) $(`.cw-in[data-k="${nx}"]`).focus(); }
            // palavra completa: guarda já; a meio de uma palavra (ou ao apagar), guarda quando pararem de escrever
            if (!exam) { if (v.length === cw.words[k].len) save(); else { clearTimeout(saveT); saveT = setTimeout(save, 1500); } }
          };
          inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); if (k + 1 < cw.words.length) go(k + 1); else inp.blur(); } };
        });
        $$('.cw-q').forEach(d => d.onclick = e => { if (e.target.tagName !== 'INPUT') go(+d.dataset.k); });
        bindGrid();
        const refreshBtn = () => { const b = $('#cwSend'); if (b) b.textContent = btnTxt(); };
        $('#cwSend').onclick = () => {
          if (!vals.some(Boolean)) return toast('Escreve pelo menos uma palavra.');
          if (exam) return on(vals.slice(), $('#cwSend'));
          if (fin) return save(true);
          const miss = N - full(vals);
          if (miss && !confirm(`${miss === 1 ? 'Falta 1 palavra' : `Faltam ${miss} palavras`}. Terminar assim?`)) return;
          fin = true; refreshBtn(); save(true);
        };
      },
    };
  }
  if (t === 'number') {
    // adivinhar um número: barra + botões − / + (o número grande é o que vai ser enviado)
    const st = q.step || 1, dec = (String(st).split('.')[1] || '').length;
    // começa em "?" (o meio do intervalo pode ser a resposta certa): só dá para enviar depois de escolher
    let v = typeof cur === 'number' ? cur : null;
    const mid = Math.round(((q.min + q.max) / 2) / st) * st, fmt = x => x == null ? '?' : Number(x.toFixed(dec)).toLocaleString('pt-PT');
    return {
      draft: () => v,
      html: `<div class="num-box"><div class="num-val pop-in" id="numVal">${fmt(v)}</div>
        <div class="num-row"><button class="btn ghost num-pm" id="numMinus" aria-label="menos">−</button>
        <input type="range" id="numRange" class="${v == null ? 'unset' : ''}" min="${q.min}" max="${q.max}" step="${st}" value="${v ?? mid}" aria-label="número">
        <button class="btn ghost num-pm" id="numPlus" aria-label="mais">+</button></div>
        <div class="scale-labels"><span>${fmt(q.min)}</span><span>${fmt(q.max)}</span></div></div>
        <button class="btn primary" id="numSend" style="width:100%;margin-top:12px" ${v == null ? 'disabled' : ''}>${exam ? '💾 Guardar' : '📨 Enviar'}</button>`,
      bind: on => {
        const r = $('#numRange'), setV = x => { v = Math.min(q.max, Math.max(q.min, Number(x.toFixed(dec + 2)))); r.value = v; r.classList.remove('unset'); $('#numVal').textContent = fmt(v); $('#numSend').disabled = false; };
        r.oninput = () => setV(Number(r.value));
        $('#numMinus').onclick = () => { setV(v == null ? mid : v - st); Sound.play('pop'); };
        $('#numPlus').onclick = () => { setV(v == null ? mid : v + st); Sound.play('pop'); };
        $('#numSend').onclick = () => v != null && on(v, $('#numSend'));
      },
    };
  }
  if (t === 'match') {
    // correspondência: cada item da esquerda recebe uma letra da direita (uma letra não se repete)
    const lefts = q.lefts || [], rights = q.rights || [];
    const pick = Array.isArray(cur) ? cur.slice() : lefts.map(() => null);
    const html = () => `<div class="match-rights">${rights.map(r => `<div class="match-r opt-${r.k % 6} ${pick.includes(r.k) ? 'used' : ''}"><span class="letter">${r.letter}</span>${esc(r.text)}</div>`).join('')}</div>
      <div class="match-list">${lefts.map((l, i) => `<div class="match-row"><div class="match-l">${esc(l) || 'Item ' + (i + 1)}</div><div class="match-btns">${rights.map(r =>
        `<button class="match-b opt-${r.k % 6} ${pick[i] === r.k ? 'on' : ''}" data-i="${i}" data-k="${r.k}">${r.letter}</button>`).join('')}</div></div>`).join('')}</div>`;
    return {
      draft: () => pick.every(x => x == null) ? null : pick.slice(),
      html: `<div id="matchBox">${html()}</div><button class="btn primary" id="matchSend" style="width:100%;margin-top:12px" ${pick.every(x => x != null) ? '' : 'disabled'}>${exam ? '💾 Guardar' : '📨 Enviar ligações'}</button>`,
      bind: on => {
        const refresh = () => { $('#matchBox').innerHTML = html(); bindIt(); $('#matchSend').disabled = !pick.every(x => x != null); };
        const bindIt = () => $$('.match-b').forEach(b => b.onclick = () => {
          const i = +b.dataset.i, k = +b.dataset.k;
          if (pick[i] === k) pick[i] = null;
          else { const j = pick.indexOf(k); if (j >= 0) pick[j] = null; pick[i] = k; Sound.play('pop'); }
          // falta só um item e só sobra uma letra: liga sozinho
          const free = pick.map((x, n) => x == null ? n : -1).filter(n => n >= 0);
          if (free.length === 1) { const left = rights.find(r => !pick.includes(r.k)); if (left) pick[free[0]] = left.k; }
          refresh();
        });
        bindIt();
        $('#matchSend').onclick = () => on(pick.slice(), $('#matchSend'));
      },
    };
  }
  if (t === 'spot') {
    const n = q.spots || 1;
    let pts = Array.isArray(cur) ? cur.slice() : [];   // [x1, y1, x2, y2, …]
    const label = () => n > 1 ? `🎯 Confirmar (${pts.length / 2} de ${n})` : '🎯 Confirmar';
    return {
      draft: () => pts.length ? pts.slice() : null,
      html: `${n > 1 ? `<p class="center" style="margin:4px 0">Toca nos <b>${n}</b> sítios. Tocar num ponto tira-o.</p>` : ''}<div id="spotBox">${spotHtml(q, pts, null, true)}</div>
        <button class="btn primary" id="spotSend" style="width:100%;margin-top:12px" ${pts.length ? '' : 'disabled'}>${exam ? '💾 Guardar' : label()}</button>`,
      bind: on => {
        const bindIt = () => { const img = $('#spotBox img'); img.onclick = e => {
          const r = img.getBoundingClientRect();
          const [x, y] = [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))].map(v => Math.round(v * 1000) / 1000);
          // perto de um ponto já marcado: tira-o; senão acrescenta (com um só sítio, troca)
          const near = []; for (let k = 0; k < pts.length; k += 2) if (Math.hypot((pts[k] - x) * r.width, (pts[k + 1] - y) * r.height) < 14) near.push(k);
          if (near.length) pts.splice(near[0], 2);
          else if (n === 1) pts = [x, y];
          else if (pts.length / 2 < n) pts.push(x, y);
          else return toast(`Já marcaste ${n} sítios: toca num ponto para o tirar.`);
          $('#spotBox').innerHTML = spotHtml(q, pts, null, true); bindIt();
          $('#spotSend').disabled = !pts.length; if (!exam) $('#spotSend').textContent = label();
          Sound.play('pop'); navigator.vibrate && navigator.vibrate(20);
        }; };
        bindIt();
        $('#spotSend').onclick = () => {
          if (!pts.length) return;
          if (!exam && pts.length / 2 < n && !confirm(`Só marcaste ${pts.length / 2} de ${n} sítios. Enviar assim?`)) return;
          on(pts.slice(), $('#spotSend'));
        };
      },
    };
  }
  if (t === 'rank') {
    // toca nas opções pela ordem; tocar numa já numerada tira-a (e as seguintes sobem)
    let order = Array.isArray(cur) ? cur.slice() : [];
    const items = q.items || [];
    const html = () => items.map((it, k) => { const pos = order.indexOf(it.i);
      return `<button class="rank-item opt-${k % 6} ${pos >= 0 ? 'on' : ''}" data-i="${it.i}"><span class="rank-n">${pos >= 0 ? pos + 1 + 'º' : ''}</span><span class="letter">${it.letter}</span><span class="rank-t">${esc(it.text)}</span></button>`; }).join('');
    return {
      draft: () => order.length ? order.slice() : null,   // (a meio fica só no telemóvel; guarda-se completa)
      html: `<div class="rank-list" id="rankList">${html()}</div>
        <div class="row" style="margin-top:10px;flex-wrap:nowrap"><button class="btn ghost" id="rankReset" style="flex:none">↺ Limpar</button>
        <button class="btn primary" id="rankSend" style="flex:1" ${order.length === items.length ? '' : 'disabled'}>${exam ? '💾 Guardar ordem' : '📨 Enviar ordem'}</button></div>`,
      bind: on => {
        const refresh = () => { $('#rankList').innerHTML = html(); bindItems(); $('#rankSend').disabled = order.length !== items.length; };
        const bindItems = () => $$('.rank-item').forEach(b => b.onclick = () => {
          const i = +b.dataset.i, pos = order.indexOf(i);
          if (pos >= 0) order.splice(pos, 1);
          else {
            order.push(i); Sound.play('pop');
            // falta só uma: entra sozinha em último
            if (order.length === items.length - 1) order.push(items.find(it => !order.includes(it.i)).i);
          }
          refresh();
        });
        bindItems();
        $('#rankReset').onclick = () => { order = []; refresh(); };
        $('#rankSend').onclick = () => on(order.slice(), $('#rankSend'));
      },
    };
  }
  if (t === 'open') {
    // sinais de escrita (só para o formador): quanto foi colado, quanto foi escrito e se saiu da app.
    // takeMeta: o que aconteceu desde a última gravação (na avaliação a resposta guarda-se sozinha e o servidor soma)
    let m = null;
    const fresh = () => ({ pasted: 0, keys: 0, start: performance.now(), firstKey: null, hidden0: hiddenCount, source: null });
    const takeMeta = () => { if (!m) return null; const now = performance.now();
      const out = { pasted: m.pasted, keys: m.keys, ms: Math.round(now - m.start), typingMs: m.firstKey == null ? 0 : Math.round(now - m.firstKey), hidden: hiddenCount - m.hidden0, pasteSource: m.source };
      m = fresh(); return out; };
    return {
    draft: () => ($('#openIn') || {}).value?.trim() || null,
    takeMeta,
    html: `<textarea id="openIn" class="open-in" maxlength="300" rows="4" placeholder="Escreve a tua resposta…">${esc(typeof cur === 'string' ? cur : '')}</textarea>
      <button class="btn primary" id="openSend" style="width:100%;margin-top:10px">${exam ? '💾 Guardar resposta' : '📨 Enviar resposta'}</button>`,
    bind: on => {
      const ta = $('#openIn'); m = fresh();
      ta.addEventListener('paste', e => {
        const cd = e.clipboardData || window.clipboardData; const t = cd?.getData('text') || '';
        m.pasted += t.length;
        let src = null; try { src = pasteOrigin(cd?.getData('text/html') || ''); } catch {}
        if (src && (!m.source || m.source === 'formatado')) m.source = src;
      });
      ta.addEventListener('beforeinput', e => {
        if (e.inputType === 'insertFromPaste' || e.inputType === 'insertFromDrop') return;
        if (/^insert/.test(e.inputType) && e.data) { m.keys += e.data.length; if (m.firstKey == null) m.firstKey = performance.now(); }
      });
      $('#openSend').onclick = () => {
        const v = $('#openIn').value.trim(); if (!v) return toast('Escreve a tua resposta.');
        on(v, $('#openSend'), takeMeta());
      };
    },
  }; }
  if (t === 'fill') {
    const n = q.blanks, vals = Array.isArray(cur) ? cur.slice() : Array(n).fill(null);
    let sel = vals.findIndex(v => !v);   // espaço escolhido (realçado): a palavra em que se toca vai para aqui
    const slot = i => `<button class="slot ${vals[i] ? 'filled' : ''} ${i === sel ? 'sel' : ''}" data-b="${i}">${vals[i] ? esc(vals[i]) : (i + 1)}</button>`;
    return {
      draft: () => vals.some(Boolean) ? vals.slice() : null,   // (a meio fica só no telemóvel; guarda-se completa)
      html: `<div class="fill-phone">${q.parts ? sentenceHtml(q.parts, slot) : Array.from({ length: n }, (_, i) => `<div>Espaço ${i + 1}: ${slot(i)}</div>`).join('')}</div>
        <p class="center" style="margin:8px 0 6px;opacity:.85">Toca num espaço e depois na palavra (ou arrasta-a). Para corrigir, põe outra por cima.</p>
        <div class="wbank">${q.bank.map(w => `<button class="wchip" data-w="${esc(w)}">${esc(w)}</button>`).join('')}</div>
        <button class="btn primary" id="fillSend" style="width:100%;margin-top:12px" ${vals.every(Boolean) ? '' : 'disabled'}>${exam ? '💾 Guardar resposta' : '📨 Enviar resposta'}</button>`,
      bind: on => {
        const slots = $$('.fill-phone .slot');
        const nextEmpty = from => { for (let k = 1; k <= n; k++) { const j = (from + k) % n; if (!vals[j]) return j; } return -1; };
        const refresh = () => { slots.forEach(sl => { const i = +sl.dataset.b; sl.textContent = vals[i] || (i + 1); sl.classList.toggle('filled', !!vals[i]); sl.classList.toggle('sel', i === sel); }); $('#fillSend').disabled = !vals.every(Boolean); };
        let dragEnd = 0, dragEl = null;   // o clique que o browser manda logo a seguir a um arrasto (na própria palavra) não conta como toque
        const afterDrag = el => el === dragEl && performance.now() - dragEnd < 300;
        // tocar numa palavra: vai para o espaço escolhido (se já tinha uma, fica a nova) e passa-se ao próximo espaço vazio
        $$('.wchip').forEach(c => c.onclick = () => {
          if (afterDrag(c)) return;
          const i = sel >= 0 ? sel : vals.findIndex(v => !v);
          if (i < 0) return toast('Para trocar uma palavra, toca primeiro no espaço e depois na palavra certa.', 3500);
          vals[i] = c.dataset.w; sel = nextEmpty(i); Sound.play('pop'); refresh();
        });
        // tocar num espaço escolhe-o (para o corrigir); tocar outra vez no espaço escolhido limpa-o
        slots.forEach(sl => sl.onclick = () => { if (afterDrag(sl)) return; const i = +sl.dataset.b; if (i === sel && vals[i]) vals[i] = null; else sel = i; refresh(); });
        // arrastar (dedo ou rato): do banco para um espaço; de um espaço para outro troca as duas; largar fora limpa o espaço de onde veio.
        // O espaço de destino é o mais perto da palavra que se arrasta (ou do dedo), e fica realçado antes de se largar.
        const near = (px, py) => { let best = null, bd = Infinity; for (const sl of slots) { const b = sl.getBoundingClientRect(), d = Math.hypot(Math.max(b.left - px, 0, px - b.right), Math.max(b.top - py, 0, py - b.bottom)); if (d < bd) { bd = d; best = sl; } } return { sl: best, d: bd }; };
        let busy = false;
        const startDrag = e => {
          const el = e.currentTarget, from = el.classList.contains('slot') ? +el.dataset.b : null, word = from == null ? el.dataset.w : vals[from];
          if (busy || !word || !e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
          if (e.pointerType === 'mouse') e.preventDefault();   // não seleciona o texto da frase
          busy = true; try { el.setPointerCapture(e.pointerId); } catch {}
          const x0 = e.clientX, y0 = e.clientY, touch = e.pointerType !== 'mouse';
          let ghost = null, over = null, x = x0, y = y0, raf = 0;
          const target = () => {
            const g = ghost && ghost.getBoundingClientRect(), a = g ? near(g.left + g.width / 2, g.top + g.height / 2) : { sl: null, d: Infinity }, f = near(x, y), pk = a.d <= f.d ? a : f;
            return pk.d <= (touch ? 44 : 30) ? pk.sl : null;
          };
          const hover = () => { const t = target(); if (t !== over) { if (over) over.classList.remove('drop-on'); over = t; if (over) over.classList.add('drop-on'); if (ghost) ghost.classList.toggle('ok', !!over); } };
          const stop = () => { cancelAnimationFrame(raf); if (ghost) ghost.remove(); el.classList.remove('dragging'); if (over) over.classList.remove('drop-on'); busy = false; };
          // perto da margem para onde o dedo vai, a página desliza (para chegar aos espaços que ficaram fora do ecrã)
          const edge = () => { if (!el.isConnected) return stop();   // o ecrã mudou a meio (ex.: acabou o tempo)
            const d = y < 80 && y < y0 - 10 ? -(80 - y) / 5 : y > innerHeight - 80 && y > y0 + 10 ? (y - innerHeight + 80) / 5 : 0; if (d) { scrollBy(0, d); hover(); } raf = requestAnimationFrame(edge); };
          const move = ev => {
            if (ev.pointerId !== e.pointerId) return;
            x = ev.clientX; y = ev.clientY;
            if (!ghost) {
              if (Math.hypot(x - x0, y - y0) < 8) return;
              ghost = document.createElement('div'); ghost.className = 'wchip drag-ghost'; ghost.textContent = word; document.body.appendChild(ghost);
              el.classList.add('dragging'); raf = requestAnimationFrame(edge);
            }
            ghost.style.transform = `translate(${x}px, ${y}px) translate(-50%, ${touch ? 'calc(-100% - 14px)' : '-50%'})`;
            hover();
          };
          const end = ev => {
            if (ev.pointerId !== e.pointerId) return;
            el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', end); el.removeEventListener('pointercancel', end); el.removeEventListener('touchmove', tm);
            if (!ghost) { busy = false; return; }   // foi um toque: fica para o onclick
            const t = ev.type === 'pointercancel' ? null : target(), to = t ? +t.dataset.b : null;
            stop(); dragEnd = performance.now(); dragEl = el;
            if (ev.type === 'pointercancel' || to === from) return;
            if (to == null) { if (from != null) { vals[from] = null; sel = from; refresh(); } return; }
            if (from != null) vals[from] = vals[to];
            vals[to] = word; sel = from != null && !vals[from] ? from : nextEmpty(to); Sound.play('pop'); refresh();
          };
          // durante o arrasto, o browser não trata o gesto como um deslizar (senão o toque seguinte, logo a seguir, podia perder-se)
          const tm = ev => { if (ghost && ev.cancelable) ev.preventDefault(); };
          el.addEventListener('pointermove', move); el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); el.addEventListener('touchmove', tm, { passive: false });
        };
        $$('.wchip').concat(slots).forEach(el => el.addEventListener('pointerdown', startDrag));
        $('#fillSend').onclick = () => on(vals.slice(), $('#fillSend'));
      },
    };
  }
  // escolha múltipla com várias certas: toca-se em várias opções e guarda-se (na avaliação guarda-se também sozinho)
  if (t === 'mc' && q.multi) {
    const N = q.multi;
    let sel = Array.isArray(cur) ? cur.slice() : cur != null ? [cur] : [];
    const btnTxt = () => sel.length < N ? `Escolhe mais ${N - sel.length}` : exam ? '💾 Guardar resposta' : '✅ Enviar';
    return {
      draft: () => sel.length ? sel.slice().sort((a, b) => a - b) : null,
      html: `<p class="center mc-multi-tip">☑️ Escolhe <b>${N}</b> opções</p><div class="answers mc-multi ${exam ? 'ex-answers' : ''} ${!q.hidden && q.options.some(o => String(o).length > 38) ? 'long' : ''} ${q.hidden ? 'letters-only' : ''}">${q.options.map((o, i) => `<button class="ans opt-${i} ${sel.includes(i) ? 'sel' : sel.length ? 'unsel' : ''}" data-i="${i}"><span class="letter">${sel.includes(i) ? '✓' : LETTERS[i]}</span>${esc(o)}</button>`).join('')}</div>
        <button class="btn primary ${sel.length < N ? 'wait' : ''}" id="mcSend" style="width:100%;margin-top:6px">${btnTxt()}</button>`,
      bind: on => {
        const paint = () => { $$('.mc-multi .ans').forEach(b => { const i = +b.dataset.i, on1 = sel.includes(i); b.classList.toggle('sel', on1); b.classList.toggle('unsel', !on1 && sel.length > 0); b.querySelector('.letter').textContent = on1 ? '✓' : LETTERS[i]; }); const sb = $('#mcSend'); sb.textContent = btnTxt(); sb.classList.toggle('wait', sel.length < N); };
        $$('.mc-multi .ans').forEach(b => b.onclick = () => {
          const i = +b.dataset.i;
          if (sel.includes(i)) sel = sel.filter(x => x !== i);
          else if (sel.length >= N) return toast(`Só podes escolher ${N}. Toca numa escolhida para a tirar.`);
          else sel.push(i);
          Sound.play('pop'); paint();
        });
        $('#mcSend').onclick = () => { if (!sel.length || (!exam && sel.length < N)) return toast(`Escolhe ${N} opções.`); on(sel.slice().sort((a, b) => a - b), $('#mcSend')); };
      },
    };
  }
  // escolha múltipla / verdadeiro-falso
  return {
    html: `<div class="answers ${exam ? 'ex-answers' : ''} ${q.options.length === 2 ? 'n2' : ''} ${!q.hidden && q.options.some(o => String(o).length > 38) ? 'long' : ''} ${q.hidden ? 'letters-only' : ''}">${q.options.map((o, i) => `<button class="ans opt-${i} ${exam ? (cur === i ? 'sel' : cur != null ? 'unsel' : '') : 'pop-in'}" style="animation-delay:${i * 70}ms" data-i="${i}"><span class="letter">${LETTERS[i]}</span>${esc(o)}</button>`).join('')}</div>`,
    bind: on => $$('.answers .ans').forEach(b => b.onclick = () => on(+b.dataset.i, b)),
  };
}
// quadro do "adivinha a palavra": linhas já tentadas (com cores), a linha a escrever e as vazias
function guessBoardHtml(q, tries, typed, live, flipRow = -1) {
  const L = q.len, rows = [];
  for (let r = 0; r < q.maxTries; r++) {
    const tr = tries[r], cur = live && r === tries.length;
    if (!live && !tr) continue;
    if (!tr && !cur && q.maxTries > 6) continue;   // muitas tentativas (avaliação final): sem as linhas vazias, para caber no ecrã
    rows.push(`<div class="gw-row ${cur ? 'cur' : ''}">${Array.from({ length: L }, (_, i) => {
      const ch = tr ? tr.word[i] : cur ? (typed[i] || '') : '';
      const flip = tr && r === flipRow;
      return `<span class="gw-c ${tr ? tr.colors[i] + (flip ? ' flip' : '') : ch ? 'typed' : ''}" style="${flip ? `animation-delay:${i * 90}ms` : ''}">${esc(ch)}</span>`; }).join('')}</div>`);
  }
  return `<div class="gw" style="--len:${L}">${rows.join('')}</div>`;
}
// imagem do "encontrar na imagem", com o ponto tocado e (na revelação) a zona certa
function spotHtml(q, pts, zones, live) {
  const pc = x => (x * 100).toFixed(1) + '%', P = []; pts = pts || [];
  for (let k = 0; k + 1 < pts.length; k += 2) P.push([pts[k], pts[k + 1]]);
  return `<div class="spot ${live ? 'live' : ''}"><img src="${esc(q.image || '')}" alt="imagem da pergunta" draggable="false">
    ${(zones || []).map(z => `<div class="spot-zone" style="left:${pc(z.x)};top:${pc(z.y)};width:${pc(z.w)};height:${pc(z.h)}"></div>`).join('')}
    ${P.map(([x, y], k) => `<div class="spot-pin pop-in" style="left:${pc(x)};top:${pc(y)}">${P.length > 1 || (q.spots || 1) > 1 ? k + 1 : ''}</div>`).join('')}</div>`;
}
// ---------- Batata quente ----------
let potLast = null, potEnd = 0, potTot = 1, potRaf = 0;
let potLockT = null;
function renderPotato(s) {
  const P = state.potato;
  if (!P) return set('potwait' + s.qIndex, header() + qmeta() + `<div class="middle"><div class="big-emoji wiggle">🥔</div><h1>A preparar a batata…</h1></div>`);
  const sig = JSON.stringify([P.status, P.round, P.holder && P.holder.id, P.rep, P.isRep, P.mine, P.myGroup && P.myGroup.id, P.log.length, P.groups.map(g => g.score), P.question && P.question.n, P.question && P.question.elim, P.question && P.question.lockMs > 0 && Date.now() - (state.__at || 0) < P.question.lockMs]);
  // sons e vibração quando a batata chega ao grupo, quando é a minha vez e quando rebenta
  if (potLast && potLast !== sig && P.status !== 'paused') {
    if (P.status === 'boom') { const m = $('#potMini'); potatoExplode(m && m.getBoundingClientRect(), { small: true, shake: $('#app'), onBoom: () => Sound.play('explode') }); navigator.vibrate && navigator.vibrate([80, 40, 400]); }
    else if (P.isRep) { Sound.play('pop'); navigator.vibrate && navigator.vibrate([60, 40, 60]); }
    else if (P.mine) { navigator.vibrate && navigator.vibrate(40); }
  }
  potLast = sig;
  // escolha múltipla: quem pode responder toca numa opção; os outros veem as opções (para ajudar)
  const mcq = P.question && P.question.options ? P.question : null, el = mcq ? mcq.elim || [] : [];
  const lockLeft = mcq && mcq.lockMs > 0 ? mcq.lockMs - (Date.now() - (state.__at || 0)) : 0, locked = lockLeft > 0;
  clearTimeout(potLockT); if (locked) potLockT = setTimeout(() => { lastKey = ''; render(); }, lockLeft + 60);   // acabada a espera, os botões voltam
  const mcHtml = can => `<div class="pot-mc ${can ? '' : 'ro'}">${mcq.options.map((o, i) => `<button class="pot-opt opt-${i}" data-po="${i}" ${!can || el.includes(i) || locked ? 'disabled' : ''}><b>${LETTERS[i]}</b><span>${esc(o)}</span>${el.includes(i) ? '<i>✗</i>' : ''}</button>`).join('')}</div>`;
  let body;
  if (P.status === 'paused' && P.pausedFrom === 'start') body = `<div class="big-emoji wiggle">🥔</div><h1>A batata vai começar!</h1><p>${P.myGroup ? `Estás na <b style="color:${P.myGroup.color}">${P.myGroup.emoji} ${esc(P.myGroup.name)}</b>. ` : ''}Espera pelo formador…</p>`;
  else if (P.status === 'paused') body = `<div class="big-emoji">⏸</div><h1>Pausa</h1><p>O rastilho parou. Espera pelo formador…</p>`;
  else if (P.status === 'between') body = `<div class="big-emoji pop-in">✅</div><h1>Secção concluída!</h1><p>Vem aí a próxima…</p>`;
  else if (P.status === 'boom') body = `<div class="big-emoji wiggle">💥</div><h1>Rebentou com ${esc(P.boom.name)}!</h1>
    <p>${P.myGroup && P.boom.id === P.myGroup.id ? `O teu grupo perde ${P.boom.penalty} pontos 😬` : 'Vem aí a próxima ronda…'}</p>`;
  else if (P.status === 'running' && mcq && P.isRep) body = `<div class="pot-me pop-in">${P.allMode ? '🥔 A batata está com a tua equipa!' : '🥔 É a TUA vez!'}</div>
    <p style="margin:4px 0 8px">${locked ? '❌ Errado! Espera um instante…' : 'Escolhe a resposta certa e passa a batata — depressa!'}</p>${mcHtml(true)}<p id="potMsg" class="pot-msg"></p>`;
  else if (P.status === 'running' && mcq) body = `${P.mine ? `<div class="pot-me pop-in">🥔 A batata está com o teu grupo!</div><p>É a vez de <b>${esc(P.rep || '')}</b> — ajuda a escolher!</p>` : `<p style="font-size:1.05em">A batata está com <b style="color:${P.holder ? P.holder.color : '#fff'}">${P.holder ? esc(P.holder.name) : '—'}</b></p>`}${mcHtml(false)}`;
  else if (P.isRep) body = `<div class="pot-me pop-in">${P.allMode ? '🥔 A batata está com a tua equipa!' : '🥔 É a TUA vez!'}</div><p style="margin:4px 0 10px">${P.allMode ? 'Qualquer um da equipa pode responder: a primeira resposta certa passa a batata! ' : ''}${P.question ? 'Responde à pergunta e passa a batata — depressa!' : 'Escreve uma palavra sobre o tema e passa a batata — depressa!'}</p>
    <form id="potForm" class="pot-form"><input id="potIn" class="search" maxlength="60" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="send" placeholder="${P.question ? 'A tua resposta' : 'A tua palavra'}">
    <button class="btn primary">🔥 Passar</button></form><p id="potMsg" class="pot-msg"></p>`;
  else if (P.mine) body = `<div class="pot-me pop-in">🥔 A batata está com o teu grupo!</div><p>É a vez de <b>${esc(P.rep || '')}</b> — ajuda a pensar ${P.question ? 'na resposta' : 'numa palavra'}!</p>`;
  else body = `<div class="big-emoji">🥔</div><p style="font-size:1.15em">A batata está com <b style="color:${P.holder ? P.holder.color : '#fff'}">${P.holder ? esc(P.holder.name) : '—'}</b>${P.rep ? `<br><small>(vez de ${esc(P.rep)})</small>` : ''}</p>`;
  set('pot' + s.qIndex + sig, header() + qmeta() + `<div class="pot-wrap">
    <div class="pot-round">Ronda ${P.round} de ${P.rounds}${P.myGroup ? ` · ${P.myGroup.emoji} ${esc(P.myGroup.name)}` : ''}</div>
    ${P.question && P.status === 'running' ? `<div class="pot-theme pot-qq"><small>${esc(P.theme)} · pergunta ${P.question.n} de ${P.question.total}</small>${esc(P.question.text)}</div>` : `<div class="pot-theme">${esc(P.theme)}</div>`}
    ${P.status === 'running' ? `<div class="pot-fuse-row"><div class="pot-mini" id="potMini">${potatoSvg()}</div><div class="pot-fuse"><i id="potFuse"></i></div></div>` : ''}
    <div class="pot-body">${body}</div>
    ${P.last ? `<div class="pot-lastp">✅ «${esc(P.last.word)}»${P.last.a ? ` — ${esc(P.last.a)}` : ''}</div>` : ''}
    ${!P.question && P.log.some(l => l.word) ? `<div class="pot-log">${P.log.filter(l => l.word).map(l => `<span>${esc(l.word)}</span>`).join('')}</div>` : ''}</div>`, () => {
    $$('[data-po]').forEach(b => b.onclick = () => {
      $$('[data-po]').forEach(x => x.disabled = true);
      send('player:potato', b.dataset.po, res => {
        if (!res || res.error) { toast((res && res.error) || 'Erro', 3000); lastKey = ''; render(); return; }
        if (res.ok) { Sound.play('correct'); toast(`+${res.pts} pontos! 🔥 A batata passou`, 2500); return; }
        Sound.play('wrong'); navigator.vibrate && navigator.vibrate(200);
      });
    });
    const f = $('#potForm'); if (!f) return;
    const inp = $('#potIn'); inp.focus();
    f.onsubmit = e => {
      e.preventDefault(); const w = inp.value.trim(); if (!w) return;
      const b = $('#potForm button'); b.disabled = true;
      send('player:potato', w, res => {
        if (b.isConnected) b.disabled = false;
        if (!res || res.error) return toast((res && res.error) || 'Erro', 3000);
        if (res.ok) { Sound.play('correct'); toast(`+${res.pts} pontos! 🔥 A batata passou`, 2500); return; }
        Sound.play('softEnd'); inp.select();
        const m = $('#potMsg'); if (m) m.textContent = res.reason === 'used' ? 'Essa já foi dita! Tenta outra.' : 'Não foi aceite. Tenta outra palavra!';
      });
    };
  });
  // rastilho (a arder até a batata rebentar; nunca volta ao início quando a batata passa)
  potEnd = performance.now() + P.remainingMs; potTot = P.totalMs || 1;
  if (P.status === 'running' && !potRaf) {
    const tick = () => { const el = $('#potFuse'); if (!el) { potRaf = 0; return; } const r = Math.max(0, potEnd - performance.now()); el.style.transform = `scaleX(${r / potTot})`; const m = $('#potMini'); if (m) potatoFuseSet(m, r / potTot); potRaf = r > 0 ? requestAnimationFrame(tick) : 0; };
    potRaf = requestAnimationFrame(tick);
  }
}
// forca: a palavra com as letras descobertas (as outras em branco)
const hangWordHtml = mask => `<div class="hm-word">${String(mask || '').split(' ').map(w => `<span class="hm-w">${[...w].map(c => `<b class="${c === '_' ? '' : 'on'}">${c === '_' ? '' : esc(c)}</b>`).join('')}</span>`).join('')}</div>`;
// resumo da resposta dada, para mostrar depois de enviar
function answerSummary(q, v) {
  const t = q.type || 'mc';
  if (v == null) return '';
  if (t === 'scale') return `⭐ ${v} de ${q.scaleTo === 10 ? 10 : 5}`;
  if (t === 'fill') return (v || []).map(esc).join(' · ');
  if (t === 'open') return `“${esc(v)}”`;
  if (t === 'cloud') return '☁️ ' + (v || []).map(esc).join(' · ');
  if (t === 'scramble') return `<b style="font-size:1.4em;letter-spacing:.08em">${esc(String(v).toUpperCase())}</b>`;
  if (t === 'guess') return (v || []).map(esc).join(' → ');
  if (t === 'hangman') return 'Letras: ' + (v || []).map(esc).join(' ');
  if (t === 'number') return `<b style="font-size:1.6em">${esc(Number(v).toLocaleString('pt-PT'))}</b>`;
  if (t === 'mc' && Array.isArray(v)) return v.map(i => optLabel(q.options, i)).join('<br>');
  if (t === 'match') return `<div style="text-align:left">${(q.lefts || []).map((l, i) => { const r = (q.rights || [])[(v || [])[i]]; return `${esc(l)} → ${r ? `<b>${r.letter}</b> ${esc(r.text)}` : '—'}`; }).join('<br>')}</div>`;
  if (t === 'spot') return `🎯 ${(q.spots || 1) > 1 ? `Marcaste ${(v || []).length / 2} de ${q.spots} sítios` : 'Tocaste na imagem'}${spotHtml(q, v, null)}`;
  if (t === 'cross') return `<div style="text-align:left">${q.cross.words.map((w, k) => `${w.n}${w.dir === 'a' ? '→' : '↓'} ${esc((v || [])[k] || '—')}`).join('<br>')}</div>`;
  if (t === 'rank') { const txt = i => { const it = (q.items || []).find(x => x.i === i); return it ? (it.text ? esc(it.text) : it.letter) : '?'; }; return `<div style="text-align:left">${(v || []).map((i, k) => `${k + 1}º ${txt(i)}`).join('<br>')}</div>`; }
  return optLabel(q.options, v);
}

// palavras cruzadas no modo do representante: os colegas acompanham a grelha da equipa (não escrevem)
function crossTeamHtml(q, v, repName, fin) {
  const cw = q.cross, vals = cw.words.map((w, k) => (Array.isArray(v) && v[k]) || ''), n = vals.filter((x, k) => x.length === cw.words[k].len).length;
  return `<div class="cw-team">🎤 <b>${esc(repName)}</b> escreve pela equipa. Ajudem a descobrir as palavras!</div>
    <div class="cw-wrap" style="--cols:${cw.cols}">${crossGridHtml(cw, crossLetters(cw, vals), {}, 'phone')}</div>
    <p class="cw-status">${fin ? `🏁 ${esc(repName)} terminou (${n} de ${cw.words.length} palavras)` : `✍️ ${n} de ${cw.words.length} palavras preenchidas`}</p>
    <div class="cw-list">${cw.words.map((w, k) => `<div class="cw-q ${vals[k].length === w.len ? 'done' : ''}"><div class="cw-q-t"><b>${w.n}${w.dir === 'a' ? ' ➡' : ' ⬇'}</b> ${w.clue ? esc(w.clue) : 'Pista no ecrã do formador'} <small>(${w.len} letras)</small></div>
      <div class="cw-ro">${vals[k] ? esc(vals[k]) : '·'.repeat(w.len)}</div></div>`).join('')}</div>`;
}
function qmeta() { const s = state.session; return `<div class="qmeta"><span>Pergunta ${s.qIndex + 1} de ${s.total}</span><span>${esc(s.quizTitle)}</span></div>`; }
render();
