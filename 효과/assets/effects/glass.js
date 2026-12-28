// 유리판: 얼굴 양옆에 숫자·진행률·단계·그래프·글자 유리 카드
FX.glass = (stage, d) => {
  const G = d.color || '#2F7BFF';
  const KIND = { 숫자: 'number', 진행률: 'ring', 단계: 'steps', 그래프: 'bars', 글자: 'text' };
  stage.append(el('', `
    .gl { width: 270px; border-radius: 36px; padding: 24px 24px 26px; color: #0f1115; text-align: left;
      background: linear-gradient(155deg, rgba(255,255,255,.86), rgba(238,242,248,.66)); border: 2px solid rgba(255,255,255,.72);
      box-shadow: 0 24px 54px rgba(0,0,0,.32), inset 0 2px 2px rgba(255,255,255,.8); }
    .gl-label { font-size: 36px; font-weight: 700; letter-spacing: -.03em; line-height: 1.22; color: rgba(15,17,21,.78); }
    .gl-num { display: flex; align-items: baseline; gap: 6px; margin-top: 4px; height: 134px; line-height: 134px; white-space: nowrap; }
    .gl-num b { font-size: 132px; font-weight: 800; letter-spacing: -.05em; }
    .gl-num span { font-size: 46px; font-weight: 700; }
    .gl-ring { position: relative; width: 218px; height: 218px; margin: 2px auto 14px; }
    .gl-ring svg { position: absolute; inset: 0; transform: rotate(-90deg); }
    .gl-ring div { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font-size: 62px; font-weight: 800; letter-spacing: -.04em; }
    .gl-ring small { font-size: 34px; font-weight: 700; margin-left: 2px; }
    .gl-ring + .gl-label { text-align: center; }
    .gl-bars { display: flex; align-items: flex-end; gap: 12px; height: 210px; margin-top: 16px; }
    .gl-bars > div { flex: 1; min-width: 0; text-align: center; }
    .gl-bars b { display: block; font-size: 28px; font-weight: 800; letter-spacing: -.04em; white-space: nowrap; }
    .gl-bars i { display: block; margin: 6px 0; border-radius: 10px; background: ${G}; transform-origin: 50% 100%; }
    .gl-bars span { display: block; font-size: 23px; font-weight: 600; letter-spacing: -.04em; white-space: nowrap; color: rgba(15,17,21,.7); }
    .gl-ico { width: 60px; height: 60px; border-radius: 18px; background: ${G}; padding: 12px; margin-bottom: 14px; }
    .gl-ico svg { width: 36px; height: 36px; color: #fff; display: block; }
    .gl-text { font-size: 42px; font-weight: 800; letter-spacing: -.035em; line-height: 1.22; }
  `, 'style'));
  const num = v => parseFloat(String(v).replace(/,/g, '')) || 0;
  const html = {
    number: i => `${i.icon ? `<div class="gl-ico">${icon(i.icon)}</div>` : ''}<div class="gl-label">${esc(i.label)}</div><div class="gl-num"><b>${esc(i.value)}</b><span>${esc(i.unit)}</span></div>`,
    ring: i => `<div class="gl-ring"><svg viewBox="0 0 218 218"><circle cx="109" cy="109" r="94" fill="none" stroke="rgba(15,17,21,.13)" stroke-width="20"/>
      <circle class="arc" cx="109" cy="109" r="94" fill="none" stroke="${G}" stroke-width="20" stroke-linecap="round" pathLength="1" stroke-dasharray="1 2"/></svg>
      <div class="num"><b></b><small>${esc(i.unit)}</small></div></div><div class="gl-label">${esc(i.label)}</div>`,
    bars: i => `<div class="gl-label">${esc(i.label)}</div><div class="gl-bars">${i.points.map(p => `<div><b>${esc(p.value)}${esc(p.unit)}</b><i></i><span>${esc(p.label)}</span></div>`).join('')}</div>`,
    text: i => `${i.icon ? `<div class="gl-ico">${icon(i.icon)}</div>` : ''}<div class="gl-text">${esc(i.text)}</div>`,
  };
  html.steps = html.ring;

  // 놓을 자리: 얼굴 왼쪽·오른쪽, 좁으면 얼굴 아래 두 칸
  const f = d.face || [380, 480, 700, 960], gap = 18;
  const y0 = SAFE.top;
  const side = [{ x: SAFE.left, w: f[0] - gap - SAFE.left, y: y0, max: 1180, side: true, outer: 'l' }, { x: f[2] + gap, w: SAFE.right - f[2] - gap, y: y0, max: SAFE.btnTop + 60, side: true, outer: 'r' }]
    .filter(z => z.w >= 205);
  const yb = Math.min(f[3] + 50, 1240);
  const under = [{ x: 150, w: 370, y: yb, max: SAFE.bottom, left: true }, { x: 560, w: 370, y: yb, max: SAFE.bottom }];
  const zones = side.length === 2 ? [...side, ...under] : [...under, ...side];

  const cards = d.items.map((i, n) => {
    const kind = KIND[i.type] || i.type;
    if (!html[kind]) throw new Error(`유리판 종류를 모르겠어요: ${i.type}`);
    if (kind === 'bars' && (i.points || []).length < 2) throw new Error('그래프에는 말한 숫자가 두 개 이상 필요해요');
    if (kind === 'steps' && (i.steps || []).length < 2) throw new Error('단계에는 steps가 두 개 이상 필요해요');
    if (kind === 'ring' && num(i.value) > 100) throw new Error('진행률은 100을 넘을 수 없어요');
    const slot = el('slot'), card = el('gl glass', html[kind](i));
    slot.append(card); stage.append(slot);
    const b = card.querySelector('.gl-num b');
    const nb = card.querySelector('.gl-num');
    if (b) while (nb.scrollWidth > nb.clientWidth && parseFloat(getComputedStyle(b).fontSize) > 60) b.style.fontSize = parseFloat(getComputedStyle(b).fontSize) - 2 + 'px';
    if (card.scrollWidth > card.clientWidth - 22 && card.scrollWidth > card.clientWidth + 1 || (nb && nb.scrollWidth > nb.clientWidth + 1)) WARN.push(`유리판 글자가 길어서 잘려요: "${card.textContent.trim()}"`);
    const fit = z => {  // 얼굴 옆은 좁게, 머리 위 빈 곳은 넓게 쓴다
      const both = side.length === 2 ? Math.min(side[0].w, side[1].w) / card.offsetWidth : 0;
      if (z.side && both >= 1) return { s: Math.min(both, 1.3), h: card.offsetHeight * Math.min(both, 1.3) };
      const over = z.side ? Math.min(1.3, (f[1] - 12 - z.y) / card.offsetHeight) : 0;
      const s = Math.max(Math.min(z.w / card.offsetWidth, 1.3), over); return { s, h: card.offsetHeight * s }; };
    const pick = zones.slice(0, 2);
    let z = pick.filter(z => z.y + fit(z).h <= z.max).sort((a, b) => (a.n || 0) - (b.n || 0))[0]
      || zones.find(z => z.y + fit(z).h <= z.max);
    if (!z) { z = zones[zones.length - 1]; WARN.push('유리판이 너무 많아서 자리가 모자라요. 개수를 줄이세요.'); }
    const { s, h } = fit(z), w = card.offsetWidth * s, x = z.outer === 'l' ? SAFE.left : z.outer === 'r' ? SAFE.right - w : z.left ? z.x + z.w - w : z.x, y = z.y;
    z.y += h + 24; z.n = (z.n || 0) + 1;
    slot.style.left = x + 'px'; slot.style.top = y + 'px'; slot.style.transform = `scale(${s})`;
    if (kind === 'bars') {
      const top = Math.max(...i.points.map(p => num(p.value)));
      card.querySelectorAll('.gl-bars i').forEach((e, k) => e.style.height = Math.max(8, 126 * num(i.points[k].value) / top) + 'px');
    }
    return { i, n, kind, card, left: z.left || z.outer === 'l', rect: { x, y, w, h } };
  });
  return { rects: cards.map(c => c.rect), glass: true, draw(t) {
    const out = at(t, d.end - .3, .3, inCubic);
    cards.forEach(({ i, n, kind, card, left }) => {
      const first = kind === 'steps' ? Math.min(i.t, i.steps[0].t) : i.t;
      const p = at(t, first, .55, spring), o = clamp((t - first + .001) / .12);
      card.style.opacity = t < first ? 0 : o * (1 - out);
      const float = clamp((t - first - .5) / 1) * Math.sin((t - first) * 1.5 + n) * 6;
      card.style.transform = `translate(${(left ? 60 : -60) * (1 - p)}px, ${float + 30 * out}px) scale(${lerp(.72, 1, p)})`;
      if (kind === 'number') {
        const v = num(i.value), dec = (String(i.value).split('.')[1] || '').length, q = at(t, first + .05, clamp(.25 + v / 20, .3, .8), outCubic);
        card.querySelector('.gl-num b').textContent = q >= 1 || v < 10 ? i.value : (v * q).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });
      }
      if (kind === 'ring' || kind === 'steps') {
        const N = kind === 'steps' ? i.steps.length : 100, v = num(i.value);
        const q = kind === 'steps' ? i.steps.reduce((a, s) => a + at(t, s.t, .45), 0) / N : at(t, first + .1, .9, outCubic) * v / 100;
        const arc = card.querySelector('.arc');
        arc.setAttribute('stroke-dasharray', `${q} 2`); arc.style.opacity = q > .004 ? 1 : 0;
        if (kind === 'steps') {
          const done = i.steps.filter(s => t >= s.t);
          card.querySelector('.gl-ring b').textContent = done.length; card.querySelector('small').textContent = '/' + N;
          card.querySelector('.gl-label').textContent = (done[done.length - 1] || i.steps[0]).text;
        } else card.querySelector('.gl-ring b').textContent = q >= v / 100 ? i.value : Math.round(q * 100);
      }
      if (kind === 'bars') card.querySelectorAll('.gl-bars > div').forEach((e, k) => {
        const s = at(t, i.points[k].t, .5, spring);
        e.style.opacity = clamp((t - i.points[k].t) / .1 + .001) || 0; e.querySelector('i').style.transform = `scaleY(${Math.max(0, s)})`;
      });
    });
  } };
};
