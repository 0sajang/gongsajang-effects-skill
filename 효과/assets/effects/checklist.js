// 체크리스트: 말할 때마다 한 줄씩 초록 체크
FX.checklist = (stage, d) => {
  const G = d.color || '#2EE06B', N = d.items.length;
  stage.append(el('', `
    .ck { width: max-content; min-width: 680px; max-width: 800px; border-radius: 40px; padding: 38px 40px 30px; background: linear-gradient(180deg, #1b1d20 0%, #0d0e10 100%);
      border: 2px solid rgba(255,255,255,.13); box-shadow: 0 34px 70px rgba(0,0,0,.5), inset 0 2px 0 rgba(255,255,255,.09); }
    .ck-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 24px; padding: 0 6px; }
    .ck-title { font-size: 48px; font-weight: 800; letter-spacing: -.025em; line-height: 1.2; white-space: nowrap; }
    .ck-count { font-size: 36px; font-weight: 600; color: rgba(255,255,255,.45); white-space: nowrap; line-height: 1.35; }
    .ck-count b { color: ${G}; font-weight: 800; }
    .ck-bar { display: flex; gap: 8px; margin: 24px 6px 16px; }
    .ck-bar i { flex: 1; height: 8px; border-radius: 4px; background: rgba(255,255,255,.13); overflow: hidden; }
    .ck-bar i b { display: block; height: 100%; border-radius: 4px; background: ${G}; transform-origin: 0 50%; }
    .ck-row { position: relative; display: flex; align-items: center; height: 86px; padding: 0 16px 0 10px; border-radius: 24px; }
    .ck-hit { position: absolute; inset: 3px 0; border-radius: 22px; background: linear-gradient(90deg, ${G}55, ${G}00 85%); }
    .ck-dot { position: relative; width: 52px; height: 52px; flex: none; margin-right: 24px; }
    .ck-dot svg { position: absolute; inset: -14px; width: 80px; height: 80px; overflow: visible; }
    .ck-text { position: relative; font-size: 50px; font-weight: 700; letter-spacing: -.025em; white-space: nowrap; }
    .ck-note { position: relative; margin-left: auto; padding-left: 20px; font-size: 32px; font-weight: 600; color: ${G}; white-space: nowrap; }
  `, 'style'));
  const slot = el('slot'), card = el('ck');
  card.innerHTML = `<div class="ck-head"><div class="ck-title">${esc(d.title)}</div><div class="ck-count num"><b>0</b> / ${N}</div></div>
    <div class="ck-bar">${'<i><b></b></i>'.repeat(N)}</div>` + d.items.map(i => `<div class="ck-row"><div class="ck-hit"></div>
      <div class="ck-dot"><svg viewBox="0 0 80 80"><circle class="wave" cx="40" cy="40" fill="none" stroke="${G}"/>
        <circle class="ring" cx="40" cy="40" r="24" fill="none" stroke="#fff" stroke-width="4"/>
        <g class="full"><circle cx="40" cy="40" r="26" fill="${G}"/><path d="M28.5 41 L36.8 49 L52 32.5" fill="none" stroke="#07140b" stroke-width="6.2" stroke-linecap="round" stroke-linejoin="round" pathLength="1" stroke-dasharray="1.01"/></g></svg></div>
      <div class="ck-text">${esc(i.text)}</div>${i.note ? `<div class="ck-note">${esc(i.note)}</div>` : ''}</div>`).join('');
  slot.append(card); stage.append(slot);
  const q = s => [...card.querySelectorAll(s)];
  const rows = q('.ck-row').map(r => Object.fromEntries(['hit', 'dot', 'text', 'note'].map(k => [k, r.querySelector('.ck-' + k)])
    .concat([['row', r]], ['wave', 'ring', 'full', 'path'].map(k => [k, r.querySelector(k === 'path' ? 'path' : '.' + k)]))));
  const bars = q('.ck-bar b'), count = q('.ck-count b')[0];
  fitText(q('.ck-title')[0], 600, .8);
  rows.forEach(r => fitText(r.text, 640 - (r.note ? r.note.offsetWidth : 0), .8));
  const rect = placeCard(slot, d.face, d.place);
  return { rects: [rect], draw(t) {
    const a = at(t, d.start, .55), out = at(t, d.end - .3, .3, inCubic);
    const last = at(t, d.items[N - 1].t + .1, .7, outCubic), glow = Math.sin(last * Math.PI);
    card.style.opacity = clamp(a * 1.4) * (1 - out);
    card.style.transform = `perspective(1400px) translateY(${lerp(80, 0, a) + 50 * out}px) rotateX(${lerp(-16, 0, a)}deg) scale(${lerp(.94, 1, a)})`;
    card.style.borderColor = glow > .01 ? `color-mix(in srgb, ${G} ${Math.round(glow * 90)}%, rgba(255,255,255,.13))` : '';
    const done = d.items.filter(i => t >= i.t).length;
    count.textContent = done;
    rows.forEach((r, i) => {
      const s = d.items[i].t, p = t - s, inn = at(t, d.start + .12 + i * .05, .45);
      const pop = at(t, s, .42, spring), draw = at(t, s + .06, .22, outCubic), next = i === done;
      r.row.style.opacity = inn; r.row.style.transform = `translateX(${lerp(-30, 0, inn)}px)`;
      r.hit.style.opacity = p < 0 ? 0 : clamp(p / .06) * (1 - at(t, s + .1, .65, outCubic));
      r.ring.style.opacity = p >= .12 ? 0 : next ? .62 + .3 * Math.sin((t - d.start) * 5) : .26;
      r.full.style.opacity = p < 0 ? 0 : 1;
      r.full.setAttribute('transform', `translate(40 40) scale(${lerp(.35, 1, pop)}) translate(-40 -40)`);
      r.path.setAttribute('stroke-dashoffset', 1.01 * (1 - draw));
      const w = at(t, s, .55, outCubic);
      r.wave.setAttribute('r', lerp(24, 46, w)); r.wave.setAttribute('stroke-width', lerp(7, 0, w)); r.wave.style.opacity = p < 0 || w >= 1 ? 0 : 1 - w;
      const lit = at(t, s, .16, outCubic);
      r.text.style.color = `rgba(255,255,255,${lerp(next ? .5 : .36, 1, lit)})`;
      r.text.style.transform = `translateX(${10 * Math.sin(Math.PI * at(t, s, .34, outCubic))}px)`;
      if (r.note) r.note.style.opacity = lit;
      bars[i].style.transform = `scaleX(${at(t, s, .3)})`;
    });
  } };
};
