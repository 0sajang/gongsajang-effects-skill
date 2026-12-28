// 모든 화면은 시각 t 하나로만 정해진다. 그래야 여러 장을 동시에 찍어도 똑같이 나온다.
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, p) => a + (b - a) * p;
const outExpo = p => p >= 1 ? 1 : 1 - Math.pow(2, -10 * p);
const outCubic = p => 1 - Math.pow(1 - p, 3);
const inCubic = p => p * p * p;
const inOut = p => p < .5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
const spring = p => p <= 0 ? 0 : p >= 1 ? 1 : 1 - Math.exp(-6.5 * p) * Math.cos(9.5 * p) * (1 - p * p);
const at = (t, s, d = .4, e = outExpo) => e(clamp((t - s) / d));
const el = (cls, html = '', tag = 'div') => { const n = document.createElement(tag); n.className = cls; n.innerHTML = html; return n; };
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const FX = {};
const WARN = [];

// 릴스에서 가려지는 곳: 위 상단바, 아래 설명란, 오른쪽 버튼 줄
const SAFE = { left: 48, right: 1032, top: 210, bottom: 1540, btnTop: 980, btnRight: 930 };

// 글자가 한 줄을 넘치면 조금 줄이고, 그래도 넘치면 알린다
function fitText(n, max, min) {
  let s = parseFloat(getComputedStyle(n).fontSize);
  const floor = s * min;
  while (n.scrollWidth > max + 1 && s > floor) n.style.fontSize = (s -= 1) + 'px';
  if (n.scrollWidth > max + 1) WARN.push(`글자가 길어서 잘려요: "${n.textContent}" 더 짧게 줄이세요.`);
}

// 얼굴 아래, 안 되면 얼굴 위에 카드 하나를 놓는다
function placeCard(slot, face, want, minScale = .74) {
  const w = slot.offsetWidth, h = slot.offsetHeight, gap = 44;
  const box = { below: [face ? Math.max(face[3] + gap, SAFE.top) : 900, SAFE.bottom], above: [SAFE.top, face ? face[1] - gap : SAFE.top] };
  const size = k => Math.min(1, (box[k][1] - box[k][0]) / h);
  let k = want === 'above' || want === 'below' ? want : size('below') >= minScale || size('below') >= size('above') ? 'below' : 'above';
  let s = size(k), top;
  if (s < minScale) {
    s = minScale;
    top = k === 'below' ? SAFE.bottom - h * s : SAFE.top;
    WARN.push('얼굴이 커서 카드가 얼굴 일부와 겹쳐요. 항목 수를 줄이거나 얼굴이 작게 나온 영상을 쓰세요.');
  } else top = k === 'below' ? Math.min(box.below[0] + 16, SAFE.bottom - h * s) : box.above[1] - h * s;
  // 사람 쪽으로 붙이되 오른쪽 버튼 줄은 피한다
  const cx = face ? (face[0] + face[2]) / 2 : 540, ww = w * s;
  const lim = top + h * s > SAFE.btnTop ? Math.max(SAFE.btnRight, 540 + ww / 2) : SAFE.right;
  const left = clamp(cx - ww / 2, SAFE.left, lim - ww);
  slot.style.left = left + 'px'; slot.style.top = top + 'px'; slot.style.transform = `scale(${s})`;
  return { x: left, y: top, w: w * s, h: h * s };
}

let now, D;
window.setup = async d => {
  D = d;
  const stage = document.getElementById('stage');
  await Promise.all([...[400, 500, 600, 700, 800].map(w => `${w} 40px Pretendard`), '800 40px Myeongjo', '40px BlackHan'].map(f => document.fonts.load(f, '가A1')));
  now = FX[d.effect](stage, d);
  await document.fonts.ready;
  await Promise.all([...document.images].map(i => i.decode()));
  // 찍을 범위: 카드 둘레에 그림자와 움직임 여유를 둔다. 영상 처리 때문에 짝수로 맞춘다
  if (now.full) return { clip: { x: 0, y: 0, width: 1080, height: 1920 }, glass: false, warn: WARN };
  const r = now.rects, m = 90, ev = v => Math.floor(v / 2) * 2;
  const x = ev(Math.max(0, Math.min(...r.map(q => q.x)) - m)), y = ev(Math.max(0, Math.min(...r.map(q => q.y)) - m));
  const x2 = Math.min(1080, Math.max(...r.map(q => q.x + q.w)) + m), y2 = Math.min(1920, Math.max(...r.map(q => q.y + q.h)) + m);
  return { clip: { x, y, width: ev(x2 - x), height: ev(y2 - y) }, glass: !!now.glass, warn: WARN };
};
window.renderAt = t => {
  const on = t >= D.start && t < D.end;
  document.getElementById('stage').style.visibility = on ? 'visible' : 'hidden';
  if (on) now.draw(t);
  return on;
};
