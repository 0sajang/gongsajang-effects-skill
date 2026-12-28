// 스위치: 유리 카드 위의 스위치가 말할 때마다 하나씩 켜진다
FX.switch = (stage, d) => {
  const G = d.color || '#34C759', N = d.items.length;
  const TILE = ['#FF8A1F', '#3478F6', '#8B5CF6', '#F43F6B'];
  stage.append(el('', `
    .sw { width: max-content; min-width: 720px; max-width: 800px; border-radius: 46px; padding: 20px 30px; color: #101114;
      background: linear-gradient(160deg, rgba(255,255,255,.86), rgba(240,243,248,.7)); border: 2px solid rgba(255,255,255,.7);
      box-shadow: 0 30px 70px rgba(0,0,0,.34), inset 0 2px 2px rgba(255,255,255,.75); }
    .sw-title { font-size: 36px; font-weight: 700; color: rgba(16,17,20,.62); letter-spacing: -.02em; padding: 14px 8px 8px; white-space: nowrap; }
    .sw-row { position: relative; display: flex; align-items: center; height: 116px; padding: 0 6px; }
    .sw-row + .sw-row::before { content: ''; position: absolute; left: 100px; right: 6px; top: 0; height: 2px; background: rgba(16,17,20,.1); }
    .sw-icon { position: relative; width: 70px; height: 70px; border-radius: 20px; flex: none; margin-right: 24px; background: #9a9ea6; overflow: hidden; }
    .sw-icon b { position: absolute; inset: 0; }
    .sw-icon svg { position: absolute; inset: 14px; width: 42px; height: 42px; color: #fff; }
    .sw-text { font-size: 48px; font-weight: 700; letter-spacing: -.03em; white-space: nowrap; margin-right: 30px; }
    .sw-track { position: relative; width: 118px; height: 70px; border-radius: 35px; margin-left: auto; flex: none; background: rgba(90,94,104,.42); overflow: hidden; }
    .sw-on { position: absolute; inset: 0; background: ${G}; }
    .sw-knob { position: absolute; left: 5px; top: 5px; height: 60px; border-radius: 30px; background: #fff; box-shadow: 0 4px 10px rgba(0,0,0,.28); }
  `, 'style'));
  const slot = el('slot'), card = el('sw glass');
  card.innerHTML = (d.title ? `<div class="sw-title">${esc(d.title)}</div>` : '') + d.items.map((i, n) => `<div class="sw-row">
    <div class="sw-icon"><b style="background:${TILE[n % 4]}"></b>${icon(i.icon)}</div><div class="sw-text">${esc(i.text)}</div>
    <div class="sw-track"><div class="sw-on"></div><div class="sw-knob"></div></div></div>`).join('');
  slot.append(card); stage.append(slot);
  const rows = [...card.querySelectorAll('.sw-row')].map(r => ({ r, tile: r.querySelector('b'), icon: r.querySelector('.sw-icon'),
    text: r.querySelector('.sw-text'), on: r.querySelector('.sw-on'), knob: r.querySelector('.sw-knob') }));
  rows.forEach(r => fitText(r.text, 470, .8));
  const rect = placeCard(slot, d.face, d.place);
  return { rects: [rect], glass: true, draw(t) {
    const a = at(t, d.start, .55), out = at(t, d.end - .3, .3, inCubic);
    card.style.opacity = clamp(a * 1.4) * (1 - out);
    card.style.transform = `translateY(${lerp(90, 0, a) + 50 * out}px) scale(${lerp(.92, 1, a)})`;
    rows.forEach((r, i) => {
      const s = d.items[i].t, p = at(t, s, .3, inOut), mid = Math.sin(p * Math.PI);
      const w = 60 + 18 * mid;  // 움직이는 동안 손잡이가 살짝 늘어난다
      r.knob.style.width = w + 'px';
      r.knob.style.transform = `translateX(${p * (108 - w)}px)`;
      r.on.style.opacity = clamp((p - .1) / .6);
      r.tile.style.opacity = clamp((p - .1) / .6);
      const b = Math.sin(Math.PI * at(t, s + .08, .4, outCubic));
      r.icon.style.transform = `scale(${1 + .14 * b})`;
      r.text.style.color = `rgba(16,17,20,${lerp(.5, 1, p)})`;
    });
  } };
};
