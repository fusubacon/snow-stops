// 听（Ears）、放（Mouth）。台词都是录好的，这里只负责播放
(function (g) {
  const SR = g.SpeechRecognition || g.webkitSpeechRecognition, fail = (code) => Object.assign(new Error(code), { code });
  const Ears = {
    ok: !!SR, cur: null,
    listen({ onPartial, silence = 1400 }) {
      this.stop(); if (!SR) return Promise.reject(fail('unavailable'));
      return new Promise((ok, no) => {
        const r = new SR(); let fin = '', live = '', err = null, timer = null, opened = false; this.cur = r; r.lang = 'zh-CN'; r.interimResults = true; r.continuous = true; r.maxAlternatives = 1;
        r.onaudiostart = () => { opened = true; };
        r.onresult = (e) => { fin = ''; live = ''; for (const x of e.results) (x.isFinal ? (fin += x[0].transcript) : (live += x[0].transcript)); onPartial(fin + live); clearTimeout(timer); timer = setTimeout(() => r.stop(), live ? silence + 500 : silence); };
        r.onerror = (e) => { err = e.error; };
        r.onend = () => { clearTimeout(timer); if (this.cur === r) this.cur = null; if (r.dead) return no(fail('aborted')); const t = (fin + live).trim(); t ? ok(t) : no(fail(err && err !== 'no-speech' ? err : opened ? 'no-speech' : 'mic-stuck')); };
        r.finish = () => r.stop(); try { r.start(); } catch { no(fail('busy')); }
      });
    },
    finish() { this.cur && this.cur.finish(); }, stop() { const c = this.cur; this.cur = null; if (c) { c.dead = true; try { c.abort(); } catch {} } },
  };
  const HUSH = (() => { const n = 800, b = new Uint8Array(44 + n).fill(128), d = new DataView(b.buffer), w = (o, t) => [...t].forEach((c, i) => (b[o + i] = c.charCodeAt(0))); w(0, 'RIFF'); d.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true); d.setUint32(24, 8000, true); d.setUint32(28, 8000, true); d.setUint16(32, 1, true); d.setUint16(34, 8, true); w(36, 'data'); d.setUint32(40, n, true); return URL.createObjectURL(new Blob([b], { type: 'audio/wav' })); })();   // 0.1 秒静音
  const Mouth = {
    book: {}, turns: {}, vol: 1, end: null, cache: new Map(), quiet: false,
    async init() { const get = (u) => fetch(u).then((r) => r.json()).catch(() => ({})); [this.book, this.turns] = await Promise.all([get('media/narr.json'), get('media/turns.json')]); },
    unlock() {
      const AC = g.AudioContext || g.webkitAudioContext;
      if (AC) { this.context ||= new AC(); this.context.resume().catch(() => {}); }
      else for (const k of ['a', 'v']) { const e = (this[k] ||= new Audio()); e.src = HUSH; const p = e.play(); p && p.catch(() => {}); }
    },
    get(u) { if (!this.cache.has(u)) { this.cache.set(u, fetch(u).then((r) => (r.ok ? r.blob() : null)).then((b) => b && URL.createObjectURL(b)).catch(() => null)); if (this.cache.size > 40) { const [k, v] = this.cache.entries().next().value; this.cache.delete(k); v.then((x) => x && setTimeout(() => URL.revokeObjectURL(x), 60000)); } } return this.cache.get(u); },
    hold(ms) { return new Promise((ok) => { const t = setTimeout(ok, this.quiet ? 60 : ms); this.end = () => { clearTimeout(t); ok(); }; }); },
    async play(el, u, text, onStart) {
      const src = this.quiet ? null : await this.get(u); if (!src) { onStart && onStart(null); await this.hold(600 + text.length * 170); this.end = null; return false; }
      if (this.context) {
        let cancelled = false, source = null;
        this.end = () => { cancelled = true; if (source) source.stop(); };
        try {
          const bytes = await (await fetch(src)).arrayBuffer();
          const buffer = await this.context.decodeAudioData(bytes);
          if (cancelled) return false;
          if (this.context.state !== 'running') await this.context.resume();
          if (cancelled) return false;
          source = this.context.createBufferSource(); source.buffer = buffer;
          const gain = this.context.createGain(); gain.gain.value = this.vol;
          source.connect(gain).connect(this.context.destination);
          await new Promise((resolve) => {
            source.onended = resolve;
            this.end = () => { cancelled = true; try { source.stop(); } catch {} resolve(); };
            source.start(); if (onStart) onStart(source);
          });
          return !cancelled;
        } catch { if (!cancelled) await this.hold(600 + text.length * 170); return false; }
        finally { this.end = null; }
      }
      el.src = src; el.volume = this.vol;
      await new Promise((ok) => { const done = () => { clearTimeout(guard); el.pause(); el.onended = el.onerror = null; this.end = null; ok(); }, guard = setTimeout(done, 40000); this.end = done; el.onended = el.onerror = done; el.play().then(() => onStart && onStart(el), done); });
      return true;
    },
    narr(text) { this.a ||= new Audio(); return this.play(this.a, this.book[text] ? 'media/narr/' + this.book[text] : 'media/none', text); },
    async line(who, id, text) {   // 先化到不拍嘴的镜头，再出声
      const p = SHOTS.plan(id); await Promise.race([STAGE.say(who, p.a), new Promise((r) => setTimeout(r, 400))]); const u = `media/lines/${id}.m4a`; let dead = false; if (!this.quiet) this.get(u); const h = this.hold(550), e = this.end; this.end = () => { dead = true; e(); }; await h; this.end = null;
      try { if (!dead) await this.play(this.v ||= new Audio(), u, text, (a) => a && this.turns[id] && STAGE.turn(who, p.b, this.turns[id] * 1000 - 500)); } finally { STAGE.hush(who); }
    },
    stop() { const e = this.end; this.end = null; e && e(); },
  };
  g.VOICE = { Ears, Mouth, wait: (ms) => new Promise((r) => setTimeout(r, ms)) };
})(globalThis);
