// Diapositivo do PowerPoint (suplemento "Quiz ao vivo").
// Cada diapositivo tem um papel, guardado na própria apresentação:
//   entrada  → QR code e quem já entrou (põe-se no início)
//   pergunta → quando o diapositivo aparece na apresentação, essa pergunta começa sozinha
//   final    → pódio final
// A editar a apresentação só se vê uma pré-visualização (não mexe no quiz nem pede palavra-passe).
// A apresentar, o computador tem de estar autorizado (uma vez, fica 180 dias).
// A mesma página passa da edição para a apresentação e volta sem recarregar (o PowerPoint avisa quando muda).
let slideCfg = null, slideView = 'read', officeOk = false, slideBooted = false;
let slideLive = false, slideStarted = false, slideLiveAt = 0, slideLoginFor = '';
// diapositivos na apresentação: vista de projeção (sem botões; controla-se no separador do formador) ou com botões
const slideWithControls = () => { try { return localStorage.getItem('aq_slideview') === 'ctl'; } catch { return false; } };
const slideQ = new URLSearchParams(location.search);

const slideStore = {
  get() {
    try { if (officeOk) return Office.context.document.settings.get('quiz') || null; } catch {}
    try { return JSON.parse(localStorage.getItem('aq_slidecfg') || 'null'); } catch { return null; }
  },
  set(v, done) {
    if (officeOk) { const st = Office.context.document.settings; if (v) st.set('quiz', v); else st.remove('quiz'); st.saveAsync(() => done()); return; }
    try { localStorage.setItem('aq_slidecfg', JSON.stringify(v)); } catch {}
    done();
  },
};
// 'edit' (a editar a apresentação) ou 'read' (a apresentar). O PowerPoint às vezes demora: cada pedido tem limite de
// 2,5 s e tenta-se duas vezes. Sem resposta fica a pré-visualização, que nunca começa perguntas por engano; quando a
// apresentação começa, o PowerPoint avisa e o diapositivo passa para o quiz.
const slideAskView = () => new Promise(res => {
  if (slideQ.get('view')) return res(slideQ.get('view'));
  if (!officeOk) return res('read');
  let done = false; const fin = v => { if (!done) { done = true; res(v); } };
  setTimeout(() => fin(null), 2500);
  try { Office.context.document.getActiveViewAsync(r => fin(r.status === 'succeeded' ? r.value : null)); } catch { fin(null); }
});
async function slideGetView() {
  for (let i = 0; i < 2; i++) { const v = await slideAskView(); if (v === 'edit' || v === 'read') return v; }
  return 'edit';
}

// diapositivo que o PowerPoint tem selecionado (a editar) ou à vista (a apresentar): { id, index }; null se não souber
const slideGetSel = () => new Promise(res => {
  if (!officeOk) return res(null);
  try {
    Office.context.document.getSelectedDataAsync(Office.CoercionType.SlideRange, r => {
      const sl = r.status === 'succeeded' && r.value && r.value.slides;
      res(sl && sl.length === 1 ? { id: sl[0].id, index: sl[0].index } : null);
    });
  } catch { res(null); }
});
const slideGetId = () => slideGetSel().then(s => s ? s.id : null);
const slideInst = Math.random().toString(36).slice(2);   // esta cópia do suplemento (cada diapositivo tem a sua)

async function slideBoot() {
  if (slideBooted) return; slideBooted = true;
  slideCfg = window.slideCfg = slideStore.get();
  slideView = await slideGetView();
  document.body.classList.remove('booting', 'slow');   // já se sabe o que mostrar: pré-visualização, quiz ou (só se faltar) a autorização
  // O PowerPoint avisa quando se entra e sai da apresentação: a mesma página passa de uma para a outra, sem recarregar.
  // Antes, cada diapositivo pedia «Mostrar o quiz aqui» (ou recarregava); recarregar todos os diapositivos ao entrar e
  // sair deixava o PowerPoint lento e podia arrancar um diapositivo sem saber o seu papel («Abrir sala», botões).
  if (officeOk) try { Office.context.document.addHandlerAsync(Office.EventType.ActiveViewChanged, slideViewChanged); } catch {}
  slideApplyView();
}
function slideViewChanged(ev) {
  const v = ev && ev.activeView;
  (v === 'edit' || v === 'read' ? Promise.resolve(v) : slideGetView()).then(v => { slideView = v; slideApplyView(); });
}
function slideApplyView() { if (slideView === 'edit') slideToEdit(); else slideToLive(); }
// a editar: só a pré-visualização. Se estava a apresentar, desliga-se do quiz (sem sons nem pedidos ao PowerPoint).
function slideToEdit() {
  if (slideLive) {
    slideLive = false;
    if (window.slidePause) window.slidePause();
    try { Sound.stopMusic(0.2); } catch {}
    Sound.setForcedOff(true);
    $$('.dlg, #slideGo').forEach(d => d.remove());
  }
  slideLoginFor = '';
  document.body.classList.remove('proj', 'slide-wait', 'offline');
  slidePreview();
}
// a apresentar: o quiz deste diapositivo, logo (sem botão para carregar). Vista de projeção: só o palco, sem botões nem
// soluções antes da hora (o formador controla no seu separador), a não ser que tenha pedido os botões nos diapositivos.
function slideToLive() {
  const pv = $('#slidePrev'); if (pv) pv.remove();
  const proj = !slideWithControls();
  document.body.classList.toggle('proj', proj);
  try { seeAnswers = !proj && localStorage.getItem('aq_see_answers') === '1'; } catch { seeAnswers = false; }
  // diapositivo sem atividade escolhida: diz o que fazer (nunca o formulário de abrir a sala)
  if (!slideCfg) return slidePane(`<div class="sp"><div class="sp-emoji">🎯</div><h1>Quiz ao vivo</h1><p>Este diapositivo ainda não tem atividade escolhida.</p>
    <p class="sp-where">Para escolher: sai da apresentação e, neste diapositivo, carrega em <b>⚙ Escolher</b>.</p></div>`);
  if (!PW) { slideLoginFor = 'live'; return slideLogin('Para apresentar o quiz, autoriza este computador. Só é preciso uma vez.'); }
  $('#login').classList.add('hidden'); $('#main').classList.remove('hidden');
  if (slideLive) return;
  slideLive = true; slideLiveAt = Date.now();
  if (!slideStarted) {
    slideStarted = true;
    return start().catch(() => {   // sem ligação ao quiz: tenta outra vez daqui a pouco
      slideStarted = false; slideLive = false; document.body.classList.add('slide-wait');
      setTimeout(() => { if (slideView !== 'edit') slideToLive(); }, 4000);
    });
  }
  document.body.classList.add('slide-wait');   // até chegar o estado fresco, não mostra o ecrã de antes
  if (window.slideResume) window.slideResume();
}
// depois de autorizar o computador, segue para onde ia: escolher a atividade (a editar) ou o quiz (a apresentar)
function slideAfterLogin() {
  $('#login').classList.add('hidden');
  const why = slideLoginFor; slideLoginFor = '';
  if (slideView === 'edit') return why === 'cfg' ? slideConfigure() : slidePreview();
  slideToLive();
}
function slideLogin(msg) {
  $('#main').classList.add('hidden'); const pv = $('#slidePrev'); if (pv) pv.remove();
  $('#login').classList.remove('hidden');
  let m = $('#loginMsg'); if (!m) { m = document.createElement('p'); m.id = 'loginMsg'; m.className = 'muted'; $('#loginForm').before(m); }
  m.textContent = msg;
  // a editar, pode-se desistir e voltar à pré-visualização
  let b = $('#loginBack');
  if (!b) { b = document.createElement('button'); b.type = 'button'; b.id = 'loginBack'; b.className = 'btn ghost small'; b.textContent = '← Voltar'; b.style.marginTop = '10px'; b.onclick = () => { slideLoginFor = ''; slidePreview(); }; $('#loginForm').after(b); }
  b.hidden = slideView !== 'edit';
  $('#pw').focus();
}

// ---------- a editar: pré-visualização e configuração ----------
function slidePane(html) {
  $('#login').classList.add('hidden'); $('#main').classList.add('hidden');
  let pv = $('#slidePrev'); if (!pv) { pv = document.createElement('div'); pv.id = 'slidePrev'; document.body.appendChild(pv); }
  pv.innerHTML = html; return pv;
}
function slidePreview() {
  const c = slideCfg;
  const body = !c ? `<div class="sp-emoji">🎯</div><h1>Quiz ao vivo</h1><p>Escolhe o que este diapositivo mostra na apresentação:<br>a <b>entrada</b> (QR code), uma <b>pergunta</b> ou o <b>pódio final</b>.</p>`
    : c.role === 'join' ? `<div class="sp-tag">📱 Entrada no quiz</div><h1>${esc(c.quizTitle)}</h1>
        <div class="sp-qr">QR code</div><p>Na apresentação aparece aqui o <b>QR code</b> e quem já entrou. Põe este diapositivo no início.</p>`
    : c.role === 'question' ? `<div class="sp-tag">❓ Pergunta ${c.qNum} de ${c.qTotal}${c.qKind ? ` · ${esc(c.qKind)}` : ''} · ${esc(c.quizTitle)}</div><h1>${esc(c.qText)}</h1>
        <p>Na apresentação, esta pergunta <b>começa sozinha</b> quando o diapositivo aparecer.</p>`
    : `<div class="sp-tag">🏆 Final · ${esc(c.quizTitle)}</div><h1>Pódio final</h1><p>Na apresentação mostra o pódio e termina o quiz.</p>`;
  const where = !c ? '' : c.slideId == null ? `<p class="sp-warn">⚠ Ainda não está ligado a este diapositivo: carrega em <b>⚙ Mudar → Guardar</b>.</p>`
    : `<p class="sp-where">📍 Ligado ao diapositivo ${c.slideIdx || '?'}${c.slideIdx ? '' : ''} — se não for este, carrega em ⚙ Mudar → Guardar</p>`;
  const view = !c ? '' : slideWithControls() ? `<p class="sp-where">🎮 Na apresentação aparecem os botões do formador.</p>` : `<p class="sp-where">📺 Na apresentação mostra a vista de projeção (sem botões): controlas no separador do formador, no navegador.</p>`;
  const pv = slidePane(`<div class="sp">${body}${where}${view}<button class="btn ${c ? 'ghost small' : 'primary'}" id="spCfg">⚙ ${c ? 'Mudar' : 'Escolher'}</button></div>`);
  $('#spCfg', pv).onclick = () => { if (PW) return slideConfigure(); slideLoginFor = 'cfg'; slideLogin('Autoriza este computador para escolheres o quiz. Só é preciso uma vez.'); };
}
async function slideConfigure() {
  let qz, cs;
  try { [qz, cs] = await Promise.all([api('GET', '/api/quizzes'), api('GET', '/api/courses')]); }
  catch (e) { return slidePane(`<div class="sp"><h1>Sem ligação ao quiz</h1><p>Confirma que o quiz está ligado (iniciar-online.bat).</p><p class="muted">${esc(e.message)}</p></div>`); }
  qz = qz.filter(q => q.questions.length);
  if (!qz.length) return slidePane(`<div class="sp"><h1>Ainda não há questionários</h1><p>Cria um no painel do formador e volta aqui.</p></div>`);
  const c = slideCfg || {};
  const pv = slidePane(`<form class="sp sp-form" id="spForm">
    <h2>Este diapositivo mostra…</h2>
    <label>Questionário <select id="spQuiz">${cs.map(co => { const list = qz.filter(q => q.courseId === co.id); return list.length ? `<optgroup label="${esc(co.name)}">${list.map(q => `<option value="${q.id}" ${q.id === c.quizId ? 'selected' : ''}>${esc(q.title)}</option>`).join('')}</optgroup>` : ''; }).join('')}</select></label>
    <div class="sp-roles">
      <label><input type="radio" name="spRole" value="join" ${c.role !== 'question' && c.role !== 'final' ? 'checked' : ''}> 📱 Entrada (QR code)</label>
      <label><input type="radio" name="spRole" value="question" ${c.role === 'question' ? 'checked' : ''}> ❓ Pergunta</label>
      <label><input type="radio" name="spRole" value="final" ${c.role === 'final' ? 'checked' : ''}> 🏆 Pódio final</label>
    </div>
    <label id="spQL">Pergunta <select id="spQ"></select></label>
    <label>Como avançam as perguntas <select id="spMode"><option value="manual">🎮 Manual: fechas tu cada pergunta</option><option value="timed" ${c.mode === 'timed' ? 'selected' : ''}>⏱ Por tempo: fecham sozinhas</option></select></label>
    <label class="sp-chk"><input type="checkbox" id="spCtl" ${slideWithControls() ? 'checked' : ''}> 🎮 Mostrar os botões do formador nos diapositivos (para apresentar sem o separador do formador). Vale para todos os diapositivos deste computador.</label>
    <div class="row"><button class="btn primary">Guardar</button>${slideCfg ? '<button type="button" class="btn ghost" id="spCancel">Cancelar</button>' : ''}</div>
    <p class="muted">Dica: um diapositivo de entrada no início e um diapositivo por pergunta. O diapositivo de cada pergunta pode ter o teu conteúdo à volta (o quiz ocupa só a caixa).</p></form>`);
  const fillQ = () => {
    const q = qz.find(x => x.id === $('#spQuiz', pv).value);
    $('#spQ', pv).innerHTML = q.questions.map((x, i) => `<option value="${x.id}" ${x.id === c.qid ? 'selected' : ''}>${i + 1}. ${esc(slideKind(x))} · ${esc(String(x.text).replace(/\[\[|\]\]/g, '').slice(0, 70))}</option>`).join('');
  };
  const syncRole = () => { $('#spQL', pv).hidden = $('[name=spRole]:checked', pv).value !== 'question'; };
  $('#spQuiz', pv).onchange = fillQ; $$('[name=spRole]', pv).forEach(r => r.onchange = syncRole); fillQ(); syncRole();
  if ($('#spCancel', pv)) $('#spCancel', pv).onclick = slidePreview;
  $('#spForm', pv).onsubmit = e => {
    e.preventDefault();
    const q = qz.find(x => x.id === $('#spQuiz', pv).value), role = $('[name=spRole]:checked', pv).value;
    const k = q.questions.findIndex(x => x.id === $('#spQ', pv).value);
    try { localStorage.setItem('aq_slideview', $('#spCtl', pv).checked ? 'ctl' : 'proj'); } catch {}
    const cfg = { quizId: q.id, quizTitle: q.title, role, mode: $('#spMode', pv).value, qTotal: q.questions.length };
    if (role === 'question') Object.assign(cfg, { qid: q.questions[k].id, qNum: k + 1, qKind: slideKind(q.questions[k]), qText: String(q.questions[k].text).replace(/\[\[|\]\]/g, '') });
    slideGetSel().then(sel => { if (sel) { cfg.slideId = sel.id; cfg.slideIdx = sel.index; } slideStore.set(cfg, () => { slideCfg = window.slideCfg = cfg; slidePreview(); }); });
  };
}

// nome do tipo de atividade (para saber o que é cada pergunta ao escolher)
const slideKind = x => x.poll ? '📊 Votação' : x.type === 'mc' && /^Mito ou facto/i.test(x.text || '') ? '🤔 Mito ou facto' : (typeof QTYPE_LABEL !== 'undefined' && QTYPE_LABEL[qType(x)]) || 'Pergunta';
// ---------- a apresentar ----------
let slideT = null, slideMine = null, slideKnown = false, slideFired = false, slideAsleep = false, slideSleepT = null, slideAudible = null, slideQuiet = null, slideWaitSince = 0;
const slideTimeout = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r(undefined), ms))]);
function slideOnSocket(sock) {
  // A apresentação pode ter dezenas de diapositivos com o suplemento, todos carregados ao mesmo tempo. Só liga ao quiz
  // o diapositivo que está à vista e o seguinte (já ligado mas calado, para arrancar logo quando lá se chegar).
  // Fora de vista fica calado (não recebe o estado a cada resposta dos formandos) e ao fim de 2 min desliga.
  const quiet = q => {
    if (q === slideQuiet) return;
    slideQuiet = q; document.body.classList.add('slide-wait');   // até chegar o estado fresco, não mostra o ecrã antigo
    if (sock.connected) sock.emit('host:quiet', q);
  };
  const wake = () => { clearTimeout(slideSleepT); slideSleepT = null; if (!sock.connected && !sock.active) { document.body.classList.add('slide-wait'); sock.connect(); } };
  const sleep = () => {
    if (slideSleepT || (!sock.connected && !sock.active)) return;
    slideSleepT = setTimeout(() => { slideSleepT = null; if (slideMine === false) { slideAsleep = true; sock.disconnect(); } }, 120000);
  };
  sock.on('disconnect', () => { if (slideAsleep) document.body.classList.remove('offline'); });
  // o PowerPoint carrega os diapositivos com o suplemento todos ao mesmo tempo: só o que está à vista pode mandar.
  // Sabe-se qual é pelo id do diapositivo (guardado ao configurar). Sem esse id, as perguntas não arrancam sozinhas
  // (aparece o botão "Começar a pergunta"), para nunca começarem fora do sítio.
  const auto = () => !slideDup() && (slideMine === true || (slideKnown && slideMine === null && slideCfg.role === 'join' && document.visibilityState === 'visible'));
  const fire = (force, manual) => {
    if (!manual && !auto()) return;
    clearTimeout(slideT);
    slideT = setTimeout(() => sock.emit('host:slide', { ...slideCfg, force: !!force, manual: !!manual }, r => {
      if (r && r.conflict) slideConflict(r.conflict); else if (r && r.error) toast(r.error, 6000);
      else if (r && r.ignored) setTimeout(() => { if (slideMine === true) slideFired = false; }, 3000);   // outro diapositivo pediu há instantes: tenta outra vez
    }), 400);
  };
  window.slideFire = force => { if (!slideLive) return; wake(); quiet(false); fire(force, true); };
  // voltou-se a editar: desliga-se do quiz (ao voltar à apresentação, liga outra vez só se estiver à vista)
  window.slidePause = () => {
    clearTimeout(slideT); clearTimeout(slideSleepT); slideSleepT = null;
    slideFired = false; slideQuiet = null; slideWaitSince = 0; slideAudible = null;
    if (sock.connected || sock.active) { slideAsleep = true; sock.disconnect(); }
  };
  window.slideResume = () => { slideFired = false; slideQuiet = null; slideWaitSince = 0; slideAudible = null; check().catch(() => {}); };
  document.addEventListener('visibilitychange', () => { slideFired = false; });
  // este diapositivo está à vista? (de 0,7 em 0,7 s quando está ou pode estar; de 1 em 1 s quando não está).
  // Um pedido de cada vez ao PowerPoint, com limite de 3 s: muitos pedidos acumulados deixavam o PowerPoint lento.
  let busy = false;
  const check = async () => {
    if (busy || !slideLive) return; busy = true;   // a editar não pergunta nada ao PowerPoint
    try {
      slideBeat();
      const sel = await slideTimeout(slideGetSel(), 3000);
      if (sel === undefined) return;   // o PowerPoint não respondeu a tempo: tenta na próxima volta
      const id = sel ? sel.id : null;
      const now = id == null || slideCfg.slideId == null ? null : id === slideCfg.slideId;
      const first = !slideKnown; slideKnown = true;
      if (now !== slideMine || first) { slideMine = now; slideFired = false; slideCheck(); }
      // o seguinte na apresentação liga já (calado), para arrancar sem esperar pela ligação
      const near = !!(sel && slideCfg.slideIdx && sel.index + 1 === slideCfg.slideIdx);
      if (slideMine !== false || near) { wake(); quiet(slideMine === false); } else { quiet(true); sleep(); }
      // só um diapositivo toca os sons (no modo de orador o mesmo diapositivo aparece em duas janelas)
      const scrOn = slideWithControls() || !(S && S.settings && S.settings.screenSound === false);   // 📺 Som no ecrã (no separador do formador)
    const audible = (now === true || (now === null && slideCfg.role === 'join')) && slideSoundLeader() && scrOn;
      if (audible !== slideAudible) { slideAudible = audible; Sound.setForcedOff(!audible); }
      // à vista mas preso em «A ligar ao quiz…» há mais de 8 s: volta a pedir o estado e, se preciso, volta a ligar
      const waiting = document.body.classList.contains('slide-wait') && slideMine !== false && !slideQuiet;
      if (!waiting) slideWaitSince = 0;
      else if (!slideWaitSince) slideWaitSince = Date.now();
      else if (Date.now() - slideWaitSince > 8000) {
        slideWaitSince = Date.now();
        if (sock.connected) sock.emit('host:quiet', false); else { try { sock.disconnect(); } catch {} sock.connect(); }
      }
      // arranca uma vez por "visita" ao diapositivo, e só 2 s depois de a apresentação começar: dá tempo a todas as
      // cópias carregadas de se anunciarem, para se apanhar diapositivos repetidos antes de alguém arrancar
      if (!slideFired && sock.connected && Date.now() - slideLiveAt > 2000 && auto()) { slideFired = true; fire(); }
    } finally { busy = false; }
  };
  sock.on('connect', () => {
    if (!slideLive) { slideAsleep = true; sock.disconnect(); return; }   // entretanto voltou-se a editar
    slideAsleep = false; slideFired = false; if (slideQuiet) sock.emit('host:quiet', true); check().catch(() => {});
  });
  const loop = async () => { try { await check(); } catch {} setTimeout(loop, !slideLive ? 1500 : slideMine === false ? 1000 : 700); };
  loop();
  if (officeOk) try { Office.context.document.addHandlerAsync(Office.EventType.DocumentSelectionChanged, () => check().catch(() => {})); } catch {}
  sock.on('state', () => { if (!slideQuiet) document.body.classList.remove('slide-wait'); setTimeout(slideCheck, 50); });
}
// o mesmo diapositivo em duas janelas (modo de orador): só uma cópia toca os sons
function slideSoundLeader() {
  if (!slideCfg || slideCfg.slideId == null) return true;
  const k = 'aq_snd_' + slideCfg.slideId;
  try {
    const o = JSON.parse(localStorage.getItem(k) || 'null');
    if (!o || o.i === slideInst || Date.now() - o.t > 2500) { localStorage.setItem(k, JSON.stringify({ i: slideInst, t: Date.now() })); return true; }
    return false;
  } catch { return true; }
}
// botões do diapositivo: a entrada não começa o quiz; numa pergunta, o botão amarelo só faz os passos dessa pergunta
// (pergunta → fechar → sondagem → resposta certa → ranking); a seguinte começa no diapositivo dela
// várias cópias com o mesmo diapositivo e papéis diferentes (configuração antiga ou estragada): nenhuma arranca sozinha
function slideBeat() {
  if (!slideCfg || slideCfg.slideId == null) return;
  try { localStorage.setItem('aq_inst_' + slideInst, JSON.stringify({ s: slideCfg.slideId, k: slideCfg.role + ':' + (slideCfg.qid || ''), t: Date.now() })); } catch {}
}
function slideDup() {
  if (!slideCfg || slideCfg.slideId == null) return false;
  const me = slideCfg.role + ':' + (slideCfg.qid || '');
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i); if (!k.startsWith('aq_inst_') || k === 'aq_inst_' + slideInst) continue;
      const o = JSON.parse(localStorage.getItem(k) || 'null');
      if (!o || Date.now() - o.t > 5000) { if (o && Date.now() - o.t > 60000) localStorage.removeItem(k); continue; }
      if (o.s === slideCfg.slideId && o.k !== me) return true;
    }
  } catch {}
  return false;
}
function slideTweak() {
  if (!slideCfg || !S || !$('.controls')) return;
  const nb = $('#btnNext'), c = slideCfg;
  let hide = false, msg = '';
  if (c.role === 'join' && S.phase !== 'end') { hide = true; msg = S.phase === 'lobby' ? '➡ Quando todos tiverem entrado, avança para o diapositivo seguinte' : ''; }
  // entrada com o quiz já a meio (ex.: sessão de um ensaio anterior): botão para começar de novo
  let rb = $('#slideRestart');
  const wantR = c.role === 'join' && S.phase !== 'lobby';
  if (wantR && !rb) {
    rb = document.createElement('button'); rb.id = 'slideRestart'; rb.className = 'btn small'; rb.textContent = '🔄 Recomeçar o quiz';
    rb.onclick = () => {
      if (!rb.dataset.armed) { rb.dataset.armed = '1'; rb.textContent = 'Carrega outra vez: nova sessão'; setTimeout(() => { if (rb.isConnected) { delete rb.dataset.armed; rb.textContent = '🔄 Recomeçar o quiz'; } }, 3500); return; }
      socket.emit('host:slide', { ...slideCfg, manual: true, restart: true }, r => r && r.error && toast(r.error, 6000));
    };
    $('.controls').appendChild(rb);
  }
  if (rb && !wantR) rb.remove();
  else if (c.role === 'question') {
    const here = S.question && S.question.id === c.qid;
    if (!here && S.phase !== 'end') hide = true;
    else if (nb && /Próxima pergunta|Resultados finais/.test(nb.textContent)) { hide = true; msg = '➡ Avança para o diapositivo seguinte'; }
  }
  if (nb && (nb.style.display === 'none') !== hide) nb.style.display = hide ? 'none' : '';
  const ci = $('#ctlInfo'); if (ci && ci.textContent.includes('espaço')) ci.textContent = ci.textContent.replace(' · espaço/→ avança', '');   // termina-se no diapositivo final ou no painel
  if (slideMine === true && slideDup()) msg = '⚠ Vários diapositivos ligados ao mesmo sítio: a editar, carrega em ⚙ Mudar → Guardar em cada um';
  let n = $('#slideNote');
  if (!n && msg) { n = document.createElement('span'); n.id = 'slideNote'; $('.controls').appendChild(n); }
  if (n && n.textContent !== msg) n.textContent = msg;
  if (n && (n.style.display === 'none') !== !msg) n.style.display = msg ? '' : 'none';
}
// a pergunta deste diapositivo não começou sozinha (ex.: o PowerPoint não avisou): botão para a começar
function slideCheck() {
  let b = $('#slideGo');
  const c = slideCfg, need = slideLive && slideMine !== false && c && c.role === 'question' && (!S || S.phase !== 'end' && S.phase !== 'exam'
    && !(S.question && S.question.id === c.qid) && !(S.askedIds || []).includes(c.qid));
  if (!need) { if (b) b.remove(); return; }
  if (!b) { b = document.createElement('button'); b.id = 'slideGo'; b.className = 'btn primary'; document.body.appendChild(b); b.onclick = () => window.slideFire && window.slideFire(); }
  b.textContent = `▶ Começar a pergunta ${c.qNum}`;
}
function slideConflict(title) {
  const d = document.createElement('div'); d.className = 'dlg dlg-keep';
  d.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:100;display:grid;place-items:center;padding:16px';
  d.innerHTML = `<div class="card center" style="max-width:540px"><h2>Está a decorrer outro questionário</h2><p>«${esc(title)}» ainda está aberto.</p>
    <p class="muted">Ao passar para este, os formandos continuam ligados, com o mesmo código. O que já foi respondido em «${esc(title)}» fica guardado (se voltares a ele, continua onde ficou).</p>
    <div class="row" style="justify-content:center"><button class="btn primary" id="cfYes">Passar para este questionário</button><button class="btn ghost" id="cfNo">Manter</button></div></div>`;
  document.body.appendChild(d);
  $('#cfYes', d).onclick = () => { d.remove(); window.slideFire(true); };
  $('#cfNo', d).onclick = () => d.remove();
}

// arranque: espera pelo Office (dentro do PowerPoint é ele que diz o papel do diapositivo e se se está a apresentar;
// sem ele o diapositivo não sabe o que mostrar, por isso não se arranca sem ele)
if (window.Office && Office.onReady) {
  Office.onReady(info => {
    officeOk = !!(info && info.host) || !!(Office.context && Office.context.document && typeof Office.context.document.getActiveViewAsync === 'function');
    slideBoot();
  });
  setTimeout(() => { if (!slideBooted) document.body.classList.add('slow'); }, 10000);   // está a demorar: avisa
} else slideBoot();
