// 流程：点场景、问话、指认、结局。判断都在 engine.js
{
  const S = STORY, E = ENGINE, { Ears, Mouth, wait } = VOICE, $ = (id) => document.getElementById(id), B = document.body, KEY = 'snow-v1', NARR = '旁白';
  const el = (tag, text, cls, on) => { const n = document.createElement(tag); if (text != null) n.textContent = text; if (cls) n.className = cls; if (tag === 'button') n.type = 'button'; if (on) n.onclick = on; return n; };
  let saved = {}; try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch {}
  let log = saved.log || [], set = { voice: 1, fx: 0.7, music: 0.35, auto: true, type: false, mode: 'tap', ...saved.set }, run = 0, npc = null, waiting = null, view = null, mute = 0; Mouth.quiet = location.hash === '#quiet';
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ log, set })); } catch {} }, st = () => E.reduce(log), put = (e) => { log.push(e); save(); };
  const voice = () => set.mode === 'voice', STATE = { idle: '点话筒或按空格，再说话', listening: '在听，说完停一下就行', thinking: '……', speaking: '按空格可以跳过' };
  const state = (s, t) => { B.dataset.state = s; $('state').textContent = t ?? (!voice() && s === 'idle' ? '点一个问题，或者自己打字' : !voice() && s === 'speaking' ? '点画面可以跳过' : STATE[s]); if (s !== 'idle') $('asks').replaceChildren(); }, mode = (m) => { B.dataset.mode = m; $('btnLeave').textContent = m === 'trial' ? '先不指认，再查查' : '问完了'; }, busy = (on) => { on ? (B.dataset.busy = 1) : delete B.dataset.busy; };
  const sub = (who, t) => { $('who').textContent = who; $('line').textContent = t; };

  // ───────── 演出 ─────────
  async function narr(t) { sub('', t); state('speaking'); AUDIO.duck(true); await Mouth.narr(t); AUDIO.duck(false); }
  async function line(who, s) { sub(S.npcs[who].name, s.say); state('speaking'); AUDIO.duck(true); await Mouth.line(who, s.id, s.say); AUDIO.duck(false); }
  const T = (id) => ({ id, say: E.BY[id].say[0] });
  function clue(id) { const f = S.facts[id], a = el('article'); a.append(el('h3', f.card), el('p', f.text)); $('clue').replaceChildren(a); clearTimeout(clue.t); clue.t = setTimeout(() => $('clue').replaceChildren(), 9000); AUDIO.play(id === 'd_clock' ? 'key' : 'clue'); }

  // ───────── 场景：点人、点东西、点地方 ─────────
  function draw() {
    const s = st(), sc = S.scenes[s.scene]; $('where').textContent = sc.name; const items = E.looks(s).map((x, i) => ({ ...x, at: (S.spots || {})[x.id] || [0.2 + (i % 3) * 0.24, 0.42 + Math.floor(i / 3) * 0.12] }));
    $('spots').replaceChildren(...items.map((x) => Object.assign(el('button', x.look, '', () => look(x.id)), { at: x.at })), ...(sc.npc ? [Object.assign(el('button', `和${S.npcs[sc.npc].name}说话`, 'man', () => talk(sc.npc)), { at: (S.spots || {})[sc.npc] || [0.72, 0.6] })] : [])); view = null;
    $('go').replaceChildren(...Object.entries(S.scenes).map(([id, x]) => { const b = el('button', x.name, '', () => go(id)); if (id === s.scene) b.setAttribute('aria-current', 'true'); return b; }));
  }
  onView = (v, d) => { const k = [v.k, v.ox, v.oy, d].join(); if (k === view) return; view = k; const W = innerWidth, top = $('hud').offsetHeight - 24 + 30, low = Math.max(top + 60, ($('go').offsetHeight ? $('go').getBoundingClientRect().top : innerHeight - 160) - 34), put = [];
    for (const b of $('spots').children) { let x = (v.ox + b.at[0] * STAGE.W * v.k) / d, y = (v.oy + b.at[1] * STAGE.H * v.k) / d; const w = b.offsetWidth / 2 + 10; if (!b.offsetWidth) { view = null; return; } x = Math.max(w, Math.min(W - w, x)); y = Math.max(top, Math.min(low, y)); const hit = () => put.some(([a, c, r]) => Math.abs(a - x) < r + w && Math.abs(c - y) < 48); while (hit() && y + 50 <= low) y += 50; while (hit() && y - 50 >= top) y -= 50; put.push([x, y, w]); b.style.left = x + 'px'; b.style.top = y + 'px'; } };
  async function go(id) { const my = ++run, first = !st().visited.includes(id), here = st().scene === id && !first; stopAll(); if (here) return; put({ t: 'move', scene: id }); AUDIO.play('walk'); AUDIO.bed(id); STAGE.scene(id); mode('look'); draw(); sub('', ''); const n = S.scenes[id].npc; if (n) STAGE.preload(n); if (first) { await narr(S.scenes[id].enter); if (my === run) sub('', ''); } }
  async function look(id) { const my = ++run; stopAll(); busy(true); AUDIO.play('paper'); await narr(S.facts[id].narr); if (!st().found.includes(id)) { put({ t: 'look', fact: id }); clue(id); } if (my !== run) return; busy(false); sub('', ''); draw(); }
  function talk(who) { ++run; stopAll(); npc = who; mode('talk'); STAGE.actor(who); sub(S.npcs[who].name, ''); $('heard').textContent = ''; mute = 0; page = 0; ready(); if (voice()) setTimeout(() => BRAIN.warm(who), 300); fetchAhead(who); }
  function leave() { const s = st(); ++run; stopAll(); npc = null; if (s.phase !== 'play') { put({ t: 'back' }); AUDIO.dark(0); } $('picks').replaceChildren(); mode('look'); STAGE.scene(st().scene); AUDIO.bed(st().scene); busy(false); sub('', ''); draw(); }
  function stopAll() { Ears.stop(); Mouth.stop(); waiting = null; busy(false); }

  // ───────── 轮到玩家：用嘴说就开始听，点选就列出能问的问题 ─────────
  let page = 0, opts = [];
  function ready(msg) { if (voice() && set.auto && !msg) return hear(); state('idle', msg); if (!voice()) show(); }
  function show() {
    if (waiting) return $('asks').replaceChildren(...opts.map((o) => el('button', o.t, '', () => said(o.t, o))));
    if (!npc) return; const a = E.asks(st(), npc), n = 4; if (page * n >= a.length) page = 0; const now = a.slice(page * n, page * n + n); for (const x of now) { Mouth.get(`media/lines/${x.id}.m4a`); STAGE.cut(SHOTS.plan(x.id).a); }
    $('asks').replaceChildren(...now.map((x) => el('button', x.t, '', () => said(x.t, x))), ...(a.length > n ? [el('button', '换几个问题', 'more', () => { page++; show(); })] : a.length ? [] : [el('p', '眼下没有新问题了。去别处看看，也许会想到新的。')]));
  }
  // 网络慢的时候，趁玩家在想，先把这个人会用到的画面取回来
  async function fetchAhead(who) { const names = [...new Set(S.lines.filter((l) => l.npc === who && !l.trial).map((l) => SHOTS.plan(l.id).a))]; for (const n of names) { if (npc !== who) return; await STAGE.cut(n); } }

  // ───────── 听 ─────────
  const WHY = { 'not-allowed': '浏览器没有话筒权限。点地址栏左边的图标允许，或者先打字。', unavailable: '当前浏览器不支持语音提问，可以先打字。', network: '语音识别服务连不上，请检查网络，或先打字。', 'no-speech': '没有听到声音。请检查麦克风，然后点话筒重试，也可以打字。', 'mic-stuck': '话筒没有打开。检查系统的输入设备，或重启浏览器；也可以先打字。', 'audio-capture': '找不到话筒。检查系统的输入设备，或者先打字。' };
  async function hear() {
    const my = run; state('listening'); $('heard').textContent = ''; AUDIO.duck(true);
    try { const t = await Ears.listen({ onPartial: (p) => { $('heard').textContent = p; } }); AUDIO.duck(false); if (my === run) { mute = 0; heard(t); } }
    catch (e) { AUDIO.duck(false); if (my !== run || e.code === 'aborted') return; if (e.code === 'no-speech' && set.auto && ++mute < 2) return hear(); if (WHY[e.code]) B.classList.add('type'); state('idle', WHY[e.code]); }
  }
  function heard(t) { const s = E.normalize(t); $('heard').textContent = '你：' + s; if (waiting) { const w = waiting; waiting = null; w(s); } else if (npc) answer(s); }
  function said(t, pick) { $('heard').textContent = '你：' + t; $('asks').replaceChildren(); if (waiting) { const w = waiting; waiting = null; w(t, pick); } else if (npc) answer(t, pick.id); }
  const ask = () => new Promise((ok) => { waiting = (t, pick) => ok({ t, pick }); ready(); });

  // ───────── 问话：规则、本地语料，都认不出来就说没听懂 ─────────
  async function answer(t, id) {
    const my = ++run, who = npc, s = st(); const g = id ? { id, near: [] } : BRAIN.guess(s, who, t); if (g.near.length) return which(t, g.near); const r = E.byId(s, who, g.id) || E.lost(s, who);
    const fresh = r.fact && !s.found.includes(r.fact); put({ t: 'talk', npc: who, line: r.id, fact: r.fact, said: t }); await line(who, r); if (fresh) clue(r.fact); if (my !== run) return; ready();
  }

  // 没把握时不硬猜，让玩家点是哪一句
  function which(t, near) { state('idle', '你是想问哪一句？'); $('asks').replaceChildren(...near.map((k) => el('button', S.asks[k], '', () => said(S.asks[k], { id: k }))), el('button', '都不是', 'more', () => { $('asks').replaceChildren(); answer(t, 'lost'); })); }

  // ───────── 指认 ─────────
  async function accuse() {
    const my = ++run; stopAll(); npc = null; mode('pick'); AUDIO.bed('lobby'); STAGE.scene('lobby'); AUDIO.dark(1); $('where').textContent = S.scenes.lobby.name;
    const close = () => { AUDIO.dark(0); leave(); };
    $('picks').replaceChildren(...Object.entries(S.npcs).map(([id, n]) => el('button', `${n.name}，${n.title}`, '', () => face(id))), el('button', '没有凶手，是意外', '', () => finish('accident')), el('button', '再想想', '', close));
    await narr(S.sys.accuse); if (my === run) state('idle', '');
  }
  async function face(who) {
    const my = ++run; stopAll(); $('picks').replaceChildren(); put({ t: 'accuse', who }); AUDIO.play('low'); STAGE.actor(who); mode('pick');
    if (who !== 'gu') { await wait(700); await line(who, T(who + '_wrong')); if (my === run) finish('wrong'); return; }
    await narr(S.sys.gather); if (my === run) trial();
  }
  async function trial() {
    const my = ++run; mode('trial'); npc = null; STAGE.actor('gu');
    for (let s = st(); s.phase === 'trial'; s = st()) {
      const q = S.trial[s.q], seed = s.q + Math.floor(Math.random() * 9); await line('gu', T('gu_' + q.id)); if (my !== run) return;
      for (let hint = q.hint; ;) {
        sub('', hint); opts = E.options(st()).map((o, i, a) => a[(i + seed) % a.length]); const { t, pick } = await ask(); if (my !== run) return; const now = st(); let j = pick && pick.no ? { v: 'no' } : E.judge(now, t); if (!j.v) j = E.verdict(now, BRAIN.weigh(q.id, t));
        if (j.v === 'dunno') { put({ t: 'answer', ok: false, v: 'half', said: t }); hint = '没听明白你的意思，不算失误。换个说法' + (voice() ? '。' : '，或者点一句。') + q.more; continue; }
        put({ t: 'answer', ok: j.v === 'yes', v: j.v, said: t }); if (j.v === 'yes') { if (q.good) await line('gu', T(j.line)); break; }
        if (j.v !== 'no') { await line('gu', T(j.v === 'bare' ? 'gu_bare' : 'gu_more' + (2 - st().near % 2))); if (my !== run) return; hint = j.v === 'bare' ? q.bare : q.more; continue; }   // 说对一半，或者只缺凭据，不算错
        const n = st().miss; await line('gu', T('gu_miss' + Math.min(3, n))); if (my !== run) return; if (n >= 3) return finish('escape'); hint = q.more;
      }
      if (my !== run) return;
    }
    if (st().phase === 'choose') choose();
  }
  async function choose() {
    const my = ++run; mode('pick'); if (!log.some((e) => e.t === 'confessed')) { STAGE.actor('gu'); await line('gu', T('gu_confess')); if (my !== run) return; put({ t: 'confessed' }); await narr(S.sys.think); }
    if (my !== run) return; STAGE.actor('lin'); await wait(600); await line('lin', T('lin_choose')); const done = async (c) => { const r = ++run; stopAll(); $('picks').replaceChildren(); mode('pick'); await line('lin', T('lin_' + c)); if (r === run) finish(c); };
    for (let n = 0; my === run; n++) { B.dataset.mode = 'trial'; $('btnLeave').hidden = true; opts = []; if (n || !voice()) $('picks').replaceChildren(el('button', '如实写进报告', '', () => done('open')), el('button', '不写，到此为止', '', () => done('hush'))); sub('', '十二年前的事，写不写进报告？'); const { t } = await ask(); if (my !== run) return; const c = E.choice(t); if (c) return done(c); await line('lin', T('lin_which')); }
  }
  async function finish(id) {
    const my = ++run; stopAll(); $('picks').replaceChildren(); mode('pick'); put({ t: 'end', ending: id }); STAGE.scene('yard'); STAGE.snow(id === 'accident'); AUDIO.bed('yard'); B.dataset.screen = 'intro'; const e = S.endings[id];
    for (const t of e.lines) { await narr(t); if (my !== run) return; await wait(500); } done(id);
  }
  function done(id) {
    const e = S.endings[id], s = st(), n = Object.keys(S.facts).length; B.dataset.screen = 'ending'; STAGE.scene('yard'); const row = el('div', null, 'row'); row.append(...(id === 'open' ? [] : [el('button', '回到指认之前', 'hot', () => { const i = log.map((x) => x.t).lastIndexOf('accuse'); log = log.slice(0, i < 0 ? log.length - 1 : i); save(); $('ending').hidden = true; STAGE.snow(false); AUDIO.dark(0); B.dataset.screen = 'play'; $('btnLeave').hidden = false; leave(); })]), el('button', '从头再来', '', restart));
    $('ending').replaceChildren(el('p', e.rank, 'rank'), el('h1', e.title), ...e.lines.map((t) => el('p', t)), el('p', `问了 ${s.turns} 句话，记下 ${s.found.length} 条线索，一共 ${n} 条。`, 'fine'), row); $('ending').hidden = false; $('ending').scrollTop = 0;
  }

  // ───────── 笔记、设置、开场 ─────────
  function book() { const s = st(), g = { 现场: [], ...Object.fromEntries(Object.values(S.npcs).map((n) => [n.name + '说的', []])), 你的推断: [] }; for (const id of s.found) { const f = S.facts[id]; g[f.by ? S.npcs[f.by].name + '说的' : f.scene ? '现场' : '你的推断'].push(f); }
    const parts = Object.entries(g).filter(([, a]) => a.length).map(([k, a]) => { const x = el('section'), ul = el('ul'); ul.append(...a.map((f) => { const li = el('li'); li.append(el('b', f.card + '：'), f.text); return li; })); x.append(el('h3', k), ul); return x; }); $('bookBody').replaceChildren(...(parts.length ? parts : [el('p', '还没有线索。先去别馆看看，或者找人问话。')])); }
  const panel = (id) => { for (const p of ['book', 'settings']) $(p).hidden = p !== id || !$(p).hidden; if (id === 'book') book(); };
  const vol = () => { Mouth.vol = set.voice; AUDIO.volume({ fx: set.fx, music: set.music }); B.classList.toggle('type', set.type || !voice() || !Ears.ok); B.dataset.ask = set.mode; };
  async function begin(resume) {
    AUDIO.start(); Mouth.unlock(); vol(); const my = ++run, s = st();
    if (resume) { B.dataset.screen = 'play'; if (s.phase === 'ended') return done(s.ending); if (s.phase === 'trial') return trial(); if (s.phase === 'choose') return choose(); AUDIO.bed(s.scene); mode('look'); STAGE.scene(s.scene); return draw(); }
    log = []; save(); B.dataset.screen = 'intro'; mode('look'); AUDIO.bed('yard'); for (const p of S.prologue) { STAGE.scene(p.scene); await narr(p.t); if (my !== run) return; await wait(250); } B.dataset.screen = 'play'; go('lobby');
  }
  function restart() { if (log.length && B.dataset.screen === 'play' && !confirm('从头再来？现在的进度会清空。')) return; ++run; stopAll(); log = []; save(); $('ending').hidden = true; panel(null); STAGE.snow(false); AUDIO.dark(0); $('btnLeave').hidden = false; begin(false); }
  const orb = () => { const s = B.dataset.state; if (s === 'listening') Ears.finish(); else if (s === 'speaking') Mouth.stop(); else if (voice() && s === 'idle' && (npc || waiting)) { mute = 0; hear(); } };
  $('orb').onclick = orb; $('btnLeave').onclick = leave; $('btnAccuse').onclick = accuse; $('btnBook').onclick = () => panel('book'); $('btnSet').onclick = () => panel('settings'); $('btnRestart').onclick = restart; $('cv').onclick = () => { if (B.dataset.state === 'speaking') Mouth.stop(); }; for (const [id, m] of [['btnStart', 'tap'], ['btnVoice', 'voice']]) $(id).onclick = () => { if (!log.length || confirm('重新开始？上次的进度会清空。')) { set.mode = m; $('setMode').checked = voice(); begin(false); } }; $('btnResume').onclick = () => begin(true);
  $('btnHint').onclick = async () => { const my = ++run, back = B.dataset.mode; stopAll(); await narr(E.nudge(st())); if (my === run) { if (back === 'talk') { sub(S.npcs[npc].name, ''); ready(); } else sub('', ''); } };
  document.querySelectorAll('[data-close]').forEach((b) => (b.onclick = () => panel(null))); $('typedText').onfocus = () => { if (npc) BRAIN.warm(npc); }; $('typed').onsubmit = (e) => { e.preventDefault(); const t = $('typedText').value.trim(); if (!t || !(npc || waiting)) return; $('typedText').value = ''; Ears.stop(); Mouth.stop(); heard(t); };
  for (const [id, k] of [['setVoice', 'voice'], ['setFx', 'fx'], ['setMusic', 'music']]) { $(id).value = set[k]; $(id).oninput = (e) => { set[k] = +e.target.value; vol(); save(); }; }
  for (const [id, k] of [['setAuto', 'auto'], ['setType', 'type']]) { $(id).checked = set[k]; $(id).onchange = (e) => { set[k] = e.target.checked; vol(); save(); }; }
  $('setMode').checked = voice(); $('setMode').onchange = (e) => { set.mode = e.target.checked ? 'voice' : 'tap'; Ears.stop(); vol(); save(); if (B.dataset.state !== 'speaking' && (npc || waiting)) ready(); };
  addEventListener('keydown', (e) => { if (e.target.matches('input')) return; if (e.code === 'Space' && !e.target.matches('button:not(#orb)')) { e.preventDefault(); orb(); } if (e.key === 'Escape') panel(null); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { Ears.stop(); AUDIO.pause(); if (B.dataset.state === 'listening') state('idle'); } else AUDIO.resume(); });
  vol(); STAGE.scene('yard'); $('btnResume').hidden = !log.length; if (!Ears.ok) { set.mode = 'tap'; $('btnVoice').disabled = true; $('voiceHelp').hidden = false; $('voiceHelp').textContent = '当前浏览器不支持语音提问，可以选择打字提问。'; $('setMode').parentElement.hidden = true; vol(); }
  Mouth.init(); g_test = { get log() { return log; }, st, heard, go, look, talk, accuse, face, get npc() { return npc; } };
}
