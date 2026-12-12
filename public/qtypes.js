// Ajudas partilhadas (formador e formandos) para os tipos de pergunta.
const QTYPE_LABEL = { mc: 'Escolha múltipla', tf: 'Verdadeiro / Falso', fill: 'Completar espaços', open: 'Resposta livre', scale: 'Escala (1–5 ou 1–10)', cloud: '☁️ Nuvem de palavras', rank: '🔢 Ranking de opções', scramble: '🔤 Letras baralhadas', cross: '✏️ Palavras cruzadas', guess: '🟩 Adivinha a palavra', hangman: '🪢 Jogo da forca', potato: '🥔 Batata quente (jogo em grupo)', number: '🔢 Adivinhar um número', match: '🔗 Correspondência', spot: '🎯 Encontrar na imagem' };
const qType = q => (q && ['mc', 'tf', 'fill', 'open', 'scale', 'cloud', 'rank', 'scramble', 'cross', 'guess', 'number', 'match', 'spot', 'potato', 'hangman'].includes(q.type)) ? q.type : 'mc';
// tem resposta certa? (ranking só quando tem ordem certa)
const qGraded = q => { const t = qType(q); return t === 'rank' ? !!q.ordered : t === 'mc' && q && q.poll ? false : !['scale', 'open', 'cloud'].includes(t); };
// encontrar na imagem: uma ou várias zonas certas (as perguntas antigas tinham só "zone")
const zonesOfQ = q => Array.isArray(q.zones) && q.zones.length ? q.zones : q.zone ? [q.zone] : [];
// nº de problemas a encontrar (várias zonas com o mesmo "g" valem por um) e o nº de cada zona
const spotNumOf = q => { const seen = new Map(); return zonesOfQ(q).map((z, k) => { const g = z.g != null ? 'g' + z.g : 'z' + k; if (!seen.has(g)) seen.set(g, seen.size + 1); return seen.get(g); }); };
const spotCountQ = q => new Set(spotNumOf(q)).size;
// Nota de 0 a 20: média das perguntas com resposta certa (as meio certas contam a parte certa; certa = inteira).
// Não contam: opiniões, votações, respostas livres por validar e jogos ao vivo (batata quente).
// escala qualitativa (sobre a % de acerto): <50 Insuficiente · 50–69 Suficiente · 70–89 Elevado · ≥90 Excelente
const QUAL_LEVELS = [[90, 'Excelente'], [70, 'Elevado'], [50, 'Suficiente'], [0, 'Insuficiente']];
const qualOf = pct => pct == null ? null : QUAL_LEVELS.find(([min]) => pct >= min)[1];
function finalGradeOf(questions, answers, asked, sid, scale = 20) {
  if (scale === 'q') { const pct = finalGradeOf(questions, answers, asked, sid, 100); return pct == null ? null : `${qualOf(pct)} (${pct}%)`; }
  const idx = asked.filter(i => { const q = questions[i]; if (!q || qType(q) === 'potato') return false; return qGraded(q) || Object.values(answers[i] || {}).some(a => a.correct != null); });
  if (!idx.length) return null;
  // (como no servidor: certa = 1, ou a parte em credit — na avaliação final, acertar depois de recomeçar a palavra vale metade)
  const part = v => Math.max(0, Math.min(1, v));
  const sum = idx.reduce((s, i) => { const a = (answers[i] || {})[sid]; if (!a) return s; return s + (a.correct === true ? (typeof a.credit === 'number' ? part(a.credit) : 1) : typeof a.frac === 'number' ? part(a.frac) : 0); }, 0);
  return scale === 100 ? Math.round(sum / idx.length * 100) : Math.round(sum / idx.length * 200) / 10;
}
const fmtGrade = (g, scale = 20) => g == null ? '—' : String(g).replace('.', ',') + (scale === 100 ? '%' : '');
const gradeScaleOf = st => (st || {}).gradeScale === 100 ? 100 : (st || {}).gradeScale === 'q' ? 'q' : 20;
const BLANK_RX = /\[\[([^\]]+?)\]\]/g;
// partes de texto entre os espaços: "A capital é [[Lisboa]]." → ["A capital é ", "."]
const fillPartsOf = text => String(text || '').split(BLANK_RX).filter((_, i) => i % 2 === 0);
const fillBlanksOf = text => [...String(text || '').matchAll(BLANK_RX)].map(m => m[1].trim());
const qnorm = t => String(t ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
// frase com os espaços: slot(i) devolve o HTML de cada espaço
function sentenceHtml(parts, slot) {
  return parts.map((p, i) => esc(p) + (i < parts.length - 1 ? slot(i) : '')).join('');
}
// banco de palavras (as certas + as extra), sem repetidos e por ordem alfabética (uma palavra só de símbolos, = ou #, conta pelo próprio símbolo)
function bankOf(q) {
  const seen = new Set(), out = [];
  for (const w of [...fillBlanksOf(q.text), ...(q.options || [])]) { const k = qnorm(w) || String(w ?? '').replace(/\s+/g, ''); if (k && !seen.has(k)) { seen.add(k); out.push(w); } }
  return out.sort((a, b) => a.localeCompare(b, 'pt'));
}
// texto da pergunta para títulos (espaços como ____)
const qTitle = q => qType(q) === 'fill' ? String(q.text).replace(BLANK_RX, '_____') : q.text;
// resposta certa em texto curto, para listas
function solutionText(q) {
  const t = qType(q);
  if (t === 'hangman') return String(q.answer || '').toUpperCase();
  if (t === 'potato') return (q.rounds || []).map(r => `${r.theme}: ${(Array.isArray(r.words) ? r.words : []).join(', ')}`).join(' | ');
  if (t === 'mc' && q.poll) return 'Votação (sem resposta certa)';
  if (t === 'mc' || t === 'tf') return (q.correct || []).map(k => `${LETTERS[k]}) ${q.options[k]}`).join(' | ');
  if (t === 'fill') return fillBlanksOf(q.text).join(' · ');
  if (t === 'open') return (q.accepted || []).length ? 'Modelo: ' + q.accepted.join(' · ') + ' (validada pelo formador)' : 'Resposta livre (validada pelo formador)';
  if (t === 'cloud') return 'Nuvem de palavras (sem resposta certa)';
  if (t === 'scramble' || t === 'guess') return String(q.answer || '').toUpperCase();
  if (t === 'number') return String(q.answer);
  if (t === 'match') return (q.pairs || []).map(p => `${p.left} → ${p.right}`).join(' · ');
  if (t === 'spot') return spotCountQ(q) > 1 ? `As ${spotCountQ(q)} zonas marcadas na imagem` : 'A zona marcada na imagem';
  if (t === 'cross') return ((q.cross || {}).words || []).map(w => `${w.n}${w.dir === 'a' ? '→' : '↓'} ${w.display}`).join(' · ');
  if (t === 'rank') return q.ordered ? 'Ordem: ' + q.options.map((o, k) => `${k + 1}. ${o}`).join(' · ') : 'Ranking de opinião (sem ordem certa)';
  return `Escala 1–${q.scaleTo === 10 ? 10 : 5} (sem resposta certa)`;
}

// texto completo para as fichas (sem letras nem abreviaturas)
const fillSentenceOf = (q, words) => { let k = 0; return String(q.text).replace(BLANK_RX, () => words[k++] || '_____'); };
function plainCorrectOf(q) {
  const t = qType(q);
  if (t === 'hangman') return String(q.answer || '').toUpperCase();
  if (t === 'potato') return (q.rounds || []).map(r => `${r.theme}: ${(Array.isArray(r.words) ? r.words : []).join(', ')}`).join(' | ');
  if (t === 'mc' && q.poll) return 'Votação (sem resposta certa)';
  if (t === 'mc' || t === 'tf') return q.correct.map(i => q.options[i]).join(' / ');
  if (t === 'fill') return fillSentenceOf(q, fillBlanksOf(q.text));
  if (t === 'open') return (q.accepted || []).length ? q.accepted.join(' / ') : 'Sem resposta modelo (validada pelo formador)';
  if (t === 'rank' && q.ordered) return q.options.map((o, k) => `${k + 1}. ${o}`).join('; ');
  if (t === 'scramble' || t === 'guess') return String(q.answer || '').toUpperCase();
  if (t === 'number') return String(q.answer);
  if (t === 'match') return (q.pairs || []).map(p => `${p.left} → ${p.right}`).join('; ');
  if (t === 'spot') return spotCountQ(q) > 1 ? `As ${spotCountQ(q)} zonas marcadas na imagem` : 'A zona marcada na imagem';
  if (t === 'cross') return ((q.cross || {}).words || []).map(w => `${w.n} ${w.dir === 'a' ? 'horizontal' : 'vertical'}: ${w.display}`).join('; ');
  return '—';
}
function plainAnswerOf(q, a) {
  if (!a) return '';
  const t = qType(q);
  // na avaliação final com tempo geral, quem falhou a palavra pode recomeçá-la (acertar depois disso vale metade)
  const rt = a.retry ? (a.correct ? ', depois de recomeçar: vale metade' : ', depois de recomeçar') : '';
  if (t === 'hangman') return `${a.correct ? 'Acertou' : 'Não acertou'}${rt} com ${a.wrong || 0} erro(s) · letras: ${(a.value || []).join(' ') || '—'}`;
  if (t === 'potato') return `Palavras: ${(a.value || []).join(', ') || '—'} · ${a.points || 0} pontos${a.booms ? ` · rebentou ${a.booms}×` : ''}`;
  if (t === 'mc' || t === 'tf') return q.options[a.option];
  if (t === 'fill') return fillSentenceOf(q, a.value || []);
  if (t === 'scale') { const N = q.scaleTo === 10 ? 10 : 5, lab = a.value === 1 ? q.scaleMin : a.value === N ? q.scaleMax : ''; return `${a.value} de ${N}${lab ? ' (' + lab + ')' : ''}`; }
  if (t === 'cloud') return (a.value || []).join(', ');
  if (t === 'rank') return (a.value || []).map((k, pos) => `${pos + 1}. ${q.options[k]}`).join('; ');
  if (t === 'scramble') return String(a.value || '').toUpperCase();
  if (t === 'number') return String(a.value) + (a.correct ? '' : ` (a resposta era ${q.answer})`);
  if (t === 'match') return (q.pairs || []).map((p, i) => `${p.left} → ${((q.pairs || [])[(a.value || [])[i]] || {}).right || '—'}${(a.value || [])[i] === i ? ' ✓' : ' ✗'}`).join('; ');
  if (t === 'spot') return spotCountQ(q) > 1 ? `Encontrou ${a.right || 0} de ${spotCountQ(q)}` : a.correct ? 'Tocou na zona certa' : 'Tocou fora da zona certa';
  if (t === 'guess') return `Tentativas: ${(a.value || []).join(', ')}${a.correct ? ` — acertou à ${a.tries}ª` : ' — não acertou'}${rt}`;
  if (t === 'cross') return ((q.cross || {}).words || []).map((w, k) => `${w.n} ${w.dir === 'a' ? 'horizontal' : 'vertical'}: ${(a.value || [])[k] || '(em branco)'}${(a.value || [])[k] === w.word ? ' ✓' : ' ✗'}`).join('; ');
  return String(a.value ?? '');
}

// Palavras cruzadas: desenha a grelha. letters = { "r,c": "A" } (o que mostrar em cada casa);
// mark = { "r,c": 'ok' | 'bad' | 'on' } para pintar casas. Precisa de crossword.js (crosswordCells).
function crossGridHtml(cw, letters = {}, mark = {}, cls = '') {
  const cells = crosswordCells(cw);
  let html = `<div class="cw-grid ${cls}" style="--cols:${cw.cols};--rows:${cw.rows}">`;
  for (let r = 0; r < cw.rows; r++) for (let c = 0; c < cw.cols; c++) {
    const k = r + ',' + c, cell = cells[k];
    html += cell ? `<div class="cw-cell ${mark[k] || ''}" data-rc="${k}">${cell.n ? `<sup>${cell.n}</sup>` : ''}<span>${esc(letters[k] || '')}</span></div>` : '<div class="cw-x"></div>';
  }
  return html + '</div>';
}
// letras de cada casa a partir das palavras escritas (lista pela ordem de cw.words)
function crossLetters(cw, values) {
  const out = {};
  cw.words.forEach((w, k) => { const v = (values || [])[k] || ''; for (let i = 0; i < w.len; i++) { const ch = v[i]; if (ch) out[(w.r + (w.dir === 'd' ? i : 0)) + ',' + (w.c + (w.dir === 'a' ? i : 0))] = ch; } });
  return out;
}
const crossCellsOf = (w) => Array.from({ length: w.len }, (_, i) => (w.r + (w.dir === 'd' ? i : 0)) + ',' + (w.c + (w.dir === 'a' ? i : 0)));

// ---------- Jogo da forca: desenho (divertido, sem nada gráfico) ----------
// O boneco está de pé debaixo da forca. A cada erro cai-lhe uma peça (chapéu, braços, pernas, corpo e, no fim, a cabeça),
// que fica no chão; a cara vai mudando. Se acertar, salta de alegria com os braços no ar.
// wrong = erros, max = erros permitidos, solved = acertou, fresh = nº do erro que acabou de acontecer (para animar a queda)
function hangmanSvg(wrong, max, solved, fresh) {
  max = max || 7;
  const stage = Math.min(7, Math.round(wrong * 7 / max));                 // 0..7 peças perdidas (proporcional aos erros permitidos)
  const lost = stage >= 7 && !solved, k = i => stage >= i;      // a peça i já caiu? (quem acerta fica como estava: feliz, a saltar, mas sem as peças que perdeu)
  const fall = i => fresh != null && Math.min(7, Math.round(fresh * 7 / max)) === i ? ' hm-fall' : '';
  const mood = solved ? 'M73 51 Q80 59 87 51' : stage <= 1 ? 'M74 52 Q80 57 86 52' : stage <= 3 ? 'M74 54 L86 54' : 'M74 56 Q80 51 86 56';
  const eyes = lost ? '<path d="M73 43 l5 5 m0 -5 l-5 5 M82 43 l5 5 m0 -5 l-5 5" class="hm-l"/>' : '<circle cx="76" cy="46" r="1.8" class="hm-f"/><circle cx="84" cy="46" r="1.8" class="hm-f"/>';
  const up = solved;   // braços no ar
  // peças de pé (as que ainda não caíram)
  const parts = [
    !k(1) && '<path d="M68 36 h24 M72 36 v-9 h16 v9" class="hm-hat"/>',
    !k(2) && `<path d="M80 66 L${up ? '66 50' : '67 80'}" class="hm-l"/>`,
    !k(3) && `<path d="M80 66 L${up ? '94 50' : '93 80'}" class="hm-l"/>`,
    !k(4) && '<path d="M80 92 L71 118" class="hm-l"/>',
    !k(5) && '<path d="M80 92 L89 118" class="hm-l"/>',
    !k(6) && '<path d="M80 58 L80 92" class="hm-l"/>',
    !k(7) && `<g><circle cx="80" cy="48" r="10" class="hm-head"/>${eyes}<path d="${mood}" class="hm-l" fill="none"/></g>`,
  ].filter(Boolean).join('');
  // peças caídas no chão (com uma animação de queda para a última)
  const floor = [
    k(1) && `<path d="M98 128 h18 M101 128 v-7 h12 v7" class="hm-hat${fall(1)}"/>`,
    k(2) && `<path d="M58 126 l12 -3" class="hm-l${fall(2)}"/>`,
    k(3) && `<path d="M100 120 l12 4" class="hm-l${fall(3)}"/>`,
    k(4) && `<path d="M40 128 l14 -2" class="hm-l${fall(4)}"/>`,
    k(5) && `<path d="M92 131 l14 -1" class="hm-l${fall(5)}"/>`,
    k(6) && `<path d="M62 131 l22 -1" class="hm-l${fall(6)}"/>`,
    k(7) && `<g class="${fall(7)}"><circle cx="80" cy="122" r="10" class="hm-head"/><path d="M73 117 l5 5 m0 -5 l-5 5 M82 117 l5 5 m0 -5 l-5 5 M75 128 Q80 124 85 128" class="hm-l" fill="none"/><text x="93" y="112" class="hm-star">✦ ✧</text></g>`,
  ].filter(Boolean).join('');
  return `<svg class="hm ${solved ? 'hm-win' : ''} ${lost ? 'hm-lost' : ''}" viewBox="0 0 130 140" role="img" aria-label="Forca: ${wrong} de ${max} erros">
    <path d="M8 134 H122" class="hm-g"/><path d="M24 134 V10 H80 V28 M24 26 L40 10" class="hm-g"/><circle cx="80" cy="31" r="3" class="hm-rope"/>
    <g class="${solved ? 'hm-jump' : ''}">${parts}${solved ? '<text x="56" y="42" class="hm-star hm-spark">✦</text><text x="97" y="36" class="hm-star hm-spark hm-spark2">✧</text>' : ''}</g>${floor}</svg>`;
}

// ---------- Batata quente: batata desenhada com rastilho, e a explosão ----------
// O rastilho sai do topo da batata; a parte que falta arder vai da batata até à faísca.
const POT_FUSE_D = 'M114 63 C 117 42, 136 43, 141 28 S 161 7, 181 15';
let potUid = 0;
function potatoSvg() {
  const g = 'potg' + (++potUid) + Math.random().toString(36).slice(2, 6);   // um degradê por batata (vários no ecrã)
  return `<svg class="pot-svg" viewBox="0 0 200 200" aria-hidden="true">
    <defs><radialGradient id="${g}" cx="36%" cy="30%" r="80%"><stop offset="0" stop-color="#f7d29e"/><stop offset=".5" stop-color="#dba465"/><stop offset="1" stop-color="#9c6129"/></radialGradient></defs>
    <ellipse class="pot-ground" cx="106" cy="187" rx="60" ry="8"/>
    <path class="pot-fuse-burnt" d="${POT_FUSE_D}"/><path class="pot-fuse-cord" d="${POT_FUSE_D}"/>
    <g class="pot-body">
      <path class="pot-skin" fill="url(#${g})" d="M46 116 C 40 86, 62 64, 98 62 C 124 60, 152 68, 165 90 C 177 110, 173 138, 160 156 C 146 176, 114 183, 86 177 C 60 172, 50 148, 46 116 Z"/>
      <g class="pot-tex">
        <path d="M60 98 q5 -4 10 0"/><path d="M150 132 q4 4 0 9"/><path d="M78 164 q5 3 10 0"/><path d="M140 80 q5 -2 9 2"/>
        <circle cx="66" cy="140" r="2.2"/><circle cx="150" cy="110" r="1.8"/><circle cx="118" cy="168" r="2"/><circle cx="104" cy="76" r="1.6"/><circle cx="58" cy="122" r="1.4"/><circle cx="132" cy="158" r="1.5"/>
      </g>
      <ellipse class="pot-shine" cx="80" cy="88" rx="22" ry="10" transform="rotate(-24 80 88)"/><ellipse class="pot-shine2" cx="62" cy="108" rx="5" ry="3" transform="rotate(-50 62 108)"/>
      <g class="pot-face">
        <g class="pot-brows"><path d="M76 103 L94 97"/><path d="M136 101 L118 95"/></g>
        <ellipse class="pot-eyew" cx="88" cy="117" rx="9.5" ry="11.5"/><ellipse class="pot-eyew" cx="124" cy="115" rx="9.5" ry="11.5"/>
        <circle class="pot-pupil" cx="90" cy="119" r="4.8"/><circle class="pot-pupil" cx="126" cy="117" r="4.8"/>
        <circle class="pot-glint" cx="92" cy="116" r="1.7"/><circle class="pot-glint" cx="128" cy="114" r="1.7"/>
        <ellipse class="pot-cheek" cx="73" cy="137" rx="8" ry="5"/><ellipse class="pot-cheek" cx="140" cy="134" rx="8" ry="5"/>
        <path class="pot-mouth m-calm" d="M96 139 Q106 148 117 138"/>
        <path class="pot-mouth m-worry" d="M94 143 q5.5 -5 11 0 t11 0"/>
        <ellipse class="pot-mouth m-panic" cx="106" cy="145" rx="7.5" ry="9.5"/>
        <path class="pot-sweat" d="M154 90 q7 10 0 15 q-7 -5 0 -15 z"/>
      </g>
    </g>
    <g class="pot-spark"><circle class="pot-spark-glow" r="12"/><circle class="pot-spark-core" r="5"/>
      <path class="pot-spark-rays" d="M0 -15 L1.5 -5 M13 -9 L4 -2 M14 6 L5 2 M-13 -9 L-4 -2 M-14 6 L-5 2 M0 14 L0 6"/></g>
  </svg>`;
}
// f = parte do rastilho que falta arder (1 = inteiro, 0 = a rebentar); a batata aquece (--heat) quando falta pouco
function potatoFuseSet(root, f) {
  const cord = root && root.querySelector('.pot-fuse-cord'), sp = root && root.querySelector('.pot-spark'); if (!cord || !sp) return;
  f = Math.max(0, Math.min(1, f));
  const L = cord.__len || (cord.__len = cord.getTotalLength()), l = f * L, p = cord.getPointAtLength(l);
  cord.style.strokeDasharray = `${l} ${L}`;
  sp.setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`);
  const h = Math.max(0, (.6 - f) / .6);   // só aquece na parte final
  root.style.setProperty('--heat', h.toFixed(3));
  const mood = h < .35 ? 'calm' : h < .75 ? 'worry' : 'panic';   // tranquila → preocupada (a suar) → em pânico
  if (root.dataset.mood !== mood) root.dataset.mood = mood;
}
// Rebenta: a batata vem para o centro, cresce e treme; depois clarão, onda de choque, bola de fogo, pedaços,
// faíscas, fumo e "BUM!", com o ecrã a abanar. from = onde estava a batata (getBoundingClientRect) ou nada.
function potatoExplode(from, opts = {}) {
  const fx = document.createElement('div'); fx.className = 'pot-fx' + (opts.small ? ' small' : '');
  const cx = innerWidth / 2, cy = innerHeight / 2, R = (a, b) => a + Math.random() * (b - a), k = opts.small ? .6 : 1;
  const x0 = from ? from.left + from.width / 2 - cx : 0, y0 = from ? from.top + from.height / 2 - cy : 0, s0 = from ? Math.max(.25, from.width / 200) : .3;
  const bits = Array.from({ length: 18 }, (_, i) => { const a = i / 18 * Math.PI * 2 + R(-.25, .25), d = R(170, 430) * k;
    return `<i class="pot-bit ${i % 3 ? 'chunk' : 'spark'}" style="--dx:${(Math.cos(a) * d).toFixed(0)}px;--dy:${(Math.sin(a) * d).toFixed(0)}px;--r:${R(-600, 600).toFixed(0)}deg;--s:${R(.6, 1.4).toFixed(2)};animation-delay:${R(0, .06).toFixed(2)}s"></i>`; }).join('');
  const smoke = Array.from({ length: 8 }, () => `<i class="pot-smoke" style="--dx:${R(-170, 170).toFixed(0) * k}px;--dy:${R(-230, -40).toFixed(0) * k}px;--s:${R(1.3, 2.6).toFixed(2)};animation-delay:${R(.05, .35).toFixed(2)}s"></i>`).join('');
  fx.innerHTML = `<div class="pot-fx-dim"></div>
    <div class="pot-fx-zoom" style="--x0:${x0.toFixed(0)}px;--y0:${y0.toFixed(0)}px;--s0:${s0.toFixed(2)};--s1:${opts.small ? 1.5 : 2.4}"><div class="pot-fx-shake">${potatoSvg()}</div></div>
    <div class="pot-fx-blast"><i class="pot-flash"></i><i class="pot-fire"></i><i class="pot-ring"></i><i class="pot-ring r2"></i>${smoke}${bits}<b class="pot-word">BUM!</b></div>`;
  document.body.appendChild(fx);
  potatoFuseSet(fx.querySelector('.pot-fx-shake'), .06);
  const calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches, T = calm ? 0 : 750;
  setTimeout(() => {
    fx.classList.add('boom'); if (opts.onBoom) opts.onBoom();
    const sh = opts.shake; if (sh && !calm) { sh.classList.remove('pot-quake'); void sh.offsetWidth; sh.classList.add('pot-quake'); setTimeout(() => sh.classList.remove('pot-quake'), 650); }
  }, T);
  setTimeout(() => fx.classList.add('out'), T + 1500);
  setTimeout(() => fx.parentNode && fx.parentNode.removeChild(fx), T + 2000);
}
