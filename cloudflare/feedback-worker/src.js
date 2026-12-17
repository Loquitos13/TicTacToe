// Feedback anónimo no Cloudflare (sempre ligado, mesmo com o computador do formador desligado).
// Só responde aos questionários importados para aqui; os outros endereços seguem para a app no computador.
//   /f/CÓDIGO            página do formando (a mesma da app)
//   /api/f/CÓDIGO        GET: o questionário · POST: guardar uma resposta
//   /f-admin             formador (palavra-passe): importar da app, abrir/fechar, resultados e CSV
// Armazenamento (KV «FB»): form:CÓDIGO → questionário · ans:CÓDIGO:… → uma resposta cada
const PAGE = __PAGE__;
const TYPES = ['scale', 'tf', 'choice', 'multi', 'open'];
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const KINDS = { grelha: { type: 'text/csv; charset=utf-8', suffix: 'grelha.csv', label: '⬇ Grelha de notas (Excel)' }, detalhado: { type: 'text/csv; charset=utf-8', suffix: 'detalhado.csv', label: '⬇ Todas as respostas (Excel)' },
  fichas: { type: DOCX, suffix: 'fichas.docx', label: '⬇ Fichas dos formandos (Word)' }, modelo: { type: DOCX, suffix: 'modelo.docx', label: '⬇ Modelo do teste (Word)' } };
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const html = (s, status = 200) => new Response(s, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const str = (v, max) => String(v ?? '').trim().slice(0, max);
const codeOf = c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
const rid = () => Date.now().toString(36) + '-' + crypto.getRandomValues(new Uint32Array(2)).join('');

async function getForm(env, code) { return code ? env.FB.get('form:' + code, 'json') : null; }
async function answersOf(env, code) {
  const out = []; let cursor;
  do {
    const r = await env.FB.list({ prefix: 'ans:' + code + ':', cursor });
    const vals = await Promise.all(r.keys.map(k => env.FB.get(k.name, 'json')));
    vals.forEach(v => v && out.push(v)); cursor = r.list_complete ? null : r.cursor;
  } while (cursor);
  return out;
}
function cleanQuestion(x) {
  const type = TYPES.includes(x && x.type) ? x.type : 'scale';
  const q = { id: str(x.id, 20) || rid().slice(-8), type, text: str(x.text, 500), required: x.required !== false };
  if (!q.text) return null;
  if (type === 'scale') { q.scaleMin = str(x.scaleMin, 40); q.scaleMax = str(x.scaleMax, 40); }
  if (type === 'choice' || type === 'multi') { q.options = (Array.isArray(x.options) ? x.options : []).map(o => str(o, 200)).filter(Boolean).slice(0, 12); if (q.options.length < 2) return null; }
  return q;
}

// ---------- formandos ----------
async function publicGet(env, code) {
  const f = await getForm(env, code);
  if (!f) return null;
  if (!f.open) return json({ error: 'Este questionário está fechado. Pede ao formador para o abrir.', title: f.title }, 423);
  return json({ title: f.title, intro: f.intro, course: f.course, askName: !!f.askName, questions: f.questions });
}
async function publicPost(req, env, code) {
  const f = await getForm(env, code);
  if (!f) return null;
  if (!f.open) return json({ error: 'Este questionário já foi fechado pelo formador.' }, 423);
  let b; try { b = await req.json(); } catch { return json({ error: 'Pedido inválido.' }, 400); }
  const body = (b && b.answers) || {}, out = {};
  for (const q of f.questions) {
    let v = body[q.id];
    if (q.type === 'scale') v = [1, 2, 3, 4, 5].includes(Number(v)) ? Number(v) : null;
    else if (q.type === 'tf') v = v === true || v === false ? v : null;
    else if (q.type === 'choice') v = q.options.includes(v) ? v : null;
    else if (q.type === 'multi') { v = Array.isArray(v) ? [...new Set(v)].filter(o => q.options.includes(o)) : []; if (!v.length) v = null; }
    else if (q.type === 'open') v = str(v, 2000) || null;
    if (v == null && q.required) return json({ error: `Falta responder: "${q.text}"`, missing: q.id }, 400);
    if (v != null) out[q.id] = v;
  }
  if (f.askName) { const nm = str(b && b.name, 80); if (nm) out._name = nm; }
  await env.FB.put('ans:' + code + ':' + rid(), JSON.stringify(out));
  return json({ ok: true });
}

// ---------- formador ----------
function authed(req, env) {
  if (!env.ADMIN_PASSWORD) return false;
  const h = req.headers.get('authorization') || '';
  if (!h.startsWith('Basic ')) return false;
  let dec = ''; try { dec = atob(h.slice(6)); } catch { return false; }
  const pw = new TextEncoder().encode(dec.slice(dec.indexOf(':') + 1)), want = new TextEncoder().encode(env.ADMIN_PASSWORD);
  if (pw.length !== want.length) return false;
  let d = 0; for (let i = 0; i < pw.length; i++) d |= pw[i] ^ want[i];
  return d === 0;
}
const askAuth = () => new Response('Palavra-passe necessária.', { status: 401, headers: { 'www-authenticate': 'Basic realm="Feedback", charset="UTF-8"' } });
const shell = (title, body) => `<!doctype html><html lang="pt-PT"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title>
<style>body{font-family:system-ui,sans-serif;background:#f6f3fb;color:#2d2240;margin:0;padding:16px}main{max-width:860px;margin:0 auto}.card{background:#fff;border-radius:14px;padding:16px 18px;margin:12px 0;box-shadow:0 4px 14px rgba(0,0,0,.08)}
h1{font-size:1.5em}a{color:#6d28d9}button,.btn{background:#6d28d9;color:#fff;border:0;border-radius:10px;padding:9px 14px;font-size:1em;cursor:pointer;text-decoration:none;display:inline-block}.btn.g{background:#e9e3f5;color:#2d2240}
.row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.muted{color:#6b6280}.bar{height:14px;background:#eee;border-radius:99px;overflow:hidden;flex:1;min-width:80px}.bar i{display:block;height:100%;background:#6d28d9}
.dist{display:grid;grid-template-columns:28px 1fr 40px;gap:6px;align-items:center;font-size:.9em}.c{background:#f6f3fb;border-radius:10px;padding:10px 12px;margin:6px 0;white-space:pre-wrap;overflow-wrap:anywhere}
.tag{font-size:.8em;border-radius:99px;padding:2px 8px;background:#dcfce7;color:#166534}.tag.off{background:#eee;color:#555}textarea,input,select{font:inherit}</style></head><body><main>${body}</main></body></html>`;

async function admin(req, env, url) {
  if (!authed(req, env)) return askAuth();
  const p = url.pathname.replace(/\/+$/, '');
  if (req.method === 'POST' && p === '/f-admin/import') {
    let b; try { b = await req.json(); } catch { return json({ error: 'JSON inválido.' }, 400); }
    const src = b.form || {}, code = codeOf(src.code);
    if (!code) return json({ error: 'O questionário não tem código.' }, 400);
    const questions = (Array.isArray(src.questions) ? src.questions : []).slice(0, 60).map(cleanQuestion).filter(Boolean);
    if (!questions.length) return json({ error: 'O questionário não tem perguntas.' }, 400);
    if (b.addComment && !questions.some(q => q.type === 'open')) questions.push({ id: 'coment', type: 'open', text: 'Comentários ou sugestões', required: false });
    const old = await getForm(env, code);
    const f = { code, title: str(src.title, 150) || 'Feedback da formação', intro: str(src.intro, 1000), course: str(src.course, 150), askName: !!src.askName, questions, open: old ? !!old.open : src.open !== false, importedAt: new Date().toISOString() };
    await env.FB.put('form:' + code, JSON.stringify(f));
    let n = 0;
    if (!old && Array.isArray(b.answers)) {   // as respostas antigas só entram na primeira importação (não duplicar)
      for (const a of b.answers.slice(0, 5000)) { if (a && typeof a === 'object') { await env.FB.put('ans:' + code + ':0old-' + String(n).padStart(5, '0'), JSON.stringify(a)); n++; } }
    }
    return json({ ok: true, code, imported: n, already: !!old });
  }
  // resultados das sessões (avaliações, quizzes): ficheiros gerados pela app, guardados como estão
  const rs = p.match(/^\/f-admin\/res\/([\w-]{1,80})\/(meta|grelha|detalhado|fichas|modelo)$/);
  if (rs) {
    const [, id, kind] = rs;
    if (req.method === 'POST' && kind === 'meta') {
      let b; try { b = await req.json(); } catch { return json({ error: 'JSON inválido.' }, 400); }
      const meta = { id, quizTitle: str(b.quizTitle, 200), courseName: str(b.courseName, 200), startedAt: Number(b.startedAt) || 0, players: Number(b.players) || 0, questions: Number(b.questions) || 0,
        files: (Array.isArray(b.files) ? b.files : []).filter(k => KINDS[k]), savedAt: Date.now() };
      await env.FB.put('res:' + id, JSON.stringify(meta)); return json({ ok: true });
    }
    if (req.method === 'PUT' && kind !== 'meta') {
      const buf = await req.arrayBuffer();
      if (!buf.byteLength || buf.byteLength > 20e6) return json({ error: 'Ficheiro vazio ou grande demais.' }, 400);
      await env.FB.put('rf:' + id + ':' + kind, buf); return json({ ok: true, bytes: buf.byteLength });
    }
    if (req.method === 'GET' && kind !== 'meta') {
      const meta = await env.FB.get('res:' + id, 'json'), buf = await env.FB.get('rf:' + id + ':' + kind, 'arrayBuffer');
      if (!meta || !buf) return html(shell('Não existe', '<p>Não existe.</p>'), 404);
      const base = ((meta.courseName ? meta.courseName + '_' : '') + meta.quizTitle).normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\w\-]+/g, '_').slice(0, 60) + '_' + new Date(meta.startedAt || 0).toISOString().slice(0, 10);
      return new Response(buf, { headers: { 'content-type': KINDS[kind].type, 'cache-control': 'no-store', 'content-disposition': `attachment; filename="${base}_${KINDS[kind].suffix}"` } });
    }
  }
  const m = p.match(/^\/f-admin\/(open|close)\/([A-Z0-9]+)$/i);
  if (req.method === 'POST' && m) {
    const f = await getForm(env, codeOf(m[2])); if (!f) return json({ error: 'Não existe.' }, 404);
    f.open = m[1] === 'open'; await env.FB.put('form:' + f.code, JSON.stringify(f)); return json({ ok: true, open: f.open });
  }
  const r = p.match(/^\/f-admin\/r\/([A-Z0-9]+)(\.csv)?$/i);
  if (r) {
    const f = await getForm(env, codeOf(r[1])); if (!f) return html(shell('Não existe', '<p>Não existe.</p>'), 404);
    const list = await answersOf(env, f.code);
    if (r[2]) {
      const cell = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
      const val = (q, v) => v == null ? '' : q.type === 'tf' ? (v ? 'Verdadeiro' : 'Falso') : Array.isArray(v) ? v.join(' | ') : v;
      const rows = [['Resposta', ...(f.askName ? ['Nome'] : []), ...f.questions.map((q, i) => `${i + 1}. ${q.text}`)].map(cell).join(';')];
      list.forEach((a, i) => rows.push([i + 1, ...(f.askName ? [a._name || ''] : []), ...f.questions.map(q => val(q, a[q.id]))].map(cell).join(';')));
      return new Response('\ufeff' + rows.join('\r\n'), { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="Feedback_${f.code}.csv"` } });
    }
    const blocks = f.questions.map((q, i) => {
      const vals = list.map(a => a[q.id]).filter(v => v != null && v !== '');
      let body = `<p class="muted">${vals.length} resposta${vals.length === 1 ? '' : 's'}</p>`;
      if (q.type === 'scale') {
        const avg = vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : 0;
        body += `<p><b style="font-size:1.4em">${vals.length ? avg.toFixed(1).replace('.', ',') : '–'}</b> <span class="muted">/ 5 (média)</span></p>` +
          [5, 4, 3, 2, 1].map(n => { const c = vals.filter(v => v === n).length; return `<div class="dist"><b>${n}</b><div class="bar"><i style="width:${vals.length ? c / vals.length * 100 : 0}%"></i></div><span>${c}</span></div>`; }).join('') +
          `<p class="muted" style="font-size:.85em">1 = ${esc(q.scaleMin || '')} · 5 = ${esc(q.scaleMax || '')}</p>`;
      } else if (q.type === 'open') body += vals.map(v => `<div class="c">${esc(v)}</div>`).join('');
      else {
        const opts = q.type === 'tf' ? [true, false] : q.options;
        body += opts.map(o => { const c = vals.filter(v => Array.isArray(v) ? v.includes(o) : v === o).length; return `<div class="dist" style="grid-template-columns:minmax(90px,auto) 1fr 40px"><span>${esc(o === true ? 'Verdadeiro' : o === false ? 'Falso' : o)}</span><div class="bar"><i style="width:${vals.length ? c / vals.length * 100 : 0}%"></i></div><span>${c}</span></div>`; }).join('');
      }
      return `<div class="card"><b>${i + 1}. ${esc(q.text)}</b>${body}</div>`;
    }).join('');
    const names = f.askName ? list.map(a => a._name).filter(Boolean) : [];
    return html(shell(f.title, `<p><a href="/f-admin">← Todos</a></p><h1>📊 ${esc(f.title)}</h1>
      <div class="card row"><span><b>${list.length}</b> resposta${list.length === 1 ? '' : 's'}</span><span class="tag ${f.open ? '' : 'off'}">${f.open ? '🟢 a receber respostas' : 'fechado'}</span>
      <a class="btn g" href="/f-admin/r/${f.code}.csv">⬇ Excel (CSV)</a></div>${blocks}
      ${names.length ? `<div class="card"><b>Nomes escritos (opcional)</b><p>${names.map(esc).join(', ')}</p></div>` : ''}`));
  }
  if (p === '/f-admin') {
    const keys = (await env.FB.list({ prefix: 'form:' })).keys;
    const forms = (await Promise.all(keys.map(k => env.FB.get(k.name, 'json')))).filter(Boolean);
    const counts = await Promise.all(forms.map(f => answersOf(env, f.code).then(l => l.length)));
    const origin = url.origin;
    const rkeys = (await env.FB.list({ prefix: 'res:' })).keys;
    const results = (await Promise.all(rkeys.map(k => env.FB.get(k.name, 'json')))).filter(Boolean).sort((a, b) => b.startedAt - a.startedAt);
    const resHtml = `<div class="card"><h2 style="margin-top:0">📚 Resultados das sessões (${results.length})</h2>
      <p class="muted">Avaliações finais e quizzes, copiados da app: grelha de notas, todas as respostas e fichas Word.</p>
      ${results.map(r => `<div class="c" style="white-space:normal"><b>${esc(r.quizTitle)}</b>${r.courseName ? ' · ' + esc(r.courseName) : ''}<br>
        <span class="muted">${new Date(r.startedAt).toLocaleString('pt-PT', { timeZone: 'Europe/Lisbon' })} · ${r.players} formandos · ${r.questions} perguntas</span>
        <div class="row" style="margin-top:6px">${r.files.map(k => `<a class="btn g" href="/f-admin/res/${esc(r.id)}/${k}">${KINDS[k].label}</a>`).join('')}</div></div>`).join('') || '<p class="muted">Ainda nenhum. Usa «Importar tudo» acima.</p>'}</div>`;
    return html(shell('Feedback · formador', `<h1>💬 Feedback no Cloudflare</h1>
      <p class="muted">Estes questionários respondem-se sempre, mesmo com o computador desligado. Os outros endereços /f/… continuam a ir para a app.</p>
      ${forms.map((f, i) => `<div class="card row"><div style="flex:1;min-width:200px"><b>${esc(f.title)}</b> <span class="tag ${f.open ? '' : 'off'}">${f.open ? '🟢 aberto' : 'fechado'}</span><br>
        <span class="muted">${counts[i]} respostas · <a href="${origin}/f/${f.code}" target="_blank">${esc(origin)}/f/${f.code}</a></span></div>
        <a class="btn" href="/f-admin/r/${f.code}">📊 Resultados</a><button class="btn g" data-t="${f.open ? 'close' : 'open'}" data-c="${f.code}">${f.open ? '⏹ Fechar' : '▶ Abrir'}</button></div>`).join('') || '<div class="card muted">Ainda não importaste nenhum questionário.</div>'}
      <div class="card"><h2 style="margin-top:0">⚡ Importar direto da app</h2>
        <p>Com a app ligada no computador (túnel aberto): escreve a palavra-passe da app (a mesma do painel do formador) e carrega em «Ver questionários».</p>
        <p class="row"><label>Palavra-passe da app: <input type="password" id="qp" autocomplete="off"></label> <button id="ql">🔎 Ver questionários</button></p>
        <p class="row"><button id="qa">⚡ Importar tudo</button> <span class="muted">todos os questionários de feedback com as respostas + os resultados de todas as sessões (avaliação final incluída)</span></p>
        <p class="row"><label>Ou só um questionário: <select id="qs"></select></label> <button id="qi" class="g btn">Importar só este</button></p>
        <p><label><input type="checkbox" id="qc" checked> Acrescentar no fim «Comentários ou sugestões» (resposta livre), se não houver</label></p>
        <span id="qm" class="muted"></span></div>
      <div class="card"><h2 style="margin-top:0">📥 Importar de ficheiros</h2>
        <p>Na pasta da app, em <b>data</b>: escolhe o <b>feedback.json</b> e, se já houver respostas, o ficheiro da pasta <b>data/feedback</b> desse questionário (o nome é o id do questionário).</p>
        <p class="row"><label>Questionários (data/feedback.json): <input type="file" id="ff" accept=".json"></label></p>
        <p class="row"><label>Questionário: <select id="fs"></select></label></p>
        <p class="row"><label>Respostas já dadas (data/feedback/….json): <input type="file" id="fa" accept=".json"></label></p>
        <p><label><input type="checkbox" id="fc" checked> Acrescentar no fim «Comentários ou sugestões» (resposta livre), se não houver</label></p>
        <button id="fi">📥 Importar</button> <span id="fm" class="muted"></span></div>
      ${resHtml}
      <script>
        let forms = [];
        const $ = s => document.querySelector(s);
        $('#ff').onchange = async e => { try { const j = JSON.parse(await e.target.files[0].text()); forms = j.forms || (Array.isArray(j) ? j : [j]); } catch { forms = []; }
          $('#fs').innerHTML = forms.map((f, i) => '<option value="' + i + '">' + (f.title || '').replace(/</g, '&lt;') + ' · ' + f.code + (f.id ? ' · id ' + f.id : '') + '</option>').join(''); };
        $('#fi').onclick = async () => {
          const f = forms[+$('#fs').value]; if (!f) return $('#fm').textContent = 'Escolhe primeiro o feedback.json.';
          let answers = []; const af = $('#fa').files[0];
          if (af) { try { answers = JSON.parse(await af.text()); } catch { return $('#fm').textContent = 'O ficheiro das respostas não é um JSON válido.'; } }
          if (af && f.id && !af.name.startsWith(f.id) && !confirm('O ficheiro das respostas (' + af.name + ') não tem o id deste questionário (' + f.id + '). Importar mesmo assim?')) return;
          const r = await fetch('/f-admin/import', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ form: f, answers, addComment: $('#fc').checked }) });
          const j = await r.json().catch(() => ({}));
          $('#fm').textContent = r.ok ? ('✅ Importado ' + j.code + (j.already ? ' (já existia: atualizei as perguntas; as respostas ficaram como estavam)' : ' com ' + j.imported + ' respostas antigas')) : ('❌ ' + (j.error || 'Erro'));
          if (r.ok) setTimeout(() => location.reload(), 1500);
        };
        let qforms = [], qres = [];
        const qh = () => ({ 'x-host-password': $('#qp').value });
        $('#ql').onclick = async () => {
          $('#qm').textContent = 'A ligar à app…';
          const r = await fetch('/api/feedback', { headers: qh() }).catch(() => null);
          if (!r || !r.ok) return $('#qm').textContent = r && (r.status === 401 || r.status === 403) ? '❌ Palavra-passe errada.' : '❌ A app não respondeu. Está ligada com o túnel aberto?';
          qforms = await r.json();
          const rr = await fetch('/api/results', { headers: qh() }).catch(() => null);
          qres = rr && rr.ok ? (await rr.json()).filter(x => !x.left || x.players) : [];
          $('#qs').innerHTML = qforms.map((f, i) => '<option value="' + i + '"' + (f.code === 'U7DZY' ? ' selected' : '') + '>' + (f.title || '').replace(/</g, '&lt;') + ' · ' + f.code + ' · ' + (f.responses || 0) + ' respostas</option>').join('');
          $('#qm').textContent = '✅ ' + qforms.length + ' questionários de feedback e ' + qres.length + ' sessões com resultados na app. Carrega em «Importar tudo».';
        };
        async function importOne(f) {
          const r = await fetch('/api/feedback/' + encodeURIComponent(f.id) + '/results', { headers: qh() }).catch(() => null);
          if (!r || !r.ok) return { ok: false, msg: '❌ ' + f.code + ': não consegui ler as respostas na app.' };
          const answers = (await r.json()).answers || [];
          const r2 = await fetch('/f-admin/import', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ form: f, answers, addComment: $('#qc').checked }) });
          const j = await r2.json().catch(() => ({}));
          return { ok: r2.ok, msg: r2.ok ? ('✅ ' + j.code + (j.already ? ' (já existia: as respostas ficaram como estavam)' : ' com ' + j.imported + ' respostas')) : ('❌ ' + f.code + ': ' + (j.error || 'Erro')) };
        }
        async function importResult(r) {
          const files = [];
          for (const [k, path] of [['grelha', '/csv?type=grelha'], ['detalhado', '/csv'], ['fichas', '/docx'], ['modelo', '/modelo']]) {
            const x = await fetch('/api/results/' + encodeURIComponent(r.id) + path, { headers: qh() }).catch(() => null);
            if (!x || !x.ok) continue;
            const y = await fetch('/f-admin/res/' + encodeURIComponent(r.id) + '/' + k, { method: 'PUT', body: await x.blob() });
            if (y.ok) files.push(k);
          }
          if (!files.length) return false;
          await fetch('/f-admin/res/' + encodeURIComponent(r.id) + '/meta', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...r, files }) });
          return true;
        }
        $('#qi').onclick = async () => {
          const f = qforms[+$('#qs').value]; if (!f) return $('#qm').textContent = 'Carrega primeiro em «Ver questionários».';
          const o = await importOne(f); $('#qm').textContent = o.msg;
          if (o.ok) setTimeout(() => location.reload(), 2000);
        };
        $('#qa').onclick = async () => {
          if (!qforms.length && !qres.length) return $('#qm').textContent = 'Carrega primeiro em «Ver questionários».';
          $('#qa').disabled = true; const log = [];
          for (const f of qforms) { $('#qm').textContent = 'A importar o questionário ' + f.code + '…'; log.push((await importOne(f)).msg); }
          let ok = 0, i = 0;
          for (const r of qres) { $('#qm').textContent = 'A copiar os resultados ' + (++i) + ' de ' + qres.length + '…'; if (await importResult(r)) ok++; }
          log.push('📚 ' + ok + ' de ' + qres.length + ' sessões copiadas');
          $('#qm').innerHTML = log.map(t => t.replace(/</g, '&lt;')).join('<br>') + '<br><b>Feito.</b> <a href="/f-admin">Atualizar a página</a>';
          $('#qa').disabled = false;
        };
        document.querySelectorAll('[data-t]').forEach(b => b.onclick = async () => { await fetch('/f-admin/' + b.dataset.t + '/' + b.dataset.c, { method: 'POST' }); location.reload(); });
      </script>`));
  }
  return html(shell('Não existe', '<p>Não existe.</p>'), 404);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const p = url.pathname;
    if (p === '/f-admin' || p.startsWith('/f-admin/')) return admin(req, env, url);
    let m = p.match(/^\/api\/f\/([^/]+)\/?$/);
    if (m) {
      const code = codeOf(decodeURIComponent(m[1]));
      const res = req.method === 'POST' ? await publicPost(req, env, code) : req.method === 'GET' ? await publicGet(env, code) : null;
      if (res) return res;
      return fetch(req);   // não está aqui: segue para a app no computador
    }
    m = p.match(/^\/f\/([^/]+)\/?$/);
    if (m && req.method === 'GET') {
      const code = codeOf(decodeURIComponent(m[1]));
      if (await getForm(env, code)) {
        if (codeOf(url.searchParams.get('c')) !== code) return Response.redirect(`${url.origin}/f/${code}?c=${code}`, 302);
        return html(PAGE);
      }
    }
    return fetch(req);
  },
};
