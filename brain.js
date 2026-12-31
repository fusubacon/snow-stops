// 本地听懂玩家：和语料里的问法比字、词、读音，找最像的一项。不联网
(function (g) {
  const S = g.STORY || require('./story.js'), E = g.ENGINE || require('./engine.js'), C = g.CORPUS || require('./corpus.js');
  const clean = (t, raw) => (raw ? t : E.normalize(t)).replace(/[^\u4e00-\u9fff0-9a-zA-Z]/g, '').replace(/^(那个?|哎|嗯|啊|呃|我想问一下|请问|我问你)+/, '');
  const grams = (t, raw) => { const c = [...clean(t, raw)], p = c.map(E.sound), f = new Map(), add = (k, w) => f.set(k, Math.max(f.get(k) || 0, w)); c.forEach((x, i) => { add(x, 1); if (i) { add(c[i - 1] + x, 1.6); add('~' + p[i - 1] + p[i], 1); } if (i > 1) add(c[i - 2] + c[i - 1] + x, 1.2); }); return f; };
  // 两种算法各打一份分，合起来排名：最像的那几句（近邻），和每一类整体的用词（贝叶斯）
  function model(classes) {   // classes: {类名: [句子]}
    const rows = [], df = new Map(), names = Object.keys(classes), cnt = {}, tot = {};
    for (const k of names) { cnt[k] = new Map(); tot[k] = 0; for (const t of classes[k]) { const f = grams(t, true); rows.push({ k, f }); for (const [x, w] of f) { df.set(x, (df.get(x) || 0) + 1); cnt[k].set(x, (cnt[k].get(x) || 0) + w); tot[k] += w; } } }
    const idf = (x) => Math.log((rows.length + 1) / ((df.get(x) || 0) + 0.5)), vec = (f) => { let n = 0; const v = new Map(); for (const [x, w] of f) { const y = w * idf(x); v.set(x, y); n += y * y; } return { v, n: Math.sqrt(n) || 1 }; };
    const post = new Map(); rows.forEach((r, i) => { const q = vec(r.f); for (const [x, y] of q.v) { if (!post.has(x)) post.set(x, []); post.get(x).push([i, y / q.n]); } });
    return (text, only) => {
      const f = grams(text), q = vec(f), s = new Float64Array(rows.length), ks = names.filter((k) => !only || only.has(k)); for (const [x, y] of q.v) for (const [i, z] of post.get(x) || []) s[i] += y / q.n * z;
      const by = {}; s.forEach((v, i) => (by[rows[i].k] ||= []).push(v)); let len = 0; for (const [x, w] of f) if (df.has(x)) len += w; const V = df.size, nb = {};
      for (const k of ks) { let a = 0; for (const [x, w] of f) if (df.has(x)) a += w * Math.log(((cnt[k].get(x) || 0) + 0.05) / (tot[k] + 0.05 * V)); nb[k] = a / Math.sqrt(len || 1); }
      const top = Math.max(...Object.values(nb)); let z = 0; const e = {}; for (const k of ks) z += e[k] = Math.exp((nb[k] - top) * 1.0);
      return ks.map((k) => { const a = (by[k] || []).sort((x, y) => y - x), near = (a[0] || 0) * 0.6 + (a[1] || 0) * 0.25 + (a[2] || 0) * 0.15; return { k, near, p: e[k] / z, s: near + 0.35 * e[k] / z }; }).sort((a, b) => b.s - a.s);
    };
  }
  const made = {}, get = (k, f) => (made[k] ||= f());
  const npcModel = (n) => get(n, () => model(Object.fromEntries([...S.lines.filter((l) => l.npc === n && C[l.id]).map((l) => [l.id, C[l.id]]), ['none', C[n + '_none'] || []]])));
  const CFG = { min: 0.16, sure: 0.3, gap: 0.06, split: 0.2, no: 0.3 };
  // 返回 { id, near }：有把握给 id；没把握时 near 是几个可能的问题，让玩家自己点
  function guess(st, npc, text) {
    const ids = new Set(['none', ...S.lines.filter((l) => l.npc === npc && E.byId(st, npc, l.id)).map((l) => l.id)]), r = npcModel(npc)(text, ids), rule = E.pick(st, npc, text), a = r[0], b = r[1] || { s: 0 };
    const sure = a.k !== 'none' && a.s >= CFG.sure && (rule && rule.id !== a.k ? a.s - b.s >= CFG.split : a.s - b.s >= CFG.gap || rule); if (sure) return { id: a.k, near: [] };
    if (a.k === 'none' && a.s - b.s >= CFG.gap && !rule) return { id: null, near: [] };
    const can = new Set(E.asks(st, npc, true).map((x) => x.id)), near = [...new Set([...r.slice(0, 4).filter((x) => x.s >= CFG.min).map((x) => x.k), ...(rule ? [rule.id] : [])])].filter((k) => can.has(k)).slice(0, 4);
    return near.length ? { id: null, near } : { id: a.k !== 'none' && a.s >= CFG.sure ? a.k : null, near };
  }
  // 指认：yes / half / no；没听明白是 dunno，不算失误
  function weigh(q, text) { const [a, b] = get('q:' + q, () => model(C[q]))(text); if (a.s < CFG.no) return 'dunno'; if (a.k === 'no' && npcModel('gu')(text)[0].k === 'none') return 'dunno'; return a.k === 'no' && a.s - b.s < CFG.gap ? 'dunno' : a.k; }
  g.BRAIN = { guess, weigh, model, CFG, rank: (n, t, only) => npcModel(n)(t, only), warm: (n) => npcModel(n) }; if (typeof module !== 'undefined') module.exports = g.BRAIN;
})(globalThis);
