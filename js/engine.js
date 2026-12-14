'use strict';
/* Кар'єра юриста — рушій гри. Усі персонажі та події вигадані. */

window.CASES = [];
window.CONSULTS = [];

const Game = (() => {
  const SAVE_KEY = 'kariera-yurysta-v1';
  const SKILLS = { law: 'Право', talk: 'Переконання', probe: 'Розслідування' };
  const SKILL_HINT = {
    law: 'знання законів і процесу',
    talk: 'переговори, допити, промови',
    probe: 'пошук доказів і деталей'
  };
  const RANKS = ['Стажист', 'Помічник юриста', 'Юрист', 'Старший юрист', 'Керівник практики', 'Партнер'];
  const SALARY = [9000, 14000, 20000, 28000, 38000, 52000];
  const LIVING = 8000;
  const SKILL_MAX = 6;
  const RESULT_NAME = { win: 'Перемога', settle: 'Компроміс', lose: 'Поразка' };

  let S = null;
  let lastRoll = null;
  let lastFx = null;

  const $ = (id) => document.getElementById(id);

  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    if (attrs) {
      for (const k in attrs) {
        const v = attrs[k];
        if (v == null || v === false) continue;
        if (k === 'class') e.className = v;
        else if (k === 'html') e.innerHTML = v;
        else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
        else e.setAttribute(k, v === true ? '' : v);
      }
    }
    for (const kid of kids.flat()) {
      if (kid == null || kid === false) continue;
      e.appendChild(typeof kid === 'string' || typeof kid === 'number' ? document.createTextNode(String(kid)) : kid);
    }
    return e;
  }

  function esc(s) {
    return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }

  // Текст сцени: абзаци через порожній рядок, *курсив*, **жирний**, "> " — пряма мова блоком.
  function gtxt(t) {
    return String(t == null ? '' : t).replace(/\{name\}/g, S ? S.name : '')
      .replace(/\{([^{}|]*)\|([^{}|]*)\}/g, (m, a, b) => (S && S.g === 'f' ? b : a));
  }

  function fmt(text) {
    let t = typeof text === 'function' ? text(S) : text;
    t = String(t || '').replace(/\{name\}/g, S ? S.name : '')
      .replace(/\{([^{}|]*)\|([^{}|]*)\}/g, (m, a, b) => (S && S.g === 'f' ? b : a));
    return t.split(/\n\s*\n/).map((p) => {
      let cls = '';
      p = p.trim();
      if (p.startsWith('> ')) { cls = ' class="speech"'; p = p.slice(2); }
      p = esc(p).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<i>$1</i>').replace(/\n/g, '<br>');
      return `<p${cls}>${p}</p>`;
    }).join('');
  }

  function money(n) {
    const sign = n < 0 ? '−' : '';
    return sign + Math.abs(Math.round(n)).toLocaleString('uk-UA').replace(/,/g, ' ') + ' ₴';
  }

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  // ---------- стан ----------
  function newState(name, bg, g) {
    const skills = { law: 2, talk: 2, probe: 2 };
    skills[bg] += 1;
    return {
      v: 1, name, bg, g: g || 'm',
      week: 1, money: 15000, rep: 10, stress: 10, ethics: 0,
      mentor: 0, rival: 0,
      skills, courses: { law: 0, talk: 0, probe: 0 },
      done: {}, flags: [], mail: [],
      consultsSeen: [], consultCount: 0,
      cur: null, view: 'hub', ending: null,
      history: []
    };
  }

  function save() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) { /* ignore */ } }
  function load() {
    try { const raw = localStorage.getItem(SAVE_KEY); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
  }
  function wipe() { try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ } }

  const hasFlag = (f) => S.flags.includes(f);
  const setFlag = (f) => { if (!hasFlag(f)) S.flags.push(f); };
  const casesDone = () => Object.keys(S.done).length;
  function rankIdx() {
    if (S.ending && S.ending.partner) return 5;
    const n = casesDone();
    return Math.min(4, Math.floor(n / 2));
  }
  const rankName = () => RANKS[rankIdx()];
  const caseById = (id) => window.CASES.find((c) => c.id === id);

  function mail(from, subject, text) {
    S.mail.unshift({ from, subject, text, week: S.week, read: false });
  }

  // ---------- ефекти ----------
  const FX_LABEL = {
    money: '₴', rep: 'Репутація', stress: 'Стрес', mentor: 'Ірина', rival: 'Артем',
    trust: 'Довіра клієнта', score: 'Позиція у справі', days: 'Дні'
  };

  function applyFx(fx, quiet) {
    if (!fx) return [];
    const out = [];
    for (const k in fx) {
      const v = fx[k];
      if (!v) continue;
      switch (k) {
        case 'money': S.money += v; break;
        case 'rep': S.rep = clamp(S.rep + v, 0, 100); break;
        case 'stress': S.stress = clamp(S.stress + v, 0, 100); break;
        case 'ethics': S.ethics += v; continue; // прихований показник
        case 'mentor': S.mentor += v; break;
        case 'rival': S.rival += v; break;
        case 'trust': if (S.cur) S.cur.trust += v; break;
        case 'score': if (S.cur) S.cur.score += v; break;
        case 'days': if (S.cur) S.cur.days = Math.max(0, S.cur.days + v); break;
        case 'skill': for (const s in v) S.skills[s] = clamp(S.skills[s] + v[s], 1, SKILL_MAX); continue;
        default: continue;
      }
      if (!quiet && FX_LABEL[k]) {
        const sign = v > 0 ? '+' : '−';
        const val = k === 'money' ? money(Math.abs(v)).replace('−', '') : Math.abs(v);
        out.push(`${FX_LABEL[k]} ${sign}${val}`);
      }
    }
    return out;
  }

  function toast(text) {
    const t = h('div', { class: 'toast' }, text);
    $('toasts').appendChild(t);
    setTimeout(() => t.remove(), 2700);
  }

  // ---------- час і гроші ----------
  function advanceWeeks(n) {
    for (let i = 0; i < n; i++) {
      S.week += 1;
      if (S.week % 4 === 1) payday();
    }
  }

  function payday() {
    const pay = SALARY[rankIdx()];
    S.money += pay - LIVING;
    if (S.money < 0) {
      S.stress = clamp(S.stress + 12, 0, 100);
      toast('Гроші на нулі: стрес росте');
    }
    S.history.push(`Тиждень ${S.week}: зарплата ${money(pay)}, оренда і життя ${money(LIVING)}`);
  }

  // ---------- перевірка навичок ----------
  function stressPenalty() { return S.stress >= 75 ? 2 : S.stress >= 50 ? 1 : 0; }

  function checkPreview(ch) {
    const c = ch.check;
    let bonus = 0;
    if (c.bonus) for (const b of c.bonus) if ((b.ev && hasEv(b.ev)) || (b.cf && S.cur && S.cur.cf.includes(b.cf)) || (b.flag && hasFlag(b.flag))) bonus += b.b;
    const base = S.skills[c.s] + bonus - stressPenalty();
    // шанс: total = base + d6 >= dc
    const need = c.dc - base;
    const chance = need <= 1 ? 100 : need > 6 ? 0 : Math.round(((7 - need) / 6) * 100);
    return { base, bonus, chance };
  }

  function rollCheck(ch) {
    const c = ch.check;
    const p = checkPreview(ch);
    const die = 1 + Math.floor(Math.random() * 6);
    const total = p.base + die;
    const ok = total >= c.dc;
    lastRoll = {
      ok,
      text: `${SKILLS[c.s]} ${S.skills[c.s]}` +
        (p.bonus ? ` + докази ${p.bonus}` : '') +
        (stressPenalty() ? ` − стрес ${stressPenalty()}` : '') +
        ` + 🎲 ${die} = ${total} проти ${c.dc}: ${ok ? 'вдалося' : 'не вдалося'}`
    };
    return ok;
  }

  // ---------- справа ----------
  const hasEv = (id) => !!(S.cur && S.cur.ev.includes(id));

  function meets(need) {
    if (!need) return { ok: true };
    const C = S.cur;
    if (need.ev) {
      const list = [].concat(need.ev);
      const miss = list.filter((e) => !hasEv(e));
      if (miss.length) {
        const kase = caseById(C.id);
        const names = miss.map((m) => (kase.evidence[m] ? kase.evidence[m][0] : m));
        return { ok: false, show: true, why: 'Потрібно: ' + names.join(', ') };
      }
    }
    if (need.anyEv) {
      const list = [].concat(need.anyEv);
      if (!list.some(hasEv)) {
        const kase = caseById(C.id);
        return { ok: false, show: true, why: 'Потрібно щось із: ' + list.map((m) => kase.evidence[m][0]).join(', ') };
      }
    }
    if (need.noEv && [].concat(need.noEv).some(hasEv)) return { ok: false };
    if (need.cf && ![].concat(need.cf).every((f) => C.cf.includes(f))) return { ok: false };
    if (need.nocf && [].concat(need.nocf).some((f) => C.cf.includes(f))) return { ok: false };
    if (need.flag && ![].concat(need.flag).every(hasFlag)) return { ok: false };
    if (need.noflag && [].concat(need.noflag).some(hasFlag)) return { ok: false };
    if (need.trust != null && C.trust < need.trust) return { ok: false, show: true, why: `Потрібна довіра клієнта ${need.trust}+` };
    if (need.score != null && C.score < need.score) return { ok: false };
    if (need.money != null && S.money < need.money) return { ok: false, show: true, why: `Потрібно ${money(need.money)}` };
    if (need.rep != null && S.rep < need.rep) return { ok: false, show: true, why: `Потрібна репутація ${need.rep}+` };
    if (need.mentor != null && S.mentor < need.mentor) return { ok: false };
    if (need.rival != null && S.rival < need.rival) return { ok: false };
    if (need.ethicsMin != null && S.ethics < need.ethicsMin) return { ok: false };
    if (need.ethicsMax != null && S.ethics > need.ethicsMax) return { ok: false };
    if (need.skill) {
      for (const s in need.skill) if (S.skills[s] < need.skill[s]) return { ok: false, show: true, why: `Потрібно: ${SKILLS[s]} ${need.skill[s]}+` };
    }
    if (need.fn && !need.fn(S)) return { ok: false };
    return { ok: true };
  }

  function startCase(id) {
    const kase = caseById(id);
    S.cur = { id, scene: kase.start || 'start', score: 0, trust: kase.trust || 0, days: kase.days || 0, ev: [], cf: [], used: [] };
    S.view = 'case';
    lastRoll = null; lastFx = null;
    if (kase.onStart) kase.onStart(S);
    enterScene(S.cur.scene, true);
  }

  function enterScene(id, first) {
    const kase = caseById(S.cur.id);
    if (id === '@verdict') {
      const v = kase.verdict.find((x) => S.cur.score >= x.min);
      id = v.go;
    }
    const sc = kase.scenes[id];
    if (!sc) { console.error('Немає сцени', id); return; }
    S.cur.scene = id;
    if (sc.fx && !S.cur.used.includes('@' + id)) {
      S.cur.used.push('@' + id);
      const got = applyFx(sc.fx);
      if (got.length) lastFx = (lastFx || []).concat(got);
    }
    if (sc.ev) for (const e of [].concat(sc.ev)) addEv(e);
    if (sc.cf) for (const f of [].concat(sc.cf)) if (!S.cur.cf.includes(f)) S.cur.cf.push(f);
    if (sc.flag) for (const f of [].concat(sc.flag)) setFlag(f);
    save();
    render();
  }

  function addEv(e) {
    if (!S.cur.ev.includes(e)) {
      S.cur.ev.push(e);
      const kase = caseById(S.cur.id);
      if (kase.evidence[e]) toast('📎 Новий доказ: ' + gtxt(kase.evidence[e][0]));
    }
  }

  function choose(ch, idx) {
    const C = S.cur;
    const kase = caseById(C.id);
    lastRoll = null; lastFx = null;
    if (ch.once) C.used.push(C.scene + '#' + idx);
    let fx = [];
    if (ch.cost) fx = fx.concat(applyFx({ days: -ch.cost }));
    fx = fx.concat(applyFx(ch.fx));
    if (ch.ethics) S.ethics += ch.ethics;
    if (ch.ev) for (const e of [].concat(ch.ev)) addEv(e);
    if (ch.cf) for (const f of [].concat(ch.cf)) if (!C.cf.includes(f)) C.cf.push(f);
    if (ch.flag) for (const f of [].concat(ch.flag)) setFlag(f);
    let next = ch.go;
    if (ch.check) {
      const ok = rollCheck(ch);
      next = ok ? ch.check.ok : ch.check.no;
      fx = fx.concat(applyFx(ok ? ch.check.okFx : ch.check.noFx));
      if (ok && ch.check.okEv) for (const e of [].concat(ch.check.okEv)) addEv(e);
      if (ok && ch.check.okCf) for (const f of [].concat(ch.check.okCf)) if (!C.cf.includes(f)) C.cf.push(f);
      if (!ok && ch.check.noCf) for (const f of [].concat(ch.check.noCf)) if (!C.cf.includes(f)) C.cf.push(f);
    }
    lastFx = fx.length ? fx : null;
    // Якщо закінчились дні, а сцена — хаб розслідування, переходимо до суду
    const sc = kase.scenes[next];
    if (sc && sc.hub && C.days <= 0 && kase.outOfTime) next = kase.outOfTime;
    enterScene(next);
  }

  function finishCase(result) {
    const kase = caseById(S.cur.id);
    const o = kase.outcomes[result];
    const summaryText = typeof o.text === 'function' ? o.text(S, S.cur) : o.text;
    const got = applyFx({ money: o.money || 0, rep: o.rep || 0, stress: o.stress || 0, mentor: o.mentor || 0, rival: o.rival || 0 }, true);
    if (o.ethics) S.ethics += o.ethics;
    if (o.flag) for (const f of [].concat(o.flag)) setFlag(f);
    S.done[kase.id] = { result, week: S.week, title: kase.title };
    const before = rankIdx();
    advanceWeeks(kase.weeks || 2);
    if (o.mail) for (const m of o.mail) mail(m[0], m[1], m[2]);
    if (kase.after) kase.after(S, result);
    S.cur = null;
    S.view = 'summary';
    S.summary = { id: kase.id, result, title: o.title, text: summaryText, money: o.money || 0, rep: o.rep || 0, stress: o.stress || 0, rankUp: rankIdx() > before ? rankName() : null };
    void got;
    save();
    render();
  }

  // ---------- рендер ----------
  function updateBar() {
    const show = S && S.view !== 'title' && S.view !== 'new';
    $('bar').classList.toggle('hidden', !show);
    $('dock').classList.toggle('hidden', !show);
    if (!show) return;
    $('st-week').innerHTML = `Тиждень<b>${S.week}</b>`;
    $('st-money').innerHTML = `Гроші<b>${money(S.money)}</b>`;
    $('st-money').classList.toggle('warn', S.money < 0);
    $('st-rep').innerHTML = `Репутація<b>${S.rep}</b>`;
    $('st-stress').innerHTML = `Стрес<b>${S.stress}</b>`;
    $('st-stress').classList.toggle('warn', S.stress >= 50);
    $('btn-case').disabled = !S.cur;
    const unread = S.mail.filter((m) => !m.read).length;
    $('btn-me').innerHTML = '👤 Я';
    $('btn-menu').innerHTML = '☰ Меню' + (unread && S.view !== 'case' ? '<span class="dot"></span>' : '');
  }

  function render() {
    const scr = $('screen');
    scr.innerHTML = '';
    let view;
    if (!S) view = titleView();
    else if (S.view === 'new') view = newGameView();
    else if (S.view === 'case' && S.cur) view = caseView();
    else if (S.view === 'summary') view = summaryView();
    else if (S.view === 'ending') view = endingView();
    else if (S.view === 'mail') view = mailView();
    else if (S.view === 'study') view = studyView();
    else if (S.view === 'consult') view = consultView();
    else view = hubView();
    view.classList.add('fade');
    scr.appendChild(view);
    updateBar();
    window.scrollTo(0, 0);
  }

  function choiceBtn(label, onclick, cls, tag) {
    return h('button', { class: 'choice ' + (cls || ''), onclick }, typeof label === 'string' ? gtxt(label) : label, tag ? h('div', { class: 'tag' }, tag) : null);
  }

  // Титульний екран
  const AGE_KEY = 'kariera-yurysta-21';
  function ageOk() { try { return localStorage.getItem(AGE_KEY) === '1'; } catch (e) { return false; } }

  function ageGateView() {
    const card = h('div', { class: 'card' },
      h('div', { class: 'kicker' }, '21+'),
      h('h2', null, 'Перш ніж почати'),
      h('div', { html: fmt('Ця гра для дорослих. У ній є домашнє насильство, вбивства, катування, справи про сексуальне насильство, погрози, шантаж і жорстокі моральні вибори. Сцен самого сексуального насильства в грі немає, але про нього говорять у справах прямо.\n\nУсі персонажі, компанії та події вигадані. Гра не є юридичною консультацією.') })
    );
    const box = h('div', { class: 'choices' });
    box.appendChild(choiceBtn('Мені 21+, продовжити', () => {
      try { localStorage.setItem(AGE_KEY, '1'); } catch (e) { /* ignore */ }
      render();
    }, 'gold'));
    card.appendChild(box);
    return h('div', null, card);
  }

  function titleView() {
    if (!ageOk()) return ageGateView();
    const saved = load();
    const wrap = h('div', null,
      h('div', { class: 'title' },
        h('div', { class: 'logo' }, '⚖️'),
        h('h1', null, "Кар'єра юриста"),
        h('p', null, 'Від стажиста до партнера. Справи, після яких не спиться, сотня рішень і одне сумління. 21+')
      )
    );
    const box = h('div', { class: 'choices' });
    if (saved && !saved.ending) {
      box.appendChild(choiceBtn('Продовжити', () => { S = saved; if (S.view === 'new') S.view = 'hub'; render(); }, 'gold',
        `${saved.name} · ${RANKS[Math.min(4, Math.floor(Object.keys(saved.done).length / 2))]} · тиждень ${saved.week}`));
    }
    box.appendChild(choiceBtn('Нова гра', () => {
      if (saved && !saved.ending && !confirm('Почати заново? Поточне проходження зітреться.')) return;
      S = { view: 'new' };
      render();
    }, saved && !saved.ending ? 'ghost' : 'gold'));
    box.appendChild(choiceBtn('Як грати', () => openSheet(helpHtml()), 'ghost'));
    wrap.appendChild(box);
    return wrap;
  }

  function newGameView() {
    let bg = 'law';
    let g = 'm';
    const input = h('input', { type: 'text', maxlength: 24, placeholder: "Ім'я героя", autocomplete: 'off' });
    const bgs = [
      ['law', 'Відмінник', 'Знаєш кодекси майже напам’ять. Право +1.'],
      ['talk', 'Говорун', 'Вмієш домовитися з ким завгодно. Переконання +1.'],
      ['probe', 'Нишпорка', 'Помічаєш те, що інші пропускають. Розслідування +1.']
    ];
    const list = h('div', { class: 'choices' });
    const btns = bgs.map(([id, name, desc]) => {
      const b = choiceBtn(name, () => { bg = id; btns.forEach((x) => x.classList.remove('main')); b.classList.add('main'); }, id === 'law' ? 'main' : '', desc);
      list.appendChild(b);
      return b;
    });
    const gbox = h('div', { class: 'grid2', style: 'margin-bottom:14px' });
    const gb = [['m', 'Він'], ['f', 'Вона']].map(([id, label]) => {
      const b = choiceBtn(label, () => { g = id; gb.forEach((x) => x.classList.remove('main')); b.classList.add('main'); }, id === 'm' ? 'main' : '');
      gbox.appendChild(b);
      return b;
    });
    return h('div', null,
      h('div', { class: 'card' },
        h('div', { class: 'kicker' }, 'Новий стажист'),
        h('h2', null, 'Перший день у бюро «Терези»'),
        h('p', null, 'Як тебе звати?'),
        input,
        h('p', null, 'Як до тебе звертатися?'),
        gbox,
        h('p', null, 'Твоя сильна сторона:'),
        list,
        h('div', { class: 'choices', style: 'margin-top:16px' },
          choiceBtn('Почати', () => {
            const name = (input.value || '').trim() || 'Стажист';
            S = newState(name, bg, g);
            S.view = 'intro';
            startIntro();
          }, 'gold'))
      )
    );
  }

  function startIntro() {
    mail('Ірина Марченко', 'Ласкаво просимо',
      `Вітаю в «Терезах», ${S.name}.\n\nМоє правило просте: клієнт може помилятися, суд може помилятися, а ти не маєш права. Перевіряй кожен папірець.\n\nПерша справа вже на твоєму столі.\n\nІ.М.`);
    S.view = 'hub';
    S.introShown = false;
    save();
    render();
  }

  function hubView() {
    if (S.stress >= 100) return burnoutView();
    const wrap = h('div');
    if (!S.introShown) {
      S.introShown = true; save();
      wrap.appendChild(h('div', { class: 'card', html:
        `<div class="kicker">Київ, понеділок, 8:40</div><h2>Бюро «Терези»</h2>` + fmt(
          `Скляні двері, запах кави і паперу. На ресепшені тобі видають бейдж із написом **«${S.name}, {стажист|стажистка}»**.\n\nПартнерка бюро **Ірина Марченко** коротко киває: вона бере в команду одного стажиста на рік, і кожен, хто не тягне, іде через місяць.\n\nЗа сусіднім столом сидить **Артем Гнатюк**, другий стажист. Він посміхається так, ніби вже виграв.\n\n> Тут кожна справа рахується. Подивимося, на що ти {здатен|здатна}.`) }));
    }
    const next = window.CASES.find((c) => !S.done[c.id]);
    const hubCard = h('div', { class: 'card' },
      h('div', { class: 'kicker' }, `${rankName()} · тиждень ${S.week}`),
      h('h2', null, 'Твій стіл у бюро')
    );
    if (next) {
      hubCard.appendChild(h('div', { html: `<p class="muted">Справа ${next.n} з ${window.CASES.length}</p><h3>${esc(next.title)}</h3>` + fmt(next.summary) +
        `<p class="muted">Клієнт: ${esc(next.client)} · займе близько ${next.weeks} тиж.</p>` }));
      hubCard.appendChild(h('div', { class: 'choices' }, choiceBtn('Взяти справу', () => startCase(next.id), 'gold')));
    } else {
      hubCard.appendChild(h('p', null, 'Усі справи закрито.'));
    }
    wrap.appendChild(hubCard);

    const unread = S.mail.filter((m) => !m.read).length;
    const acts = h('div', { class: 'card' },
      h('div', { class: 'kicker' }, 'Між справами'),
      h('div', { class: 'choices' },
        choiceBtn('☕ Прийняти консультацію', () => startConsult(), '', 'Тиждень · трохи грошей і репутації, але й стрес'),
        choiceBtn('📚 Навчання', () => { S.view = 'study'; render(); }, '', 'Курси покращують навички'),
        choiceBtn('🌲 Відпочити', () => rest(), '', `Тиждень · стрес −30 · ${money(2000)}`),
        choiceBtn('✉️ Пошта' + (unread ? ` (${unread})` : ''), () => { S.view = 'mail'; render(); }, '')
      )
    );
    wrap.appendChild(acts);
    return wrap;
  }

  function burnoutView() {
    return h('div', { class: 'card' },
      h('div', { class: 'kicker' }, 'Стрес 100'),
      h('h2', null, 'Вигорання'),
      h('div', { html: fmt('Зранку ти не можеш змусити себе встати. Телефон розривається, а ти дивишся в стелю.\n\nЛікар каже прямо: два тижні без роботи. Ірина пише сухо: «Відновлюйся. Справи почекають, але клієнти пам’ятають».') }),
      h('div', { class: 'choices' }, choiceBtn('Взяти лікарняний (2 тижні, репутація −5)', () => {
        advanceWeeks(2); S.stress = 40; S.rep = clamp(S.rep - 5, 0, 100); save(); render();
      }, 'gold'))
    );
  }

  function rest() {
    S.money -= 2000;
    S.stress = clamp(S.stress - 30, 0, 100);
    advanceWeeks(1);
    const spots = ['Карпати', 'дача батьків', 'Одеса', 'Чернігів', 'Шацькі озера', 'просто вдома з серіалами'];
    toast('Відпочинок: ' + spots[Math.floor(Math.random() * spots.length)] + '. Стрес −30');
    save(); render();
  }

  function studyView() {
    const card = h('div', { class: 'card' },
      h('div', { class: 'kicker' }, 'Навчання'),
      h('h2', null, 'Курси та тренінги'),
      h('p', { class: 'muted' }, 'Кожен курс займає тиждень і додає 1 до навички (максимум 6).')
    );
    const names = { law: 'Курс з процесуального права', talk: 'Тренінг з переговорів', probe: 'Курс з розслідувань і доказів' };
    const box = h('div', { class: 'choices' });
    for (const s of Object.keys(SKILLS)) {
      const price = 5000 + 4000 * S.courses[s];
      const maxed = S.skills[s] >= SKILL_MAX;
      const b = choiceBtn(`${names[s]}`, () => {
        if (S.money < price) { toast('Не вистачає грошей'); return; }
        S.money -= price; S.courses[s] += 1; S.skills[s] += 1; S.stress = clamp(S.stress + 5, 0, 100);
        advanceWeeks(1); toast(`${SKILLS[s]} +1`); S.view = 'hub'; save(); render();
      }, '', maxed ? `${SKILLS[s]} уже ${SKILL_MAX}` : `${SKILLS[s]} ${S.skills[s]} → ${S.skills[s] + 1} · ${money(price)} · ${SKILL_HINT[s]}`);
      if (maxed || S.money < price) b.disabled = true;
      box.appendChild(b);
    }
    box.appendChild(choiceBtn('Назад', () => { S.view = 'hub'; render(); }, 'ghost'));
    card.appendChild(box);
    return card;
  }

  function mailView() {
    const card = h('div', { class: 'card' }, h('div', { class: 'kicker' }, 'Пошта'), h('h2', null, 'Вхідні'));
    if (!S.mail.length) card.appendChild(h('p', null, 'Порожньо.'));
    const ul = h('ul', { class: 'list' });
    S.mail.forEach((m) => {
      ul.appendChild(h('li', null,
        h('button', { class: 'choice', onclick: () => { m.read = true; save(); openSheet(`<div class="kicker">Тиждень ${m.week} · від: ${esc(m.from)}</div><h2>${esc(m.subject)}</h2>` + fmt(m.text)); render(); } },
          (m.read ? '' : '● ') + m.subject, h('div', { class: 'tag' }, m.from))));
    });
    card.appendChild(ul);
    card.appendChild(h('div', { class: 'choices', style: 'margin-top:10px' }, choiceBtn('Назад', () => { S.view = 'hub'; render(); }, 'ghost')));
    return card;
  }

  function caseView() {
    const kase = caseById(S.cur.id);
    const sc = kase.scenes[S.cur.scene];
    const card = h('div', { class: 'card' });
    card.appendChild(h('div', { class: 'kicker' }, `Справа ${kase.n} · ${kase.title}` + (kase.days ? ` · днів до суду: ${S.cur.days}` : '')));
    if (lastRoll) card.appendChild(h('div', { class: 'roll ' + (lastRoll.ok ? 'ok' : 'no') }, '🎲 ' + lastRoll.text));
    if (lastFx && lastFx.length) card.appendChild(h('div', { class: 'fxline' }, lastFx.join(' · ')));
    if (sc.title) card.appendChild(h('h2', null, typeof sc.title === 'function' ? sc.title(S) : sc.title));
    card.appendChild(h('div', { html: fmt(sc.text) }));
    const box = h('div', { class: 'choices' });
    if (sc.end) {
      box.appendChild(choiceBtn('Закрити справу', () => finishCase(sc.end), 'gold'));
    } else {
      let shown = 0;
      (sc.choices || []).forEach((ch, i) => {
        if (ch.once && S.cur.used.includes(S.cur.scene + '#' + i)) return;
        const m = meets(ch.need);
        if (!m.ok && !m.show) return;
        let tag = [];
        if (ch.cost) tag.push(`⏳ ${ch.cost} дн.`);
        if (ch.check) {
          const p = checkPreview(ch);
          tag.push(`🎲 ${SKILLS[ch.check.s]} · шанс ${p.chance}%`);
        }
        let disabled = !m.ok;
        if (ch.cost && S.cur.days < ch.cost) { disabled = true; tag.push('немає часу'); }
        if (!m.ok) tag.push(m.why);
        const b = choiceBtn(typeof ch.t === 'function' ? ch.t(S) : ch.t, () => choose(ch, i), ch.main ? 'main' : '', tag.join(' · ') || null);
        if (ch.check) b.querySelector('.tag').classList.add('check');
        if (disabled) b.disabled = true;
        box.appendChild(b);
        if (!disabled) shown++;
      });
      if (!shown) {
        // запобіжник: якщо всі варіанти недоступні
        const fb = sc.fallback || kase.outOfTime;
        if (fb) box.appendChild(choiceBtn('Далі', () => { lastRoll = null; lastFx = null; enterScene(fb); }, 'main'));
      }
    }
    card.appendChild(box);
    return card;
  }

  function summaryView() {
    const sm = S.summary;
    const card = h('div', { class: 'card' },
      h('div', { class: 'kicker' }, 'Справу закрито'),
      h('h2', null, `${RESULT_NAME[sm.result]}: ${sm.title}`),
      h('div', { html: fmt(sm.text) }),
      h('p', { class: 'muted' }, [
        sm.money ? `Гонорар і премія: ${money(sm.money)}` : null,
        sm.rep ? `Репутація ${sm.rep > 0 ? '+' : '−'}${Math.abs(sm.rep)}` : null,
        sm.stress ? `Стрес ${sm.stress > 0 ? '+' : '−'}${Math.abs(sm.stress)}` : null
      ].filter(Boolean).join(' · '))
    );
    if (sm.rankUp) card.appendChild(h('p', null, h('b', null, `🎉 Нова посада: ${sm.rankUp}`)));
    const isLast = !window.CASES.find((c) => !S.done[c.id]);
    card.appendChild(h('div', { class: 'choices' }, choiceBtn(isLast ? 'Що далі?' : 'Повернутися в бюро', () => {
      S.summary = null;
      if (isLast) { S.ending = computeEnding(); S.view = 'ending'; } else S.view = 'hub';
      save(); render();
    }, 'gold')));
    return card;
  }

  // ---------- консультації ----------
  function startConsult() {
    const pool = window.CONSULTS.filter((c) => !S.consultsSeen.includes(c.id) && (!c.minCases || casesDone() >= c.minCases));
    const list = pool.length ? pool : window.CONSULTS.filter((c) => !c.minCases || casesDone() >= c.minCases);
    if (!pool.length) S.consultsSeen = [];
    const c = list[Math.floor(Math.random() * list.length)];
    if (!c) { toast('Поки немає відвідувачів'); return; }
    S.consult = { id: c.id, step: 'start' };
    S.consultsSeen.push(c.id);
    S.consultCount += 1;
    S.view = 'consult';
    lastRoll = null; lastFx = null;
    save(); render();
  }

  function consultView() {
    const c = window.CONSULTS.find((x) => x.id === S.consult.id);
    const st = c.steps[S.consult.step];
    const card = h('div', { class: 'card' }, h('div', { class: 'kicker' }, 'Консультація · ' + c.who));
    if (lastRoll) card.appendChild(h('div', { class: 'roll ' + (lastRoll.ok ? 'ok' : 'no') }, '🎲 ' + lastRoll.text));
    if (lastFx && lastFx.length) card.appendChild(h('div', { class: 'fxline' }, lastFx.join(' · ')));
    if (st.title) card.appendChild(h('h2', null, st.title));
    card.appendChild(h('div', { html: fmt(st.text) }));
    const box = h('div', { class: 'choices' });
    if (st.end) {
      box.appendChild(choiceBtn('До бюро', () => {
        S.consult = null; lastRoll = null; lastFx = null; advanceWeeks(1); S.view = 'hub'; save(); render();
      }, 'gold'));
    } else {
      st.choices.forEach((ch) => {
        const tag = [];
        if (ch.check) {
          const fake = { check: ch.check };
          tag.push(`🎲 ${SKILLS[ch.check.s]} · шанс ${checkPreview(fake).chance}%`);
        }
        box.appendChild(choiceBtn(ch.t, () => {
          lastRoll = null;
          let fx = applyFx(ch.fx);
          let next = ch.go;
          if (ch.ethics) S.ethics += ch.ethics;
          if (ch.check) {
            const ok = rollCheck({ check: ch.check });
            next = ok ? ch.check.ok : ch.check.no;
            fx = fx.concat(applyFx(ok ? ch.check.okFx : ch.check.noFx));
          }
          lastFx = fx.length ? fx : null;
          S.consult.step = next; save(); render();
        }, '', tag.join(' · ') || null));
      });
    }
    card.appendChild(box);
    return card;
  }

  // ---------- фінал ----------
  function computeEnding() {
    const final = S.done.c10 ? S.done.c10.result : 'lose';
    const wins = Object.values(S.done).filter((d) => d.result === 'win').length;
    const e = { wins, final };
    if (S.ethics <= -10) {
      e.id = 'disbar';
      e.title = 'Дисциплінарна комісія';
      e.text = 'Минуле наздоганяє. Скарга за скаргою, і зрештою кваліфікаційно-дисциплінарна комісія розглядає твою справу. Усі ті «маленькі компроміси» складаються в одну велику картину.\n\nТи {виграв|виграла} чимало справ, але право займатися професією зупинено. Ірина не приходить на засідання.\n\nКажуть, ти тепер консультуєш «неофіційно». Гроші є. Спокою немає.';
    } else if (final === 'win' && S.rep >= 65 && S.mentor >= 4) {
      e.id = 'partner'; e.partner = true;
      e.title = S.ethics >= 4 ? 'Партнер із чистими руками' : 'Партнер «Терезів»';
      e.text = S.ethics >= 4
        ? 'Голосування партнерів одностайне. Ірина особисто вішає нову табличку на твої двері.\n\n> Я брала тебе як ризик. {Ти став тим|Ти стала тією}, на кого я б залишила бюро.\n\nТи {пройшов|пройшла} шлях від стажиста до партнера і жодного разу не {продав|продала} сумління. У цьому місті таких юристів знають на ім’я.'
        : 'Голосування партнерів закінчується з перевагою в один голос. Табличка на дверях нова, а погляд Ірини трохи насторожений.\n\nТи партнер. Ти вмієш вигравати. Деякі рішення по дорозі ти б зараз {ухвалив|ухвалила} інакше, але переможців рідко питають.';
    } else if (S.rep >= 55 && S.money >= 60000) {
      e.id = 'own';
      e.title = 'Власна практика';
      e.text = 'Партнерство тобі не пропонують, але це вже й не потрібно. У тебе є ім’я, клієнти та гроші на перший рік.\n\nТи орендуєш невеликий офіс на Подолі й вішаєш свою табличку. Частина клієнтів «Терезів» переходить слідом за тобою. Ірина надсилає орхідею з листівкою: «Не підведи професію».';
    } else if (S.rep >= 35) {
      e.id = 'senior';
      e.title = 'Надійний юрист';
      e.text = 'Партнером ти поки не став, але в бюро тебе цінують. Тобі доручають складні справи, стажисти приходять по пораду.\n\nКар’єра не стрімка, зате міцна. І, можливо, наступного року голосування буде іншим.';
    } else {
      e.id = 'leave';
      e.title = 'Інша дорога';
      e.text = 'Рік у «Терезах» був важким. Ти багато чого {навчився|навчилася}, але розумієш, що судова практика не для тебе.\n\nТи переходиш у юридичний відділ IT-компанії: спокійніше, передбачуваніше, і ніхто не дзвонить о другій ночі. Іноді ти сумуєш за запахом залу суду.';
    }
    if (window.STORY && window.STORY.epilogue) {
      const ep = window.STORY.epilogue(S);
      if (ep) e.text += '\n\n**Що було далі**\n\n' + ep;
    }
    return e;
  }

  function endingView() {
    const e = S.ending;
    const rows = window.CASES.map((c) => {
      const d = S.done[c.id];
      return `<li>${esc(c.n + '. ' + c.title)} <span class="badge ${d ? d.result : ''}">${d ? RESULT_NAME[d.result] : '—'}</span></li>`;
    }).join('');
    const eth = S.ethics >= 4 ? 'бездоганна' : S.ethics >= 1 ? 'чесна' : S.ethics >= -2 ? 'гнучка' : 'сумнівна';
    return h('div', null,
      h('div', { class: 'card' },
        h('div', { class: 'kicker' }, `Фінал · тиждень ${S.week}`),
        h('h2', null, e.title),
        h('div', { html: fmt(e.text) })
      ),
      h('div', { class: 'card', html:
        `<h3>Підсумки ${esc(S.name)}</h3><p class="muted">Перемог: ${e.wins} з ${window.CASES.length} · репутація ${S.rep} · гроші ${money(S.money)} · стрес ${S.stress} · професійна етика: ${eth}</p><ul class="list">${rows}</ul>` }),
      h('div', { class: 'choices' },
        choiceBtn('Почати нову кар’єру', () => { wipe(); S = null; render(); }, 'gold'),
        choiceBtn('Як отримати інші фінали?', () => openSheet(endingsHelp()), 'ghost'))
    );
  }

  function endingsHelp() {
    return '<h2>Фінали</h2>' + fmt('У грі п’ять фіналів. Вони залежать від результату останньої справи, репутації, грошей, стосунків з Іриною і того, наскільки чесно ти {працював|працювала}.\n\nСпробуй пройти інакше: інший характер героя, інші рішення в моральних дилемах, інші докази.');
  }

  // ---------- аркуші ----------
  function openSheet(html) {
    $('sheet-body').innerHTML = html;
    $('sheet').classList.remove('hidden');
  }
  function closeSheet() { $('sheet').classList.add('hidden'); }

  function caseSheet() {
    if (!S.cur) return;
    const kase = caseById(S.cur.id);
    const evs = S.cur.ev.map((e) => kase.evidence[e] ? `<li><span class="ev-name">${esc(gtxt(kase.evidence[e][0]))}</span><br><span class="muted">${esc(gtxt(kase.evidence[e][1]))}</span></li>` : '').join('');
    openSheet(
      `<div class="kicker">Справа ${kase.n}</div><h2>${esc(kase.title)}</h2>` + fmt(kase.brief || kase.summary) +
      `<div class="grid2"><div>Довіра клієнта<br><b>${S.cur.trust}</b></div><div>Позиція у справі<br><b>${S.cur.score}</b></div></div>` +
      (kase.days ? `<p class="muted" style="margin-top:10px">Днів до суду: ${S.cur.days}</p>` : '') +
      `<h3 style="margin-top:14px">Матеріали справи</h3>` + (evs ? `<ul class="list">${evs}</ul>` : '<p class="muted">Поки порожньо. Шукай докази.</p>')
    );
  }

  function meSheet() {
    const sk = Object.keys(SKILLS).map((s) => `<div>${SKILLS[s]} <b>${S.skills[s]}</b><div class="meter"><i style="width:${S.skills[s] / SKILL_MAX * 100}%"></i></div></div>`).join('');
    const rel = (v, good, mid, bad) => v >= 4 ? good : v >= 0 ? mid : bad;
    const doneList = window.CASES.filter((c) => S.done[c.id]).map((c) => `<li>${esc(c.n + '. ' + c.title)} <span class="badge ${S.done[c.id].result}">${RESULT_NAME[S.done[c.id].result]}</span></li>`).join('');
    openSheet(
      `<div class="kicker">${esc(rankName())}</div><h2>${esc(S.name)}</h2>` +
      `<div class="grid2">${sk}<div>Стрес <b>${S.stress}</b><div class="meter stress"><i style="width:${S.stress}%"></i></div></div></div>` +
      `<p class="muted">Стрес від 50 знижує шанси перевірок на 1, від 75 на 2.</p>` +
      `<h3>Люди</h3><ul class="list">` +
      `<li><b>Ірина Марченко</b>, партнерка: ${rel(S.mentor, 'вірить у тебе', 'придивляється', 'незадоволена')}</li>` +
      `<li><b>Артем Гнатюк</b>, стажист: ${rel(S.rival, 'друг і союзник', 'суперник', 'ворог')}</li></ul>` +
      `<h3>Закриті справи</h3>` + (doneList ? `<ul class="list">${doneList}</ul>` : '<p class="muted">Ще жодної.</p>') +
      `<p class="muted">Зарплата раз на 4 тижні: ${money(SALARY[rankIdx()])}. Оренда і життя: ${money(LIVING)}.</p>`
    );
  }

  function menuSheet() {
    openSheet('<h2>Меню</h2>' + fmt('Гра зберігається автоматично в цьому браузері після кожного кроку.'));
    const body = $('sheet-body');
    const box = h('div', { class: 'choices' },
      S.view !== 'case' ? choiceBtn('✉️ Пошта', () => { closeSheet(); S.view = 'mail'; render(); }) : null,
      choiceBtn('Як грати', () => openSheet(helpHtml())),
      choiceBtn('Вийти на титульний екран', () => { closeSheet(); save(); S = null; render(); }),
      choiceBtn('Почати заново', () => {
        if (confirm('Стерти збереження і почати заново?')) { wipe(); S = null; closeSheet(); render(); }
      })
    );
    body.appendChild(box);
  }

  function helpHtml() {
    return '<h2>Як грати</h2>' + fmt(
      'Ти {стажист|стажистка} у київському юридичному бюро «Терези». Попереду **10 справ**: від зарплати «в конверті» до великого корпоративного скандалу. Кожні дві закриті справи підвищують тебе на посаді.\n\n' +
      '**Навички.** Право, Переконання і Розслідування. Коли поруч із варіантом є 🎲, кидається кубик: навичка + кубик (1–6) має досягти складності. Шанс показано заздалегідь.\n\n' +
      '**Докази.** Збирай їх у розслідуванні: у суді деякі аргументи без них недоступні. Матеріали справи відкриваються кнопкою «📁 Справа».\n\n' +
      '**Дні.** У деяких справах до засідання лишається кілька днів. Кожна дія розслідування коштує часу.\n\n' +
      '**Гроші і стрес.** Раз на 4 тижні приходить зарплата і списуються витрати на життя. Між справами можна брати консультації, вчитися або відпочивати. На стресі 100 настає вигорання.\n\n' +
      '**Сумління.** Деякі рішення вигідні, але нечесні. Гра пам’ятає все, і це вплине на фінал.\n\n' +
      '*Усі персонажі, компанії та події вигадані. Гра не є юридичною консультацією.*');
  }

  // ---------- старт ----------
  function boot() {
    $('btn-case').onclick = () => caseSheet();
    $('btn-me').onclick = () => meSheet();
    $('btn-menu').onclick = () => menuSheet();
    document.querySelector('.sheet-close').onclick = closeSheet;
    $('sheet').addEventListener('click', (e) => { if (e.target.id === 'sheet') closeSheet(); });
    window.CASES.sort((a, b) => a.n - b.n);
    window.CASES.forEach((c, i) => { c.n = i + 1; });
    S = null;
    render();
  }

  return { boot, _state: () => S, _set: (s) => { S = s; render(); }, RANKS, SKILLS };
})();
window.Game = Game;
