// 타임라인: 위는 진짜 장면·자막·소리로 채운 편집 화면, 아래는 얼굴
FX.timeline = (stage, d) => {
  const P = d.color || '#FFD84D', X0 = 48, W = 984, V = Math.min(d.dur, 8), PX = W / V, HOLE = 850;
  stage.append(el('', `
    .tl { position: absolute; left: 0; top: 0; width: 1080px; height: ${HOLE}px; background: linear-gradient(180deg, #14161b, #0b0c0f); }
    .tl-corner { position: absolute; left: 0; top: ${HOLE - 1}px; width: 1080px; height: 44px; }
    .tl-title { position: absolute; left: ${X0}px; top: 196px; width: ${W - 270}px; font-size: 62px; font-weight: 800; letter-spacing: -.035em; white-space: nowrap; line-height: 1.2; }
    .tl-code { position: absolute; right: ${X0}px; top: 210px; font-size: 40px; font-weight: 700; color: ${P}; letter-spacing: -.01em; }
    .tl-view { position: absolute; left: 0; top: 300px; width: 1080px; height: 520px; overflow: hidden; }
    .tl-roll { position: absolute; left: ${X0}px; top: 0; width: ${d.dur * PX}px; height: 520px; }
    .tl-tick { position: absolute; top: 0; width: 2px; height: 14px; background: rgba(255,255,255,.22); }
    .tl-tick.big { height: 24px; background: rgba(255,255,255,.5); }
    .tl-tick span { position: absolute; left: 9px; top: -3px; font-size: 24px; font-weight: 600; color: rgba(255,255,255,.55); }
    .tl-film { position: absolute; left: 0; top: 48px; height: 190px; width: 100%; display: flex; border-radius: 18px; overflow: hidden; border: 3px solid ${P}; }
    .tl-film div { flex: 1; min-width: 0; background-size: 175%; border-right: 2px solid rgba(0,0,0,.45); }
    .tl-cap { position: absolute; top: 258px; height: 84px; border-radius: 16px; background: #2b3350; overflow: hidden; }
    .tl-cap b { position: absolute; inset: 0; background: linear-gradient(90deg, #3f6bff, #6b8cff); }
    .tl-cap span { position: absolute; left: 18px; right: 8px; top: 0; line-height: 84px; font-size: 36px; font-weight: 700; letter-spacing: -.035em; white-space: nowrap; }
    .tl-wave { position: absolute; left: 0; top: 362px; height: 140px; width: 100%; border-radius: 16px; background: #10302a; overflow: hidden; }
    .tl-wave svg { position: absolute; inset: 0; width: 100%; height: 100%; }
    .tl-head { position: absolute; left: ${X0}px; top: 0; width: 0; height: 520px; }
    .tl-head i { position: absolute; left: -2.5px; top: 14px; width: 5px; height: 506px; border-radius: 3px; background: #fff; box-shadow: 0 0 18px rgba(255,255,255,.75); }
    .tl-head b { position: absolute; left: -17px; top: 0; width: 34px; height: 34px; background: #fff; border-radius: 9px 9px 17px 17px; box-shadow: 0 3px 12px rgba(0,0,0,.5); }
  `, 'style'));
  const ticks = [...Array(Math.floor(d.dur * 2) + 1)].map((_, k) => `<div class="tl-tick ${k % 2 ? '' : 'big'}" style="left:${k / 2 * PX}px">${k % 2 ? '' : `<span class="num">${k / 2}초</span>`}</div>`).join('');
  const f = d.face || [380, 500, 700, 960], cy = (f[1] + f[3]) / 2 / 1920, cx = (f[0] + f[2]) / 2 / 1080;
  const n = d.wave.length, bars = d.wave.map((v, k) => { const h = 6 + 118 * v; return `<rect x="${(k + .22) * 10}" y="${70 - h / 2}" width="5.6" height="${h}" rx="2.8"/>`; }).join('');
  const box = el('tl', `<div class="tl-title">${esc(d.title)}</div><div class="tl-code num"></div>
    <div class="tl-view"><div class="tl-roll">${ticks}
      <div class="tl-film">${d.thumbs.map(s => `<div style="background-image:url(${s});background-position:${cx * 100}% ${clamp((cy * 334 - 88) / 144) * 100}%"></div>`).join('')}</div>
      ${d.items.map((i, k) => { const e = Math.min(i.said, d.items[k + 1]?.t ?? d.dur); return `<div class="tl-cap" style="left:${i.t * PX}px;width:${Math.max(40, (e - i.t) * PX - 5)}px"><b></b><span>${esc(i.text)}</span></div>`; }).join('')}
      <div class="tl-wave"><svg viewBox="0 0 ${n * 10} 140" preserveAspectRatio="none" fill="#1f6b5a">${bars}</svg><svg class="lit" viewBox="0 0 ${n * 10} 140" preserveAspectRatio="none" fill="#3ddfb2">${bars}</svg></div>
    </div><div class="tl-head"><i></i><b></b></div></div>`);
  stage.append(box);
  stage.append(el('tl-corner', `<svg width="1080" height="44"><path d="M0 0H1080V44A44 44 0 0 0 1036 1H44A44 44 0 0 0 0 44Z" fill="#0b0c0f"/></svg>`));
  const q = s => box.querySelector(s), caps = [...box.querySelectorAll('.tl-cap')];
  fitText(q('.tl-title'), W - 270, .7);
  caps.forEach((c, k) => { const s = c.querySelector('span'); let z = 36; while (s.scrollWidth > s.clientWidth + 1 && z > 25) s.style.fontSize = (z -= 1) + 'px';
    if (s.scrollWidth > s.clientWidth + 1) WARN.push(`자막 칸보다 글자가 길어요: "${d.items[k].text}" 더 짧게 줄이세요.`); });
  return { full: true, draw(t) {
    const roll = clamp(t - V * .62, 0, d.dur - V) * PX;
    q('.tl-roll').style.transform = `translateX(${-roll}px)`;
    q('.tl-head').style.transform = `translateX(${t * PX - roll}px)`;
    q('.tl-code').textContent = `00:${String(Math.floor(t)).padStart(2, '0')}.${Math.floor(t * 10 + 1e-6) % 10}`;
    q('.lit').style.clipPath = `inset(0 ${100 - 100 * t / d.dur}% 0 0)`;
    caps.forEach((c, k) => {
      const p = at(t, d.items[k].t, .22), pop = Math.sin(Math.PI * at(t, d.items[k].t, .3, outCubic));
      c.querySelector('b').style.opacity = p; c.style.transform = `scaleY(${1 + .1 * pop})`;
      c.querySelector('span').style.color = `rgba(255,255,255,${lerp(.55, 1, p)})`;
    });
  } };
};
