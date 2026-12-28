// 뉴스컷: 신문 화면이 빠르게 바뀌어도 단어 하나는 같은 자리, 같은 크기
FX.news = (stage, d) => {
  const M = d.color || '#C9FF3B', STEP = .22, CY = 1010;
  stage.append(el('', `
    .nw { position: absolute; inset: 0; overflow: hidden; }
    .nw-in { position: absolute; left: 0; top: 0; width: 1080px; }
    .nw-h { position: absolute; font-size: 96px; line-height: 1.36; white-space: nowrap; }
    .nw-h div { white-space: pre; }
    .nw-key { position: absolute; font-family: Pretendard; font-weight: 800; font-size: 96px; letter-spacing: -.03em; line-height: 1.2; color: #0d0f12; background: ${M};
      padding: 2px 20px 6px; border-radius: 10px; white-space: nowrap; }
    .gapw { display: inline-block; }
    .nw-top, .nw-photo, .nw-body, .nw-tag { position: absolute; }
    .nw-photo { background-size: cover; }
    .nw-body { font-size: 33px; line-height: 1.62; overflow: hidden; font-weight: 500; text-align: justify; word-break: break-all; }
  `, 'style'));
  const key = el('nw-key', esc(d.word));
  stage.append(key);
  const kw = key.offsetWidth, kh = key.offsetHeight, KX = 540 - kw / 2, KY = CY - kh / 2;
  if (kw > 640) WARN.push('고정할 단어가 너무 길어요. 2~5글자가 좋아요.');
  key.style.left = KX + 'px'; key.style.top = KY + 'px'; key.style.zIndex = 9;

  const f = d.face || [380, 500, 700, 960];
  // 화면 여섯 종류: 신문, 흑백 신문, 웹 기사, 경제지, 매거진, 속보
  const S = [
    { bg: '#f4efe4', ink: '#17130d', font: '800 96px Myeongjo, Pretendard', name: '오늘의 노트', nf: '800 104px Myeongjo, Pretendard', rule: 'double 10px #17130d', gray: false, ls: '-.05em' },
    { bg: '#ffffff', ink: '#0f1720', font: '800 96px Pretendard', name: 'WORD LOG', nf: '800 56px Pretendard', bar: '#0f2a5c', barInk: '#fff', ls: '-.045em' },
    { bg: '#e9e6df', ink: '#111', font: '800 96px Myeongjo, Pretendard', name: '아침 기록', nf: '800 92px Myeongjo, Pretendard', rule: 'solid 5px #111', gray: true, ls: '-.05em' },
    { bg: '#111418', ink: '#f5f7fa', font: '800 96px Pretendard', name: 'NOTE BOARD', nf: '800 58px Pretendard', bar: '#111418', barInk: '#C9CED6', rule: 'solid 3px #3a4048', ls: '-.045em' },
    { bg: '#ffe9e2', ink: '#5a1408', font: '96px BlackHan, Pretendard', name: '콘텐츠 저널', nf: '88px BlackHan, Pretendard', rule: 'solid 8px #5a1408', ls: '-.02em' },
    { bg: '#1d3fd1', ink: '#ffffff', font: '96px BlackHan, Pretendard', name: '지금 이 단어', nf: '76px BlackHan, Pretendard', bar: '#ffffff', barInk: '#1d3fd1', ls: '-.02em' },
  ];
  const N = Math.min(9, Math.max(5, Math.floor((d.end - d.start - .7) / STEP)));
  const words = d.body;
  const pages = [...Array(N)].map((_, k) => {
    const s = S[k % 6], head = d.headlines[k % d.headlines.length], ph = d.photos[(k * 2 + 1) % d.photos.length];
    const page = el('nw'); page.style.background = s.bg; page.style.color = s.ink; stage.append(page);
    // 제목을 단어 앞뒤로 줄바꿈: 단어가 든 줄이 화면 가운데 줄이 된다
    const at0 = head.indexOf(d.word), pre = head.slice(0, at0), post = head.slice(at0 + d.word.length);
    const h = el('nw-h'); h.style.font = s.font; h.style.lineHeight = 1.36; h.style.letterSpacing = s.ls; page.append(h);
    const meas = txt => { const m = el('', esc(txt), 'span'); m.style.whiteSpace = 'pre'; h.append(m); const w = m.getBoundingClientRect().width; m.remove(); return w; };
    const wrap = (parts, max) => parts.reduce((a, w) => { const c = a.length && a[a.length - 1] ? a[a.length - 1] + ' ' + w : w; if (a.length && meas(c) <= max) a[a.length - 1] = c; else a.push(w); return a; }, []);
    const glue = post.match(/^\S*/)[0], rest = post.slice(glue.length).trim().split(/\s+/).filter(Boolean);
    const gluePre = pre.match(/\S*$/)[0], before = pre.slice(0, pre.length - gluePre.length).trim().split(/\s+/).filter(Boolean);
    const L = 72, R = 1010;
    let lead = gluePre; const up = [...before];
    while (up.length && meas(up[up.length - 1] + ' ' + lead) < KX - L - 12) lead = up.pop() + ' ' + lead;
    if (before.length && lead && !gluePre) lead = lead.trimEnd() + ' ';
    let tail = glue; const down = [...rest];
    while (down.length && meas(tail + ' ' + down[0]) < R - KX - kw - 8) tail += ' ' + down.shift();
    const a = up.length ? wrap(up, R - L) : [], b = down.length ? wrap(down, R - L) : [];
    const lh = 96 * 1.36, lw = lead ? meas(lead) : 0, x = Math.min(L, KX - lw);
    const put = (txt, left, row) => { const e = el('', esc(txt)); e.style.cssText = `position:absolute;left:${left}px;top:${CY - lh / 2 + row * lh}px;line-height:${lh}px;`; h.append(e); };
    const lx = KX - lw - (lead ? 6 : 0), x0 = lead ? lx : KX;
    a.forEach((l, i) => put(l, clamp(x0, L - 24, Math.max(L - 24, R - meas(l))), i - a.length));
    if (lead) put(lead, lx, 0);
    if (tail) put(tail, KX + kw + 8, 0);
    b.forEach((l, i) => put(l, clamp(x0, L - 24, Math.max(L - 24, R - meas(l))), i + 1));
    const top = CY - lh / 2 - a.length * lh, bot = CY + lh / 2 + b.length * lh;
    const add = (cls, css, html = '') => { const e = el(cls, html); e.style.cssText = css; page.append(e); return e; };
    add('nw-top', `left:0;right:0;top:0;height:300px;background:${s.bar || 'transparent'}`);
    add('nw-top', `left:72px;right:72px;top:${s.bar ? 205 : 165}px;font:${s.nf};letter-spacing:-.03em;color:${s.barInk || s.ink};text-align:${s.bar ? 'left' : 'center'}`, esc(s.name));
    if (s.rule) add('nw-top', `left:72px;right:72px;top:306px;border-top:${s.rule}`);
    const py = 350, phh = Math.max(180, top - py - 46);
    // 사진은 얼굴이 보이게 자른다
    const pw = 936, scale = Math.max(pw / 1080, 1) * (k % 3 === 1 ? 1.25 : 1), iw = 1080 * scale, ih = 1920 * scale;
    const px = clamp(pw / 2 - (f[0] + f[2]) / 2 * scale, pw - iw, 0), pyy = clamp(phh * .5 - (f[1] + f[3]) / 2 * scale, phh - ih, 0);
    add('nw-photo', `left:72px;top:${py}px;width:${pw}px;height:${phh}px;background-image:url(${ph});background-size:${iw}px ${ih}px;background-position:${px}px ${pyy}px;${s.gray ? 'filter:grayscale(1) contrast(1.15);' : ''}`);
    const cols = k % 2 ? 1 : 2, from = (k * 23) % Math.max(1, words.length - 40), txt = (words.slice(from) + ' ' + words + ' ').repeat(12).slice(0, 900);
    add('nw-body', `left:72px;right:72px;top:${bot + 34}px;bottom:0;color:${s.ink};opacity:.8;column-count:${cols};column-gap:44px;${s.font.includes('Myeongjo') ? 'font-family:Myeongjo;' : ''}`, esc(txt));
    return page;
  });
  return { full: true, draw(t) {
    const k = Math.floor((t - d.start) / STEP + 1e-6), over = k >= N;
    pages.forEach((p, i) => p.style.visibility = i === k ? 'visible' : 'hidden');
    const q = clamp(((t - d.start) % STEP) / STEP);
    if (!over) pages[k].style.transform = `scale(${1 + .018 * q})`, pages[k].style.transformOrigin = `540px ${CY}px`;
    const out = at(t, d.end - .22, .22, inCubic);
    key.style.opacity = 1 - out;
    key.style.transform = over ? `scale(${1 + .06 * Math.sin(Math.PI * at(t, d.start + N * STEP, .3, outCubic))})` : 'none';
  } };
};
