// Quiz ao vivo — quiz ao vivo para formações
// Iniciar: node server.js   (porta 3000 por omissão)
const express = require('express');
const http = require('http');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const os = require('os');
const QRCode = require('qrcode');
const { Server } = require('socket.io');
const Q = require('./questions'); // tipos de pergunta
const { buildDocx, buildKeyDocx } = require('./fichas-docx'); // fichas de respostas e lista de soluções em Word
const { buildKeyFromTemplate, buildStudentFromTemplate, templateFields } = require('./modelo-docx'); // teste no modelo Word do formador
const JSZip = require('jszip');

const PORT = parseInt(process.env.PORT || '3000', 10);
const DATA_DIR = path.join(__dirname, 'data');
const UPLOADS = path.join(DATA_DIR, 'uploads');
const RESULTS = path.join(DATA_DIR, 'results');
fs.mkdirSync(DATA_DIR, { recursive: true });

// Palavra-passe do formador: HOST_PASSWORD, ou uma gerada aleatoriamente no 1º arranque
// (guardada em data/palavra-passe-formador.txt). Nunca há uma palavra-passe por omissão conhecida.
const PW_FILE = path.join(DATA_DIR, 'palavra-passe-formador.txt');
let HOST_PASSWORD = (process.env.HOST_PASSWORD || '').trim();
let PW_GENERATED = false;
if (!HOST_PASSWORD) {
  if (fs.existsSync(PW_FILE)) HOST_PASSWORD = fs.readFileSync(PW_FILE, 'utf8').trim();
  if (!HOST_PASSWORD) {
    const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
    HOST_PASSWORD = [0, 1, 2].map(() => Array.from(crypto.randomBytes(4), b => abc[b % abc.length]).join('')).join('-');
    fs.writeFileSync(PW_FILE, HOST_PASSWORD + '\n', { mode: 0o600 });
    PW_GENERATED = true;
  }
}
if (HOST_PASSWORD.length < 8) { console.error('HOST_PASSWORD tem de ter pelo menos 8 caracteres.'); process.exit(1); }

// comparação em tempo constante
function pwOk(given) {
  const a = crypto.createHash('sha256').update(String(given ?? '')).digest();
  const b = crypto.createHash('sha256').update(HOST_PASSWORD).digest();
  return crypto.timingSafeEqual(a, b);
}

// Tentativas erradas respondem com atraso (trava quem tenta adivinhar). Não há bloqueio,
// para que um aluno nunca consiga impedir o formador de entrar.
const FAIL_DELAY_MS = 1500;
// Palavra-passe: as tentativas de cada origem (computador) são vistas uma de cada vez e cada erro faz esperar
// 1,5 s antes da seguinte — tentar em paralelo deixa de ajudar. Quem acerta (o formador) não espera, e as
// tentativas de outro computador nunca atrasam o do formador. Mais de 20 em fila: recusadas sem as ver.
const pwQueues = new Map();
const originOf = (ip, cf) => /^(::1|127\.0\.0\.1|::ffff:127\.0\.0\.1)$/.test(ip || '') ? (cf ? 'cf:' + cf : 'local') : ip;
function pwCheck(origin, password, done) {
  let q = pwQueues.get(origin);
  if (!q) pwQueues.set(origin, q = { busy: false, items: [] });
  if (q.items.length >= 20) return done(null);
  q.items.push([password, done]);
  if (!q.busy) pwNext(origin, q);
}
// Depois do login o formador usa um token aleatório (12 h). Se for roubado expira; a palavra-passe nunca fica no browser.
const hostTokens = new Map();
function newHostToken() {
  const now = Date.now();
  for (const [t, exp] of hostTokens) if (exp < now) hostTokens.delete(t);
  const t = crypto.randomBytes(24).toString('base64url');
  hostTokens.set(t, now + 12 * 3600e3);
  return t;
}
let lastSlide = null;   // último pedido automático de um diapositivo (travão contra rajadas)
// Diapositivos do PowerPoint: o computador do formador fica autorizado uma vez (chave guardada só como hash, 180 dias)
const SLIDE_KEYS_FILE = path.join(DATA_DIR, 'chaves-diapositivos.json');
let slideKeys = (() => { try { return JSON.parse(fs.readFileSync(SLIDE_KEYS_FILE, 'utf8')); } catch { return []; } })();
const keyHash = k => crypto.createHash('sha256').update(k).digest('hex');
function newSlideKey() {
  const k = 's.' + crypto.randomBytes(32).toString('base64url');
  slideKeys = slideKeys.filter(x => x.exp > Date.now()).slice(-19);   // no máximo 20 computadores
  slideKeys.push({ h: keyHash(k), exp: Date.now() + 180 * 864e5 });
  try { fs.writeFileSync(SLIDE_KEYS_FILE, JSON.stringify(slideKeys), { mode: 0o600 }); } catch {}
  return k;
}
const tokenOk = t => typeof t === 'string' && ((hostTokens.get(t) || 0) > Date.now()
  || (t.startsWith('s.') && t.length < 100 && slideKeys.some(x => x.exp > Date.now() && x.h === keyHash(t))));
function pwNext(origin, q) {
  const it = q.items.shift();
  if (!it) { pwQueues.delete(origin); return; }
  q.busy = true;
  const ok = pwOk(it[0]);
  it[1](ok);
  setTimeout(() => { q.busy = false; pwNext(origin, q); }, ok ? 0 : FAIL_DELAY_MS);
}
const DB_FILE = path.join(DATA_DIR, 'db.json');
[UPLOADS, RESULTS].forEach(d => fs.mkdirSync(d, { recursive: true }));

const uid = (n = 8) => crypto.randomBytes(n).toString('hex').slice(0, n);

// ---------- Base de dados (ficheiro JSON) ----------
let db = { students: [], courses: [], quizzes: [] };
if (fs.existsSync(DB_FILE)) {
  try { db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); }
  catch (e) { console.error(`\n✗ ${DB_FILE} está estragado (${e.message}).\n  Não arranco para não o apagar: corrige o ficheiro ou repõe uma cópia e volta a arrancar.\n`); process.exit(1); }
}
db.students ||= []; db.quizzes ||= []; db.courses ||= [];
// migração: questionários antigos sem curso vão para "Geral"
if (db.quizzes.some(q => !q.courseId || !db.courses.find(c => c.id === q.courseId))) {
  let geral = db.courses.find(c => c.name === 'Geral');
  if (!geral) { geral = { id: uid(), name: 'Geral' }; db.courses.push(geral); }
  db.quizzes.forEach(q => { if (!q.courseId || !db.courses.find(c => c.id === q.courseId)) q.courseId = geral.id; });
}
function saveDb() {
  fs.writeFileSync(DB_FILE + '.tmp', JSON.stringify(db, null, 2));
  fs.renameSync(DB_FILE + '.tmp', DB_FILE);
}
if (!db.quizzes.length && !db.courses.length) {
  const course = { id: uid(), name: 'Curso de exemplo' };
  db.courses.push(course);
  db.quizzes.push({
    id: uid(), courseId: course.id, title: 'Exemplo — Avaliação final',
    questions: [
      { id: uid(), text: 'Qual destes é um exemplo de comunicação assertiva?', options: ['Ficar calado para evitar conflito', 'Expressar a opinião com respeito pelo outro', 'Levantar a voz para ser ouvido', 'Ironizar a opinião do colega'], correct: [1], time: 20 },
      { id: uid(), text: 'O feedback deve ser dado, de preferência…', options: ['Em público e semanas depois', 'De forma específica e oportuna', 'Só quando há problemas', 'Por escrito e anónimo'], correct: [1], time: 20 },
      { id: uid(), text: 'Verdadeiro ou falso: a escuta ativa inclui parafrasear o que o outro disse.', options: ['Verdadeiro', 'Falso'], correct: [0], time: 15 },
    ],
  });
  saveDb();
}

// ---------- Sessão de jogo (memória + gravação em disco) ----------
let session = null; // apenas uma sessão ativa de cada vez
let timer = null;

function resultFile(id) { return path.join(RESULTS, id + '.json'); }
function persistSession() {
  if (!session) return;
  const out = {
    id: session.id, quizId: session.quizId, quizTitle: session.quizTitle, courseId: session.courseId, courseName: session.courseName,
    startedAt: session.startedAt, endedAt: session.endedAt || null, closedAt: session.closedAt || null,
    settings: session.settings,
    questions: session.questions,
    roster: session.roster,
    players: Object.values(session.players).map(p => ({ studentId: p.studentId, name: p.name, short: p.short, photo: p.photo, score: p.score, joinedAt: p.joinedAt, team: p.team ?? null, token: p.token, rejoin: p.rejoin })),
    phase: session.phase, qIndex: session.qIndex, deadline: session.deadline, examStart: session.examStart, examClosedAt: session.examClosedAt || null,
    teams: session.settings.teams ? teamStats() : null,
    code: session.code,
    anonymous: !!session.settings.anonymous,
    submitted: session.submitted || null,
    lateDone: session.lateDone || null,   // avaliação final: quem já recebeu a nota e as respostas certas (já não entra nada atrasado)
    guesses: session.guesses || null,
    hangs: session.hangs || null,
    retries: session.retries || null,   // avaliação final: quantas vezes cada um recomeçou cada palavra (adivinha, forca)
    answers: session.answers,
    asked: session.asked,
    reps: session.reps || null,
    interrupted: session.interrupted || null,
    room: session.room || null,   // a sessão (mesmo código e turma) e os questionários que já passaram por ela
    leftAt: session.leftAt || null,   // mudou-se para outro questionário antes de este acabar
  };
  fs.writeFileSync(resultFile(session.id) + '.tmp', JSON.stringify(out, null, 2));
  fs.renameSync(resultFile(session.id) + '.tmp', resultFile(session.id));
}

function currentQ() { return session && session.qIndex >= 0 ? session.questions[session.qIndex] : null; }
function answersFor(i) { return (session.answers[i] ||= {}); }
// avaliação final: quantas vezes este formando recomeçou a palavra i (adivinha, forca)
const wordRetries = (i, sid) => (((session.retries || {})[i] || {})[sid] || 0);

function ranking() {
  return Object.values(session.players)
    .map(p => ({ studentId: p.studentId, name: p.name, short: p.short || p.name, photo: p.photo, score: p.score }))
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
}

// ---------- Jogos em grupo (equipas) ----------
const TEAMS = [
  { id: 0, name: 'Vermelha', color: '#ef4444', emoji: '🔴' }, { id: 1, name: 'Azul', color: '#3b82f6', emoji: '🔵' },
  { id: 2, name: 'Verde', color: '#22c55e', emoji: '🟢' }, { id: 3, name: 'Amarela', color: '#eab308', emoji: '🟡' },
  { id: 4, name: 'Roxa', color: '#a855f7', emoji: '🟣' }, { id: 5, name: 'Laranja', color: '#f97316', emoji: '🟠' },
];
const teamInfo = id => TEAMS[id] ? { ...TEAMS[id] } : null;
// equipa com menos pessoas (empate: ao acaso) — usada quando alguém entra
function smallestTeam() {
  const n = session.settings.teams, counts = Array(n).fill(0);
  Object.values(session.players).forEach(p => { if (p.team != null && p.team < n) counts[p.team]++; });
  const min = Math.min(...counts), opts = counts.map((c, i) => c === min ? i : -1).filter(i => i >= 0);
  return opts[crypto.randomInt(opts.length)];
}
// pontuação de cada equipa = média dos pontos dos seus membros (justo com equipas de tamanhos diferentes)
// scoreOf permite ignorar a pergunta em curso (para os telemóveis não perceberem se acertaram)
function teamStats(scoreOf = p => p.score, lastPts = null, players = Object.values(session.players), n = session.settings.teams || 0) {
  const list = [];
  for (let id = 0; id < n; id++) {
    const members = players.filter(p => p.team === id);
    const total = members.reduce((t, p) => t + scoreOf(p), 0);
    const plus = lastPts ? members.reduce((t, p) => t + (lastPts[p.studentId] || 0), 0) : 0;
    list.push({ ...teamInfo(id), size: members.length, score: members.length ? Math.round(total / members.length) : 0,
      plus: members.length ? Math.round(plus / members.length) : 0,
      members: members.map(p => ({ studentId: p.studentId, name: p.name, short: p.short || p.name, photo: p.photo, score: p.score })) });
  }
  return list.filter(t => t.size).sort((a, b) => b.score - a.score || a.id - b.id);
}

// ---------- Quem responde nas equipas ----------
// 'all': toda a gente responde (cada um ganha os seus pontos). 'rep': só o representante de cada equipa responde,
// a resposta conta para a equipa toda (todos ficam com os mesmos pontos) e o representante vai rodando.
const repMode = () => !!(session && session.settings.teams && session.settings.teamAnswer === 'rep' && session.settings.mode !== 'exam');
const repRotates = () => session.settings.repRotate !== false;   // 🔄 vai rodando (por omissão) ou 📌 fica sempre o mesmo
const potatoAll = () => !!(session && session.settings.teams && session.settings.teamAnswer !== 'rep');
const teamMembers = t => Object.values(session.players).filter(p => p.team === t).sort((a, b) => a.joinedAt - b.joinedAt);
// cada equipa com um representante que ainda está nela (de preferência alguém ligado)
function ensureReps() {
  if (!session) return;
  const n = session.settings.teams || 0, R = session.reps || (session.reps = {});
  for (const k of Object.keys(R)) if (!(+k < n)) delete R[k];
  for (let t = 0; t < n; t++) {
    const ms = teamMembers(t);
    if (!ms.length) { delete R[t]; continue; }
    if (!ms.some(m => m.studentId === R[t])) R[t] = (ms.find(m => m.socketId) || ms[0]).studentId;
  }
}
// o colega seguinte da equipa (de preferência alguém ligado)
function nextRep(ms, cur) {
  const i = ms.findIndex(m => m.studentId === cur);
  for (let k = 1; k <= ms.length; k++) { const c = ms[(i + k) % ms.length]; if (c.socketId) return c.studentId; }
  return ms[(i + 1) % ms.length].studentId;
}
// no fim de cada atividade o representante passa ao colega seguinte (só nas equipas em que respondeu)
function rotateReps(i) {
  ensureReps();
  const n = session.settings.teams || 0, R = session.reps, ans = session.answers[i] || {};
  const pot = Q.typeOf(session.questions[i] || {}) === 'potato';
  for (let t = 0; t < n; t++) {
    const ms = teamMembers(t);
    if (ms.length < 2 || !R[t]) continue;
    if (!pot && !(ans[R[t]] && !ans[R[t]].byRep)) continue;
    R[t] = nextRep(ms, R[t]);
  }
}
// no início de cada atividade: se o representante da vez saiu, passa ao seguinte que está ligado
function repsOnline() {
  if (!repMode()) return;
  if (!repRotates()) return ensureReps();
  ensureReps();
  for (const [t, sid] of Object.entries(session.reps)) {
    const p = session.players[sid];
    if (p && !p.socketId) { const ms = teamMembers(+t); if (ms.some(m => m.socketId)) session.reps[t] = nextRep(ms, sid); }
  }
}
// no modo do representante, os colegas não respondem (a mensagem diz quem responde)
function repBlock(p) {
  if (!repMode() || p.team == null) return null;
  const r = (session.reps || {})[p.team];
  if (!r || r === p.studentId) return null;
  const rp = session.players[r];
  return `🎤 Nesta atividade responde o representante da tua equipa${rp ? ` (${rp.short || rp.name})` : ''}.`;
}
// a resposta do representante passa para os colegas de equipa: a equipa fica toda com os mesmos pontos
function shareTeamAnswer(i, rp) {
  if (!repMode() || rp.team == null || (session.reps || {})[rp.team] !== rp.studentId) return false;
  const ans = answersFor(i), a = ans[rp.studentId]; if (!a) return false;
  // palavras cruzadas: o representante vai guardando a grelha e os colegas recebem sempre a versão mais recente
  const upd = Q.typeOf(session.questions[i] || {}) === 'cross';
  for (const m of teamMembers(rp.team)) {
    const old = ans[m.studentId];
    if (m === rp || (old && !(upd && old.byRep))) continue;
    if (old) m.score -= old.points || 0;
    ans[m.studentId] = { ...a, byRep: rp.studentId };
    m.score += a.points || 0;
  }
  return true;
}
// batata quente: com "toda a gente", qualquer membro do grupo que tem a batata responde; senão só o da vez
function potatoCanAnswer(P, p) {
  if (potatoAll()) { const g = potatoGroups().find(x => x.id === P.holder); return !!(g && g.members.includes(p)); }
  return P.rep === p.studentId;
}

// ---------- Batata quente ----------
// Grupos: as equipas (jogos em grupo) ou, sem equipas, cada formando sozinho. A batata está sempre com um grupo; só o
// representante da vez escreve (roda pelos membros: primeiro quem está ligado, depois quem respondeu menos vezes).
// O rastilho de cada ronda tem duração ao acaso e nunca volta atrás quando a batata passa.
let potatoTimer = null;
function potatoGroups() {
  const ps = Object.values(session.players).sort((a, b) => a.joinedAt - b.joinedAt);
  if (session.settings.teams) return TEAMS.slice(0, session.settings.teams).map(t => ({ id: 't' + t.id, name: 'Equipa ' + t.name, color: t.color, emoji: t.emoji, members: ps.filter(p => p.team === t.id) })).filter(g => g.members.length);
  return ps.map((p, i) => ({ id: 'p' + p.studentId, name: p.short || p.name, color: TEAMS[i % TEAMS.length].color, emoji: '🙋', members: [p] }));
}
function potatoGive(P, gid) {
  const gs = potatoGroups(); if (!gs.length) { P.holder = null; P.rep = null; return; }
  const g = gs.find(x => x.id === gid) || gs[0], cnt = id => P.repCount[id] || 0;
  const pref = repMode() && g.id[0] === 't' ? (session.reps || {})[+g.id.slice(1)] : null;   // o representante escolhido começa
  const fixed = pref && !repRotates() && g.members.find(m => m.studentId === pref && m.socketId);
  if (fixed) { P.repCount[pref] = cnt(pref) + 1; P.holder = g.id; P.rep = pref; P.reject = null; return; }
  const r = g.members.slice().sort((a, b) => (!!b.socketId - !!a.socketId) || cnt(a.studentId) - cnt(b.studentId) || (b.studentId === pref) - (a.studentId === pref))[0];
  P.repCount[r.studentId] = cnt(r.studentId) + 1;
  P.holder = g.id; P.rep = r.studentId; P.reject = null;
}
function potatoNext(P) { const gs = potatoGroups(); if (!gs.length) return null; const i = gs.findIndex(g => g.id === P.holder); return gs[(i + 1) % gs.length].id; }
function potatoScore(p, delta, word) {
  const ans = answersFor(session.qIndex);
  const a = ans[p.studentId] || (ans[p.studentId] = { value: [], points: 0, correct: false, frac: 0, booms: 0, timeMs: 0, at: Date.now() });
  const before = p.score; p.score = Math.max(0, p.score + delta);   // nunca abaixo de 0
  a.points += p.score - before; if (word) a.value.push(word); if (delta < 0) a.booms++;
  a.correct = a.points > 0; a.frac = a.correct ? 1 : 0; a.at = Date.now();
}
function potatoRound(k) {
  const q = currentQ(), P = session.potato;
  clearTimeout(potatoTimer);
  if (!P || k >= q.rounds.length) return closeQuestion();
  P.round = k; P.used = []; P.qi = 0; P.last = null;
  const gs = potatoGroups();
  potatoFuse(P, P.startNext || (gs.length ? gs[crypto.randomInt(gs.length)].id : null));
}
// escolha múltipla: as opções aparecem baralhadas (a mesma ordem para todos, durante o jogo)
function potatoOrder(P, item) {
  const k = P.round + ':' + P.qi, O = P.orders || (P.orders = {});
  if (!O[k] || O[k].length !== item.options.length) {
    const a = item.options.map((_, i) => i);
    for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
    O[k] = a;
  }
  return O[k];
}
const potatoQs = () => { const q = currentQ(), P = session.potato; return ((q.rounds[P.round] || {}).questions) || []; };
// rastilho novo (início da ronda, ou depois de rebentar no modo de perguntas) e a batata vai para o grupo gid
function potatoFuse(P, gid) {
  const q = currentQ();
  clearTimeout(potatoTimer);
  P.status = 'running'; P.elim = []; P.lockUntil = 0;   // rastilho novo (outro grupo): as opções voltam todas
  const dur = (q.fuseMin + crypto.randomInt(q.fuseMax - q.fuseMin + 1)) * 1000;
  P.fuseStart = Date.now(); P.fuseEnd = P.fuseStart + dur;
  potatoGive(P, gid);
  potatoTimer = setTimeout(potatoBoom, dur);
  persistSession(); broadcast();
}
// modo de perguntas: a pergunta seguinte; quando acabam, a secção termina (sem penalização) e segue a próxima ronda
function potatoNextQ(P) {
  P.qi++; P.reject = null; P.elim = []; P.lockUntil = 0;
  if (P.qi < potatoQs().length) return false;
  clearTimeout(potatoTimer); P.status = 'between'; P.startNext = potatoNext(P);
  persistSession(); broadcast();
  potatoTimer = setTimeout(() => { if (session && session.potato === P && session.phase === 'question') potatoRound(P.round + 1); }, 4000);
  return true;
}
function potatoBoom() {
  const P = session && session.potato; if (!P || P.status !== 'running' || session.phase !== 'question') return;
  const q = currentQ(), g = potatoGroups().find(x => x.id === P.holder);
  P.status = 'boom'; P.boomGroup = P.holder;
  if (g) { g.members.forEach(p => potatoScore(p, -q.penalty)); P.gscore[g.id] = Math.max(0, (P.gscore[g.id] || 0) - q.penalty); }
  P.log.push({ round: P.round, group: P.holder, boom: true, pts: -q.penalty });
  P.startNext = potatoNext(P);
  persistSession(); broadcast();
  // modo de perguntas: a ronda continua (rastilho novo; a mesma pergunta passa ao grupo seguinte); com palavras, ronda seguinte
  const qmode = potatoQs().length > 0;
  potatoTimer = setTimeout(() => { if (!session || session.potato !== P || session.phase !== 'question') return; if (qmode) potatoFuse(P, P.startNext); else potatoRound(P.round + 1); }, qmode ? 4000 : 5000);
}
// pausa: o rastilho congela (ou o passo seguinte fica à espera); ao continuar, retoma com o tempo que faltava.
// Em pausa podem mudar-se as equipas: ao continuar, se o grupo que tinha a batata deixou de existir, ela passa a outro.
function potatoPause(P) {
  if (!P || P.status === 'paused' || P.status === 'done') return;
  clearTimeout(potatoTimer);
  P.paused = { from: P.status, left: Math.max(1000, (P.fuseEnd || 0) - Date.now()), at: Date.now() };
  P.status = 'paused';
  persistSession(); broadcast();
}
function potatoResume(P) {
  if (!P || P.status !== 'paused') return;
  const { from, left, at } = P.paused || {}; P.paused = null;
  const qmode = potatoQs().length > 0;
  if (from === 'boom') return qmode ? potatoFuse(P, P.startNext) : potatoRound(P.round + 1);
  if (from === 'between') return potatoRound(P.round + 1);
  if (from === 'start') { P.startNext = null; return potatoRound(0); }
  const gs = potatoGroups(), g = gs.find(x => x.id === P.holder);
  if (!gs.length) { P.status = 'running'; return closeQuestion(); }
  if (!g || !g.members.some(m => m.studentId === P.rep)) potatoGive(P, g ? g.id : gs[crypto.randomInt(gs.length)].id);
  P.status = 'running'; P.reject = null;
  P.fuseStart += Date.now() - (at || Date.now()); P.fuseEnd = Date.now() + (left || 10000);
  potatoTimer = setTimeout(potatoBoom, P.fuseEnd - Date.now());
  persistSession(); broadcast();
}
function potatoAccept(word, key, by) {
  const P = session.potato, q = currentQ(), g = potatoGroups().find(x => x.id === P.holder);
  if (!g) return 0;
  // mais pontos quanto mais tempo faltar para a batata rebentar
  const frac = Math.max(0, (P.fuseEnd - Date.now()) / (P.fuseEnd - P.fuseStart));
  const pts = Math.max(10, Math.round(q.pts * frac));
  P.used.push(key); P.gscore[g.id] = (P.gscore[g.id] || 0) + pts;
  const rep = by || P.rep;
  g.members.forEach(m => potatoScore(m, pts, m.studentId === rep ? word : null));
  P.log.push({ round: P.round, group: g.id, word, pts, rep });
  const item = potatoQs()[P.qi];
  if (item) { P.last = { q: item.q, a: item.a || (Q.isPotatoMc(item) ? item.options[item.correct] : ''), word, group: g.id }; if (potatoNextQ(P)) return pts; }
  potatoGive(P, potatoNext(P));
  persistSession(); broadcast();
  return pts;
}
// o que o projetor e os telemóveis veem do jogo (nunca as palavras aceites)
function potatoView(forHost, p) {
  const P = session.potato, q = currentQ();
  if (!P || P.qIndex !== session.qIndex || !q || Q.typeOf(q) !== 'potato') return null;
  const gs = potatoGroups(), info = g => g && { id: g.id, name: g.name, color: g.color, emoji: g.emoji };
  const holder = gs.find(g => g.id === P.holder), rep = session.players[P.rep], boomG = gs.find(g => g.id === P.boomGroup);
  const name = id => { const g = gs.find(x => x.id === id); return g ? g.name : '?'; };
  const v = {
    status: P.status, round: P.round + 1, rounds: q.rounds.length, theme: (q.rounds[P.round] || {}).theme || '',
    // modo de perguntas: a pergunta em curso (nunca a resposta) e a última respondida (com a explicação)
    question: (() => {
      const qs = (q.rounds[P.round] || {}).questions || []; if (!(qs.length && P.qi < qs.length)) return null;
      const it = qs[P.qi], o = { text: it.q, n: P.qi + 1, total: qs.length };
      // escolha múltipla: as opções na ordem baralhada (nunca qual é a certa), as já riscadas e a espera
      if (Q.isPotatoMc(it)) { o.options = potatoOrder(P, it).map(i => it.options[i]); o.elim = (P.elim || []).slice(); o.lockMs = Math.max(0, (P.lockUntil || 0) - Date.now()); }
      return o;
    })(),
    last: P.last ? { q: P.last.q, a: P.last.a, word: P.last.word, group: name(P.last.group) } : null,
    remainingMs: P.status === 'running' ? Math.max(0, P.fuseEnd - Date.now()) : P.status === 'paused' && P.paused ? P.paused.left : 0, totalMs: P.fuseEnd - P.fuseStart,
    pausedFrom: P.status === 'paused' && P.paused ? P.paused.from : null,
    holder: info(holder), rep: rep && !potatoAll() ? (rep.short || rep.name) : null, allMode: potatoAll(), boom: P.status === 'boom' ? { ...info(boomG), penalty: q.penalty } : null,
    groups: gs.map(g => ({ ...info(g), size: g.members.length, score: P.gscore[g.id] || 0, ...(forHost ? { members: g.members.map(m => m.short || m.name) } : {}) })).sort((a, b) => b.score - a.score),
    log: P.log.filter(l => l.round === P.round).slice(-16).map(l => ({ group: name(l.group), word: l.word || null, pts: l.pts, boom: !!l.boom })),
  };
  if (forHost) { v.attempts = (P.attempts || []).slice(-15).reverse().map(a => ({ word: a.w, group: name(a.g), ok: a.ok, reason: a.reason, by: a.by })); v.reject = P.reject && P.reject.group === P.holder ? P.reject : null; v.all = P.log.filter(l => l.word).map(l => ({ round: l.round, group: name(l.group), word: l.word, pts: l.pts })); }
  if (p) { const mine = gs.find(g => g.members.includes(p)); v.mine = !!(holder && mine === holder); v.isRep = potatoCanAnswer(P, p); v.myGroup = info(mine); }
  return v;
}

// quantos ecrãs de projeção estão à vista (separador 📺 ou diapositivo do PowerPoint); os calados não contam
function countScreens() {
  const room = io && io.sockets.adapter.rooms.get('hostsLive'); if (!room) return 0;
  let n = 0; for (const id of room) { const s = io.sockets.sockets.get(id); if (s && s.data.screen) n++; }
  return n;
}
const emitHosts = () => io.to('hostsLive').emit('state', hostView());
function hostView() {
  if (!session) return { session: null };
  const q = currentQ();
  const ans = q ? answersFor(session.qIndex) : {};
  const qt = q ? Q.typeOf(q) : null;
  // escolha múltipla / V-F: por opção; escala: por valor 1..5
  const slots = !q ? [] : qt === 'scale' ? Array.from({ length: q.scaleTo === 10 ? 10 : 5 }, (_, i) => i + 1) : (qt === 'mc' || qt === 'tf') ? q.options.map((_, i) => i) : [];
  const pick = a => qt === 'scale' ? a.value : a.option;
  const has = (a, v) => Array.isArray(a.value) && qt === 'mc' ? a.value.includes(v) : pick(a) === v;   // várias certas: conta em cada opção escolhida
  const counts = slots.map(v => Object.values(ans).filter(a => has(a, v)).length);
  const whoByOption = slots.map(v => Object.entries(ans).filter(([, a]) => has(a, v)).map(([sid]) => sid));
  const extra = { askedIds: session.asked.map(i => (session.questions[i] || {}).id) };   // diapositivos do PowerPoint
  if (qt === 'potato') extra.potato = potatoView(true);
  if (qt === 'fill') extra.fillStats = q.blanks.map((w, b) => ({ word: w, right: Object.values(ans).filter(a => Q.wordKey((a.value || [])[b]) === Q.wordKey(w)).length }));
  if (qt === 'open') { const m = new Map(); Object.values(ans).forEach(a => { const k = Q.norm(a.value); const e = m.get(k) || { text: a.value, count: 0, correct: a.correct }; e.count++; m.set(k, e); }); extra.openAnswers = [...m.values()].sort((a, b) => b.count - a.count).slice(0, 40); }
  if (qt === 'scale') { const vals = Object.values(ans).map(a => a.value); extra.scaleAvg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null; }
  // nuvem: cada palavra (sem contar maiúsculas/acentos) com o nº de pessoas que a escreveram
  if (qt === 'cloud') { const m = new Map(); Object.values(ans).forEach(a => (a.value || []).forEach(w => { const k = Q.norm(w); const e = m.get(k) || { text: w, count: 0 }; e.count++; m.set(k, e); })); extra.cloud = [...m.values()].sort((a, b) => b.count - a.count || a.text.localeCompare(b.text, 'pt')).slice(0, 80); }
  // letras baralhadas: tentativas agrupadas (certas e erradas)
  if (qt === 'scramble') { const m = new Map(); Object.values(ans).forEach(a => { const k = Q.norm(a.value); const e = m.get(k) || { text: String(a.value).toUpperCase(), count: 0, correct: a.correct }; e.count++; m.set(k, e); }); extra.attempts = [...m.values()].sort((a, b) => (b.correct === true) - (a.correct === true) || b.count - a.count).slice(0, 30); }
  // adivinha a palavra: só as cores de cada um (sem letras: não estraga o jogo a ninguém)
  if (qt === 'hangman') {
    const h = (session.hangs || {})[session.qIndex] || {}, total = Q.cwNorm(q.answer).length;
    extra.hangBoards = Object.values(session.players).map(pl => { const st = h[pl.studentId] || { letters: [], wrong: 0 }, a = ans[pl.studentId];
      return { studentId: pl.studentId, name: pl.short || pl.name, wrong: st.wrong, solved: !!(a && a.correct), done: !!a, found: [...Q.cwNorm(q.answer)].filter(c => st.letters.includes(c)).length, total }; });
    extra.hangSolved = Object.values(ans).filter(a => a.correct).length;
  }
  if (qt === 'guess') {
    const g = (session.guesses || {})[session.qIndex] || {};
    extra.guessBoards = Object.entries(g).map(([sid, tries]) => ({ studentId: sid, colors: tries.map(t => t.colors), solved: !!(ans[sid] && ans[sid].correct), done: !!ans[sid] }));
    extra.guessDist = Array.from({ length: q.maxTries || 6 }, (_, k) => Object.values(ans).filter(a => a.correct && a.tries === k + 1).length);
    extra.guessSolved = Object.values(ans).filter(a => a.correct).length;
    if (q.hint) {
      const n = q.hintAfter ?? 3, playing = Object.values(session.players).filter(pl => (pl.socketId && !repBlock(pl)) || (g[pl.studentId] || []).length);
      const tried = playing.length > 0 && playing.every(pl => (g[pl.studentId] || []).length >= n || ans[pl.studentId]);
      extra.guessHint = { text: q.hint, after: n, shown: !extra.guessSolved && tried };
    }
  }
  // número: quantos escolheram cada valor e a média
  if (qt === 'number') { const vals = Object.values(ans).map(a => a.value), m = new Map(); vals.forEach(v => m.set(v, (m.get(v) || 0) + 1));
    extra.numberStats = { counts: [...m.entries()].sort((a, b) => a[0] - b[0]), avg: vals.length ? vals.reduce((x, y) => x + y, 0) / vals.length : null, exact: Object.values(ans).filter(a => a.correct).length }; }
  // correspondência: quantos ligaram bem cada item
  if (qt === 'match') extra.matchOrder = Q.matchOrder(q);
  if (qt === 'match') extra.matchStats = q.pairs.map((_, i) => Object.values(ans).filter(a => (a.value || [])[i] === i).length);
  // encontrar na imagem: onde tocou cada um (sem nomes)
  if (qt === 'spot') {
    // cada toque, com a indicação de ter caído numa zona certa (sem nomes)
    const zs = Q.zonesOf(q), m = 0.01, inAny = (x, y) => zs.some(z => x >= z.x - m && x <= z.x + z.w + m && y >= z.y - m && y <= z.y + z.h + m);
    extra.spotHits = Object.values(ans).slice(0, 300).flatMap(a => { const v = a.value || [], o = []; for (let k = 0; k + 1 < v.length; k += 2) o.push([v[k], v[k + 1], inAny(v[k], v[k + 1])]); return o; });
    // quantos encontraram cada sítio (pela ordem dos números das zonas): o projetor mostra isto em vez dos toques
    const gm = new Map(); zs.forEach((z, k) => { const g = z.g != null ? 'g' + z.g : 'z' + k; gm.set(g, [...(gm.get(g) || []), z]); });
    const inZ = (x, y, z) => x >= z.x - m && x <= z.x + z.w + m && y >= z.y - m && y <= z.y + z.h + m;
    extra.spotFound = [...gm.values()].map(gz => Object.values(ans).filter(a => { const v = a.value || []; for (let k = 0; k + 1 < v.length; k += 2) if (gz.some(z => inZ(v[k], v[k + 1], z))) return true; return false; }).length);
  }
  // palavras cruzadas: quantos acertaram em cada palavra; com a pergunta aberta, "respondeu" é quem já carregou em
  // «Terminei» (guardam palavra a palavra e podem corrigir até lá) — substitui answeredIds — e crossStarted é quem já guardou alguma
  if (qt === 'cross') {
    extra.crossStats = q.cross.words.map((w, k) => Object.values(ans).filter(a => (a.value || [])[k] === w.word).length);
    if (session.phase === 'question') { extra.crossStarted = Object.keys(ans).length; extra.answeredIds = Object.keys(ans).filter(id => ans[id].fin); }
  }
  // ranking: posição média de cada opção (1 = primeiro lugar) e quantos a puseram em 1º
  if (qt === 'rank') {
    const list = Object.values(ans);
    extra.rankOrder = Q.rankOrder(q);
    extra.rankStats = q.options.map((text, i) => {
      const pos = list.map(a => (a.value || []).indexOf(i) + 1).filter(Boolean);
      return { i, text, avg: pos.length ? pos.reduce((x, y) => x + y, 0) / pos.length : null, first: pos.filter(x => x === 1).length };
    });
    if (q.ordered) extra.rankPerfect = list.filter(a => a.correct === true).length;
  }
  const examProgress = isExam() ? Object.fromEntries(Object.values(session.players).map(p => [p.studentId, {
    answered: session.questions.filter((_, i) => (session.answers[i] || {})[p.studentId]).length,
    submitted: !!(session.submitted || {})[p.studentId],
  }])) : null;
  return {
    session: {
      examProgress,
      id: session.id, code: session.code, quizTitle: session.quizTitle, quizId: session.quizId, courseId: session.courseId, courseName: session.courseName, phase: session.phase, qIndex: session.qIndex, feedback: session.feedback || null,
      room: (session.room ? session.room.runs : [{ id: session.id, quizId: session.quizId, title: session.quizTitle }]).map(r => ({ quizId: r.quizId, title: r.title, state: r.id === session.id ? 'cur' : r.state || 'left' })),
      total: session.questions.length, settings: session.settings,
      question: q, remainingMs: session.deadline ? Math.max(0, session.deadline - Date.now()) : session.qPausedLeft || 0, qNotStarted: !!session.qNotStarted, qPaused: !!session.qPausedLeft || !!(session.potato && session.potato.qIndex === session.qIndex && session.potato.status === 'paused'),
      autoMs: session.autoAt ? Math.max(0, session.autoAt - Date.now()) : 0,
      allQuestions: session.phase === 'end' ? session.asked.slice().sort((x, y) => x - y).map(i => session.questions[i]) : null,
      counts, whoByOption, answeredIds: Object.keys(ans), ...extra,
      players: Object.values(session.players).map(p => ({ studentId: p.studentId, name: p.name, photo: p.photo, score: p.score, connected: !!p.socketId, team: p.team ?? null })),
      teams: session.settings.teams ? teamStats(p => p.score, q ? Object.fromEntries(Object.entries(ans).map(([sid, a]) => [sid, a.points])) : null) : null,
      teamList: session.settings.teams ? TEAMS.slice(0, session.settings.teams) : null,
      reps: session.settings.teams ? (session.reps || {}) : null,
      roster: session.roster,
      screens: countScreens(),
      live: q && ['question', 'closed', 'reveal', 'leaderboard'].includes(session.phase) && Q.typeOf(q) !== 'potato'
        ? Object.entries(ans).map(([sid, a]) => { const p = session.players[sid]; return { sid, name: p ? p.name : '?', text: Q.answerText(q, a), correct: a.correct ?? null, points: a.points || 0, at: a.at || 0, rep: !!a.byRep }; }).sort((x, y) => x.at - y.at)
        : null,
      asked: session.asked, allQs: session.questions.map((qq, k) => ({ type: Q.typeOf(qq), poll: !!qq.poll, text: qq.text, n: Object.keys(session.answers[k] || {}).length })),
      ranking: ranking(),
      lastPoints: q ? Object.fromEntries(Object.entries(ans).map(([sid, a]) => [sid, a.points])) : {},
    },
  };
}

function playerView(p) {
  if (!session) return { session: null };
  const q = currentQ();
  const mine = q ? answersFor(session.qIndex)[p.studentId] : null;
  // Antes de a resposta correta ser mostrada, os números do aluno ignoram a pergunta atual;
  // caso contrário a pontuação, o nº de certas ou a posição denunciariam se acertou.
  const hideCurrent = ['ready', 'question', 'closed'].includes(session.phase);
  const curAns = hideCurrent && q ? answersFor(session.qIndex) : {};
  const scoreOf = x => x.score - ((curAns[x.studentId] || {}).points || 0);
  const rank = Object.values(session.players).map(x => ({ studentId: x.studentId, name: x.name, s: scoreOf(x) }))
    .sort((a, b) => b.s - a.s || a.name.localeCompare(b.name));
  const pos = rank.findIndex(r => r.studentId === p.studentId) + 1;
  // Quando mostrar as respostas corretas aos formandos: 'each' (depois de cada pergunta),
  // 'end' (só no fim) ou 'never' (nunca). O formador vê sempre tudo.
  const rv = session.settings.revealMode || 'each', isEnd = session.phase === 'end';
  const revealEnd = !!session.settings.revealEnd; // lista de respostas corretas no fim (opcional)
  const held = examHeld(p);   // avaliação final acabada, à espera do que estava na fila deste telemóvel
  const showScore = !held && (rv === 'each' || (revealEnd && isEnd)); // a pontuação denunciaria as respostas certas
  const showPos = !held && !session.settings.noRanking && (rv === 'each' || isEnd);
  const v = {
    session: { id: session.id, quizTitle: session.quizTitle, courseName: session.courseName, phase: session.phase, qIndex: session.qIndex, total: session.questions.length, settings: session.settings, feedback: session.feedback || null },
    me: {
      studentId: p.studentId, name: p.name, photo: p.photo,
      // "sem ranking": ninguém recebe posições
      position: showPos ? pos : null, of: showPos ? rank.length : null,
      score: showScore && !session.settings.final ? scoreOf(p) : null,   // 🎓 avaliação final: sem pontos (só a nota e as respostas certas)
      correct: showScore ? Object.entries(session.answers).filter(([i, a]) => !(hideCurrent && +i === session.qIndex) && a[p.studentId] && a[p.studentId].correct).length : null,
    },
    answered: !!mine, myOption: mine ? mine.option : null, myValue: mine ? Q.forPhone(q, mine.value) : null, myFin: !!(mine && mine.fin),
  };
  // classificação completa para o ecrã de ranking do telemóvel (os mesmos dados que o projetor mostra)
  if (showPos && (session.phase === 'leaderboard' || isEnd)) {
    const row = (r, i) => { const x = session.players[r.studentId] || {}; return { pos: i + 1, name: x.short || r.name, photo: x.photo || null, score: showScore ? r.s : null, me: r.studentId === p.studentId }; };
    v.board = rank.slice(0, 100).map(row);
    if (pos > 100) v.board.push(row(rank[pos - 1], pos - 1));   // turmas enormes: os 100 primeiros + o próprio
  }
  if (session.settings.teams && p.team != null) {
    v.me.team = teamInfo(p.team);
    v.me.teammates = Object.values(session.players).filter(x => x.team === p.team && x !== p).map(x => x.short || x.name);
    if (showPos) {
      const ts = teamStats(scoreOf);
      v.me.teamPosition = ts.findIndex(t => t.id === p.team) + 1; v.me.teamOf = ts.length;
      if (showScore) v.me.teamScore = (ts.find(t => t.id === p.team) || {}).score;
    }
  }
  // modo do representante: os colegas acompanham o jogo do representante (forca, adivinha)
  const repOf = p.team != null && session.reps ? session.reps[p.team] : null;
  const viewSid = (mine && mine.byRep) || (repMode() && repOf && repOf !== p.studentId ? repOf : p.studentId);
  // avaliação final (tempo geral): quem falhou uma palavra pode recomeçá-la até acabar o tempo. O telemóvel mostra a
  // tentativa que está a fazer (a resposta anterior fica guardada até a nova acabar); retry = quantas vezes recomeçou
  const exPh = isExam() && (session.phase === 'exam' || session.phase === 'end');
  const myGuess = (i, sid = p.studentId) => { const tries = ((session.guesses || {})[i] || {})[sid] || [], a = (session.answers[i] || {})[p.studentId], qq = session.questions[i] || {};
    const hit = tries.some(t => t.colors.every(c => c === 'g')), n = exPh ? wordRetries(i, sid) : 0;
    const solved = exPh ? hit : !!(a && a.correct) || hit;
    return { tries: tries.map(t => ({ word: t.word, colors: t.colors })), done: exPh ? hit || tries.length >= (qq.maxTries || 6) : !!a, solved: exPh ? hit : !!(a && a.correct), retry: n,
      hint: qq.hint && !solved && (n > 0 || tries.length >= (qq.hintAfter ?? 3)) ? qq.hint : null }; };
  if (q && Q.typeOf(q) === 'guess') v.guess = myGuess(session.qIndex, viewSid);
  const myHang = (i, sid = p.studentId) => { const qq = session.questions[i], st = ((session.hangs || {})[i] || {})[sid] || { letters: [], wrong: 0 }, a = (session.answers[i] || {})[p.studentId];
    const mask = Q.hangMask(qq, st.letters), hit = !mask.includes('_');
    return { letters: st.letters, wrong: st.wrong, mask, done: exPh ? hit || st.wrong >= (qq.maxWrong || 7) : !!a, solved: exPh ? hit : !!(a && a.correct), retry: exPh ? wordRetries(i, sid) : 0 }; };
  if (q && Q.typeOf(q) === 'hangman') v.hang = myHang(session.qIndex, viewSid);
  if (q && Q.typeOf(q) === 'potato') v.potato = potatoView(false, p);
  v.now = Date.now();   // relógio do servidor (o telemóvel data as respostas que guarda quando fica sem rede)
  // avaliação final: todas as perguntas e o que está guardado; no fim, o mesmo (para a lista do estado de cada pergunta)
  if (exPh) {
    v.exam = {
      ended: session.phase === 'end',
      guess: Object.fromEntries(session.questions.map((qq, i) => Q.typeOf(qq) === 'guess' ? [i, myGuess(i)] : null).filter(Boolean)),
      hang: Object.fromEntries(session.questions.map((qq, i) => Q.typeOf(qq) === 'hangman' ? [i, myHang(i)] : null).filter(Boolean)),
      questions: session.questions.map(qq => Q.publicQuestion(qq, false)),
      mine: Object.fromEntries(session.questions.map((qq, i) => { const a = (session.answers[i] || {})[p.studentId]; return [i, a ? (a.option ?? Q.forPhone(qq, a.value)) : null]; }).filter(([, o]) => o != null)),
      remainingMs: session.phase === 'exam' ? Math.max(0, session.deadline - Date.now()) : 0,
      submitted: !!(session.submitted || {})[p.studentId],
      held,
    };
  }
  if (q && ['ready', 'question', 'closed', 'reveal', 'leaderboard'].includes(session.phase)) {
    // "esconder as perguntas nos telemóveis": só vão as letras; o texto está no ecrã do formador
    v.question = Q.publicQuestion(q, !!session.settings.hideOnPhones);
    v.remainingMs = session.deadline ? Math.max(0, session.deadline - Date.now()) : session.qPausedLeft || 0;
    v.qPaused = !!session.qPausedLeft; v.qNotStarted = !!session.qNotStarted;
  }
  // modo do representante: quem responde pela minha equipa nesta atividade
  if (repMode() && p.team != null) {
    const r = session.players[repOf];
    v.me.isRep = !!r && r === p;
    if (r && q && ['ready', 'question'].includes(session.phase)) v.rep = { name: r.short || r.name, me: r === p };
    if (mine && mine.byRep) { const b = session.players[mine.byRep]; v.byRep = b ? (b.short || b.name) : '?'; }
  }
  // no fim (modo "só no fim"): todas as perguntas, a resposta correta e a resposta do formando
  if (isEnd) v.answeredCount = session.asked.filter(i => (session.answers[i] || {})[p.studentId]).length;
  // perguntas que contam para "certas" (a escala e a resposta livre por avaliar não contam)
  if (isEnd && !held && session.settings.showGrade) { v.gradeScale = session.settings.gradeScale === 100 ? 100 : session.settings.gradeScale === 'q' ? 'q' : 20; v.grade = Q.finalGrade(session.questions, session.answers, session.asked, p.studentId, v.gradeScale); }
  if (isEnd) v.gradedTotal = session.asked.filter(i => Q.isGraded(session.questions[i]) || Object.values(session.answers[i] || {}).some(a => a.correct != null)).length;
  if (isEnd && revealEnd && !held) {
    v.review = session.asked.map(i => {
      const qq = session.questions[i], a = (session.answers[i] || {})[p.studentId];
      const hide = !!session.settings.hideOnPhones, t = Q.typeOf(qq);
      return { type: t, text: hide ? '' : Q.displayText(qq), image: hide && t !== 'spot' ? null : qq.image || null, options: hide ? qq.options.map(() => '') : qq.options, correct: qq.correct, solution: Q.solutionOf(qq), graded: Q.isGraded(qq),
        mine: a ? (a.option ?? a.value) : null, ok: a ? a.correct : false, right: a ? a.right : null, mineText: a ? Q.answerText(qq, a) : null,
        credit: a && typeof a.credit === 'number' ? a.credit : null };
    });
  }
  if (q && rv === 'each' && ['reveal', 'leaderboard'].includes(session.phase)) {
    v.correct = q.correct;
    v.solution = Q.solutionOf(q);
    v.graded = Q.isGraded(q);
    v.wasCorrect = mine ? mine.correct : false; // null = por avaliar / sem resposta certa
    v.right = mine ? mine.right : null;
    v.points = mine ? mine.points : 0;
  }
  return v;
}

let io;
// depois de uma resposta: só o formador e quem respondeu precisam de um estado novo
function notifyAnswer(p) {
  io.to('hostsLive').emit('state', hostView());
  if (p.socketId) io.to(p.socketId).emit('state', playerView(p));
}
function broadcast() {
  io.to('hostsLive').emit('state', hostView());
  if (!session) { io.to('players').emit('state', { session: null }); return; }
  for (const p of Object.values(session.players)) if (p.socketId) io.to(p.socketId).emit('state', playerView(p));
  // quem ainda não entrou recebe só a informação da sessão (e só com o código certo)
  for (const id of io.sockets.adapter.rooms.get('lobby') || []) {
    const sk = io.sockets.sockets.get(id); if (sk) sk.emit('roster', rosterForPlayers(sk));
  }
}

function rosterForPlayers(sk) {
  if (!session) return { session: null };
  if (!codeOk(sk && sk.data.code)) return { session: null, badCode: !!(sk && sk.data.code) };
  // só a informação da sessão: a lista da turma (nomes e fotos) não é enviada a quem entra
  return { session: { id: session.id, quizTitle: session.quizTitle, courseName: session.courseName, phase: session.phase, anonymous: !!session.settings.anonymous, runs: session.room ? session.room.runs.map(r => r.id) : [session.id], feedback: session.feedback || null } };
}

// Nomes comparados sem acentos, maiúsculas ou espaços a mais ("joao goncalves" = "João Gonçalves").
// Só há correspondência com o nome COMPLETO; nunca por partes do nome.
// Nome que identifica cada formando na sessão (regra do formador):
//  1) o primeiro nome;
//  2) se houver outro formando com o mesmo primeiro nome: primeiro + último nome (nos dois);
//  3) se mesmo assim forem iguais: acrescenta os nomes do meio, um a um, até ficarem diferentes.
// Guarda em cada formando: short (nome a mostrar) e key (posições das palavras usadas).
function assignShortNames(list) {
  const toks = new Map(list.map(st => [st, String(st.name).trim().split(/\s+/)]));
  const ntoks = new Map(list.map(st => [st, norm(st.name).split(' ')]));
  const keyOf = (st, idx) => idx.map(i => ntoks.get(st)[i]).join(' ');
  const idxFor = (st, level) => {
    const n = ntoks.get(st).length, last = n - 1;
    if (level === 0 || n === 1) return [0];
    const mids = [];
    for (let i = 1; i < last && mids.length < level - 1; i++) mids.push(i);
    return [0, ...mids, last];
  };
  list.forEach(st => st._lvl = 0);
  for (let round = 0; round < 12; round++) {
    const groups = new Map();
    list.forEach(st => { const k = keyOf(st, idxFor(st, st._lvl)); groups.set(k, [...(groups.get(k) || []), st]); });
    let changed = false;
    for (const g of groups.values()) if (g.length > 1) g.forEach(st => { const n = ntoks.get(st).length; if (idxFor(st, st._lvl + 1).length > idxFor(st, st._lvl).length || (st._lvl === 0 && n > 1)) { st._lvl++; changed = true; } });
    if (!changed) break;
  }
  list.forEach(st => { const idx = idxFor(st, st._lvl); st.key = idx; st.short = idx.map(i => toks.get(st)[i]).join(' '); delete st._lvl; });
}
// O nome escrito pelo formando identifica-o se tiver as mesmas palavras que distinguem o seu nome
// (primeiro nome; e, se for preciso, último nome e nomes do meio).
function matchesStudent(st, typedTokens) {
  const nt = norm(st.name).split(' '), last = nt.length - 1, T = typedTokens;
  if (T[0] !== nt[0]) return false;
  for (const i of st.key || [0]) {
    if (i === 0) continue;
    if (i === last) { if (T[T.length - 1] !== nt[last] || T.length < 2) return false; }
    else if (!T.slice(1, -1).includes(nt[i])) return false;
  }
  return true;
}
const norm = t => String(t || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

// Código da sessão: 6 caracteres sem letras/números que se confundem (0/O, 1/I/L)
const CODE_ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
function newCode() { return Array.from(crypto.randomBytes(6), b => CODE_ABC[b % CODE_ABC.length]).join(''); }
const cleanCode = c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
const codeOk = c => !!session && cleanCode(c) === session.code;

const READY_MS = 3000; // compasso de espera "Prepara-te! 3-2-1" antes de cada pergunta

// Modo totalmente automático: cada ecrã avança sozinho ao fim do seu tempo
let autoTimer = null;
const timedMode = () => session && session.settings.mode !== 'manual'; // 'timed' ou 'auto'
function scheduleAuto() {
  clearTimeout(autoTimer); autoTimer = null;
  if (!session) return;
  session.autoAt = null;
  if (session.settings.mode !== 'auto' || session.settings.paused) return;
  const t = session.settings.autoTimes || {};
  // sem sondagem, o ecrã "respostas fechadas" fica só 2 s
  const ms = { closed: session.settings.showPoll === false ? 2 : t.poll, reveal: t.reveal, leaderboard: t.board }[session.phase];
  if (!ms) return;
  session.autoAt = Date.now() + ms * 1000;
  autoTimer = setTimeout(() => { autoTimer = null; advance(); }, ms * 1000);
}

// adivinha a palavra: quem ainda estava a tentar quando a pergunta fechou fica com a resposta "não acertou"
function finalizeGuesses(i) {
  const q = session.questions[i];
  if (q && Q.typeOf(q) === 'hangman') {
    const ans = answersFor(i), h = (session.hangs || {})[i] || {};
    for (const [sid, st] of Object.entries(h)) if (!ans[sid] && st.letters.length)
      ans[sid] = { value: st.letters, wrong: st.wrong, correct: false, frac: 0, points: 0, timeMs: st.ms || 0, at: Date.now() };
    return;
  }
  if (!q || Q.typeOf(q) !== 'guess') return;
  const ans = answersFor(i), g = (session.guesses || {})[i] || {};
  for (const [sid, tries] of Object.entries(g)) if (!ans[sid] && tries.length)
    ans[sid] = { value: tries.map(t => t.word), colors: tries.map(t => t.colors), tries: tries.length, correct: false, frac: 0, points: 0, timeMs: tries[tries.length - 1].ms || 0, at: Date.now() };
}
function closeQuestion() {
  if (!session || session.phase !== 'question') return;
  clearTimeout(timer); timer = null; session.qPausedLeft = null; session.qNotStarted = false;
  if (session.potato && session.potato.qIndex === session.qIndex) {
    clearTimeout(potatoTimer); session.potato.status = 'done';
    // toda a gente fica com registo nesta pergunta (mesmo quem não chegou a ter a batata)
    const ans = answersFor(session.qIndex);
    Object.values(session.players).forEach(p => { if (!ans[p.studentId]) ans[p.studentId] = { value: [], points: 0, correct: false, frac: 0, booms: 0, timeMs: 0, at: Date.now() }; });
  }
  finalizeGuesses(session.qIndex);
  if (repMode() && repRotates()) rotateReps(session.qIndex);   // o representante passa ao colega seguinte
  // tempo esgotado / fechado pelo formador → já não aceita respostas e mostra a sondagem
  session.phase = 'closed';
  session.deadline = null;
  persistSession();
  scheduleAuto();
  broadcast();
}

function setPhase(ph) { session.phase = ph; persistSession(); scheduleAuto(); broadcast(); }

// Fluxo de cada pergunta: prepara-te → pergunta → sondagem → resposta correta → (ranking) → próxima
// Modo "tempo total": todas as perguntas ao mesmo tempo, cada formando ao seu ritmo, até acabar o tempo
const isExam = () => session && session.settings.mode === 'exam';
// A avaliação só termina quando acaba o tempo (ou quando o formador a termina): entregar mais cedo não a fecha, e até
// ao fim todos podem voltar a qualquer pergunta e mudar a resposta.
// EXAM_GRACE: respostas enviadas mesmo no último segundo ainda chegam (a rede demora um pouco).
// LATE_MS: um telemóvel que ficou sem rede guarda as respostas e envia-as quando a ligação volta; as que foram dadas
// antes do fim ainda contam, se chegarem até 15 minutos depois de a avaliação fechar.
const EXAM_GRACE = 1500, LATE_MS = 15 * 60e3;
const examOpen = () => session && session.phase === 'exam' && Date.now() <= session.deadline + EXAM_GRACE;
function armExamTimer() { clearTimeout(timer); timer = setTimeout(endExam, Math.max(0, session.deadline - Date.now()) + EXAM_GRACE + 100); }
// ninguém precisa de carregar em nada para a avaliação acabar: além do temporizador, o relógio de parede é visto a cada
// segundo (se o computador adormeceu e acordou, ou o temporizador se atrasou, fecha na mesma assim que passar a hora)
setInterval(() => { if (session && session.phase === 'exam' && session.deadline && Date.now() > session.deadline + EXAM_GRACE + 100) endExam(); }, 1000).unref();
function startExam() {
  session.phase = 'exam';
  session.examStart = Date.now();
  session.deadline = Date.now() + session.settings.examMinutes * 60000;
  session.examClosedAt = null; session.lateDone = null;
  session.asked = session.questions.map((_, i) => i);
  session.questions.forEach((_, i) => answersFor(i));
  session.submitted = {};
  armExamTimer();
  persistSession(); broadcast();
}
// fecha a avaliação (fim do tempo, o formador terminou, ou passou a outro questionário); não grava nem avisa
function closeExam() {
  clearTimeout(timer); timer = null;
  session.questions.forEach((_, i) => finalizeGuesses(i));
  Object.values(session.players).forEach(examRecompute);
  session.examClosedAt = Math.min(Date.now(), session.deadline || Date.now());
  session.deadline = null; session.endedAt = Date.now(); session.phase = 'end';
}
function endExam() {
  if (!session || session.phase !== 'exam') return;
  closeExam();
  persistSession(); broadcast();
}
// resposta dada sem rede antes do fim da avaliação, que só agora chegou (t = hora do servidor em que foi dada,
// calculada pelo telemóvel a partir do último estado que recebeu)
const lateOk = (data, sid) => !!(session && session.phase === 'end' && isExam() && session.examClosedAt && data && typeof data.t === 'number'
  && data.t <= session.examClosedAt + EXAM_GRACE && Date.now() - session.examClosedAt <= LATE_MS && !(session.lateDone || {})[sid]);
// no fim da avaliação, a nota e as respostas certas só seguem para o telemóvel depois de ele ter enviado o que tinha na fila
// (player:examDone): assim ninguém vê as respostas certas enquanto ainda pode mandar respostas «dadas antes do fim»
const examHeld = p => !!(session && session.phase === 'end' && isExam() && session.examClosedAt && !(session.lateDone || {})[p.studentId]
  && Date.now() - session.examClosedAt <= LATE_MS);
// sinais de escrita das respostas livres (enviados pelo telemóvel; só o formador os vê)
function cleanMeta(m, prev) {
  if (!m || typeof m !== 'object') return prev || null;
  const n = (v, max) => Math.max(0, Math.min(max, parseInt(v, 10) || 0));
  const SOURCES = ['chatgpt', 'gemini', 'claude', 'copilot', 'perplexity', 'deepseek', 'formatado'];
  const cur = { pasted: n(m.pasted, 100000), keys: n(m.keys, 100000), ms: n(m.ms, 36e5), typingMs: n(m.typingMs, 36e5), hidden: n(m.hidden, 1000),
    pasteSource: SOURCES.includes(m.pasteSource) ? m.pasteSource : null };
  if (!prev) return cur; // ao corrigir a resposta (modo tempo total) os sinais acumulam
  const src = [cur.pasteSource, prev.pasteSource].find(x => x && x !== 'formatado') || cur.pasteSource || prev.pasteSource || null;
  return { pasted: prev.pasted + cur.pasted, keys: prev.keys + cur.keys, ms: prev.ms + cur.ms, typingMs: prev.typingMs + cur.typingMs, hidden: prev.hidden + cur.hidden, pasteSource: src };
}
// caracteres invisíveis / espaços especiais no texto original (antes de o limpar), comuns em texto copiado de IA
function invisibleCount(raw) { return (String(raw ?? '').match(/[\u200B\u200C\u200D\u2060\uFEFF\u00AD\u202F\u00A0\u2009\u200A]/g) || []).length;
}
function pointsFor(q, entry, timeMs, speed) {
  if (!entry.frac) return 0;
  const base = speed ? Math.round(1000 * (1 - Math.min(timeMs, q.time * 1000) / (q.time * 1000) / 2)) : 1000;
  return Math.round(base * entry.frac);
}
// palavras cruzadas: cada palavra certa vale a sua parte; com pontos por rapidez conta a 1.ª vez que ficou certa
// (okAt guarda essa hora mesmo que a apaguem e voltem a escrever: guardar mais palavras ou reescrever uma
// palavra certa nunca baixa os pontos; uma palavra que deixou de estar certa deixa de contar)
function crossPoints(q, entry, prev, timeMs, speed) {
  const ws = q.cross.words, T = q.time * 1000, po = (prev && prev.okAt) || [];
  entry.okAt = ws.map((w, k) => po[k] != null ? po[k] : entry.value[k] === w.word ? timeMs : null);
  const base = t => speed ? 1000 * (1 - Math.min(t, T) / T / 2) : 1000;
  return Math.round(ws.reduce((s, w, k) => entry.value[k] === w.word ? s + base(entry.okAt[k]) / ws.length : s, 0));
}
// avaliação final: acertar depois de recomeçar a palavra (adivinha, forca) vale metade — a tentativa falhada já deu
// pistas (as cores, as letras que existem). n = quantas vezes recomeçou; falhar outra vez continua a valer 0.
function retryCredit(entry, n) {
  if (!n) return entry;
  entry.retry = n;
  if (entry.correct) { entry.credit = 0.5; entry.frac = Math.round(entry.frac * 50) / 100; }
  return entry;
}
function examRecompute(p) { p.score = session.questions.reduce((t, _, i) => t + (((session.answers[i] || {})[p.studentId] || {}).points || 0), 0); }

function advance() {
  if (!session) return;
  const ph = session.phase;
  if (ph === 'lobby' && isExam()) return startExam();
  if (ph === 'exam') return endExam();
  if (ph === 'lobby') return startQuestion(0);
  if (ph === 'ready') return openQuestion();
  if (ph === 'question') return closeQuestion();
  // quando as respostas corretas não são mostradas aos formandos, depois da sondagem segue logo para a próxima
  const skipReveal = (session.settings.revealMode || 'each') !== 'each';
  if (ph === 'closed' && !skipReveal) return setPhase('reveal');
  // pergunta de opinião (escala, nuvem, ranking sem ordem certa): ninguém ganha pontos, por isso não há Top 5
  const opinion = (q => !Q.isGraded(q) && Q.typeOf(q) !== 'open')(currentQ());
  if (ph === 'reveal' && session.settings.rankEach && !opinion) return setPhase('leaderboard');
  if (ph === 'reveal' || ph === 'leaderboard' || (ph === 'closed' && skipReveal)) {
    if (session.qIndex + 1 < session.questions.length) return startQuestion(session.qIndex + 1);
    session.endedAt = Date.now();
    return setPhase('end');
  }
}

// repetir uma atividade: anula os pontos ganhos (ou perdidos) nela e apaga as respostas, para toda a gente voltar a responder
function resetQuestion(i) {
  const ans = session.answers[i] || {};
  for (const [sid, a] of Object.entries(ans)) { const p = session.players[sid]; if (p) p.score = Math.max(0, p.score - (a.points || 0)); }
  delete session.answers[i];
  if (session.guesses) delete session.guesses[i];
  if (session.hangs) delete session.hangs[i];
  if (session.retries) delete session.retries[i];
  if (session.potato && session.potato.qIndex === i) { clearTimeout(potatoTimer); session.potato = null; }
  if (session.interrupted) delete session.interrupted[i];
  session.asked = session.asked.filter(k => k !== i);
}
// ir para qualquer atividade do questionário (redo = repetir, anulando os pontos dessa atividade)
function gotoQuestion(k, redo) {
  if (!session || session.phase === 'exam' || !(k >= 0 && k < session.questions.length)) return { error: 'Atividade inválida.' };
  if (session.phase === 'question' || session.phase === 'ready') { if (session.phase === 'ready') session.phase = 'question'; closeQuestion(); }
  clearTimeout(timer); clearTimeout(autoTimer); session.autoAt = null;
  if (session.phase === 'end') session.endedAt = null;
  session.settings.endList = false;
  if (redo || session.asked.includes(k)) resetQuestion(k);
  startQuestion(k);
  return { ok: true };
}
// Mudou-se de diapositivo com uma atividade aberta: fica "a meio" (ao voltar ao diapositivo dela, reabre e quem ainda
// não respondeu pode responder). A que estava só no "prepara-te" volta a contar como não feita.
function leaveCurrent() {
  if (session.phase === 'ready') { session.asked = session.asked.filter(i => i !== session.qIndex); clearTimeout(timer); timer = null; return; }
  if (session.phase !== 'question') return;
  if (Q.typeOf(currentQ()) === 'potato') return closeQuestion();   // a batata acaba (não se retoma a meio)
  (session.interrupted ||= {})[session.qIndex] = true;
  clearTimeout(timer); timer = null; session.qPausedLeft = null; session.qNotStarted = false; session.deadline = null;
  session.phase = 'closed';
}
// Voltar ao diapositivo de uma atividade já feita: a sessão passa para essa atividade. Feita até ao fim: mostra a
// resposta certa (respostas e pontos ficam como estavam). A meio: reabre (com tempo, fica parada até ▶ Começar).
function showAskedQuestion(k) {
  leaveCurrent();
  clearTimeout(timer); timer = null; clearTimeout(autoTimer); session.autoAt = null;
  if (session.phase === 'end') session.endedAt = null;
  session.qIndex = k; session.qPausedLeft = null; session.qNotStarted = false; session.deadline = null;
  const q = currentQ(), half = !!(session.interrupted && session.interrupted[k]);
  if (session.interrupted) delete session.interrupted[k];
  if (half && Q.typeOf(q) !== 'potato') {
    session.phase = 'question'; session.questionStartedAt = Date.now();
    if (timedMode()) { session.qPausedLeft = q.time * 1000; session.qPausedAt = Date.now(); session.qNotStarted = true; }
  } else {
    finalizeGuesses(k);
    session.phase = 'reveal';
  }
  persistSession(); scheduleAuto(); broadcast();
}
function startQuestion(i) {
  session.qIndex = i; session.qPausedLeft = null; session.qNotStarted = false;
  repsOnline();
  session.phase = 'ready';
  session.deadline = Date.now() + READY_MS;
  if (!session.asked.includes(i)) session.asked.push(i);
  answersFor(i);
  clearTimeout(timer); clearTimeout(autoTimer); session.autoAt = null;
  timer = setTimeout(openQuestion, READY_MS);
  persistSession();
  broadcast();
}

function openQuestion() {
  if (!session || session.phase !== 'ready') return;
  const q = currentQ();
  clearTimeout(timer); timer = null;
  session.phase = 'question';
  session.questionStartedAt = Date.now();
  if (Q.typeOf(q) === 'potato') {
    // batata quente: o jogo acaba quando acabam as rondas (ou quando o formador o termina)
    session.deadline = null;
    // começa parada: o formador confere/acerta as equipas e carrega em ▶ Começar o jogo
    const now = Date.now();
    session.potato = { qIndex: session.qIndex, round: 0, log: [], repCount: {}, used: [], gscore: {}, status: 'paused', paused: { from: 'start', left: 0, at: now }, fuseStart: now, fuseEnd: now, holder: null, rep: null };
    persistSession(); broadcast();
    return;
  }
  if (timedMode()) {
    // por tempo: abre PARADA (o formador carrega em ▶ Começar); quando chega a 0 deixa de aceitar respostas e passa sozinho para a sondagem
    session.deadline = null; session.qPausedLeft = q.time * 1000; session.qPausedAt = Date.now(); session.qNotStarted = true;
  } else {
    // manual: fica aberta até o formador fechar
    session.deadline = null;
  }
  persistSession();
  broadcast();
}

function allAnswered() {
  const ids = Object.values(session.players).filter(p => p.socketId).map(p => p.studentId);
  const ans = answersFor(session.qIndex), q = currentQ();
  // palavras cruzadas: só conta quem já carregou em «Terminei» (com a grelha cheia ainda podem estar a corrigir uma palavra)
  const done = a => a && (Q.typeOf(q) !== 'cross' || !!a.fin);
  return ids.length > 0 && ids.every(id => done(ans[id]));
}

// ---------- Vários questionários na mesma sessão ----------
// Uma sessão tem um código e uma turma e pode passar por vários questionários (por exemplo: os da apresentação, a
// revisão e a avaliação final). Cada questionário tem as suas definições, os seus pontos e o seu registo nos
// resultados; os formandos continuam ligados, com o mesmo código, de um questionário para o outro.

// as definições escolhidas para um questionário, já arrumadas, e as perguntas que vai ter (ou { error })
function prepRun(quiz, settings) {
  if (!quiz || !quiz.questions.length) return { error: 'Questionário sem perguntas' };
  settings = settings && typeof settings === 'object' && !Array.isArray(settings) ? { ...settings } : {};
  // 🎓 avaliação final: sempre «tempo total» (cada um ao seu ritmo), sem pontos, lugares, pódio nem equipas.
  // O formador só escolhe o tempo, se mostra a nota e se mostra as respostas certas no fim.
  settings.final = !!settings.final;
  if (settings.final) Object.assign(settings, { mode: 'exam', noRanking: true, rankEach: false, finalPodium: false, teams: 0, showWho: false, showPoll: false, speedPoints: false, shuffle: false, hideOnPhones: false, fixedTime: 0 });
  let qs = JSON.parse(JSON.stringify(quiz.questions));
  if (settings.mode === 'exam') qs = qs.filter(q => Q.typeOf(q) !== 'potato');
  // avaliação final: a palavra secreta tem 10 tentativas e a dica aparece logo, antes da 1.ª tentativa
  if (settings.mode === 'exam') qs.forEach(q => { if (Q.typeOf(q) === 'guess') { q.maxTries = Math.max(10, q.maxTries || 6); if (q.hint) q.hintAfter = 0; } });
  if (!qs.length) return { error: 'Este questionário só tem jogos ao vivo (batata quente): não dá para "tempo total".' };
  if (settings.shuffle) for (let i = qs.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [qs[i], qs[j]] = [qs[j], qs[i]]; }
  // tempo igual para todas as perguntas (opcional, escolhido ao abrir a sala)
  if (!['manual', 'timed', 'auto', 'exam'].includes(settings.mode)) settings.mode = 'manual';
  const sec = (v, d) => Math.max(2, Math.min(120, parseInt(v, 10) || d));
  const at = settings.autoTimes || {};
  settings.autoTimes = { poll: sec(at.poll, 5), reveal: sec(at.reveal, 6), board: sec(at.board, 8) };
  settings.paused = false;
  if (!['manual', 'timed', 'auto', 'exam'].includes(settings.mode)) settings.mode = 'manual';
  settings.hideOnPhones = !!settings.hideOnPhones;
  if (settings.mode === 'exam') {
    settings.hideOnPhones = false; // ao seu ritmo, cada um precisa de ler as perguntas no telemóvel
    // ao seu ritmo: sem passos por pergunta (resposta correta, sondagem, ranking) nem pontos por rapidez
    settings.examMinutes = Math.max(1, Math.min(300, parseInt(settings.examMinutes, 10) || 10));
    settings.revealMode = 'never'; settings.rankEach = false; settings.showPoll = false; settings.speedPoints = false;
  }
  if (settings.noRanking) { settings.rankEach = false; settings.finalPodium = false; }
  if (!['each', 'end', 'never'].includes(settings.revealMode)) settings.revealMode = 'each';
  // duas opções independentes: depois de cada pergunta / todas no fim
  settings.revealEnd = settings.revealEnd === true || settings.revealMode === 'end';
  if (settings.revealMode !== 'each') settings.revealMode = settings.revealEnd ? 'end' : 'never';
  if (settings.mode === 'exam') settings.revealMode = settings.revealEnd ? 'end' : 'never';
  settings.showPoll = settings.showPoll !== false;
  if (settings.revealMode !== 'each') settings.rankEach = false;
  const fixed = parseInt(settings.fixedTime, 10);
  if (fixed >= 5) qs.forEach(q => q.time = Math.min(300, fixed));
  // anónimo: nenhuma ligação à turma (sem nomes, fotos nem ranking)
  settings.anonymous = !!quiz.anonymous;
  settings.openJoin = settings.openJoin !== false;
  settings.phoneSound = settings.phoneSound !== false;
  settings.showGrade = !!settings.showGrade;
  settings.gradeScale = settings.gradeScale === 'q' ? 'q' : Number(settings.gradeScale) === 100 ? 100 : 20;   // 0 a 20 valores, 0 a 100 % ou qualitativa   // avaliação final: nota de 0 a 20 no telemóvel, no fim   // sons nos telemóveis dos formandos   // quem não está na lista pode entrar com o nome que escreve
  if (settings.anonymous) { settings.noRanking = true; settings.rankEach = false; settings.finalPodium = false; settings.showWho = false; }
  // jogos em grupo: 2 a 6 equipas (não há equipas no anónimo nem sem ranking)
  const nt = parseInt(settings.teams, 10);
  settings.teams = !settings.anonymous && !settings.noRanking && nt >= 2 && nt <= 6 ? nt : 0;
  return { qs, settings };
}
// um questionário que começa: base = { code, roster, room } (sem código, é uma sessão nova)
function makeRun(quiz, prep, base) {
  return {
    id: new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-') + '_' + uid(4),
    code: base.code || newCode(), // código único da sessão (vai no QR code)
    quizId: quiz.id, quizTitle: quiz.title, courseId: quiz.courseId, courseName: (db.courses.find(c => c.id === quiz.courseId) || {}).name || '', startedAt: Date.now(),
    settings: { mode: 'manual', showWho: false, rankEach: true, finalPodium: true, speedPoints: true, ...prep.settings },
    questions: prep.qs, roster: base.roster || [], phase: 'lobby', qIndex: -1, deadline: null,
    players: {}, answers: {}, asked: [], rejoinFails: 0, room: base.room || null,
  };
}
// as opções escolhidas no painel ficam guardadas no questionário: da próxima vez que o escolheres, já vêm assim
function cleanSetup(x) {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
  const out = {};
  for (const [k, v] of Object.entries(x).slice(0, 60)) {
    if (!/^[a-zA-Z]{1,24}$/.test(k)) continue;
    if (typeof v === 'boolean') out[k] = v;
    else if (typeof v === 'number' && isFinite(v)) out[k] = Math.max(-1e6, Math.min(1e6, v));
    else if (typeof v === 'string' && v.length <= 24) out[k] = v;
  }
  return Object.keys(out).length ? out : null;
}
function saveSetup(quiz, setup) {
  const s = cleanSetup(setup);
  if (s && quiz) { quiz.setup = s; saveDb(); }
}
// um questionário que já passou por esta sessão, tal como ficou (para continuar onde ficou)
function loadRun(id) {
  try {
    const r = JSON.parse(fs.readFileSync(resultFile(path.basename(String(id))), 'utf8'));
    if (!r || !r.code || !['lobby', 'closed', 'reveal', 'leaderboard', 'end'].includes(r.phase)) return null;
    return { ...r, rejoinFails: 0, autoAt: null, closedAt: null, players: Object.fromEntries((r.players || []).map(p => [p.studentId, { ...p, socketId: null }])) };
  } catch { return null; }
}
// sai do questionário atual sem perder nada: a atividade que estava aberta fica «a meio» (ao voltar, reabre) e uma
// avaliação a decorrer é entregue já
function leaveRun() {
  clearTimeout(timer); timer = null; clearTimeout(autoTimer); autoTimer = null; session.autoAt = null;
  if (session.phase === 'exam') closeExam();
  else if (session.phase === 'ready') {
    session.asked = session.asked.filter(i => i !== session.qIndex);
    if (session.asked.length) { session.qIndex = session.asked[session.asked.length - 1]; session.phase = 'closed'; }
    else { session.qIndex = -1; session.phase = 'lobby'; }
  } else if (session.phase === 'question') leaveCurrent();
  session.deadline = null; session.qPausedLeft = null; session.qNotStarted = false;
  // todas as perguntas já foram feitas, nenhuma a meio (só faltava o pódio): conta como terminado
  const allDone = session.questions.every((_, i) => session.asked.includes(i)) && !Object.values(session.interrupted || {}).some(Boolean);
  if (session.phase !== 'end' && session.phase !== 'lobby' && allDone) { session.phase = 'end'; session.endedAt = Date.now(); }
  if (session.phase !== 'end') session.leftAt = Date.now();
  persistSession();
}
// passa a sessão para outro questionário. O atual fica guardado nos resultados; se voltares a ele, continua onde
// ficou (a não ser que peças para começar de novo). Quem já entrou continua ligado, com o mesmo código, e começa este
// questionário com 0 pontos. Num questionário anónimo (ou ao sair de um) os formandos entram outra vez.
function switchQuiz(quizId, { settings, setup, fresh } = {}) {
  if (!session) return { error: 'Não há nenhuma sessão aberta.' };
  const quiz = db.quizzes.find(q => q.id === quizId);
  if (!quiz || !quiz.questions.length) return { error: 'Esse questionário não tem perguntas.' };
  const old = session;
  if (old.quizId === quizId && !fresh) return { ok: true, same: true };
  const room = old.room || (old.room = { id: old.id, runs: [{ id: old.id, quizId: old.quizId, title: old.quizTitle }] });
  // o que vem a seguir prepara-se antes de mexer no atual (se algo estiver mal, fica tudo como estava)
  const before = !fresh && room.runs.slice().reverse().find(r => r.quizId === quizId && r.id !== old.id);
  let next = before ? loadRun(before.id) : null;
  if (!next) {
    const prep = prepRun(quiz, settings); if (prep.error) return prep;
    next = makeRun(quiz, prep, { code: old.code, room });
    saveSetup(quiz, setup);
  }
  if (!room.runs.some(r => r.id === next.id)) room.runs.push({ id: next.id, quizId: quiz.id, title: quiz.title });
  leaveRun();
  const cur = room.runs.find(r => r.id === old.id); if (cur) cur.state = old.phase === 'end' ? 'end' : 'left';
  const nx = room.runs.find(r => r.id === next.id); if (nx) delete nx.state;
  // questionário aberto por engano (ninguém respondeu a nada): não fica nos resultados
  if (!old.asked.length && !Object.values(old.answers || {}).some(a => a && Object.keys(a).length)) {
    room.runs = room.runs.filter(r => r.id !== old.id);
    try { fs.unlinkSync(resultFile(old.id)); } catch {}
  }
  next.room = room; next.code = old.code; next.leftAt = null;
  if (next.phase !== 'end') next.endedAt = null;
  // ficam as escolhas da sessão: entrada aberta, sons nos telemóveis e no ecrã, QR pequeno
  for (const k of ['openJoin', 'phoneSound', 'screenSound', 'miniQr']) if (old.settings[k] !== undefined) next.settings[k] = old.settings[k];
  // a turma da sessão (com quem entrou sem estar na lista)
  const oldAnon = !!old.settings.anonymous, newAnon = !!next.settings.anonymous;
  if (!oldAnon && newAnon) room.roster = old.roster.map(r => ({ ...r }));
  if (!newAnon) {
    const base = oldAnon ? (room.roster || []) : old.roster;
    next.roster = base.map(r => ({ ...r })).concat((next.roster || []).filter(r => !base.some(b => b.id === r.id)));
  }
  session = next;
  if (!oldAnon && !newAnon) {
    // as mesmas pessoas, nos mesmos telemóveis (sem voltar a entrar)
    for (const p of Object.values(old.players)) {
      const q = next.players[p.studentId] || (next.players[p.studentId] = { studentId: p.studentId, score: 0, joinedAt: p.joinedAt, team: null });
      Object.assign(q, { name: p.name, short: p.short, photo: p.photo, token: p.token, rejoin: p.rejoin || null });
      const sk = p.socketId && io.sockets.sockets.get(p.socketId);
      q.socketId = sk ? p.socketId : null;
      if (sk && sk.data.bind) sk.data.bind(q);
    }
  } else {
    for (const p of Object.values(old.players)) { const sk = p.socketId && io.sockets.sockets.get(p.socketId); if (sk && sk.data.bind) sk.data.bind(null); }
    io.to('players').emit('reload');
    io.in('players').socketsJoin('lobby'); io.in('players').socketsLeave('players');
  }
  // equipas: com o mesmo número de equipas, cada um fica na sua; senão, vão sendo distribuídos
  const nt = next.settings.teams || 0, people = Object.values(next.players).sort((a, b) => a.joinedAt - b.joinedAt);
  if (!nt) people.forEach(p => { p.team = null; });
  else {
    people.forEach(p => { if (p.team != null && p.team < nt) return; const w = old.players[p.studentId]; p.team = w && (old.settings.teams || 0) === nt && w.team != null && w.team < nt ? w.team : null; });
    people.forEach(p => { if (p.team == null) p.team = smallestTeam(); });
    ensureReps();
  }
  persistSession(); scheduleAuto(); broadcast();
  return { ok: true, continued: !!(before && next.id === before.id), rejoin: oldAnon || newAnon };
}

// ---------- HTTP ----------
const app = express();
app.disable('x-powered-by');
// Só corre código dos nossos ficheiros: um script injetado (XSS) é recusado pelo browser.
// 'unsafe-eval' + blob: só por causa do conversor de fotografias do iPhone (HEIC).
const CSP = ["default-src 'self'", "script-src 'self' 'unsafe-eval'", "worker-src 'self' blob:", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src https://fonts.gstatic.com", "img-src 'self' data: blob:", "connect-src 'self'", "media-src 'self' blob:", "object-src 'none'",
  "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'"].join('; ');
app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': CSP, 'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()', 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Resource-Policy': 'same-origin' });
  // atrás da Cloudflare: nada da API (dados do formador, resultados, palavras-passe) pode ficar em cache,
  // nem as páginas (para uma versão nova chegar logo a todos)
  if (req.path.startsWith('/api/')) res.set('Cache-Control', 'no-store, private');
  else if (/\.html$|^\/$/.test(req.path)) res.set('Cache-Control', 'no-cache');
  next();
});
// Limite de pedidos por origem (computador): chega para uma turma inteira atrás do mesmo router,
// mas um só atacante não consegue ocupar o servidor. Os ficheiros das páginas não contam.
const buckets = new Map();
setInterval(() => { const now = Date.now(); for (const [k, b] of buckets) if (now - b.t > 60000) buckets.delete(k); }, 60000).unref();
function allow(key, perSec, burst) {
  const now = Date.now(), b = buckets.get(key) || { n: burst, t: now };
  b.n = Math.min(burst, b.n + (now - b.t) / 1000 * perSec); b.t = now; buckets.set(key, b);
  if (b.n < 1) return false;
  b.n--; return true;
}
app.use('/api', (req, res, next) => tokenOk(req.get('x-host-token')) || allow('http:' + originOf(req.ip, req.get('cf-connecting-ip')), 40, 200) ? next()
  : res.status(429).json({ error: 'Demasiados pedidos. Espera um pouco.' }));
// Corpo dos pedidos: pequeno para todos; grande (fotografias) só depois de confirmar que é o formador
const bigJson = express.json({ limit: '15mb' }), smallJson = express.json({ limit: '100kb' });
app.use((req, res, next) => /^\/api\/(students|quizzes|modelo)(\/|$)/.test(req.path) ? next() : smallJson(req, res, next));
// Versão dos ficheiros: os .js/.css são pedidos com "?v=…" (muda quando o código muda). Assim nem a cache da
// Cloudflare (que os guarda horas) nem a do PowerPoint ou dos telemóveis ficam com uma versão antiga.
const PUB = path.join(__dirname, 'public');
const BUILD = crypto.createHash('sha1').update(fs.readdirSync(PUB).filter(f => /\.(js|css|html)$/.test(f))
  .map(f => f + fs.statSync(path.join(PUB, f)).mtimeMs + ':' + fs.statSync(path.join(PUB, f)).size).join('|')).digest('hex').slice(0, 10);
const versioned = html => html.replace(/(src|href)="([\w.-]+\.(?:js|css))"/g, `$1="$2?v=${BUILD}"`);
// painel do formador: pode ouvir as músicas livres antes de as acrescentar (vêm dos sítios das músicas)
// e tocar vídeos do YouTube no leitor oficial do YouTube
const HOST_CSP = CSP.replace("media-src 'self' blob:", "media-src 'self' blob: https:").replace("object-src 'none'", "frame-src https://www.youtube-nocookie.com; object-src 'none'");
app.get(['/host.html', '/play.html', '/feedback.html'], (req, res) => {
  if (req.path === '/host.html') res.set('Content-Security-Policy', HOST_CSP);
  res.set('Cache-Control', 'no-cache').type('html').send(versioned(fs.readFileSync(path.join(PUB, path.basename(req.path)), 'utf8')));
});
app.use(express.static(PUB));
// conversor de fotografias do iPhone (HEIC → JPEG), carregado só quando é preciso
app.get('/vendor/heic2any.min.js', (req, res) => res.sendFile(path.join(__dirname, 'node_modules/heic2any/dist/heic2any.min.js'), { maxAge: '7d' }));
app.use('/uploads', express.static(UPLOADS, { maxAge: '1h' }));
// mantém o código da sessão (?c=...) ao redirecionar
// /slide.html = host.html em modo diapositivo: carrega o office.js e pode ficar dentro do PowerPoint
const OFFICE_JS = 'https://appsforoffice.microsoft.com/lib/1/hosted/office.js';
const OFFICE_FRAMES = 'https://*.officeapps.live.com https://*.office.com https://*.office365.com https://*.microsoft365.com https://*.sharepoint.com https://*.live.com https://*.cloud.microsoft';
app.get('/slide.html', (req, res) => {
  const html = versioned(fs.readFileSync(path.join(__dirname, 'public', 'host.html'), 'utf8'))
    .replace('<body>', '<body class="slide booting">')
    .replace('<script src="/socket.io/socket.io.js"></script>', `<script src="${OFFICE_JS}"></script>\n<script src="/socket.io/socket.io.js"></script>`)
    .replace(`<script src="host.js?v=${BUILD}"></script>`, `<script src="host.js?v=${BUILD}"></script>\n<script src="slide.js?v=${BUILD}"></script>`);
  res.removeHeader('X-Frame-Options');
  res.set('Content-Security-Policy', CSP.replace("script-src 'self'", "script-src 'self' https://appsforoffice.microsoft.com")
    .replace("connect-src 'self'", "connect-src 'self' https://appsforoffice.microsoft.com")
    .replace("frame-ancestors 'none'", `frame-ancestors 'self' ${OFFICE_FRAMES}`));
  res.set('Cache-Control', 'no-cache').type('html').send(html);
});
// ficheiro do suplemento do PowerPoint (só faz sentido com endereço https fixo)
function addinManifest(base) {
  const id = crypto.createHash('sha256').update('quiz-addin:' + base).digest('hex');
  const guid = `${id.slice(0, 8)}-${id.slice(8, 12)}-4${id.slice(13, 16)}-a${id.slice(17, 20)}-${id.slice(20, 32)}`;
  const x = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  return `<?xml version="1.0" encoding="UTF-8"?>
<OfficeApp xmlns="http://schemas.microsoft.com/office/appforoffice/1.1" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:type="ContentApp">
  <Id>${guid}</Id>
  <Version>1.0.0.0</Version>
  <ProviderName>Quiz</ProviderName>
  <DefaultLocale>pt-PT</DefaultLocale>
  <DisplayName DefaultValue="Quiz ao vivo"/>
  <Description DefaultValue="Mostra o quiz em direto dentro do diapositivo: QR code, perguntas, resultados e ranking."/>
  <IconUrl DefaultValue="${x(base)}/addin-icon-32.png"/>
  <HighResolutionIconUrl DefaultValue="${x(base)}/addin-icon-64.png"/>
  <SupportUrl DefaultValue="${x(base)}/"/>
  <AppDomains>
    <AppDomain>${x(base)}</AppDomain>
  </AppDomains>
  <Hosts>
    <Host Name="Presentation"/>
  </Hosts>
  <DefaultSettings>
    <SourceLocation DefaultValue="${x(base)}/slide.html"/>
    <RequestedWidth>960</RequestedWidth>
    <RequestedHeight>540</RequestedHeight>
  </DefaultSettings>
  <Permissions>ReadDocument</Permissions>
  <AllowSnapshot>true</AllowSnapshot>
</OfficeApp>
`;
}
// guarda-o também em data/ para o iniciar-online.ps1 o registar no PowerPoint do computador
function writeAddinManifest(base) { try { fs.writeFileSync(path.join(DATA_DIR, 'suplemento-powerpoint.xml'), addinManifest(base)); } catch (e) { console.error('Não consegui gravar o suplemento do PowerPoint:', e.message); } }
app.get('/api/addin-manifest', auth, (req, res) => {
  const base = (fixedTunnel && fixedTunnel.url) || '';
  if (!base) return res.status(409).json({ error: 'O suplemento precisa de um endereço fixo (https). Corre primeiro o configurar-dominio.bat.' });
  res.set('Content-Disposition', 'attachment; filename="suplemento-powerpoint.xml"').type('application/xml').send(addinManifest(base));
});
app.get('/', (req, res) => { const q = req.originalUrl.indexOf('?'); res.redirect('/play.html' + (q >= 0 ? req.originalUrl.slice(q) : '')); });
app.get('/formador', (req, res) => res.redirect('/host.html'));

// Só aceita a palavra-passe no cabeçalho (nunca no endereço, para não ficar no histórico)
function auth(req, res, next) {
  if (tokenOk(req.get('x-host-token'))) return next();
  pwCheck(originOf(req.ip, req.get('cf-connecting-ip')), req.get('x-host-password'), ok => ok ? next()
    : res.status(ok === null ? 429 : 401).json({ error: ok === null ? 'Demasiadas tentativas. Espera um pouco.' : 'Palavra-passe do formador inválida' }));
}

// Questionários de feedback anónimos (módulo à parte)
const FEEDBACK = require('./feedback')(app, { auth, DATA_DIR });
// Músicas do formador (painel do formador → 🎵 Músicas): a lista vai para todos os ecrãs do formador
const music = require('./musicas')(app, { auth, DATA_DIR, UPLOADS, notify: v => io && io.to('hosts').emit('music', v) });

app.post('/api/login', (req, res) => {
  pwCheck(originOf(req.ip, req.get('cf-connecting-ip')), req.body && req.body.password, ok =>
    ok === null ? res.status(429).json({ ok: false, error: 'Demasiadas tentativas. Espera um pouco.' }) : res.json(ok ? { ok, token: req.body.slide === true ? newSlideKey() : newHostToken() } : { ok }));
});

// Alunos
app.get('/api/students', auth, (req, res) => res.json(db.students));
function savePhoto(dataUrl) {
  const m = /^data:image\/(png|jpe?g|webp);base64,(.+)$/.exec(dataUrl || '');
  if (!m) return null;
  const ext = m[1] === 'png' ? 'png' : m[1] === 'webp' ? 'webp' : 'jpg';
  const buf = Buffer.from(m[2], 'base64'), sig = buf.subarray(0, 12).toString('hex');
  if (!(sig.startsWith('ffd8ff') || sig.startsWith('89504e47') || (sig.startsWith('52494646') && sig.slice(16, 24) === '57454250'))) return null;
  const name = uid(12) + '.' + ext;
  fs.writeFileSync(path.join(UPLOADS, name), buf);
  return '/uploads/' + name;
}
app.post('/api/students', auth, bigJson, (req, res) => {
  const list = Array.isArray(req.body) ? req.body : [req.body];
  const added = [], skipped = [];
  for (const s of list) {
    const name = String(s.name || '').trim().replace(/\s+/g, ' ');
    if (!name) continue;
    // nomes iguais na turma não são permitidos: o aluno entra pelo nome, não pode haver dúvida
    if (db.students.some(x => norm(x.name) === norm(name))) { skipped.push(name); continue; }
    const st = { id: uid(), name, photo: savePhoto(s.photo) };
    db.students.push(st); added.push(st);
  }
  db.students.sort((a, b) => a.name.localeCompare(b.name, 'pt'));
  saveDb();
  if (!added.length && skipped.length) return res.status(409).json({ error: `Já existe um aluno chamado "${skipped[0]}". Acrescenta um apelido para distinguir.` });
  res.json(added.map(a => ({ ...a, skipped })));
});
app.put('/api/students/:id', auth, bigJson, (req, res) => {
  const st = db.students.find(s => s.id === req.params.id);
  if (!st) return res.status(404).end();
  if (req.body.name) {
    const name = String(req.body.name).trim().replace(/\s+/g, ' ');
    if (db.students.some(x => x !== st && norm(x.name) === norm(name))) return res.status(409).json({ error: `Já existe um aluno chamado "${name}". Acrescenta um apelido para distinguir.` });
    st.name = name;
  }
  if (req.body.photo) st.photo = savePhoto(req.body.photo) || st.photo;
  if (req.body.removePhoto) st.photo = null;
  saveDb(); res.json(st);
});
app.delete('/api/students/:id', auth, (req, res) => {
  db.students = db.students.filter(s => s.id !== req.params.id);
  saveDb(); res.json({ ok: true });
});

// Cursos
app.get('/api/courses', auth, (req, res) => res.json(db.courses));
app.post('/api/courses', auth, (req, res) => {
  const name = String(req.body.name || '').trim();
  if (!name) return res.status(400).json({ error: 'Falta o nome do curso' });
  const c = { id: uid(), name }; db.courses.push(c);
  db.courses.sort((a, b) => a.name.localeCompare(b.name, 'pt'));
  saveDb(); res.json(c);
});
app.put('/api/courses/:id', auth, (req, res) => {
  const c = db.courses.find(c => c.id === req.params.id);
  if (!c) return res.status(404).end();
  const name = String(req.body.name || '').trim(); if (name) c.name = name;
  db.courses.sort((a, b) => a.name.localeCompare(b.name, 'pt'));
  saveDb(); res.json(c);
});
app.delete('/api/courses/:id', auth, (req, res) => {
  const n = db.quizzes.filter(q => q.courseId === req.params.id).length;
  if (n) return res.status(400).json({ error: `Este curso ainda tem ${n} questionário(s). Apaga-os ou muda-os de curso primeiro.` });
  db.courses = db.courses.filter(c => c.id !== req.params.id);
  saveDb(); res.json({ ok: true });
});

// Questionários
function cleanQuiz(q) {
  const courseId = db.courses.find(c => c.id === q.courseId) ? q.courseId : (db.courses[0] || {}).id;
  return {
    id: q.id || uid(), courseId, title: String(q.title || 'Sem título').trim(),
    anonymous: !!q.anonymous, // respostas anónimas: não se pede o nome nem se guarda quem respondeu
    questions: (q.questions || []).map(x => Q.cleanQuestion(x, uid, savePhoto)).filter(Boolean),
    ...(cleanSetup(q.setup) ? { setup: cleanSetup(q.setup) } : {}),   // as opções da última vez (modo, tempos, avaliação…)
  };
}
app.get('/api/quizzes', auth, (req, res) => res.json(db.quizzes));
app.post('/api/quizzes', auth, bigJson, (req, res) => {
  if (!db.courses.length) return res.status(400).json({ error: 'Cria primeiro um curso' });
  const q = cleanQuiz(req.body);
  const i = db.quizzes.findIndex(x => x.id === q.id);
  if (i >= 0 && req.body && req.body.setup === undefined && db.quizzes[i].setup) q.setup = db.quizzes[i].setup;   // o editor não mexe nas opções guardadas
  if (i >= 0) db.quizzes[i] = q; else db.quizzes.push(q);
  saveDb();
  const sync = i >= 0 ? syncSessionQuiz(q) : null;   // a sessão aberta deste questionário passa a ter as alterações
  res.json(sync ? { ...q, sessionSync: sync } : q);
});
// O formador guardou o questionário da sessão que está aberta: a sessão passa a ter as alterações sem ninguém sair.
// As já feitas guardam as respostas e os pontos; a que está a decorrer fica como estava até fechar; as novas entram
// pela ordem do questionário (numa sessão baralhada, no fim); uma apagada só sai se ainda não tiver sido feita.
function syncSessionQuiz(quiz) {
  if (!session || session.quizId !== quiz.id) return null;
  if (session.settings.mode === 'exam') return { skipped: 'exam' };
  const old = session.questions, fresh = JSON.parse(JSON.stringify(quiz.questions));
  const freshIds = new Set(fresh.map(q => q.id)), oldIdx = new Map(old.map((q, i) => [q.id, i]));
  const used = i => i === session.qIndex || session.asked.includes(i) || Object.keys(session.answers[i] || {}).length > 0;
  let order;
  if (session.settings.shuffle) {
    order = old.map((q, i) => ({ q: fresh.find(f => f.id === q.id) || q, oldIdx: i })).filter(o => freshIds.has(old[o.oldIdx].id) || used(o.oldIdx));
    for (const f of fresh) if (!oldIdx.has(f.id)) order.push({ q: f, oldIdx: -1 });
  } else {
    order = fresh.map(f => ({ q: f, oldIdx: oldIdx.has(f.id) ? oldIdx.get(f.id) : -1 }));
    old.forEach((q, i) => { if (!freshIds.has(q.id) && used(i)) order.push({ q, oldIdx: i }); });
  }
  // a que está a decorrer (os telemóveis já a mostram) fica como estava
  if (['ready', 'question'].includes(session.phase)) order.forEach(o => { if (o.oldIdx === session.qIndex) o.q = old[o.oldIdx]; });
  if (Q.typeOf(session.questions[session.qIndex] || {}) === 'potato') order.forEach(o => { if (o.oldIdx === session.qIndex) o.q = old[o.oldIdx]; });
  const to = i => order.findIndex(o => o.oldIdx === i);
  const pick = src => { const out = {}; order.forEach((o, k) => { if (o.oldIdx >= 0 && src && src[o.oldIdx]) out[k] = src[o.oldIdx]; }); return out; };
  const answers = pick(session.answers), guesses = pick(session.guesses), hangs = pick(session.hangs), retries = pick(session.retries), interrupted = pick(session.interrupted);
  session.asked = session.asked.map(to).filter(k => k >= 0);
  if (session.qIndex >= 0) session.qIndex = to(session.qIndex);
  if (session.potato) session.potato.qIndex = to(session.potato.qIndex);
  session.questions = order.map(o => o.q); session.answers = answers; session.guesses = guesses; session.hangs = hangs; session.retries = retries; session.interrupted = interrupted;
  session.quizTitle = quiz.title;
  persistSession(); broadcast();
  return { added: order.filter(o => o.oldIdx < 0).length, removed: old.length - order.filter(o => o.oldIdx >= 0).length, total: order.length };
}
// Lista de soluções em Word (todas as perguntas com a resposta correta destacada)
const safe = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
app.get('/api/quizzes/:id/docx', auth, safe(async (req, res) => {
  const quiz = db.quizzes.find(q => q.id === req.params.id);
  if (!quiz) return res.status(404).end();
  const course = (db.courses.find(c => c.id === quiz.courseId) || {}).name || '';
  const buf = await buildKeyDocx(quiz, course);
  const clean = t => String(t).normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\w\-]+/g, '_').slice(0, 60);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  res.setHeader('Content-Disposition', `attachment; filename="Solucoes_${clean(quiz.title)}.docx"`);
  res.send(buf);
}));
app.delete('/api/quizzes/:id', auth, (req, res) => {
  db.quizzes = db.quizzes.filter(q => q.id !== req.params.id);
  saveDb(); res.json({ ok: true });
});

// Resultados
app.get('/api/results', auth, (req, res) => {
  const files = fs.readdirSync(RESULTS).filter(f => f.endsWith('.json'));
  const list = files.map(f => {
    try {
      const r = JSON.parse(fs.readFileSync(path.join(RESULTS, f), 'utf8'));
      const runs = r.room && Array.isArray(r.room.runs) ? r.room.runs : [], k = runs.findIndex(x => x && x.id === r.id);
      return { id: r.id, quizTitle: r.quizTitle, courseName: r.courseName || '', anonymous: !!r.anonymous, startedAt: r.startedAt, endedAt: r.endedAt, players: r.players.length, questions: r.questions.length,
        left: !!r.leftAt && !r.endedAt, code: r.code || '', roomN: runs.length > 1 && k >= 0 ? k + 1 : 0 };
    } catch { return null; }
  }).filter(Boolean).sort((a, b) => b.startedAt - a.startedAt);
  res.json(list);
});
app.get('/api/results/:id', auth, (req, res) => {
  const f = resultFile(path.basename(req.params.id));
  if (!fs.existsSync(f)) return res.status(404).end();
  res.json(JSON.parse(fs.readFileSync(f, 'utf8')));
});
app.delete('/api/results/:id', auth, (req, res) => {
  const f = resultFile(path.basename(req.params.id));
  if (session && session.id === req.params.id) return res.status(400).json({ error: 'Sessão ativa' });
  if (fs.existsSync(f)) fs.unlinkSync(f);
  res.json({ ok: true });
});

// CSV (Excel PT: separador ";" e BOM UTF-8)
const L = i => String.fromCharCode(65 + i);
function csvCell(v) { v = v == null ? '' : String(v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return /[";\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
function toCsv(rows) { return '﻿' + rows.map(r => r.map(csvCell).join(';')).join('\r\n'); }
function participants(r) {
  // todos os alunos da turma (incluindo quem não entrou) + quem entrou
  const map = new Map();
  r.roster.forEach(s => map.set(s.id, { id: s.id, name: s.name + (s.homonym ? ' [nome repetido]' : (s.extra || s.guest) ? ' (extra)' : '') }));
  r.players.forEach(p => { if (!map.has(p.studentId)) map.set(p.studentId, { id: p.studentId, name: p.name }); });
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt'));
}
const answerText = (q, a) => a == null ? '' : Q.answerText(q, a);
const correctText = q => Q.correctText(q);
const okText = (q, a) => (!Q.isGraded(q) && Q.typeOf(q) !== 'open') ? '—' : a.correct === true ? 'Sim' : a.correct === false ? 'Não' : 'Por avaliar';

app.get('/api/results/:id/csv', auth, (req, res) => {
  const f = resultFile(path.basename(req.params.id));
  if (!fs.existsSync(f)) return res.status(404).end();
  const r = JSON.parse(fs.readFileSync(f, 'utf8'));
  const people = participants(r);
  const joined = new Set(r.players.map(p => p.studentId));
  const score = Object.fromEntries(r.players.map(p => [p.studentId, p.score]));
  let rows;
  if (req.query.type === 'grelha') {
    const gs = (r.settings || {}).gradeScale === 100 ? 100 : (r.settings || {}).gradeScale === 'q' ? 'q' : 20;
    rows = [['Curso', r.courseName || ''], ['Questionário', r.quizTitle], ['Data', new Date(r.startedAt).toLocaleString('pt-PT')], []];
    // jogos em grupo: coluna com a equipa e, no fim, a pontuação de cada equipa
    const teamName = Object.fromEntries((r.teams || []).map(t => [t.id, t.name]));
    const teamOf = Object.fromEntries(r.players.map(p => [p.studentId, p.team]));
    const tcol = r.teams ? [''] : [];
    rows.push(['Aluno', ...(r.teams ? ['Equipa'] : []), ...r.questions.map((q, i) => 'P' + (i + 1)), 'Certas', 'Perguntas avaliadas', '% acerto', gs === 100 ? 'Nota (%)' : gs === 'q' ? 'Nota (qualitativa)' : 'Nota (0-20)', 'Pontos']);
    rows.push(['RESPOSTA CORRETA', ...tcol, ...r.questions.map(q => Q.correctShort(q)), '', '', '', '', '']);
    // conta só as perguntas com resposta certa (a escala e a resposta livre por avaliar não contam)
    const gradedIdx = r.asked.filter(i => Q.isGraded(r.questions[i]) || Object.values(r.answers[i] || {}).some(a => a.correct != null));
    for (const p of people) {
      let ok = 0;
      const cells = r.questions.map((q, i) => {
        const a = (r.answers[i] || {})[p.id];
        if (!r.asked.includes(i)) return '(não feita)';
        if (!a) return joined.has(p.id) ? 'Sem resposta' : 'Ausente';
        if (a.correct === true) ok++;
        return Q.answerShort(q, a) + (a.correct === true ? ' ✓' : a.correct === false ? ' ✗' : Q.typeOf(q) === 'open' ? ' ?' : '');
      });
      const n = gradedIdx.length;
      rows.push([p.name, ...(r.teams ? [teamName[teamOf[p.id]] || ''] : []), ...cells, ok, n, n ? Math.round(ok / n * 100) + '%' : '', (g => g == null ? '' : gs === 'q' ? `${g} (${Q.finalGrade(r.questions, r.answers, r.asked, p.id, 100)}%)` : String(g).replace('.', ',') + (gs === 100 ? '%' : ''))(Q.finalGrade(r.questions, r.answers, r.asked, p.id, gs)), score[p.id] ?? 0]);
    }
    if (r.teams) { rows.push([]); rows.push(['EQUIPAS', 'Lugar', 'Membros', 'Pontos (média)']); r.teams.forEach((t, k) => rows.push(['Equipa ' + t.name, k + 1 + 'º', t.members.map(m => m.name).join(', '), t.score])); }
  } else {
    rows = [['Curso', 'Questionário', 'Nº', 'Pergunta', 'Opções', 'Resposta correta', 'Aluno', 'Resposta dada', 'Correta?', 'Tempo (s)', 'Pontos']];
    r.questions.forEach((q, i) => {
      const t = Q.typeOf(q);
      const opts = t === 'mc' || t === 'tf' ? q.options.map((o, k) => L(k) + ') ' + o).join(' | ') : t === 'fill' ? 'Palavras: ' + Q.wordBank(q).join(', ') : t === 'cloud' ? 'Nuvem de palavras' : t === 'number' ? `Número de ${q.min} a ${q.max}` : t === 'match' ? 'Ligar: ' + q.pairs.map(p => p.left).join(' | ') : t === 'spot' ? 'Encontrar na imagem' : t === 'scramble' ? 'Letras baralhadas' : t === 'guess' ? `Adivinha a palavra (${q.maxTries || 6} tentativas)` : t === 'hangman' ? `Jogo da forca (${q.maxWrong || 7} erros)` : t === 'cross' ? 'Palavras cruzadas: ' + q.cross.words.map(w => `${w.n}${w.dir === 'a' ? '→' : '↓'} ${w.clue}`).join(' | ') : t === 'rank' ? 'Ordenar: ' + q.options.join(' | ') : t === 'scale' ? `Escala 1–${q.scaleTo === 10 ? 10 : 5}` : 'Resposta livre';
      for (const p of people) {
        const a = (r.answers[i] || {})[p.id];
        let given, ok = '';
        if (!r.asked.includes(i)) given = '(pergunta não feita)';
        else if (!a) given = joined.has(p.id) ? 'Sem resposta' : 'Ausente';
        else { given = answerText(q, a); ok = okText(q, a); }
        rows.push([r.courseName || '', r.quizTitle, i + 1, Q.displayText(q), opts, correctText(q), p.name, given, ok || (r.asked.includes(i) ? 'Não' : ''), a ? (a.timeMs / 1000).toFixed(1).replace('.', ',') : '', a ? a.points : 0]);
      }
    });
  }
  const safe = ((r.courseName ? r.courseName + '_' : '') + r.quizTitle).normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\w\-]+/g, '_').slice(0, 60);
  const date = new Date(r.startedAt).toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${safe}_${date}_${req.query.type === 'grelha' ? 'grelha' : 'detalhado'}.csv"`);
  res.send(toCsv(rows));
});

// Fichas de respostas em Word (A4 vertical): todas (uma por formando) ou só de um formando (?student=ID)
app.get('/api/results/:id/docx', auth, safe(async (req, res) => {
  const f = resultFile(path.basename(req.params.id));
  if (!fs.existsSync(f)) return res.status(404).end();
  const r = JSON.parse(fs.readFileSync(f, 'utf8'));
  const { buffer, count, name } = await buildDocx(r, req.query.student ? String(req.query.student) : null);
  if (!count) return res.status(404).json({ error: 'Sem formandos' });
  const clean = t => String(t).normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\w\-]+/g, '_').slice(0, 50);
  const file = `Fichas_${clean(r.quizTitle)}_${new Date(r.startedAt).toISOString().slice(0, 10)}${name ? '_' + clean(name) : ''}.docx`;
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  res.setHeader('Content-Disposition', `attachment; filename="${file}"`);
  res.send(buffer);
}));

// 📄 Modelo do teste (Word): o formador carrega o seu modelo (.docx) uma vez; por curso guarda a UFCD, a ação,
// o nome do formador e (se quiser) a data. A app faz a corrigenda e o teste de cada formando nesse modelo.
const MODELO = path.join(DATA_DIR, 'modelo-teste.docx');
const DOCX_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const cleanName = (t, n = 50) => String(t).normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\w\-]+/g, '_').slice(0, n);
async function modeloFields(courseId) {
  const c = db.courses.find(x => x.id === courseId), m = (c && c.modelo) || {};
  let tf = {}; if (fs.existsSync(MODELO)) try { tf = await templateFields(fs.readFileSync(MODELO)); } catch {}
  return { ufcd: m.ufcd ?? (c && c.name) ?? tf.ufcd ?? '', acao: m.acao ?? tf.acao ?? '', formador: m.formador ?? tf.formador ?? '', data: m.data ?? '' };
}
app.get('/api/modelo', auth, safe(async (req, res) => res.json({ has: fs.existsSync(MODELO), name: db.modeloName || '', fields: await modeloFields(String(req.query.course || '')) })));
app.post('/api/modelo', auth, bigJson, safe(async (req, res) => {
  const buf = Buffer.from(String((req.body && req.body.data) || ''), 'base64');
  try { await templateFields(buf); } catch { return res.status(400).json({ error: 'O modelo tem de ser um documento Word .docx (no Word: Ficheiro → Guardar como → Documento do Word).' }); }
  fs.writeFileSync(MODELO, buf); db.modeloName = String((req.body && req.body.name) || 'modelo.docx').slice(0, 120); saveDb();
  res.json({ ok: true, name: db.modeloName });
}));
app.delete('/api/modelo', auth, (req, res) => { try { fs.unlinkSync(MODELO); } catch {} delete db.modeloName; saveDb(); res.json({ ok: true }); });
app.put('/api/modelo/fields', auth, smallJson, (req, res) => {
  const c = db.courses.find(x => x.id === String((req.body && req.body.course) || ''));
  if (!c) return res.status(404).json({ error: 'Curso não encontrado' });
  const v = k => String((req.body && req.body[k]) ?? '').trim().slice(0, 200);
  c.modelo = { ufcd: v('ufcd'), acao: v('acao'), formador: v('formador'), data: v('data') }; saveDb(); res.json({ ok: true });
});
// corrigenda: o questionário com as soluções, no modelo
app.get('/api/quizzes/:id/modelo', auth, safe(async (req, res) => {
  const quiz = db.quizzes.find(q => q.id === req.params.id);
  if (!quiz) return res.status(404).end();
  if (!fs.existsSync(MODELO)) return res.status(409).json({ error: 'Carrega primeiro o modelo do teste (.docx).' });
  const f = await modeloFields(quiz.courseId);
  const buf = await buildKeyFromTemplate(fs.readFileSync(MODELO), UPLOADS, quiz, { ...f, data: f.data || new Date().toLocaleDateString('pt-PT') });
  res.setHeader('Content-Type', DOCX_TYPE);
  res.setHeader('Content-Disposition', `attachment; filename="Corrigenda_${cleanName(quiz.title, 60)}.docx"`);
  res.send(buf);
}));
// o teste de cada formando (só as respostas que deu): um .docx, ou todos num .zip (um ficheiro por formando)
app.get('/api/results/:id/modelo', auth, safe(async (req, res) => {
  const file = resultFile(path.basename(req.params.id));
  if (!fs.existsSync(file)) return res.status(404).end();
  if (!fs.existsSync(MODELO)) return res.status(409).json({ error: 'Carrega primeiro o modelo do teste (.docx).' });
  const r = JSON.parse(fs.readFileSync(file, 'utf8')), tpl = fs.readFileSync(MODELO), f = await modeloFields(r.courseId);
  const fields = f.data ? f : { ...f, data: undefined };
  const day = new Date(r.startedAt).toISOString().slice(0, 10);
  let people = r.players.slice().sort((a, b) => a.name.localeCompare(b.name, 'pt'));
  if (req.query.student) people = people.filter(p => p.studentId === String(req.query.student));
  if (!people.length) return res.status(404).json({ error: 'Sem formandos' });
  const one = async p => { const b = await buildStudentFromTemplate(tpl, UPLOADS, r, p.studentId, fields); return b; };
  if (req.query.student) {
    res.setHeader('Content-Type', DOCX_TYPE);
    res.setHeader('Content-Disposition', `attachment; filename="Teste_${cleanName(people[0].name)}_${day}.docx"`);
    return res.send(await one(people[0]));
  }
  const zip = new JSZip(), used = new Set();
  for (const p of people) { let n = `Teste_${cleanName(p.name)}_${day}`; while (used.has(n)) n += '_'; used.add(n); zip.file(n + '.docx', await one(p)); }
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="Testes_${cleanName(r.quizTitle)}_${day}.zip"`);
  res.send(await zip.generateAsync({ type: 'nodebuffer' }));
}));

// O formador marca uma resposta livre como certa / errada (ou volta a "por avaliar")
app.post('/api/results/:id/mark', auth, (req, res) => {
  const id = path.basename(req.params.id), f = resultFile(id);
  if (!fs.existsSync(f)) return res.status(404).end();
  const r = session && session.id === id ? null : JSON.parse(fs.readFileSync(f, 'utf8'));
  const src = r || session; // sessão a decorrer: altera em memória e grava
  const i = parseInt(req.body.q, 10), sid = String(req.body.studentId || ''), val = req.body.correct;
  const qq = src.questions[i], a = qq && (src.answers[i] || {})[sid];
  if (!a || Q.typeOf(qq) !== 'open') return res.status(400).json({ error: 'Resposta não encontrada' });
  const before = a.points || 0;
  a.correct = val === true ? true : val === false ? false : null;
  a.points = a.correct ? 1000 : 0; a.frac = a.correct ? 1 : 0; a.markedBy = 'formador';
  const players = r ? r.players : Object.values(session.players);
  const pl = players.find(x => x.studentId === sid); if (pl) pl.score = (pl.score || 0) - before + a.points;
  if (r) {
    if (r.teams) r.teams = teamStats(p => p.score, null, r.players, r.settings.teams);
    fs.writeFileSync(f + '.tmp', JSON.stringify(r, null, 2)); fs.renameSync(f + '.tmp', f);
  } else { persistSession(); broadcast(); }
  res.json({ ok: true });
});

// QR code + endereço para os alunos
function lanIps() {
  return Object.values(os.networkInterfaces()).flat().filter(i => i && i.family === 'IPv4' && !i.internal).map(i => i.address);
}
app.get('/api/joininfo', auth, (req, res) => {
  const base = (process.env.PUBLIC_URL || '').replace(/\/$/, '');
  const suggestions = [];
  if (tunnelUrl) suggestions.push(tunnelUrl);
  if (base) suggestions.push(base);
  // aberto como "localhost": os telemóveis não chegam lá, por isso o endereço da rede Wi-Fi vem primeiro
  const here = `${req.protocol}://${req.get('host')}`, local = /^https?:\/\/(localhost|127\.)/.test(here);
  if (!local) suggestions.push(here);
  lanIps().forEach(ip => suggestions.push(`http://${ip}:${PORT}`));
  if (local) suggestions.push(here);
  res.json({ suggestions: [...new Set(suggestions)], tunnel: tunnelUrl || null, fixed: fixedTunnel ? fixedTunnel.url : null });
});
app.get('/api/qr', safe(async (req, res) => {
  const url = String(req.query.url || '');
  if (!/^https?:\/\//.test(url) || url.length > 300) return res.status(400).end();
  const svg = await QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
  res.type('image/svg+xml').send(svg);
}));

// ---------- Socket.IO ----------
// verifica os prazos dos pedidos a cada 2 s (por omissão 30 s): pedidos pendurados de propósito saem depressa
const server = http.createServer({ connectionsCheckingInterval: 2000 }, app);
io = new Server(server, { maxHttpBufferSize: 1e6 });
// Ligações abertas por origem: uma turma atrás do mesmo router cabe folgada; um só atacante não esgota o servidor
const sockCount = new Map();
io.use((socket, next) => {
  const k = originOf(socket.handshake.address, socket.handshake.headers['cf-connecting-ip']), n = (sockCount.get(k) || 0) + 1;
  // o formador (chave válida) não conta: no PowerPoint cada diapositivo abre a sua ligação e a turma pode estar no mesmo router
  const trusted = socket.handshake.auth && socket.handshake.auth.role === 'host' && tokenOk(socket.handshake.auth.token);
  if ((!trusted && n > 250) || io.engine.clientsCount > 3000) return next(new Error('Demasiadas ligações'));
  if (!trusted) {
    sockCount.set(k, n);
    socket.on('disconnect', () => { const m = (sockCount.get(k) || 1) - 1; m ? sockCount.set(k, m) : sockCount.delete(k); });
  }
  // mensagens por ligação: um telemóvel real manda poucas por segundo; inundações são ignoradas
  let ignored = 0;
  socket.use((packet, nextPacket) => {
    if (allow('ws:' + socket.id, 15, 40)) { ignored = 0; return nextPacket(); }
    const cb = packet[packet.length - 1]; if (typeof cb === 'function') cb({ error: 'Demasiados pedidos. Espera um pouco.' });
    if (++ignored > 300) socket.disconnect(true);
  });
  next();
});

io.on('connection', socket => {
  const role = socket.handshake.auth && socket.handshake.auth.role;
  const guard = fn => (...args) => {
    try { fn(...args); } catch (e) {
      console.error(e);
      const cb = args[args.length - 1]; if (typeof cb === 'function') cb({ error: 'Pedido inválido.' });
    }
  };

  const hostAuth = (pw, done) => tokenOk(socket.handshake.auth.token) ? done(true) : pwCheck(originOf(socket.handshake.address, socket.handshake.headers['cf-connecting-ip']), pw, done);
  if (role === 'host') return hostAuth(socket.handshake.auth.password, ok => {
    if (!ok) { socket.emit('auth_error'); socket.disconnect(); return; }
    socket.join('hosts'); socket.join('hostsLive');
    socket.emit('music', music.view());   // antes do estado: a música da sala de espera já sai a certa
    socket.emit('state', hostView());


    const doStart = ({ quizId, settings, studentIds, setup }) => {
      const quiz = db.quizzes.find(q => q.id === quizId), prep = prepRun(quiz, settings);
      if (prep.error) return socket.emit('toast', prep.error);
      if (session) persistSession();
      clearTimeout(timer); clearTimeout(autoTimer);
      const named = db.students.filter(s => !studentIds || (Array.isArray(studentIds) && studentIds.includes(s.id))).map(s => ({ ...s }));
      assignShortNames(named);
      session = makeRun(quiz, prep, { roster: prep.settings.anonymous ? [] : named });
      // a sessão (código e turma) pode depois passar por outros questionários (📚)
      session.room = { id: session.id, runs: [{ id: session.id, quizId: quiz.id, title: quiz.title }], roster: prep.settings.anonymous ? named : null };
      saveSetup(quiz, setup);
      persistSession();
      io.to('players').emit('reload');
      io.in('players').socketsJoin('lobby'); io.in('players').socketsLeave('players');
      broadcast();
    };
    socket.on('host:start', guard(doStart));
    // 📚 outro questionário na mesma sessão: o mesmo código, e quem já entrou continua ligado
    // 💬 feedback na mesma sessão: os telemóveis passam para o questionário de feedback (anónimo, à parte dos resultados)
    socket.on('host:feedback', guard((d, cb) => {
      if (typeof cb !== 'function') cb = () => {};
      if (!session) return cb({ error: 'Não há sessão aberta.' });
      const id = d && typeof d === 'object' ? d.id : null;
      if (!id) { session.feedback = null; broadcast(); return cb({ ok: true }); }
      const f = FEEDBACK.find(String(id));
      if (!f) return cb({ error: 'Esse questionário de feedback já não existe.' });
      FEEDBACK.open(f);
      session.feedback = { code: f.code, title: f.title, at: Date.now() };
      broadcast(); cb({ ok: true, code: f.code });
    }));
    socket.on('host:switch', guard((d, cb) => {
      if (typeof cb !== 'function') cb = () => {};
      const { quizId, settings, setup, fresh } = d && typeof d === 'object' ? d : {};
      const r = switchQuiz(quizId, { settings, setup, fresh: !!fresh });
      if (session && !(r && r.error)) { session.feedback = null; broadcast(); }   // outro questionário: os telemóveis saem do feedback
      cb(r);
    }));

    // Diapositivo do PowerPoint a ser apresentado: { quizId, role: 'join' | 'question' | 'final', qid, mode, force }
    //  join → abre a sala deste quiz (se ainda não estiver aberta); question → começa essa pergunta; final → pódio
    socket.on('host:slide', guard((d, cb) => {
      if (typeof cb !== 'function') cb = () => {};
      const { quizId, role, qid, mode, force, manual, restart } = (d && typeof d === 'object') ? d : {};
      // travão: dois diapositivos diferentes a pedir perguntas em menos de 2,5 s não é o formador a avançar
      const key = role + ':' + (qid || ''), now = Date.now();
      if (!manual && role !== 'join' && lastSlide && lastSlide.key !== key && now - lastSlide.t < 2500) return cb({ ok: true, ignored: true });
      const quiz = db.quizzes.find(q => q.id === quizId);
      if (!quiz) return cb({ error: 'O questionário deste diapositivo já não existe.' });
      const same = !!(session && session.quizId === quizId);
      // A sessão chegou ao fim há pouco: continua a ser a mesma (voltar atrás num diapositivo, ou à entrada, não obriga
      // os formandos a entrar outra vez). Passadas 3 h (outra aula), a entrada abre uma sessão nova.
      const stale = !!session && session.phase === 'end' && now - (session.endedAt || 0) > 3 * 3600e3;
      // outro questionário desta sessão a decorrer (ou com gente à espera): só se muda com o formador a confirmar
      const busy = !!session && !same && !stale && session.phase !== 'end' && (session.phase !== 'lobby' || Object.keys(session.players).length > 0);
      if (busy && !force) return cb({ conflict: session.quizTitle });
      if (same && session.phase === 'end' && role === 'final') return cb({ ok: true });
      // "Recomeçar o quiz" no diapositivo de entrada: a sessão de um ensaio anterior fica guardada e abre-se outra
      const again = role === 'join' && restart && same && session.phase !== 'lobby';
      if (again) { session.endedAt = session.endedAt || now; persistSession(); }
      const slideSettings = { mode: mode === 'timed' ? 'timed' : 'manual', openJoin: true, rankEach: true, finalPodium: true, showPoll: true, speedPoints: true, revealMode: 'each' };
      if (!session || again || (stale && (role === 'join' || !same))) {
        if (role === 'final') return cb({ ok: true });
        doStart({ quizId, studentIds: [], settings: slideSettings });
      } else if (!same) {
        if (role === 'final') return cb({ ok: true });
        // outro questionário na mesma sessão: os formandos continuam ligados, com o mesmo código
        const r = switchQuiz(quizId, { settings: slideSettings });
        if (r.error) return cb(r);
      }
      if (role === 'question') {
        const k = session.questions.findIndex(q => q.id === qid);
        if (k < 0) return cb({ error: 'Esta pergunta já não existe no questionário.' });
        if (session.phase === 'exam' || (k === session.qIndex && session.phase !== 'end')) return cb({ ok: true });
        lastSlide = { key, t: now };
        // diapositivo de uma atividade já feita: mostra ESSA atividade (e não a seguinte); se tinha ficado a meio, reabre
        if (session.asked.includes(k)) showAskedQuestion(k);
        else { leaveCurrent(); startQuestion(k); }
      }
      if (role === 'final' && session.phase !== 'end') {
        lastSlide = { key, t: now };
        if (session.phase === 'question') closeQuestion();
        clearTimeout(timer); clearTimeout(autoTimer);
        session.endedAt = Date.now(); setPhase('end');
      }
      cb({ ok: true });
    }));

    // batata quente: o formador aceita uma palavra que não estava na lista (boa, mas não prevista)
    socket.on('host:potatoAccept', guard(() => {
      const P = session && session.potato;
      if (!P || P.status !== 'running' || session.phase !== 'question' || !P.reject || P.reject.group !== P.holder || P.reject.reason === 'used') return;
      const at = (P.attempts || []).slice().reverse().find(a => a.w === P.reject.word && !a.ok); if (at) { at.ok = true; at.reason = 'manual'; }
      potatoAccept(P.reject.word, Q.norm(P.reject.word), P.reject.by);
    }));
    // 📋 atividades: ir para qualquer uma, ou 🔁 repetir (os pontos dessa atividade são anulados)
    socket.on('host:goto', guard((d, cb) => {
      const reply = typeof cb === 'function' ? cb : () => {};
      if (!session) return reply({ error: 'Não há sessão.' });
      const k = parseInt(d && d.k, 10);
      reply(gotoQuestion(k, !!(d && d.redo)));
    }));
    // diapositivo do PowerPoint fora de vista: fica ligado mas calado (não recebe o estado a cada resposta)
    socket.on('host:quiet', guard(q => {
      if (q) socket.leave('hostsLive');
      else { socket.join('hostsLive'); socket.emit('state', hostView()); }
      if (socket.data.screen) emitHosts();
    }));
    // este separador / diapositivo é um ecrã de projeção (sem botões): o formador fica a saber que há um à vista
    socket.on('host:screen', guard(on => { socket.data.screen = !!on; emitHosts(); }));
    // 🎵 recados entre os ecrãs do formador (painel, 📺, PowerPoint): o que está a tocar e «⏭ música seguinte»
    socket.on('host:music', guard(m => {
      if (!m || typeof m !== 'object' || !['now', 'skip', 'ask'].includes(m.t)) return;
      const n = m.now && typeof m.now === 'object' ? { title: String(m.now.title || '').slice(0, 160), pl: String(m.now.pl || '').slice(0, 40), pack: String(m.now.pack || '').slice(0, 80), wait: !!m.now.wait } : null;
      socket.to('hosts').emit('music:ctl', { t: m.t, now: n, from: String(m.from || '').slice(0, 16) });
    }));
    socket.on('disconnect', () => { if (socket.data.screen) setTimeout(emitHosts, 50); });
    // ⏸ pausar / ▶ continuar o tempo (pergunta com tempo, batata quente e, no modo automático, os ecrãs entre perguntas)
    socket.on('host:pause', guard(on => {
      if (!session) return;
      on = !!on;
      const q = currentQ(), P = session.potato;
      if (session.phase === 'question' && q && Q.typeOf(q) === 'potato' && P && P.qIndex === session.qIndex) { if (on) potatoPause(P); else potatoResume(P); }
      else if (session.phase === 'question' && timedMode()) {
        if (on && session.deadline) { clearTimeout(timer); timer = null; session.qPausedLeft = Math.max(1000, session.deadline - Date.now()); session.qPausedAt = Date.now(); session.deadline = null; }
        else if (!on && session.qPausedLeft) {
          const left = session.qPausedLeft; session.qPausedLeft = null; session.qNotStarted = false;
          session.questionStartedAt += Date.now() - (session.qPausedAt || Date.now());   // a rapidez conta só o tempo a correr
          session.deadline = Date.now() + left; clearTimeout(timer); timer = setTimeout(closeQuestion, left + 300);
        }
      }
      if (session.settings.mode === 'auto') { session.settings.paused = on; scheduleAuto(); }
      persistSession(); broadcast();
    }));
    // pôr uma pessoa numa equipa escolhida pelo formador (em qualquer altura, exceto com a batata quente a correr)
    socket.on('host:setTeam', guard((studentId, team, cb) => {
      const reply = typeof cb === 'function' ? cb : () => {};
      if (!session || !session.settings.teams) return reply({ error: 'Forma primeiro as equipas.' });
      const q = session.questions[session.qIndex];
      if (q && q.type === 'potato' && session.phase === 'question' && !(session.potato && session.potato.status === 'paused')) return reply({ error: 'Pausa primeiro a batata quente (⏸).' });
      const p = session.players[String(studentId)]; const t = parseInt(team, 10);
      if (!p || !(t >= 0 && t < session.settings.teams)) return reply({ error: 'Equipa inválida.' });
      p.team = t; ensureReps(); persistSession(); broadcast(); reply({ ok: true });
    }));
    // quem responde nas equipas: 'all' (toda a gente) ou 'rep' (só o representante, que vai rodando)
    socket.on('host:teamAnswer', guard((mode, cb) => {
      const reply = typeof cb === 'function' ? cb : () => {};
      if (!session || !session.settings.teams) return reply({ error: 'Forma primeiro as equipas.' });
      session.settings.teamAnswer = mode === 'rep' ? 'rep' : 'all';
      ensureReps(); persistSession(); broadcast(); reply({ ok: true });
    }));
    socket.on('host:repRotate', guard((on, cb) => {
      const reply = typeof cb === 'function' ? cb : () => {};
      if (!session || !session.settings.teams) return reply({ error: 'Forma primeiro as equipas.' });
      session.settings.repRotate = !!on;
      persistSession(); broadcast(); reply({ ok: true });
    }));
    // escolher o representante de uma equipa (toque no 🎤): é quem responde a seguir
    socket.on('host:setRep', guard((studentId, cb) => {
      const reply = typeof cb === 'function' ? cb : () => {};
      const p = session && session.players[String(studentId)];
      if (!p || p.team == null || !session.settings.teams) return reply({ error: 'Esta pessoa não está numa equipa.' });
      ensureReps(); session.reps[p.team] = p.studentId;
      persistSession(); broadcast(); reply({ ok: true });
    }));
    // pausar / continuar a batata quente (por exemplo, para mudar as equipas)
    socket.on('host:potatoPause', guard(on => {
      const P = session && session.potato;
      if (!P || session.phase !== 'question' || P.qIndex !== session.qIndex) return;
      if (on) potatoPause(P); else potatoResume(P);
    }));
    // modo de perguntas: ninguém sabe → outra pergunta (a batata fica com o mesmo grupo)
    socket.on('host:potatoSkip', guard(() => {
      const P = session && session.potato;
      if (!P || P.status !== 'running' || session.phase !== 'question' || !potatoQs().length) return;
      if (!potatoNextQ(P)) { persistSession(); broadcast(); }
    }));

    socket.on('host:settings', guard(s => {
      if (!session) return;
      delete s.mode; delete s.autoTimes; // o modo e os tempos ficam fixos durante toda a sessão
      delete s.noRanking; delete s.revealMode; delete s.revealEnd; delete s.teams;
      if (session.settings.noRanking) { delete s.rankEach; delete s.finalPodium; }
      if (session.settings.revealMode !== 'each') delete s.rankEach;
      if ('showPoll' in s) s.showPoll = !!s.showPoll;
      if ('openJoin' in s) s.openJoin = !!s.openJoin;
      if ('miniQr' in s) s.miniQr = !!s.miniQr;
      if ('phoneSound' in s) s.phoneSound = !!s.phoneSound;
      if ('screenSound' in s) s.screenSound = !!s.screenSound;   // som nos ecrãs de projeção
      if ('endList' in s) s.endList = !!s.endList;   // no fim: lista das respostas certas em vez do pódio (em todos os ecrãs)
      // 🎓 o formador decide se cada telemóvel mostra a nota no fim: antes de começar, durante a avaliação ou já no fim
      if ('showGrade' in s) s.showGrade = !!s.showGrade;
      delete s.final; delete s.gradeScale;
      Object.assign(session.settings, s);
      persistSession();
      if ('paused' in s || 'rankEach' in s) scheduleAuto();
      broadcast();
    }));

    socket.on('host:next', guard(seen => { if (session && (seen == null || seen === session.phase + ':' + session.qIndex)) advance(); }));

    // jogos em grupo: volta a distribuir toda a gente pelas equipas, ao acaso e equilibrado (só antes de começar)
    socket.on('host:shuffleTeams', guard(() => {
      if (!session || !session.settings.teams || session.phase !== 'lobby') return;
      const ps = Object.values(session.players);
      for (let i = ps.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [ps[i], ps[j]] = [ps[j], ps[i]]; }
      const off = crypto.randomInt(session.settings.teams);
      ps.forEach((p, k) => p.team = (k + off) % session.settings.teams);
      session.reps = {}; ensureReps();
      persistSession(); broadcast();
    }));
    // equipas a meio da sessão: formar N equipas (2 a 6, ao acaso e equilibradas), refazer com outro número ou desfazer (0 = individual)
    socket.on('host:teams', guard((n, cb) => {
      const reply = typeof cb === 'function' ? cb : () => {};
      if (!session || session.settings.anonymous) return reply({ error: 'Numa sessão anónima não há equipas.' });
      n = parseInt(n, 10) || 0; if (n !== 0 && (n < 2 || n > 6)) return reply({ error: 'Escolhe de 2 a 6 equipas.' });
      if (n && session.settings.final) return reply({ error: 'Na avaliação final cada um responde por si: não há equipas.' });
      const q = session.questions[session.qIndex];
      if (q && q.type === 'potato' && session.phase === 'question' && !(session.potato && session.potato.status === 'paused')) return reply({ error: 'Pausa primeiro a batata quente (⏸) para mudar as equipas.' });
      session.settings.teams = n;
      // quem está ligado primeiro, para as equipas ficarem equilibradas com quem está mesmo na sala
      const ps = Object.values(session.players);
      for (let i = ps.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [ps[i], ps[j]] = [ps[j], ps[i]]; }
      ps.sort((a, b) => (b.socketId ? 1 : 0) - (a.socketId ? 1 : 0));
      const off = n ? crypto.randomInt(n) : 0;
      ps.forEach((p, k) => p.team = n ? (k + off) % n : null);
      session.reps = {}; ensureReps();
      persistSession(); broadcast(); reply({ ok: true });
    }));
    // mudar uma pessoa de equipa (toque no cartão, na sala de espera)
    socket.on('host:moveTeam', guard((studentId) => {
      if (!session || !session.settings.teams || session.phase !== 'lobby') return;
      const p = session.players[String(studentId)]; if (!p) return;
      p.team = ((p.team ?? -1) + 1) % session.settings.teams;
      ensureReps(); persistSession(); broadcast();
    }));
    socket.on('host:extend', guard(min => {
      if (!session || session.phase !== 'exam') return;
      const add = Math.max(1, Math.min(30, parseInt(min, 10) || 1)) * 60000;
      session.deadline += add; session.settings.examMinutes += add / 60000;
      armExamTimer();
      persistSession(); broadcast();
    }));
    socket.on('host:end', guard(() => {
      if (!session) return;
      clearTimeout(timer); clearTimeout(autoTimer); session.autoAt = null;
      if (session.phase === 'question') finalizeGuesses(session.qIndex);
      if (session.phase === 'ready') session.asked = session.asked.filter(i => i !== session.qIndex);
      if (session.phase === 'exam') closeExam();
      session.phase = 'end'; session.endedAt = Date.now(); session.deadline = null;
      persistSession(); broadcast();
    }));
    socket.on('host:close', guard(() => {
      if (session) { session.closedAt = Date.now(); persistSession(); }
      clearTimeout(timer); clearTimeout(autoTimer); session = null;
      io.to('players').emit('state', { session: null });
      io.in('players').socketsJoin('lobby'); io.in('players').socketsLeave('players');
      broadcast();
    }));
    socket.on('host:addStudent', guard((name, cb) => {
      if (typeof cb !== 'function') cb = () => {};
      if (!session) return cb({ error: 'Não há sessão ativa' });
      if (session.settings.anonymous) return cb({ error: 'Questionário anónimo: não há lista de formandos.' });
      name = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 80);
      if (!name) return cb({ error: 'Escreve o nome completo' });
      if (db.students.some(x => norm(x.name) === norm(name)) || session.roster.some(x => norm(x.name) === norm(name))) return cb({ error: `Já existe um formando chamado "${name}".` });
      const st = { id: uid(), name, photo: null };
      db.students.push(st); db.students.sort((a, b) => a.name.localeCompare(b.name, 'pt')); saveDb();
      session.roster.push({ ...st });
      assignShortNames(session.roster);
      // quem já entrou mantém-se; atualiza só o nome curto mostrado
      Object.values(session.players).forEach(p => { const r = session.roster.find(x => x.id === p.studentId); if (r) p.short = r.short; });
      persistSession(); cb({ ok: true }); broadcast();
    }));

    socket.on('host:release', guard((studentId, cb) => {
      if (typeof cb !== 'function') cb = () => {};
      if (!session || !session.players[studentId]) return cb({ error: 'Aluno não encontrado' });
      const p = session.players[studentId];
      if (p.socketId) { const s = io.sockets.sockets.get(p.socketId); if (s) { s.emit('released'); s.leave('players'); s.join('lobby'); } }
      // mantém as respostas; só a pessoa a quem dás o código de reentrada pode voltar a este lugar
      p.token = null; p.socketId = null;
      p.rejoin = String(crypto.randomInt(100000, 1000000));
      cb({ rejoin: p.rejoin });
      broadcast();
    }));
  });

  // ----- aluno -----
  // todas as mensagens dos alunos passam pelo guard: um pedido forjado devolve erro em vez de parar o servidor
  const on = socket.on.bind(socket); socket.on = (ev, fn) => on(ev, guard(fn));
  socket.data.code = cleanCode(socket.handshake.auth && socket.handshake.auth.code);
  socket.join('lobby');
  socket.emit('roster', rosterForPlayers(socket));
  let me = null;
  socket.data.bind = p => { me = p; };   // 📚 a sessão mudou de questionário: a mesma pessoa, no questionário novo

  // liga este dispositivo a um participante (novo token: só este telemóvel o pode usar)
  function attach(p, cb, back) {
    p.token = uid(16);
    p.rejoin = null;
    if (p.socketId && p.socketId !== socket.id) { const old = io.sockets.sockets.get(p.socketId); if (old) old.emit('released', back ? 'moved' : ''); }
    p.socketId = socket.id;
    session.players[p.studentId] = p;
    if (session.settings.teams) ensureReps();
    me = p;
    socket.leave('lobby'); socket.join('players');
    persistSession();
    cb({ ok: true, token: p.token, sessionId: session.id, studentId: p.studentId, name: p.name, back: !!back });
    broadcast();
  }
  // Voltar ao próprio lugar (fechou o browser, mudou de app, abriu o QR noutra aplicação): se o telemóvel antigo
  // estiver desligado ou não responder em 2,5 s, quem escreve o nome volta ao lugar, com os pontos e as respostas.
  // Se o antigo ainda responder, é outra pessoa (ou o mesmo nome noutro telemóvel ativo): fica a mensagem.
  function reclaim(p, msg) {
    const old = p.socketId && io.sockets.sockets.get(p.socketId);
    if (!old) return attach(p, cb0(), true);
    old.timeout(2500).emit('alive', err => { if (err) attach(p, cb0(), true); else cb0()({ taken: true, error: msg }); });
  }
  let pendingCb = null; const cb0 = () => pendingCb || (() => {});
  const newPlayer = st => ({ studentId: st.id, name: st.name, short: st.short || st.name, photo: st.photo || null, score: 0, joinedAt: Date.now(),
    team: session.settings.teams ? smallestTeam() : null });

  // Mesmo dispositivo a voltar (recarregou a página): só com o token que recebeu ao entrar
  socket.on('player:claim', (data, cb) => {
    if (typeof cb !== 'function') cb = () => {};
    const { studentId, token } = (data && typeof data === 'object') ? data : {};
    if (!session || typeof studentId !== 'string' || typeof token !== 'string') return cb({ error: 'Pedido inválido.' });
    const p = session.players[studentId];
    if (!p || !p.token || p.token !== token) return cb({ error: 'Sessão expirada neste dispositivo.' });
    if (p.socketId && p.socketId !== socket.id) { const old = io.sockets.sockets.get(p.socketId); if (old) old.emit('released'); }
    p.socketId = socket.id; me = p;
    socket.leave('lobby'); socket.join('players');
    cb({ ok: true, token: p.token, sessionId: session.id, studentId: p.studentId, name: p.name });
    broadcast();
  });

  // Entrar escrevendo o nome completo. Quem é quem decide-o sempre o sistema, pela lista do formador.
  socket.on('player:join', (data, cb) => {
    if (typeof cb !== 'function') cb = () => {};
    pendingCb = cb;
    const { name } = (data && typeof data === 'object') ? data : {};
    if (!codeOk(socket.data.code)) return cb({ error: 'Código da sessão inválido ou sessão terminada. Lê de novo o QR code.' });
    if (me && session.players[me.studentId] === me) return cb({ error: 'Já entraste neste dispositivo.' });
    if (Object.keys(session.players).length >= 500) return cb({ error: 'A sessão está cheia.' });
    if (session.settings.anonymous) {
      // cada dispositivo é um participante anónimo com um código aleatório (não fica registado quem é)
      let code; do { code = Array.from(crypto.randomBytes(3), b => CODE_ABC[b % CODE_ABC.length]).join(''); } while (session.roster.some(r => r.name.endsWith('#' + code)));
      const st = { id: 'a' + uid(8), name: 'Anónimo #' + code, short: '#' + code, photo: null, anon: true };
      session.roster.push(st);
      return attach(newPlayer(st), cb);
    }
    if (typeof name !== 'string' || !name.trim() || name.length > 80) return cb({ error: 'Escreve o teu nome completo.' });
    const T = norm(name).split(' ').filter(Boolean);
    if (!T.length) return cb({ error: 'Escreve o teu nome completo.' });
    // os convidados (entraram sem estar na lista) só se comparam pelo nome exato, mais abaixo
    // com a entrada aberta, um apelido escrito que não existe no nome do aluno quer dizer que é outra pessoa
    // ("Ana Martins" não é a "Ana Costa" registada, mesmo sendo a única Ana)
    const open = session.settings.openJoin !== false;
    const same = st => matchesStudent(st, T) && (!open || T.length < 2 || norm(st.name).split(' ').includes(T[T.length - 1]));
    let found = session.roster.filter(st => !st.guest && same(st));
    if (found.length === 0 && session.settings.openJoin !== false) {   // sessões retomadas de versões antigas não têm a opção: conta como ligada
      // aluno registado que não foi escolhido para esta sessão: entra com a ficha dele (e a fotografia)
      const others = db.students.filter(s => !session.roster.some(r => r.id === s.id)).map(s => ({ ...s }));
      assignShortNames(others);
      const fromDb = others.filter(same);
      if (fromDb.length === 1) {
        session.roster.push(fromDb[0]);
        assignShortNames(session.roster.filter(r => !r.guest && !r.anon));
        return attach(newPlayer(fromDb[0]), cb);
      }
      // não está registado: entra como convidado com o nome que escreveu
      const typed = T.join(' '), dup = session.roster.find(r => r.guest && norm(r.name) === typed);
      if (dup && session.players[dup.id]) return reclaim(session.players[dup.id], `Já entrou alguém com o nome "${dup.name}". Se não és tu, escreve também o apelido. Se és tu, fecha a app no outro telemóvel (ou pede ao formador o código de reentrada).`);
      let clean = name.trim().replace(/\s+/g, ' ').slice(0, 60);
      if (clean === clean.toLowerCase()) clean = clean.replace(/(^|\s)(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
      const w = clean.split(' ');
      const st = { id: 'g' + uid(8), name: clean, short: w.length > 2 ? w[0] + ' ' + w[w.length - 1] : clean, photo: null, guest: true };
      session.roster.push(st);
      return attach(newPlayer(st), cb);
    }
    if (found.length === 0) return cb({ notFound: true });
    // vários servem (ex.: "Rui" e "Rui Santos" na turma e escreveu "Rui Santos"): fica o mais específico,
    // ou seja, o que usa mais palavras do nome escrito; o nome exatamente igual ganha sempre
    if (found.length > 1) {
      const typed = T.join(' ');
      const score = st => (norm(st.name) === typed ? 100 : 0) + (st.key || [0]).length;
      const best = Math.max(...found.map(score));
      found = found.filter(st => score(st) === best);
    }
    if (found.length > 1) return cb({ error: 'Há mais do que uma pessoa com esse nome. Escreve o teu nome completo (nome e apelidos).' });
    const st = found[0];
    if (session.players[st.id]) {
      // já entrou alguém com este nome: pode ser outra pessoa com o mesmo primeiro nome
      const homonyms = session.roster.some(o => o !== st && norm(o.name).split(' ')[0] === T[0]);
      const ambiguous = homonyms && T.join(' ') !== norm(st.name);
      const msg = T.length === 1 || ambiguous
        ? `Já entrou um "${st.short}". Se não és tu, escreve mais alguma coisa do teu nome (por exemplo, o apelido). Se és tu, fecha a app no outro telemóvel ou pede ao formador o código de reentrada.`
        : `${st.short} já está ligado noutro dispositivo. Se és tu, fecha a app no outro telemóvel (ou pede ao formador o código de reentrada).`;
      return ambiguous ? cb({ taken: true, error: msg }) : reclaim(session.players[st.id], msg);
    }
    attach(newPlayer(st), cb);
  });

  // Mudou de telemóvel: o formador liberta o nome e dá-lhe um código de reentrada
  socket.on('player:rejoin', (data, cb) => {
    if (typeof cb !== 'function') cb = () => {};
    const rejoin = String((data && data.rejoin) || '').replace(/\D/g, '');
    if (!codeOk(socket.data.code)) return cb({ error: 'Código da sessão inválido ou sessão terminada.' });
    const p = rejoin.length === 6 && Object.values(session.players).find(x => !x.token && x.rejoin === rejoin);
    if (!p) {
      // tentativas a mais na sessão = alguém a adivinhar: anula os códigos pendentes (o formador dá outros)
      if (++session.rejoinFails >= 30) { Object.values(session.players).forEach(x => { x.rejoin = null; }); session.rejoinFails = 0; io.to('hosts').emit('toast', 'Muitas tentativas erradas de reentrada: os códigos foram anulados. Gera um novo para quem precisar.'); }
      return setTimeout(() => cb({ error: 'Código de reentrada inválido. Pede-o ao formador.' }), FAIL_DELAY_MS);
    }
    attach(p, cb);
  });

  // "Não sou eu" (só antes de responder a alguma pergunta): desfaz a entrada por completo
  // Fotografia tirada pelo próprio formando (opcional): só é usada nesta sessão
  socket.on('player:photo', (dataUrl, cb) => {
    if (typeof cb !== 'function') cb = () => {};
    if (!session || !me || me.socketId !== socket.id) return cb({ error: 'Pedido inválido.' });
    if (session.settings.anonymous) return cb({ error: 'Este questionário é anónimo.' });
    if (typeof dataUrl !== 'string' || dataUrl.length > 400000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(dataUrl)) return cb({ error: 'Fotografia inválida.' });
    const url = savePhoto(dataUrl);
    if (!url) return cb({ error: 'Fotografia inválida.' });
    me.photo = url;
    const r = session.roster.find(x => x.id === me.studentId); if (r) r.photo = url;
    persistSession(); cb({ ok: true }); broadcast();
  });

  socket.on('player:leave', (cb) => {
    if (typeof cb !== 'function') cb = () => {};
    if (!session || !me || me.socketId !== socket.id) return cb({ error: 'Pedido inválido.' });
    const answered = Object.values(session.answers).some(a => a[me.studentId]);
    if (answered) return cb({ error: 'Já respondeste a perguntas. Fala com o formador.' });
    delete session.players[me.studentId];
    me = null;
    socket.leave('players'); socket.join('lobby');
    persistSession();
    cb({ ok: true });
    socket.emit('roster', rosterForPlayers(socket));
    broadcast();
  });

  // adivinha a palavra: cada tentativa é avaliada aqui (a palavra nunca sai do servidor)
  socket.on('player:guess', (data, cb) => {
    if (typeof cb !== 'function') cb = () => {};
    if (!session || !me || me.socketId !== socket.id || session.players[me.studentId] !== me) return cb({ error: 'Não identificado' });
    const exam = session.phase === 'exam';
    const i = exam ? parseInt(data && data.q, 10) : session.qIndex, q = session.questions[i];
    if (!q || Q.typeOf(q) !== 'guess') return cb({ error: 'Pedido inválido.' });
    if (exam ? !examOpen() : session.phase !== 'question') return cb({ error: 'Tempo esgotado' });
    if (!exam && session.qPausedLeft) return cb({ error: '⏸ Espera: o formador ainda não pôs o tempo a contar.' });
    const ans = answersFor(i), secret = Q.cwNorm(q.answer);
    // avaliação final: conta a tentativa atual (quem falhou pode recomeçar a palavra; a resposta anterior fica até esta acabar)
    if (exam ? (((session.guesses || {})[i] || {})[me.studentId] || []).some(t => t.word === secret) : ans[me.studentId]) return cb({ error: 'Já terminaste esta palavra.' });
    if (!exam) { const rb = repBlock(me); if (rb) return cb({ error: rb }); }
    const word = Q.cwNorm(data && data.word);
    if (word.length !== secret.length) return cb({ error: `A palavra tem ${secret.length} letras.` });
    if (exam && session.submitted) delete session.submitted[me.studentId];   // entregou e voltou a mexer: está outra vez a responder
    const tries = ((session.guesses ||= {})[i] ||= {})[me.studentId] ||= [];
    if (tries.length >= (q.maxTries || 6)) return cb({ error: exam ? 'Já não tens tentativas. Podes recomeçar a palavra.' : 'Já não tens tentativas.' });
    const colors = Q.guessColors(secret, word), solved = word === secret;
    const ms = exam ? Date.now() - session.examStart : Date.now() - session.questionStartedAt;
    tries.push({ word, colors, ms });
    let points = 0;
    if (solved || tries.length >= (q.maxTries || 6)) {
      const entry = { value: tries.map(t => t.word), colors: tries.map(t => t.colors), tries: tries.length, correct: solved, frac: solved ? Q.guessFrac(q, tries.length) : 0 };
      if (exam) retryCredit(entry, wordRetries(i, me.studentId));
      points = pointsFor(q, entry, exam ? 0 : ms, exam ? false : session.settings.speedPoints);
      ans[me.studentId] = { ...entry, timeMs: ms, points, at: Date.now() };
      if (exam) examRecompute(me); else { me.score += points; shareTeamAnswer(i, me); }
    }
    persistSession();
    cb({ ok: true, colors, solved, done: !!ans[me.studentId], hint: q.hint && !solved && tries.length >= (q.hintAfter ?? 3) ? q.hint : undefined });
    if (!exam && timedMode() && allAnswered()) closeQuestion(); else if (!exam && repMode()) broadcast(); else notifyAnswer(me);
  });

  socket.on('player:hangman', (data, cb) => {
    if (typeof cb !== 'function') cb = () => {};
    if (!session || !me || me.socketId !== socket.id || session.players[me.studentId] !== me) return cb({ error: 'Não identificado' });
    const exam = session.phase === 'exam';
    const i = exam ? parseInt(data && data.q, 10) : session.qIndex, q = session.questions[i];
    if (!q || Q.typeOf(q) !== 'hangman') return cb({ error: 'Pedido inválido.' });
    if (exam ? !examOpen() : session.phase !== 'question') return cb({ error: 'Tempo esgotado' });
    if (!exam && session.qPausedLeft) return cb({ error: '⏸ Espera: o formador ainda não pôs o tempo a contar.' });
    const ans = answersFor(i);
    const st = ((session.hangs ||= {})[i] ||= {})[me.studentId] ||= { letters: [], wrong: 0 };
    // avaliação final: conta a tentativa atual (quem perdeu pode recomeçar a palavra)
    if (exam ? !Q.hangMask(q, st.letters).includes('_') || st.wrong >= (q.maxWrong || 7) : ans[me.studentId]) return cb({ error: 'Já terminaste esta palavra.' });
    if (!exam) { const rb = repBlock(me); if (rb) return cb({ error: rb }); }
    const L = Q.cwNorm(data && data.letter);
    if (L.length !== 1) return cb({ error: 'Escolhe uma letra.' });
    if (st.letters.includes(L)) return cb({ error: 'Já escolheste essa letra.' });
    if (exam && session.submitted) delete session.submitted[me.studentId];
    const secret = Q.cwNorm(q.answer), hit = secret.includes(L);
    st.letters.push(L); if (!hit) st.wrong++;
    st.ms = exam ? Date.now() - session.examStart : Date.now() - session.questionStartedAt;
    const mask = Q.hangMask(q, st.letters), solved = !mask.includes('_'), lost = st.wrong >= (q.maxWrong || 7);
    let points = 0;
    if (solved || lost) {
      const entry = { value: st.letters.slice(), wrong: st.wrong, correct: solved, frac: solved ? Q.hangFrac(q, st.wrong) : 0 };
      if (exam) retryCredit(entry, wordRetries(i, me.studentId));
      points = pointsFor(q, entry, exam ? 0 : st.ms, exam ? false : session.settings.speedPoints);
      ans[me.studentId] = { ...entry, timeMs: st.ms, points, at: Date.now() };
      if (exam) examRecompute(me); else { me.score += points; shareTeamAnswer(i, me); }
    }
    persistSession();
    cb({ ok: true, hit, mask, wrong: st.wrong, letters: st.letters, solved, done: solved || lost, answer: lost && !exam ? String(q.answer) : undefined });
    if (!exam && timedMode() && allAnswered()) closeQuestion(); else if (!exam && repMode()) broadcast(); else notifyAnswer(me);
  });

  // avaliação final: cada resposta (e cada alteração) fica gravada logo no disco. Quem entregou também pode mudar
  // (volta a estar «a responder»). Sem rede, o telemóvel guarda-as e envia-as quando a ligação volta (late).
  socket.on('player:examAnswer', (data, cb) => {
    if (typeof cb !== 'function') cb = () => {};
    if (!session || !me || me.socketId !== socket.id || session.players[me.studentId] !== me) return cb({ error: 'Não identificado' });
    if (!data || typeof data !== 'object') return cb({ error: 'Pedido inválido.' });
    const late = !examOpen() && lateOk(data, me.studentId);
    // closed: 'wait' = o tempo acabou neste instante e a avaliação está a fechar (o telemóvel volta a tentar daqui a pouco,
    // já como resposta dada antes do fim); true = já não dá para guardar
    if (!examOpen() && !late) return cb({ error: 'O tempo terminou.', closed: session.phase === 'exam' ? 'wait' : true });
    const i = parseInt(data.q, 10), qq = session.questions[i];
    if (!qq) return cb({ error: 'Pedido inválido.' });
    const g = Q.grade(qq, data.value !== undefined ? data.value : data.option, true);
    if (g.error) return cb({ error: g.error });
    const prevA = answersFor(i)[me.studentId], at = late ? Math.round(data.t) : Date.now();
    answersFor(i)[me.studentId] = { ...g.entry, timeMs: Math.max(0, at - session.examStart), points: pointsFor(qq, g.entry, 0, false), at: Date.now(), ...(late ? { late: true } : {}) };
    if (Q.typeOf(qq) === 'open') { const mm = cleanMeta(data.meta, prevA && prevA.meta) || {}; mm.invisible = Math.max(invisibleCount(data.value), (prevA && prevA.meta && prevA.meta.invisible) || 0); answersFor(i)[me.studentId].meta = mm; }
    if (!late && session.submitted) delete session.submitted[me.studentId];
    examRecompute(me);
    persistSession(); cb({ ok: true, late });
    if (late) broadcast(); else notifyAnswer(me);
  });
  // fim da avaliação: este telemóvel já não tem respostas por enviar → recebe a nota e as respostas certas
  // (a partir daqui já não entram respostas atrasadas deste formando)
  socket.on('player:examDone', cb => {
    if (typeof cb !== 'function') cb = () => {};
    if (!session || !me || me.socketId !== socket.id || session.players[me.studentId] !== me) return cb({ error: 'Não identificado' });
    if (!isExam() || session.phase !== 'end') return cb({ ok: true });
    if (!(session.lateDone || {})[me.studentId]) { (session.lateDone ||= {})[me.studentId] = true; persistSession(); }
    cb({ ok: true });
    io.to(socket.id).emit('state', playerView(me));
  });
  // o telemóvel voltou a acender (ecrã desbloqueado, voltou à app) ou o relógio dele chegou a 0:00: manda-lhe o estado
  // atual, para acertar o relógio pelo do servidor (a resposta também mostra que a ligação está viva)
  socket.on('player:sync', cb => {
    if (typeof cb !== 'function') cb = () => {};
    if (!session || !me || me.socketId !== socket.id || session.players[me.studentId] !== me) return cb({ error: 'Não identificado' });
    io.to(socket.id).emit('state', playerView(me));
    cb({ ok: true });
  });
  // avaliação final: recomeçar uma palavra falhada (adivinha a palavra, forca) — tentativas novas, a mesma palavra.
  // A resposta falhada fica guardada até a nova tentativa acabar (se o tempo acabar a meio, fica a falhada).
  socket.on('player:retryWord', (data, cb) => {
    if (typeof cb !== 'function') cb = () => {};
    if (!session || !me || me.socketId !== socket.id || session.players[me.studentId] !== me) return cb({ error: 'Não identificado' });
    if (!examOpen()) return cb({ error: 'O tempo terminou.' });
    const i = parseInt(data && data.q, 10), q = session.questions[i], t = q && Q.typeOf(q), sid = me.studentId;
    if (t !== 'guess' && t !== 'hangman') return cb({ error: 'Pedido inválido.' });
    if (t === 'guess') {
      const tries = ((session.guesses || {})[i] || {})[sid] || [];
      if (tries.some(x => x.word === Q.cwNorm(q.answer))) return cb({ error: 'Já acertaste esta palavra.' });
      if (tries.length < (q.maxTries || 6)) return cb({ error: 'Ainda tens tentativas nesta palavra.' });
      session.guesses[i][sid] = [];
    } else {
      const st = ((session.hangs || {})[i] || {})[sid] || { letters: [], wrong: 0 };
      if (!Q.hangMask(q, st.letters).includes('_')) return cb({ error: 'Já acertaste esta palavra.' });
      if (st.wrong < (q.maxWrong || 7)) return cb({ error: 'Ainda podes continuar esta palavra.' });
      session.hangs[i][sid] = { letters: [], wrong: 0 };
    }
    const n = wordRetries(i, sid) + 1;
    ((session.retries ||= {})[i] ||= {})[sid] = n;
    if (session.submitted) delete session.submitted[sid];
    persistSession(); cb({ ok: true, retry: n, hint: t === 'guess' && q.hint ? q.hint : undefined }); notifyAnswer(me);
  });
  // avaliação final: quem entregou pode voltar às respostas enquanto houver tempo
  socket.on('player:unsubmit', (cb) => {
    if (typeof cb !== 'function') cb = () => {};
    if (!session || !me || me.socketId !== socket.id || session.players[me.studentId] !== me) return cb({ error: 'Não identificado' });
    if (!examOpen()) return cb({ error: 'O tempo terminou.' });
    if (session.submitted) delete session.submitted[me.studentId];
    persistSession(); cb({ ok: true }); broadcast();
  });
  // entregar só avisa o formador de que acabou: a avaliação continua aberta até ao fim do tempo (mesmo que todos
  // entreguem), e quem entregou pode voltar a qualquer pergunta
  socket.on('player:submit', (cb) => {
    if (typeof cb !== 'function') cb = () => {};
    if (!session || !me || me.socketId !== socket.id || session.players[me.studentId] !== me || session.phase !== 'exam') return cb({ error: 'Pedido inválido.' });
    if (!examOpen()) return cb({ error: 'O tempo terminou.' });
    (session.submitted ||= {})[me.studentId] = Date.now();
    persistSession(); cb({ ok: true }); broadcast();
  });

  socket.on('player:potato', (word, cb) => {
    if (typeof cb !== 'function') cb = () => {};
    const P = session && session.potato, q = session && currentQ();
    if (!P || session.phase !== 'question' || !q || Q.typeOf(q) !== 'potato' || P.qIndex !== session.qIndex) return cb({ error: 'Agora não dá.' });
    if (P.status !== 'running') return cb({ error: 'Espera pela próxima ronda.' });
    if (!me || me.socketId !== socket.id || !potatoCanAnswer(P, me)) return cb({ error: 'Não é a tua vez.' });
    // escolha múltipla: chega o número da opção (na ordem que aparece). Errada: fica riscada e o grupo espera 3 s.
    const curItem = ((q.rounds[P.round] || {}).questions || [])[P.qi];
    if (Q.isPotatoMc(curItem)) {
      const ord = potatoOrder(P, curItem), d = parseInt(word, 10);
      if (!(d >= 0 && d < ord.length)) return cb({ error: 'Escolhe uma opção.' });
      if ((P.elim || []).includes(d)) return cb({ error: 'Essa já foi tentada.' });
      if ((P.lockUntil || 0) > Date.now()) return cb({ error: 'Errado! Espera um pouco antes de tentar outra.' });
      const real = ord[d], label = 'ABCDEF'[d] + ') ' + curItem.options[real], right = real === curItem.correct;
      (P.attempts ||= []).push({ w: label, g: P.holder, ok: right, reason: right ? null : 'no', by: me.short || me.name }); if (P.attempts.length > 40) P.attempts.shift();
      if (!right) { (P.elim ||= []).push(d); P.lockUntil = Date.now() + 3000; P.reject = { word: label, group: P.holder, reason: 'no', by: me.studentId }; persistSession(); broadcast(); return cb({ ok: false, reason: 'no', lock: 3000 }); }
      return cb({ ok: true, pts: potatoAccept(label, 'q' + P.qi, me.studentId) });
    }
    const w = String(typeof word === 'string' ? word : '').trim().replace(/\s+/g, ' ').slice(0, 60);
    if (!w) return cb({ error: 'Escreve uma palavra.' });
    const r = Q.potatoCheck(q, P.round, w, (q.rounds[P.round] || {}).questions ? [P.qi] : P.used);
    (P.attempts ||= []).push({ w, g: P.holder, ok: !!r.ok, reason: r.ok ? null : r.reason, by: me.short || me.name }); if (P.attempts.length > 40) P.attempts.shift();
    if (!r.ok) { P.reject = { word: w, group: P.holder, reason: r.reason, by: me.studentId }; broadcast(); return cb({ ok: false, reason: r.reason }); }
    cb({ ok: true, pts: potatoAccept(w, r.key, me.studentId) });
  });

  socket.on('player:answer', (option, cb) => {
    if (typeof cb !== 'function') cb = () => {};
    if (!session || !me || session.players[me.studentId] !== me || me.socketId !== socket.id) return cb && cb({ error: 'Não identificado' });
    if (session.phase !== 'question') return cb && cb({ error: 'Tempo esgotado' });
    if (session.qPausedLeft) return cb && cb({ error: '⏸ Espera: o formador ainda não pôs o tempo a contar.' });
    const q = currentQ();
    const ans = answersFor(session.qIndex);
    // palavras cruzadas: a grelha vai sendo guardada à medida que escrevem e pode mudar até a pergunta fechar
    const prog = Q.typeOf(q) === 'cross', prev = ans[me.studentId];
    if (prev && !prog) return cb && cb({ error: 'Já respondeste' });
    const rb = repBlock(me); if (rb) return cb({ error: rb });
    // resposta: número (escolha múltipla, V/F, escala), lista de palavras (completar) ou texto (livre)
    const raw = option && typeof option === 'object' && !Array.isArray(option) ? option.value : option;
    const g = Q.grade(q, raw);
    if (g.error) return cb({ error: g.error });
    const timeMs = Date.now() - session.questionStartedAt;
    const points = prog ? crossPoints(q, g.entry, prev, timeMs, session.settings.speedPoints) : pointsFor(q, g.entry, timeMs, session.settings.speedPoints);
    if (prev) me.score -= prev.points || 0;
    // "at" fica com a hora da 1.ª resposta (a lista do formador não salta a cada palavra guardada)
    ans[me.studentId] = { ...g.entry, timeMs, points, at: prev ? prev.at : Date.now() };
    // palavras cruzadas: «Terminei» vem com a grelha; qualquer palavra mudada depois chega sem ele (volta a estar a preencher)
    if (prog && option && option.meta && option.meta.fin) ans[me.studentId].fin = true;
    if (Q.typeOf(q) === 'open') { const mm = cleanMeta(option && option.meta) || {}; mm.invisible = invisibleCount(raw); ans[me.studentId].meta = mm; }
    me.score += points;
    const shared = shareTeamAnswer(session.qIndex, me);   // modo do representante: a equipa toda fica com esta resposta
    persistSession();
    cb && cb({ ok: true });
    // no modo por tempo fecha logo quando todos responderem; no manual é o formador que decide
    if (timedMode() && allAnswered()) closeQuestion(); else if (shared) broadcast(); else notifyAnswer(me);
  });

  socket.on('disconnect', () => {
    if (me && me.socketId === socket.id) { me.socketId = null; broadcast(); }
  });
});

// O servidor reiniciou a meio de uma sessão (fechou-se a janela, o portátil adormeceu)? Retoma a última que não
// terminou; os telemóveis voltam a entrar sozinhos com o token que guardaram. Uma pergunta aberta fica fechada.
try {
  const files = fs.readdirSync(RESULTS).filter(n => n.endsWith('.json')).map(n => path.join(RESULTS, n));
  const f = files.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
  const r = f && Date.now() - fs.statSync(f).mtimeMs < 12 * 3600e3 && JSON.parse(fs.readFileSync(f, 'utf8'));
  if (r && !r.closedAt && (!r.endedAt || r.phase === 'end') && r.code && r.phase) {
    session = { ...r, rejoinFails: 0, autoAt: null, players: Object.fromEntries(r.players.map(p => [p.studentId, { ...p, socketId: null }])) };
    if (session.phase === 'ready' || session.phase === 'question') { finalizeGuesses(session.qIndex); session.phase = 'closed'; session.deadline = null; }
    if (session.phase === 'exam') armExamTimer();   // o tempo continua a contar (se já passou, fecha já)
    scheduleAuto();
    console.log(`↺ Sessão ${session.code} retomada (${session.quizTitle}) — os formandos voltam a entrar sozinhos.`);
  }
} catch (e) { console.error('Não foi possível retomar a sessão anterior:', e.message); }

// npm run online: liga também o túnel da Cloudflare e põe o endereço dele no QR code (sem copiar nada à mão)
let tunnelUrl = '';
// endereço fixo no domínio do formador (configurar-dominio.ps1): { "tunnel": "nome", "url": "https://quiz.dominio.pt" }
const ONLINE_FILE = path.join(DATA_DIR, 'online.json');
const fixedTunnel = (() => { try { const c = JSON.parse(fs.readFileSync(ONLINE_FILE, 'utf8').replace(/^\uFEFF/, '')); // o túnel pode ter sido criado pelo script (nome) ou no painel da Cloudflare (token)
  const okTunnel = /^[\w-]{1,64}$/.test(c.tunnel || '') || /^[\w+/=.-]{50,4000}$/.test(c.token || '');
  return okTunnel && /^https:\/\/[a-z0-9.-]+$/i.test(c.url) ? c : null; } catch { return null; } })();
if (process.argv.includes('--online')) {
  // o iniciar-online.ps1 pode ter descarregado o cloudflared para a pasta ferramentas/
  const localCf = path.join(__dirname, 'ferramentas', process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared');
  // com token (túnel criado no painel) o endereço e a porta vêm do painel; o token vai por variável de ambiente
  const args = !fixedTunnel ? ['tunnel', '--no-autoupdate', '--url', `http://localhost:${PORT}`]
    : fixedTunnel.token ? ['tunnel', '--no-autoupdate', 'run'] : ['tunnel', '--no-autoupdate', 'run', '--url', `http://localhost:${PORT}`, fixedTunnel.tunnel];
  const env = fixedTunnel && fixedTunnel.token ? { ...process.env, TUNNEL_TOKEN: fixedTunnel.token } : process.env;
  const cf = require('child_process').spawn(fs.existsSync(localCf) ? localCf : 'cloudflared', args, { windowsHide: true, env });
  if (fixedTunnel) writeAddinManifest(fixedTunnel.url);
  const look = d => {
    // túnel fixo: fica pronto quando a primeira ligação à Cloudflare é registada
    const m = fixedTunnel ? (/Registered tunnel connection/i.test(String(d)) ? [fixedTunnel.url] : null) : /https:\/\/[a-z0-9-]+\.trycloudflare\.com/.exec(String(d));
    if (!m || tunnelUrl) return;
    tunnelUrl = m[0];
    console.log(`\n  🌍 Online: ${tunnelUrl}   (já está no QR code)\n`);
    io.to('hosts').emit('tunnel', tunnelUrl);
  };
  cf.stdout.on('data', look); cf.stderr.on('data', look);
  cf.on('error', () => console.error('\n✗ Não encontrei o cloudflared. Abre o iniciar-online.bat (descarrega-o sozinho)\n  ou instala-o com:  winget install --id Cloudflare.cloudflared A app continua a funcionar na rede local.\n'));
  cf.on('exit', () => { if (tunnelUrl) console.error('✗ O túnel da Cloudflare fechou. Volta a arrancar para ter um endereço novo.'); else if (fixedTunnel) console.error(`✗ O túnel ${fixedTunnel.token ? 'do painel da Cloudflare' : '"' + fixedTunnel.tunnel + '"'} não arrancou. Confirma-o no painel ou corre de novo o configurar-dominio.bat.`); tunnelUrl = ''; });
  const stop = () => { cf.kill(); process.exit(0); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop); process.on('exit', () => cf.kill());
}
server.headersTimeout = 15000; server.requestTimeout = 120000;
// porta ocupada (normalmente o quiz já está aberto noutra janela): mensagem clara em vez do erro técnico
server.on('error', e => {
  if (e.code === 'EADDRINUSE') console.error(`\n✗ A porta ${PORT} já está ocupada — o quiz já deve estar a correr noutra janela.\n  Fecha essa janela (ou o outro programa) e volta a tentar.\n`);
  else console.error('\n✗ Não consegui arrancar o servidor:', e.message, '\n');
  process.exit(1);
});
server.listen(PORT, () => {
  console.log('\n  🎉 Quiz a correr!');
  console.log(`  Formador:  http://localhost:${PORT}/host.html`);
  if (PW_GENERATED) console.log(`  🔑 Palavra-passe do formador gerada: ${HOST_PASSWORD}\n     (guardada em data/palavra-passe-formador.txt — podes definir a tua com HOST_PASSWORD=...)`);
  else if (!process.env.HOST_PASSWORD) console.log('  🔑 Palavra-passe do formador: ver data/palavra-passe-formador.txt');
  console.log(`  Alunos:    http://localhost:${PORT}/`);
  lanIps().forEach(ip => console.log(`  Na rede:   http://${ip}:${PORT}/`));
  console.log('');
});
