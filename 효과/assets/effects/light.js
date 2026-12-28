// 조명: 방이 어두워지고 사람만 밝게 남는다. 여기서는 사람 뒤에 놓일 네온 글자와 빛줄기만 그린다.
// 배경을 어둡게 하고 글자를 사람 뒤로 보내는 일은 fx.py가 한다.
FX.light = (stage, d) => {
  const C = d.color || '#C9FF3B', f = d.face || [380, 560, 700, 960], cx = (f[0] + f[2]) / 2;
  stage.append(el('', `
    .lt-beam { position: absolute; top: -160px; width: 1500px; height: 1900px; filter: blur(38px); }
    .lt-beam i { position: absolute; inset: 0;
      background: radial-gradient(ellipse 60% 100% at 50% 0, rgba(255,246,224,.34), rgba(255,240,210,.10) 55%, transparent 80%);
      clip-path: polygon(44% 0, 56% 0, 92% 100%, 8% 100%); }
    .lt-halo { position: absolute; border-radius: 50%; background: radial-gradient(closest-side, ${C}40, ${C}14 55%, transparent); }
    .lt-w { position: absolute; font-family: BlackHan, Pretendard; white-space: nowrap; line-height: 1; letter-spacing: -.01em; color: #fffef4;
      text-shadow: 0 0 6px #fff, 0 0 18px ${C}, 0 0 44px ${C}, 0 0 96px ${C}, 0 0 170px ${C}; }
  `, 'style'));
  const beam = el('lt-beam', '<i></i>'); beam.style.left = cx - 750 + 'px'; stage.append(beam);
  const room = f[1] - SAFE.top;
  if (room < 150) WARN.push('얼굴이 화면 위쪽에 있어서 머리 뒤 글자 자리가 좁아요. 글자가 머리에 많이 가려질 수 있어요.');
  const ws = d.items.map(it => {
    const halo = el('lt-halo'), w = el('lt-w', esc(it.text)); stage.append(halo, w);
    w.style.fontSize = '100px';
    const r = w.offsetWidth / 100, s = Math.min(340, 960 / r, Math.max(150, room / .7));
    w.style.fontSize = s + 'px';
    if (s < 130) WARN.push(`글자가 길어서 작게 나와요: "${it.text}" 2~5글자로 줄이세요.`);
    const ww = r * s, x = clamp(cx - ww / 2, SAFE.left + 12, SAFE.right - 12 - ww);
    // 머리에 글자 아래쪽이 살짝 가려야 뒤에 있는 것처럼 보인다
    const y = Math.max(SAFE.top - 20, f[1] - s * .7);
    w.style.left = x + 'px'; w.style.top = y + 'px';
    halo.style.cssText += `left:${x - 220}px;top:${y - 260}px;width:${ww + 440}px;height:${s + 520}px`;
    return { w, halo, t: it.t };
  });
  // 네온이 켜질 때 두 번 깜빡인다
  const neon = q => q < 0 ? 0 : q < .05 ? .7 : q < .1 ? .12 : q < .17 ? .9 : q < .22 ? .3 : 1;
  return { full: true, draw(t) {
    const off = 1 - at(t, d.end - .4, .4, inOut);
    beam.style.opacity = at(t, d.start, .6, inOut) * off;
    ws.forEach((o, i) => {
      const next = ws[i + 1], on = next && t >= next.t ? 0 : neon(t - o.t) * off;
      const hum = 1 - .035 * (1 + Math.sin(t * 9.3 + i));
      o.w.style.opacity = on; o.halo.style.opacity = on * hum;
      o.w.style.transform = `scale(${lerp(1.04, 1, at(t, o.t, .5))})`;
    });
  } };
};
