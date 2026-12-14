// ВСТАВЬТЕ свои значения (Project Settings → API). anon/publishable ключ публичный, это нормально.
const SUPABASE_URL = 'https://wczrfzfvxjuwnrznzfpy.supabase.co';
const SUPABASE_KEY = 'YOUR_ANON_KEYeyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6IndjenJmemZ2eGp1d25yem56ZnB5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcyMjI2ODAsImV4cCI6MjExMjc5ODY4MH0.HRyuaOY90LbGr0FYwCF1ApFR-PvjFHf2BX0U-LMCXkc';
const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const app = document.getElementById('app');
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const img = u => u ? `<img src="${esc(u)}" alt="">` : '';
const ICON = { single_choice: '🔘', matching: '🔗', open: '✏️' };
const rnd = n => crypto.getRandomValues(new Uint32Array(1))[0] % n;
const run = async q => { const { data, error } = await q; if (error) { alert(error.message); throw error; } return data; };
let channel;
const show = html => { app.innerHTML = html; };
function listen(table, filter, cb) {
  channel = db.channel('c' + Date.now())
    .on('postgres_changes', { event: '*', schema: 'public', table, filter }, cb)
    .subscribe(s => s === 'SUBSCRIBED' && cb()); // перечитываем, чтобы не пропустить события
}
const unlisten = () => { if (channel) db.removeChannel(channel); channel = null; };

function home() {
  unlisten();
  show(`<h1>⭐ Звёздный тест</h1><div class="card"><h2>Я ученик</h2>
  <input id="code" inputmode="numeric" maxlength="6" placeholder="Код из 6 цифр"><button id="go">Войти</button></div>
  <button id="t">Я учитель</button>`);
  $('go').onclick = enterCode; $('t').onclick = teacher;
}

/* ========== УЧЕНИК ========== */
let S; // { test, pid, name, answers, cur }
async function enterCode() {
  const code = $('code').value.trim();
  const { data: { session } } = await db.auth.getSession();
  if (!session) await run(db.auth.signInAnonymously());
  const info = await run(db.rpc('find_test', { p_code: code }));
  if (!info) return alert('Тест не найден или уже начался');
  show(`<div class="card"><h2>Кто ты?</h2><select id="n">${info.names.map(n => `<option>${esc(n)}</option>`).join('')}</select>
  <button id="j">Это я</button><p>Нет своего имени? Позови учителя.</p></div>`);
  $('j').onclick = async () => {
    await run(db.rpc('join_test', { p_test: info.id, p_name: $('n').value }));
    localStorage.setItem('testId', info.id);
    resume(info.id);
  };
}
async function resume(testId) {
  const { data: { user } } = await db.auth.getUser();
  if (!user) return home();
  const { data: p } = await db.from('participants').select().eq('test_id', testId).eq('user_id', user.id).maybeSingle();
  if (!p) { localStorage.removeItem('testId'); return home(); }
  if (p.status === 'submitted') return sent();
  let saved = {}; try { saved = JSON.parse(localStorage.getItem('a' + p.id)) || {}; } catch {}
  S = { pid: p.id, name: p.student_name, answers: saved, cur: 0, started: false };
  unlisten();
  listen('tests', `id=eq.${testId}`, async () => {
    S.test = await run(db.from('tests').select().eq('id', testId).single());
    if (S.test.status === 'waiting') return lobby();
    if (S.test.status === 'finished') return submit(true);
    if (!S.started) { S.started = true; question(); }
  });
}
function lobby() {
  show(`<div class="card"><h2>Привет, ${esc(S.name)}!</h2><p>Внимательно читайте вопросы. Вы можете просмотреть все вопросы, вернуться назад и изменить ответ. Нажмите «Сдать тест», когда будете готовы.</p>
  <p><b>⏳ Ожидание старта учителем. Максимум: 100 баллов</b></p></div>
  ${S.test.questions.map((q, i) => `<div class="card">${ICON[q.type]} ${i + 1}. ${esc(q.text)} <span class="star">⭐ +${q.points}</span></div>`).join('')}`);
}
function save(id, value) {
  if (value === '' ) delete S.answers[id]; else S.answers[id] = value;
  localStorage.setItem('a' + S.pid, JSON.stringify(S.answers));
  drawNav();
}
function drawNav() {
  const qs = S.test.questions, done = qs.filter(q => q.id in S.answers).length;
  $('nav').innerHTML = qs.map((q, i) => `<button data-i="${i}" class="${q.id in S.answers ? 'done' : ''} ${i === S.cur ? 'cur' : ''}">${i + 1}</button>`).join('')
    + `<progress max="${qs.length}" value="${done}"></progress><div>Отвечено ${done} из ${qs.length}. Максимум: 100 баллов</div>`;
  $('nav').querySelectorAll('button').forEach(b => b.onclick = () => { S.cur = +b.dataset.i; question(); });
}
function question() {
  const qs = S.test.questions, q = qs[S.cur], a = S.answers[q.id];
  let body = '';
  if (q.type === 'single_choice') body = q.options.map(o => `<label class="opt"><input type="radio" name="o" value="${o.id}" ${a === o.id ? 'checked' : ''}> ${o.id}. ${esc(o.t)}${img(o.img)}</label>`).join('');
  if (q.type === 'open') body = `<textarea id="txt" placeholder="Напиши ответ">${esc(a)}</textarea>`;
  if (q.type === 'matching') {
    const order = a || q.right.map(r => r.id);
    body = `<p>Перетащи карточки справа к паре слева.</p><div class="match"><div>${q.left.map(l => `<div>${esc(l.t)}${img(l.img)}</div>`).join('')}</div>
    <div class="right" id="right">${order.map(id => { const r = q.right[id]; return `<div data-id="${id}">↕ ${esc(r.t)}${img(r.img)}</div>`; }).join('')}</div></div><button id="keep">Порядок верный</button>`;
  }
  show(`<div class="nav" id="nav"></div><div class="card"><span class="star">⭐ За правильный ответ: ${q.points} баллов</span>
  <h2>${ICON[q.type]} ${esc(q.text)}</h2>${img(q.img)}${body}</div>
  <button id="prev">Назад</button><button id="next">Далее</button><button id="send">Сдать тест</button>`);
  drawNav();
  app.querySelectorAll('[name=o]').forEach(r => r.onchange = () => save(q.id, r.value));
  if ($('txt')) $('txt').oninput = e => save(q.id, e.target.value.trim() ? e.target.value : '');
  if ($('right')) {
    const keep = () => save(q.id, [...$('right').children].map(d => +d.dataset.id));
    new Sortable($('right'), { animation: 150, onEnd: keep }); $('keep').onclick = keep;
  }
  $('prev').onclick = () => { if (S.cur) { S.cur--; question(); } };
  $('next').onclick = () => { if (S.cur < qs.length - 1) { S.cur++; question(); } };
  $('send').onclick = () => confirm('Сдать тест? Изменить ответы будет нельзя.') && submit();
}
async function submit() {
  await run(db.rpc('submit_test', { p_pid: S.pid, p_answers: S.answers }));
  localStorage.removeItem('a' + S.pid);
  sent();
}
function sent() { unlisten(); localStorage.removeItem('testId'); show('<div class="card"><h2>🎉 Тест отправлен на проверку</h2></div>'); }

/* ========== УЧИТЕЛЬ ========== */
async function teacher() {
  unlisten();
  const { data: ok } = await db.rpc('is_teacher');
  if (!ok) {
    show(`<div class="card"><h2>Вход учителя</h2><input id="e" type="email" placeholder="Email"><input id="p" type="password" placeholder="Пароль"><button id="in">Войти</button></div>`);
    $('in').onclick = async () => { await run(db.auth.signInWithPassword({ email: $('e').value, password: $('p').value })); teacher(); };
    return;
  }
  const tests = await run(db.from('tests').select('id,access_code,status,created_at').order('created_at', { ascending: false }));
  show(`<div class="card"><h2>Новый тест</h2><p>Excel/CSV:</p><input type="file" id="f" accept=".xlsx,.xls,.csv">
  <p>или публичная Google Таблица:</p><input id="url" placeholder="Ссылка"><button id="load">Загрузить</button></div><div id="pre"></div>
  <h2>Мои тесты</h2>${tests.map(t => `<button data-id="${t.id}">${t.access_code} (${t.status})</button>`).join('')}`);
  $('f').onchange = async e => {
    const f = e.target.files[0];
    preview(f.name.endsWith('.csv') ? XLSX.read(await f.text(), { type: 'string' }) : XLSX.read(await f.arrayBuffer()));
  };
  $('load').onclick = async () => {
    const id = $('url').value.match(/\/d\/([\w-]+)/)?.[1];
    if (!id) return alert('Это не ссылка на Google Таблицу');
    const r = await fetch(`https://docs.google.com/spreadsheets/d/${id}/export?format=xlsx`).catch(() => null);
    if (!r?.ok) return alert('Не удалось скачать. Откройте доступ по ссылке или загрузите файл.');
    preview(XLSX.read(await r.arrayBuffer()));
  };
  app.querySelectorAll('[data-id]').forEach(b => b.onclick = () => room(b.dataset.id));
}
// Строки Excel → публичные вопросы + отдельные ключи ответов
function parse(rows) {
  const questions = [], keys = {};
  rows.forEach((r, n) => {
    const id = String(r.id), type = String(r.type).trim(), fail = m => { throw new Error(`Строка ${n + 2}: ${m}`); };
    if (!r.id || id in keys) fail('пустой или повторный id');
    if (!ICON[type]) fail('неизвестный type');
    const q = { id, type, text: r.question_text, img: r.question_image, points: Number(r.points) };
    if (!Number.isInteger(q.points) || q.points < 1) fail('points должно быть целым числом больше 0');
    if (type === 'single_choice') {
      q.options = ['a', 'b', 'c', 'd'].map(l => ({ id: l.toUpperCase(), t: r['option_' + l], img: r[`option_${l}_image`] })).filter(o => o.t !== '' && o.t != null || o.img);
      keys[id] = String(r.correct_answer).trim().toUpperCase();
      if (!q.options.some(o => o.id === keys[id])) fail('неверный correct_answer');
    } else if (type === 'matching') {
      const pairs = [1, 2, 3, 4, 5].map(i => ['left', 'right'].map(s => ({ t: r[`match_${s}_${i}`], img: r[`match_${s}_${i}_image`] })))
        .filter(p => p.every(x => x.t !== '' && x.t != null || x.img));
      if (pairs.length < 2) fail('нужно минимум 2 пары');
      const mix = pairs.map((_, i) => i);
      for (let i = mix.length - 1; i > 0; i--) { const j = rnd(i + 1); [mix[i], mix[j]] = [mix[j], mix[i]]; }
      q.left = pairs.map(p => p[0]);
      q.right = mix.map((orig, i) => ({ id: i, ...pairs[orig][1] }));
      keys[id] = pairs.map((_, i) => mix.indexOf(i));
    } else keys[id] = String(r.correct_answer);
    questions.push(q);
  });
  return { questions, keys };
}
function preview(wb) {
  let data;
  try { data = parse(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' })); } catch (e) { return alert(e.message); }
  $('pre').innerHTML = `<div class="card">${data.questions.map((q, i) => `<p>${ICON[q.type]} ${esc(q.text)} <input type="number" min="1" data-q="${i}" value="${q.points}" style="width:90px"></p>`).join('')}
  <h3 id="sum"></h3><textarea id="names" placeholder="Имена учеников через запятую или с новой строки"></textarea><button id="make">Создать тест</button></div>`;
  const inputs = [...$('pre').querySelectorAll('[data-q]')];
  const check = () => {
    inputs.forEach(x => data.questions[x.dataset.q].points = Number(x.value));
    const sum = data.questions.reduce((s, q) => s + q.points, 0);
    const good = sum === 100 && data.questions.every(q => Number.isInteger(q.points) && q.points > 0);
    $('sum').textContent = `Сумма: ${sum} из 100 ${good ? '✅' : '❌ исправьте баллы'}`;
    $('make').disabled = !good;
  };
  inputs.forEach(x => x.oninput = check); check();
  $('make').onclick = async () => {
    const names = [...new Set($('names').value.split(/[,\n]/).map(s => s.trim()).filter(Boolean))];
    if (!names.length) return alert('Добавьте учеников');
    $('make').disabled = true;
    const code = String(100000 + rnd(900000)); // при редком совпадении нажмите ещё раз
    const { data: id, error } = await db.rpc('create_test', { p_code: code, p_questions: data.questions, p_keys: data.keys, p_names: names });
    if (error) { $('make').disabled = false; return alert(error.message); }
    room(id);
  };
}
// Лобби и проверка работ
async function room(id) {
  unlisten();
  const t = await run(db.from('tests').select().eq('id', id).single());
  const { keys } = await run(db.from('test_keys').select().eq('test_id', id).single());
  show(`<button id="back">К тестам</button><div class="card"><div class="code">${t.access_code}</div><p id="st"></p>
  <button id="start">Старт теста</button><button id="stop">Завершить</button><button id="xl">Экспорт в Excel</button></div>
  <div class="card" id="people"></div><div id="works"></div>`);
  let status = t.status, answers = [];
  const buttons = () => { $('st').textContent = 'Статус: ' + status; $('start').disabled = status !== 'waiting'; $('stop').disabled = status !== 'started'; };
  buttons();
  const setStatus = async s => { await run(db.from('tests').update({ status: s }).eq('id', id)); status = s; buttons(); };
  $('start').onclick = () => setStatus('started'); $('stop').onclick = () => setStatus('finished');
  $('back').onclick = teacher;
  const people = async () => {
    const ps = await run(db.from('participants').select().eq('test_id', id).order('joined_at'));
    if (!$('people')) return;
    $('people').innerHTML = `<h3>Подключились: ${ps.length}</h3>` + ps.map(p => `<p>${p.status === 'submitted' ? '✅' : '🟢'} ${esc(p.student_name)} <button data-del="${p.id}" title="Удалить">✖</button></p>`).join('');
    $('people').querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { if (confirm('Удалить ученика и его ответы?')) { await run(db.from('participants').delete().eq('id', b.dataset.del)); people(); works(); } });
  };
  const view = (q, a) => a == null ? '(нет ответа)' : q.type === 'matching' ? a.map((r, i) => `${q.left[i].t || 'картинка ' + (i + 1)} → ${q.right[r]?.t || 'картинка'}`).join('; ') : String(a);
  const update = (a, values) => { Object.assign(a, values); return run(db.from('answers').update(values).eq('id', a.id)); };
  const works = async () => {
    answers = await run(db.from('answers').select().eq('test_id', id).order('student_name'));
    for (const a of answers) { // автопроверка закрытых вопросов
      const q = t.questions.find(q => q.id === a.question_id);
      if (q.type !== 'open' && a.score === null) await update(a, { score: JSON.stringify(a.answer_data) === JSON.stringify(keys[q.id]) ? q.points : 0 });
    }
    draw();
  };
  const draw = () => {
    if (!$('works')) return;
    const names = [...new Set(answers.map(a => a.student_name))];
    $('works').innerHTML = names.map(n => {
      const list = answers.filter(a => a.student_name === n);
      return `<details class="card"><summary><b>${esc(n)}: ${list.reduce((s, a) => s + Number(a.score || 0), 0)} / 100</b>${list.some(a => a.score === null) ? ' (есть непроверенные)' : ''}</summary>${t.questions.map(q => {
        const a = list.find(a => a.question_id === q.id); if (!a) return '';
        return `<hr><p>${esc(q.text)}<br>Ответ: <b>${esc(view(q, a.answer_data))}</b><br>Эталон: ${esc(view(q, keys[q.id]))}</p>
        Баллы: <input type="number" min="0" max="${q.points}" step="0.5" data-a="${a.id}" value="${a.score ?? ''}" style="width:90px"> из ${q.points}
        ${q.type === 'open' ? `<button data-ai="${a.id}">AI проверка</button>` : ''}<p>${esc(a.feedback)}</p>`;
      }).join('')}</details>`;
    }).join('');
    const find = x => answers.find(a => a.id === x);
    $('works').querySelectorAll('[data-a]').forEach(i => i.onchange = () => {
      const a = find(i.dataset.a), max = t.questions.find(q => q.id === a.question_id).points;
      update(a, { score: i.value === '' ? null : Math.min(max, Math.max(0, Number(i.value))) });
    });
    $('works').querySelectorAll('[data-ai]').forEach(b => b.onclick = async () => {
      const a = find(b.dataset.ai), q = t.questions.find(q => q.id === a.question_id);
      b.disabled = true;
      const r = await run(db.functions.invoke('grade-open-answer', { body: { question_text: q.text, correct_answer: keys[q.id], student_answer: a.answer_data || '' } }));
      const score = Math.round(r.score * q.points * 2) / 2;
      if (confirm(`AI предлагает ${score} из ${q.points}.\n${r.feedback}\nПринять?`)) { await update(a, { score, feedback: r.feedback }); draw(); }
      else b.disabled = false;
    });
  };
  $('xl').onclick = () => {
    const rows = answers.map(a => ({ Ученик: a.student_name, Вопрос: t.questions.find(q => q.id === a.question_id).text, Ответ: view(t.questions.find(q => q.id === a.question_id), a.answer_data), Баллы: a.score, Комментарий: a.feedback }));
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Результаты');
    XLSX.writeFile(wb, `results-${t.access_code}.xlsx`);
  };
  // participants меняется и при подключении, и при сдаче
  listen('participants', `test_id=eq.${id}`, () => { people(); works(); });
}
localStorage.getItem('testId') ? resume(localStorage.getItem('testId')) : home();
