// 规则：全是纯函数。状态由日志推导。玩家说一句，pick() 从写好的台词里挑一句。
(function (g) {
  const S = g.STORY || require('./story.js'), SOUNDS = g.SOUNDS || require('./sounds.js');
  const BY = Object.fromEntries(S.lines.map((l) => [l.id, l]));

  // ───────── 状态 ─────────
  function reduce(log) {
    const st = { scene: 'lobby', visited: [], found: [], used: {}, turns: 0, phase: 'play', who: null, q: 0, miss: 0, said: [], near: 0, ending: null, talk: [], met: [] };
    const got = (f) => { if (f && !st.found.includes(f)) st.found.push(f); };
    for (const e of log) switch (e.t) {
      case 'move': st.scene = e.scene; if (!st.visited.includes(e.scene)) st.visited.push(e.scene); break;
      case 'look': got(e.fact); break;
      case 'talk': st.turns++; st.used[e.line] = (st.used[e.line] || 0) + 1; got(e.fact); st.talk.push(e); if (!st.met.includes(e.npc)) st.met.push(e.npc); break;
      case 'accuse': st.phase = 'trial'; st.who = e.who; st.q = 0; st.miss = 0; st.said = []; st.near = 0; st.scene = 'lobby'; break;
      case 'answer': if (e.ok) { st.q++; st.said = []; } else { if (e.said) st.said.push(normalize(e.said)); if (e.v === 'half' || e.v === 'bare') st.near++; else st.miss++; } if (st.q >= S.trial.length) st.phase = 'choose'; break;
      case 'back': st.phase = 'play'; st.who = null; break;
      case 'end': st.phase = 'ended'; st.ending = e.ending; break;
    }
    return st;
  }
  const has = (st, f) => st.found.includes(f);
  const open = (st, x) => (x.needs || []).every((f) => has(st, f)) && (!x.any || x.any.some((f) => has(st, f)));
  const looks = (st) => Object.entries(S.facts).filter(([id, f]) => f.scene === st.scene && !has(st, id) && open(st, f)).map(([id, f]) => ({ id, look: f.look }));

  // ───────── 听写纠错：按读音对照剧中词 ─────────
  const PY = {}; for (const w of SOUNDS.split(' ')) { const k = w.match(/^[a-z]+/)[0]; for (const c of w.slice(k.length)) PY[c] = [k]; }
  Object.assign(PY, { 长: ['zhang', 'chang'], 血: ['xue', 'xie'], 沈: ['shen'] });
  const soft = (p) => p.replace(/^([zcs])h/, '$1').replace(/ng$/, 'n').replace(/^l/, 'n');
  const near = (a, b) => { if (a === b) return 0; const x = PY[a], y = PY[b]; if (!x || !y) return 9; return x.some((p) => y.includes(p)) ? 0.1 : x.some((p) => y.some((q) => soft(p) === soft(q))) ? 0.4 : 9; };
  function normalize(text) {
    let t = String(text || '').trim();
    for (const [re, to] of S.fixes) t = t.replace(re, to);
    for (const w of S.words) for (let i = 0; i + w.length <= t.length; i++) {
      const s = t.slice(i, i + w.length); if (s === w || S.words.includes(s) || S.keep.some((k) => { const at = t.indexOf(k, Math.max(0, i - k.length + 1)); return at >= 0 && at < i + w.length; })) continue;
      let d = 0; for (let k = 0; k < w.length; k++) d += near(s[k], w[k]);
      if (d <= (w.length > 2 ? 0.9 : 0.5)) t = t.slice(0, i) + w + t.slice(i + w.length);
    }
    return t;
  }

  // ───────── 挑台词 ─────────
  const pool = (st, npc) => S.lines.filter((l) => l.npc === npc && !l.lost && !l.trial);
  // 说出口的是正文还是推托：缺凭据就推托
  const speak = (st, l) => (open(st, l) ? { id: l.id, say: l.say[0], fact: l.give || null, mood: l.mood } : l.no ? { id: l.id + '_no', say: l.no, fact: null } : null);
  function pick(st, npc, text) {
    const t = normalize(text), hit = pool(st, npc).filter((l) => l.re.test(t)).map((l) => ({ l, s: speak(st, l) })).filter((x) => x.s);
    // 新线索优先，其次更具体的，最后才是推托
    const val = ({ l, s }) => (l.p || 0) + (s.fact && !has(st, s.fact) ? 1.5 : 0) + (open(st, l) ? 0.5 : 0) - (st.used[s.id] ? 0.6 : 0);
    hit.sort((a, b) => val(b) - val(a)); return hit.length ? hit[0].s : null;
  }
  const byId = (st, npc, id) => { const l = pool(st, npc).find((x) => x.id === id); return l ? speak(st, l) : null; };
  function lost(st, npc) { const a = S.lines.filter((l) => l.npc === npc && l.lost).sort((x, y) => (st.used[x.id] || 0) - (st.used[y.id] || 0))[0]; return { id: a.id, say: a.say[0], fact: null }; }
  // ───────── 点选问话：给出现在能问的问题。追问要有凭据；“钟”的推断要先有矛盾的时间和停电记录 ─────────
  const clash = (st) => has(st, 'f_man_snow') && (has(st, 'f_li_snow') || has(st, 'o_note')) && (has(st, 'f_zh_power') || has(st, 'o_gen'));
  function asks(st, npc, again) {   // again：连问过的也列出来
    return pool(st, npc).filter((l) => S.asks[l.id] && open(st, l) && (again || (!st.used[l.id] && !(l.give && has(st, l.give) && l.give !== 'd_clock'))) && !(l.give === 'd_clock' && (!clash(st) || (!again && has(st, 'd_clock')))) && !(S.after[l.id] && !has(st, S.after[l.id]))).filter((l, i, a) => !(l.id === 'zhou_where' && open(st, BY.zhou_where2))).map((l) => ({ id: l.id, t: S.asks[l.id] }));
  }
  // 指认时能选的说法：f 是要先拿到的线索，v 是错的
  const options = (st) => { const q = S.trial[st.q]; return q ? q.options.filter((o) => (!o.f || has(st, o.f)) && !st.said.includes(normalize(o.t))) : []; };

  // ───────── 指认 ─────────
  // 返回 {v}：yes 说对了；bare 说对了但手里没凭据；null 规则拿不准，交给 brain.js。同一问里前后几句合起来算
  const DENY = /[钟表].{0,3}(是|很|挺|一直)?(准的|很准|挺准|没(有)?(问题|错|慢|停|坏|动|调|拨))/;
  const whole = (st, text) => [...st.said, normalize(text)].join('，');
  function judge(st, text) {
    const q = S.trial[st.q]; if (!q) return { v: null }; const t = whole(st, text), ways = q.ways || [[q.re, q.need]];
    const hit = ways.filter(([re]) => re.test(t) && !(q.id === 'q2' && DENY.test(normalize(text)))); if (!hit.length) return { v: null };
    const w = hit.find(([, f]) => !f || f.some((x) => has(st, x))); return w ? { v: 'yes', line: 'gu_' + q.id + (w[2] || 'ok') } : { v: 'bare' };
  }
  const may = (st) => { const q = S.trial[st.q]; return !!q && (q.ways || [[q.re, q.need]]).some(([, f]) => !f || f.some((x) => has(st, x))); };
  // 规则拿不准时，用 brain.js 的本地判断（yes / half / no）
  const verdict = (st, w) => (w === 'yes' ? (may(st) ? { v: 'yes', line: 'gu_' + S.trial[st.q].id + 'ok' } : { v: 'bare' }) : { v: w });
  function choice(text) {
    const t = normalize(text);
    if (/不(写|提|会写|公开|打算写)|算了|隐瞒|瞒|保密|别(写|提)|过去了|对不起|没办法/.test(t) && !/不(会|能|该)?(瞒|隐瞒|算了)|不能算/.test(t)) return 'hush';
    if (/写|公开|真相|如实|一起|全部|都|还.{0,4}(公道|清白)|交代|会的|一定|放心|当然|查/.test(t)) return 'open';
    return null;
  }

  // ───────── 没头绪时的一句提醒（只指方向，不说结论） ─────────
  function nudge(st) {
    const h = (f) => has(st, f), n = S.nudge;
    if (!h('o_body')) return n.cause;
    if (st.met.length < 4) return n.people;
    if (!h('d_clock')) { if (!h('f_man_snow') || !(h('f_li_snow') || h('o_note'))) return n.times; if (!h('f_zh_power') && !h('o_gen')) return h('f_man_src') ? n.power : n.clash; return h('o_clock') || h('f_zh_clock') ? n.say : n.power; }
    if (!h('f_man_wet')) return n.who;
    if (!h('o_packet') && !h('o_rub')) return n.proof;
    if (!['o_clip', 'f_li_id', 'f_li_letter', 'f_man_letter', 'f_gu_old'].some(h)) return n.why;
    return n.done;
  }
  const ENGINE = { BY, reduce, has, open, looks, normalize, pick, byId, lost, asks, options, sound: (c) => soft((PY[c] || [c])[0]), whole, judge, may, verdict, choice, nudge };
  g.ENGINE = ENGINE; if (typeof module !== 'undefined') module.exports = ENGINE;
})(globalThis);
