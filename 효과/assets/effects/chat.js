// 채팅: 말로 읽는 문장이 AI 채팅창에 타자로 쳐지고, 보내면 말풍선이 된다. 답도 말하는 동안 써진다
FX.chat = (stage, d) => {
  const C = d.color || '#2F7BFF', W0 = 868;
  stage.append(el('', `
    .ch { position: relative; width: ${W0}px; border-radius: 48px; background: linear-gradient(180deg, #ffffff, #f4f5f8); color: #14161a; overflow: hidden;
      border: 2px solid #fff; box-shadow: 0 34px 80px rgba(0,0,0,.42), 0 4px 14px rgba(0,0,0,.18); }
    .ch-clip { position: absolute; inset: 0 0 70px; overflow: hidden; }
    .ch-log { position: absolute; left: 36px; right: 36px; top: 34px; }
    .ch-m { position: absolute; left: 0; right: 0; display: flex; }
    .ch-me { justify-content: flex-end; }
    .ch-me span { max-width: 700px; background: ${C}; color: #fff; border-radius: 36px 36px 10px 36px; padding: 18px 30px 20px; font-size: 46px; font-weight: 600; line-height: 1.34; letter-spacing: -.02em; transform-origin: 100% 100%; }
    .ch-ai { gap: 20px; }
    .ch-ai i { flex: none; width: 60px; height: 60px; border-radius: 20px; background: #14161a; color: #fff; display: grid; place-items: center; }
    .ch-ai i svg { width: 36px; height: 36px; }
    .ch-ai span { font-size: 46px; font-weight: 600; line-height: 1.38; letter-spacing: -.02em; padding-top: 1px; }
    .ch-dots { display: inline-flex; gap: 12px; padding-top: 22px; }
    .ch-dots b { width: 16px; height: 16px; border-radius: 50%; background: #9aa1ad; }
    .ch-in { position: absolute; left: 24px; right: 24px; bottom: 24px; border-radius: 36px; background: #fff; border: 2.5px solid #dfe3ea; padding: 24px 28px 96px; }
    .ch-type { font-size: 52px; font-weight: 600; line-height: 1.34; letter-spacing: -.02em; }
    .ch-type em, .ch-me em { font-style: normal; font-weight: 800; } .ch-type em { color: ${C}; }
    .ch-ph { position: absolute; left: 38px; top: 24px; font-size: 52px; font-weight: 500; line-height: 1.34; letter-spacing: -.02em; color: #a6adb8; }
    .ch-caret { display: inline-block; width: 4px; height: 54px; margin: 0 -4px 0 2px; border-radius: 2px; background: ${C}; vertical-align: -8px; }
    .ch-plus, .ch-send { position: absolute; bottom: 18px; width: 64px; height: 64px; border-radius: 50%; display: grid; place-items: center; }
    .ch-plus { left: 20px; color: #6b7380; } .ch-send { right: 20px; background: #d5dae2; color: #fff; }
    .ch-plus svg, .ch-send svg { width: 38px; height: 38px; }
  `, 'style'));
  const line = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="${p}"/></svg>`;
  // 앞의 /명령어는 색으로 도드라지게
  const deco = s => { const m = s.match(/^\/\S*/); return m ? `<em>${esc(m[0])}</em>${esc(s.slice(m[0].length))}` : esc(s); };
  const slot = el('slot'), card = el('ch'); slot.append(card); stage.append(slot);
  const log = el('ch-log'), box = el('ch-in', `<div class="ch-ph">무엇이든 물어보세요</div><div class="ch-type"></div><div class="ch-plus">${line('M12 5v14M5 12h14')}</div><div class="ch-send">${line('M12 19V5M5 12l7-7 7 7')}</div>`);
  const clip = el('ch-clip'); clip.append(log); card.append(clip, box);
  const [ph, type, , send] = box.children;

  // 한글은 ㅋ, 크, 클처럼 자모 단위로 쳐진다
  const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
  const keys = s => { const out = ['']; let done = '';
    for (const c of s) { const k = c.charCodeAt(0) - 0xac00;
      if (k >= 0 && k < 11172) { const cho = Math.floor(k / 588), jong = k % 28; out.push(done + CHO[cho]); if (jong) out.push(done + String.fromCharCode(0xac00 + k - jong)); }
      done += c; out.push(done); }
    return out; };
  const mine = d.items.filter(i => i.who === 'me');
  let inH = 0;
  for (const m of mine) { type.innerHTML = deco(m.text); inH = Math.max(inH, box.offsetHeight); }
  type.innerHTML = '&nbsp;'; inH = Math.max(inH, box.offsetHeight); box.style.height = inH + 'px';

  const GAP = 24, msgs = []; let y = 0;
  d.items.forEach((it, i) => {
    const next = d.items[i + 1], lim = (next ? next.t : Math.min(d.end, d.dur)) - .25;
    if (it.who === 'me') {
      const typed = clamp(it.said, it.t + .5, Math.max(it.t + .5, lim)), sent = typed + .22;
      const n = el('ch-m ch-me', `<span>${deco(it.text)}</span>`); log.append(n);
      msgs.push({ it, n, me: true, typed, show: sent, keys: keys(it.text) });
      // 보낸 뒤 답을 기다리는 점 세 개. 바로 뒤에 답이 있으면 그 자리에 답이 써진다
      if (!next || next.who === 'me') { const w = el('ch-m ch-ai', `<i>${icon('sparkles')}</i><div class="ch-dots"><b></b><b></b><b></b></div>`); log.append(w); msgs.push({ n: w, show: sent + .4, until: next ? next.t : Infinity, dots: w.querySelectorAll('b') }); }
    } else {
      const prev = msgs[msgs.length - 1], n = el('ch-m ch-ai', `<i>${icon('sparkles')}</i><span>${esc(it.text)}</span><div class="ch-dots" style="position:absolute;left:80px"><b></b><b></b><b></b></div>`); log.append(n);
      msgs.push({ it, n, ai: n.querySelector('span'), full: it.text, dots: n.querySelectorAll('b'), show: prev && prev.me ? Math.min(prev.show + .4, it.t) : it.t, typed: Math.max(it.t + .5, Math.min(it.said, lim)) });
    }
  });
  msgs.forEach(m => { m.h = m.n.offsetHeight; m.y = y; m.n.style.top = y + 'px'; y += m.h + GAP; });
  const PAD = 34, base = inH + 48, full = base + PAD + y - GAP + 6;
  // 대화가 길면 카드가 계속 커지지 않고 위로 밀려 올라간다
  const maxH = Math.max(base + 250, Math.min(full, 610));
  card.style.height = maxH + 'px';
  const rect = placeCard(slot, d.face, d.place);
  const size = t => { let h = 0; for (const m of msgs) h = Math.max(h, (m.y + m.h) * at(t, m.show, .42)); return h; };
  return { rects: [rect], draw(t) {
    const a = at(t, d.start, .55), out = at(t, d.end - .3, .3, inCubic);
    card.style.opacity = clamp(a * 1.4) * (1 - out);
    card.style.transform = `translateY(${lerp(80, 0, a) + 50 * out}px) scale(${lerp(.95, 1, a)})`;
    const h = size(t), want = h > 1 ? base + PAD + h - 10 : base;
    card.style.height = Math.min(want, maxH) + 'px';
    log.style.transform = `translateY(${-Math.max(0, want - maxH)}px)`;
    // 입력칸
    const cur = msgs.find(m => m.me && t < m.show) , on = cur && t >= cur.it.t;
    const n = on ? Math.min(cur.keys.length - 1, Math.floor(clamp((t - cur.it.t) / (cur.typed - cur.it.t)) * (cur.keys.length - 1)) + 1) : 0;
    const blink = on && t < cur.typed || Math.floor((t - d.start) * 2) % 2 === 0;
    type.innerHTML = (n ? deco(cur.keys[n]) : '') + `<i class="ch-caret" style="opacity:${blink ? 1 : 0}"></i>`;
    ph.style.visibility = n ? 'hidden' : 'visible';
    const ready = n ? at(t, cur.it.t, .2) : 0, press = cur ? clamp((t - cur.typed - .04) / .18) : 0;
    send.style.background = n ? `color-mix(in srgb, ${C} ${Math.round(ready * 100)}%, #d5dae2)` : '#d5dae2';
    send.style.transform = `scale(${1 - .2 * Math.sin(Math.PI * press)})`;
    box.style.borderColor = on ? `color-mix(in srgb, ${C} 55%, #dfe3ea)` : '#dfe3ea';
    for (const m of msgs) {
      const p = at(t, m.show, .42), vis = t >= m.show && !(m.until && t >= m.until);
      m.n.style.visibility = vis ? 'visible' : 'hidden';
      if (!vis) continue;
      m.n.style.opacity = clamp(p * 1.6);
      if (m.me) m.n.firstChild.style.transform = `translateY(${lerp(90, 0, p)}px) scale(${lerp(.86, 1, p)})`;
      if (m.ai) {
        const k = t < m.it.t ? 0 : Math.ceil(clamp((t - m.it.t) / (m.typed - m.it.t)) * m.full.length + .001);
        m.ai.innerHTML = `${esc(m.full.slice(0, k))}<span style="opacity:0">${esc(m.full.slice(k))}</span>`;
        m.dots[0].parentNode.style.visibility = k ? 'hidden' : 'inherit';
      }
      if (m.dots) m.dots.forEach((b, i) => { const s = Math.sin((t - m.show) * 7 - i * .9); b.style.opacity = .45 + .45 * s; b.style.transform = `translateY(${-6 * Math.max(0, s)}px)`; });
    }
  } };
};
