// 舞台：一张全屏画布。场景是远景；人物正脸只在没人说话时出现（待机视频贴回底图），说话时慢慢化到台词讲的东西上（shots.js），不拍嘴
(function (g) {
  const W = 1536, H = 864, cv = document.getElementById('cv'), cx = cv.getContext('2d'), still = matchMedia('(prefers-reduced-motion:reduce)').matches, cache = {};
  const blob = (u) => fetch(u).then((r) => (r.ok ? r.blob() : Promise.reject(new Error(u)))).then((b) => URL.createObjectURL(b));
  const image = (u) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = u; });
  const video = async (u, loop) => Object.assign(document.createElement('video'), { muted: true, playsInline: true, loop, preload: 'auto', src: await blob(u) });
  const load = (k, f) => (cache[k] ||= f().catch(() => { delete cache[k]; return null; }));
  const scenePack = (id) => load('s:' + id, async () => ({ kind: 'scene', id, img: await image(`media/${id}.jpg`), clip: null }));
  const actorPack = (id) => load('a:' + id, async () => { const [img, meta, idle] = await Promise.all([image(`media/${id}.jpg`), fetch(`media/${id}.json`).then((r) => r.json()), video(`media/${id}-idle.mp4`, true)]); return { kind: 'actor', id, img, M: meta.M, idle }; });
  const PLACES = ['lobby', 'study', 'yard', 'boiler', 'room', 'clinic'];
  const cutPack = (name) => load('c:' + name, async () => { const at = PLACES.includes(name) ? `media/${name}` : `media/shots/${name}`, [img, clip] = await Promise.all([image(at + '.jpg'), PLACES.includes(name) ? null : video(at + '.mp4', true).catch(() => null)]); return { kind: 'cut', name, img, clip }; });
  const mask = Object.assign(document.createElement('canvas'), { width: 512, height: 512 }), face = Object.assign(document.createElement('canvas'), { width: 512, height: 512 }), fx = face.getContext('2d');
  { const m = mask.getContext('2d'), G = m.createRadialGradient(256, 256, 0, 256, 256, 236); G.addColorStop(0, '#000'); G.addColorStop(0.82, '#000'); G.addColorStop(1, 'transparent'); m.fillStyle = G; m.fillRect(0, 0, 512, 512); }
  const snow = Array.from({ length: 90 }, () => ({ x: Math.random() * W, y: Math.random() * H, r: 0.8 + Math.random() * 2.2, s: 26 + Math.random() * 46, p: Math.random() * 7 }));
  let shot = null, prev = null, cut = 0, fade = 700, want = 0, timer = 0, talking = null, last = 0, falling = false, view = null;
  const stop = (s, keep) => { if (s && s.p && s.p !== keep) { s.p.idle && s.p.idle.pause(); s.p.clip && s.p.clip.pause(); } };
  async function show(pack, ms = 700) { const my = ++want, p = await pack; if (my !== want || !p || (shot && shot.p === p)) return; const now = performance.now(); if (prev && now - cut < fade) { const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height; c.getContext('2d').drawImage(cv, 0, 0); stop(prev, p); stop(shot, p); prev = { snap: c }; } else prev = shot; shot = { p, at: now }; cut = shot.at; fade = ms; p.idle && p.idle.play().catch(() => {}); if (p.clip && !still) { if (p.kind === 'scene') p.clip.currentTime = 0; p.clip.play().catch(() => {}); } }
  function drawFace(p, src) { fx.globalCompositeOperation = 'copy'; fx.drawImage(src, 0, 0, 512, 512); fx.globalCompositeOperation = 'destination-in'; fx.drawImage(mask, 0, 0); cx.save(); const m = p.M; cx.transform(m[0][0], m[1][0], m[0][1], m[1][1], m[0][2], m[1][2]); cx.drawImage(face, 0, 0); cx.restore(); }
  function paint(s, now, a) {
    if (s.snap) return cx.drawImage(s.snap, 0, 0, cv.width, cv.height);   // 还没化完又换镜头：从当前画面接着化
    const p = s.p, k = Math.max(cv.width / W, cv.height / H), ox = (cv.width - W * k) * (p.kind === 'scene' ? 0.5 : 0.68), oy = (cv.height - H * k) * 0.3; cx.save(); cx.globalAlpha = a; cx.translate(ox, oy); cx.scale(k, k); if (s === shot) view = { k, ox, oy };
    if (p.kind === 'cut' && !still) { const t = (now - s.at) / 1000, z = 1.02 + 0.07 * (1 - Math.exp(-t / 14)); cx.translate(W * 0.6 + Math.sin(t * 0.5) * 2, H * 0.5 + Math.sin(t * 0.37) * 2); cx.scale(z, z); cx.translate(-W * 0.6, -H * 0.5); }   // 一直很慢地往前推
    cx.drawImage(p.img, 0, 0, W, H);
    if (p.clip && p.clip.readyState > 1 && !still) { const vw = p.clip.videoHeight * W / H; cx.drawImage(p.clip, (p.clip.videoWidth - vw) / 2, 0, vw, p.clip.videoHeight, 0, 0, W, H); }
    if (p.kind === 'actor' && p.idle.readyState > 1) drawFace(p, p.idle);
    if (falling && !still) { cx.fillStyle = '#fff'; for (const d of snow) { cx.globalAlpha = a * 0.55; cx.beginPath(); cx.arc((d.x + Math.sin(now / 1900 + d.p) * 22 + W) % W, (d.y + now / 1000 * d.s) % H, d.r, 0, 7); cx.fill(); } }
    cx.restore();
  }
  (function loop() {
    requestAnimationFrame(loop); const now = performance.now(); if (now - last < 28) return; last = now;
    const d = Math.min(devicePixelRatio || 1, W / Math.max(1, cv.clientWidth)), w = Math.round(cv.clientWidth * d), h = Math.round(cv.clientHeight * d); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    let a = Math.min(1, (now - cut) / (still ? 1 : fade)); a = a * a * (3 - 2 * a); cx.fillStyle = '#0d1216'; cx.fillRect(0, 0, w, h); if (prev && a < 1) paint(prev, now, 1); if (a >= 1 && prev) { stop(prev, shot.p); prev = null; } if (shot) paint(shot, now, a);
    g.onView && view && g.onView(view, w / Math.max(1, cv.clientWidth));
  })();
  const go = (pack) => { clearTimeout(timer); talking = null; return show(pack); }, cutTo = (name, ms) => show(cutPack(name), ms);
  g.STAGE = { W, H, scene: (id) => go(scenePack(id)), actor: (id) => go(actorPack(id)), preload: (id) => { actorPack(id); }, cut: (name) => cutPack(name), place: (id) => scenePack(id), snow: (on) => { falling = on; }, get now() { return shot && shot.p; },
    say(who, name) { clearTimeout(timer); talking = who; return cutTo(name, 1100); },                                    // 说到什么就看什么；同一个画面不重切
    turn(who, name, ms) { if (talking !== who) return; cutPack(name); clearTimeout(timer); timer = setTimeout(() => cutTo(name, 1400), ms); },   // 台词讲到另一样东西，在停顿处换过去
    hush(who) { if (talking !== who) return; clearTimeout(timer); timer = setTimeout(() => show(actorPack(who), 1200), 900); } };
})(globalThis);
