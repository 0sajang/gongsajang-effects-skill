# /// script
# requires-python = ">=3.10,<3.14"
# dependencies = [
#   "faster-whisper>=1.1",
#   "opencv-python-headless>=4.8,<6",
#   "numpy",
#   "onnxruntime",
#   "playwright>=1.45",
#   "static-ffmpeg>=2.7",
# ]
# ///
"""말하는 세로 영상에 디자인 효과를 입힌다.

  uv run fx.py check                     필요한 것 확인
  uv run fx.py listen 영상.mp4            말과 얼굴 위치 읽기  -> 영상_fx/words.txt
  uv run fx.py stills 영상_fx/plan.json   중요한 순간만 미리 보기 -> 영상_fx/stills.jpg
  uv run fx.py make   영상_fx/plan.json   완성 영상 만들기
"""
import argparse, json, math, os, re, shutil, subprocess, sys, tempfile, time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

for _s in (sys.stdout, sys.stderr):
    _s.reconfigure(encoding="utf-8", errors="replace")
os.environ.setdefault("OPENCV_LOG_LEVEL", "ERROR")
os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")
ASSETS = Path(__file__).resolve().parent.parent / "assets"
W, H = 1080, 1920
EFFECTS = {"checklist": "체크리스트", "switch": "스위치", "glass": "유리판", "timeline": "타임라인", "news": "뉴스컷", "light": "조명", "chat": "채팅"}
# 소리가 화면보다 늦게 시작하는 파일도 화면 시계에 맞춰 읽는다
ALIGN = ["-af", "aresample=async=1:first_pts=0"]
HOLE = 850  # 타임라인에서 얼굴 화면이 시작하는 높이


def stop(msg):
    raise SystemExit("멈춤: " + msg)


def full_ffmpeg():
    """필요한 기능이 다 든 ffmpeg인지 본다. 간소하게 만든 ffmpeg도 있기 때문이다."""
    if not (shutil.which("ffmpeg") and shutil.which("ffprobe")):
        return False
    ask = lambda x: subprocess.run(["ffmpeg", "-hide_banner", x], capture_output=True).stdout.decode("utf-8", "replace").split()
    return {"zscale", "tonemap", "gblur", "alphamerge"} <= set(ask("-filters")) and "libx264" in ask("-encoders")


def tools():
    """컴퓨터에 쓸 만한 ffmpeg가 있으면 그것을, 없으면 자동으로 받아서 쓴다."""
    if not full_ffmpeg():
        import static_ffmpeg
        static_ffmpeg.add_paths()
        d = os.path.dirname(static_ffmpeg.run.get_or_fetch_platform_executables_else_raise()[0])
        os.environ["PATH"] = d + os.pathsep + os.environ["PATH"]
    if not full_ffmpeg():
        stop("ffmpeg를 준비하지 못했어요. 인터넷 연결을 확인하고 다시 실행하세요.")


def run(cmd, **kw):
    p = subprocess.run([str(c) for c in cmd], capture_output=True, **kw)
    if p.returncode:
        stop("영상 처리 오류\n" + p.stderr.decode("utf-8", "replace")[-1500:])
    return p.stdout


# ---------- 영상 정보 ----------
def probe(path):
    d = json.loads(run(["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", path]))
    v = next((s for s in d["streams"] if s["codec_type"] == "video"
              and not s.get("disposition", {}).get("attached_pic")), None)
    a = next((s for s in d["streams"] if s["codec_type"] == "audio" and s.get("codec_name") not in (None, "unknown")), None)
    if not v:
        stop("영상 화면을 찾지 못했어요.")
    if not a:
        stop("소리가 없는 영상이에요. 말하는 영상이 필요해요.")
    w, h = v["width"], v["height"]
    rot = next((abs(int(x["rotation"])) for x in v.get("side_data_list", []) if "rotation" in x), 0)
    if rot in (90, 270):
        w, h = h, w
    n, dn = map(int, v.get("avg_frame_rate", "30/1").split("/"))
    fps = n / dn if dn and n else 30
    std = [(24000, 1001), (24, 1), (25, 1), (30000, 1001), (30, 1)]
    if fps > 40:
        fps /= 2
    fps = min(std, key=lambda r: abs(r[0] / r[1] - fps))
    return dict(w=w, h=h, fps=list(fps), dur=float(d["format"]["duration"]), acodec=a["codec_name"],
                aindex=a["index"], vindex=v["index"], trc=v.get("color_transfer", ""),
                matrix=v.get("color_space", ""), hdr=v.get("color_transfer") in ("arib-std-b67", "smpte2084"))


def has_filter(name):
    return re.search(rf"\s{name}\s", run(["ffmpeg", "-hide_banner", "-filters"]).decode("utf-8", "replace")) is not None


def base_filter(info, cx=None):
    """어떤 원본이든 1080x1920, 표준 색으로 맞춘다."""
    f = [f"fps={info['fps'][0]}/{info['fps'][1]}:start_time=0"]
    if info["hdr"]:  # 아이폰 HDR 영상은 그냥 쓰면 뿌옇게 나온다
        if has_filter("zscale"):
            f.append("zscale=t=linear:npl=203,format=gbrpf32le,zscale=p=bt709,tonemap=mobius:desat=0,"
                     "zscale=t=bt709:m=bt709:r=tv,format=yuv444p")
        else:
            print("알림: HDR 색을 정확히 바꾸지 못하는 ffmpeg예요. 색이 조금 달라 보일 수 있어요.")
    s = max(W / info["w"], H / info["h"])
    sw, sh = max(W, 2 * round(info["w"] * s / 2)), max(H, 2 * round(info["h"] * s / 2))
    x = (sw - W) // 2 if cx is None else int(min(max(cx * sw - W / 2, 0), sw - W))
    src709 = info["hdr"] or info["matrix"] in ("", "unknown", "bt709")
    inm = "bt709" if src709 else "auto"
    f.append(f"scale={sw}:{sh}:flags=lanczos+accurate_rnd+full_chroma_int:in_color_matrix={inm}:out_color_matrix=bt709:out_range=tv")
    f.append(f"crop={W}:{H}:{x}:{(sh - H) // 2}")
    return ",".join(f)


# ---------- 듣기 ----------
def envelope(wav):
    import numpy as np
    x = np.frombuffer(wav, np.int16).astype("float32") / 32768
    n = len(x) // 160
    e = np.sqrt((x[:n * 160].reshape(n, 160) ** 2).mean(1) + 1e-10)
    return 20 * np.log10(e)  # 0.01초마다의 소리 크기


def snap(words, db):
    """받아쓰기 시각은 앞의 조용한 틈까지 단어로 치는 일이 많다. 소리가 실제로 다시 올라오는 순간으로 늦춘다."""
    import numpy as np
    floor = float(np.percentile(db, 8))
    thr = max(floor + 9, float(np.percentile(db, 85)) - 26)
    loud = db > thr
    for w in words:
        a, b = int(max(0, w["s"] - .12) * 100), int(min(w["e"], w["s"] + 1.2) * 100)
        t, quiet = w["s"], 0
        for i in range(a, min(b, len(db) - 3)):
            if not loud[i]:
                quiet += 1
            else:
                if quiet >= 5 and loud[i:i + 3].all():
                    t = i / 100
                    break
                quiet = 0
        w["t"] = round(max(t, 0), 3)
    return words


def listen(a):
    tools()
    src = Path(a.video).resolve()
    if not src.exists():
        stop(f"파일이 없어요: {src}")
    info = probe(src)
    start, end = a.start or 0, min(a.end or info["dur"], info["dur"])
    if end - start < 2:
        stop("구간이 너무 짧아요. 2초 이상이어야 해요.")
    work = Path(a.out).resolve() if a.out else src.with_name(src.stem + "_fx")
    work.mkdir(parents=True, exist_ok=True)
    cut = ["-ss", start, "-t", end - start]

    import cv2, numpy as np
    # 얼굴: 초당 3장만 본다
    small = 480
    sw = 2 * round(info["w"] * small / info["h"] / 2)
    raw = run(["ffmpeg", "-v", "error", *cut, "-i", src, "-map", f"0:{info['vindex']}", "-vf",
               f"fps=3,scale={sw}:{small}", "-f", "rawvideo", "-pix_fmt", "bgr24", "-"])
    frames = np.frombuffer(raw, np.uint8).reshape(-1, small, sw, 3)
    model = np.frombuffer((ASSETS / "face.onnx").read_bytes(), np.uint8)  # 한글 폴더에서도 열리게 직접 읽는다
    det = cv2.FaceDetectorYN.create("onnx", model, np.array([], np.uint8), (sw, small), .6)
    found = []
    for i, f in enumerate(frames):
        _, r = det.detect(f)
        if r is not None:
            x, y, w, h = max(r, key=lambda q: q[2] * q[3])[:4]
            found.append([i / 3, x / sw, y / small, w / sw, h / small])
    cx = float(np.median([f[1] + f[3] / 2 for f in found])) if found else None
    s = max(W / info["w"], H / info["h"])
    fw, fh = info["w"] * s, info["h"] * s
    ox = min(max((cx if cx is not None else .5) * fw - W / 2, 0), fw - W)
    oy = (fh - H) / 2
    faces = [[round(t, 2), *(round(float(v)) for v in (x * fw - ox, y * fh - oy, w * fw, h * fh))] for t, x, y, w, h in found]

    wav = run(["ffmpeg", "-v", "error", *cut, "-i", src, "-map", f"0:{info['aindex']}", *ALIGN, "-ac", "1", "-ar", "16000", "-f", "s16le", "-"])
    from faster_whisper import WhisperModel
    print("말을 받아쓰는 중이에요. 처음 한 번은 받아쓰기 모델을 내려받아서 몇 분 걸려요.", flush=True)
    try:
        m = WhisperModel(a.model, device="cpu", compute_type="int8", cpu_threads=max(2, (os.cpu_count() or 4) // 2))
    except (MemoryError, RuntimeError) as e:
        if "alloc" not in str(e).lower() and not isinstance(e, MemoryError):
            raise
        stop("메모리가 모자라요. 다른 프로그램을 닫고 다시 하거나, 명령 끝에 --model small을 붙여 가벼운 받아쓰기로 실행하세요.")
    pcm = np.frombuffer(wav, np.int16).astype("float32") / 32768
    segs, _ = m.transcribe(pcm, language=a.lang or None, word_timestamps=True, vad_filter=True,
                           condition_on_previous_text=False)
    words = [dict(w=w.word.strip(), s=round(w.start, 3), e=round(w.end, 3)) for g in segs for w in g.words if w.word.strip()]
    if not words:
        stop("알아들은 말이 없어요. 소리가 들어 있는지 확인하세요.")
    snap(words, envelope(wav))
    data = dict(video=str(src), start=start, dur=round(end - start, 3), info=info, cx=cx, faces=faces, words=words)
    (work / "heard.json").write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    lines, line = [], []
    for i, w in enumerate(words):
        line.append(w)
        if i + 1 == len(words) or words[i + 1]["t"] - w["e"] > .35 or len(line) >= 9:
            lines.append(f"{line[0]['t']:6.2f}초  " + " ".join(q["w"] for q in line))
            line = []
    (work / "words.txt").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"길이 {end - start:.1f}초\n" + "\n".join(lines))
    if faces:
        f = face_box(faces, 0, end - start)
        print(f"얼굴(1080x1920 기준): 왼쪽 {f[0]} 위 {f[1]} 오른쪽 {f[2]} 아래(턱) {f[3]}")
    else:
        print("알림: 얼굴을 찾지 못했어요. 카드 자리는 화면 아래쪽으로 잡혀요.")
    print(f"계획 파일을 여기에 쓰세요: {work / 'plan.json'}")


def face_box(faces, s, e):
    import numpy as np
    near = [f for f in faces if s - .5 <= f[0] <= e + .5] or faces
    if not near:
        return None
    b = np.array([[x, y - h * .28, x + w, y + h * 1.04] for _, x, y, w, h in near])  # 머리카락과 턱 여유
    return [int(np.percentile(b[:, 0], 5)), int(np.percentile(b[:, 1], 5)),
            int(np.percentile(b[:, 2], 95)), int(np.percentile(b[:, 3], 95))]


# ---------- 계획 읽기 ----------
KNUM = {"하나": 1, "한": 1, "첫": 1, "둘": 2, "두": 2, "셋": 3, "세": 3, "넷": 4, "네": 4, "다섯": 5, "여섯": 6,
        "일곱": 7, "여덟": 8, "아홉": 9, "열": 10}
squash = lambda s: re.sub(r"[\s.,!?~'\"“”‘’·…]", "", s).lower()


class Heard:
    def __init__(self, words):
        self.words, self.text, self.owner = words, "", []
        for i, w in enumerate(words):
            q = squash(w["w"])
            self.text += q
            self.owner += [i] * len(q)

    def find(self, say, where, nth=1):
        q, at = squash(say), -1
        for _ in range(nth):
            at = self.text.find(q, at + 1) if q else -1
            if at < 0:
                stop(f"{where}: \"{say}\"라는 말을 영상에서 찾지 못했어요. words.txt에 적힌 그대로 옮겨 적으세요.")
        i, j = self.owner[at], self.owner[at + len(q) - 1]
        if at and self.owner[at - 1] == i:  # 단어 중간부터 옮겨 적은 경우
            w, k = self.words[i], sum(1 for o in self.owner[:at] if o == i)
            n = sum(1 for o in self.owner if o == i)
            return w["t"] + (w["e"] - w["t"]) * k / n, self.words[j]["e"]
        return self.words[i]["t"], self.words[j]["e"]


def honest(text, say, where, allow=()):
    """화면의 숫자는 그 순간 실제로 말한 숫자여야 한다."""
    spoken = {re.sub(r"\D", "", n) for n in re.findall(r"\d[\d,.]*", say)}
    spoken |= {str(v) for k, v in KNUM.items() if k in say} | {str(x) for x in allow}
    text = re.sub(r"\.(mp[34]|m4[av])\b", "", text, flags=re.I)  # 파일 이름의 mp4는 실적 숫자가 아니다
    for n in re.findall(r"\d[\d,.]*", text):
        if re.sub(r"\D", "", n) not in spoken:
            stop(f"{where}: 화면 숫자 \"{n}\"를 \"{say}\"에서 말하지 않았어요. 말한 숫자만 쓰세요.")


def load(plan_path):
    p = Path(plan_path).resolve()
    if not p.exists():
        stop(f"계획 파일이 없어요: {p}")
    try:
        plan = json.loads(p.read_text(encoding="utf-8-sig"))
    except json.JSONDecodeError as e:
        stop(f"plan.json 형식이 틀렸어요: {e}")
    heard = json.loads((p.parent / "heard.json").read_text(encoding="utf-8"))
    kind = {v: k for k, v in EFFECTS.items()}.get(plan.get("effect"), plan.get("effect"))
    if kind not in EFFECTS:
        stop("effect는 " + ", ".join(EFFECTS) + " 중 하나여야 해요.")
    h, dur, fps = Heard(heard["words"]), heard["dur"], heard["info"]["fps"]
    up = lambda t: math.ceil(t * fps[0] / fps[1] - 1e-6) * fps[1] / fps[0]  # 소리보다 먼저 뜨지 않게 다음 프레임으로
    if kind == "news":
        return p, heard, news(plan, heard, h, up, dur)
    limits = {"checklist": (2, 6), "switch": (2, 4), "glass": (1, 6), "timeline": (1, 40), "light": (1, 3), "chat": (1, 4), "news": (0, 0)}[kind]
    items = plan.get("items") or []
    if not limits[0] <= len(items) <= limits[1]:
        stop(f"{EFFECTS[kind]} 항목은 {limits[0]}~{limits[1]}개여야 해요.")

    def fill(it, where):
        it = dict(it)
        if not it.get("say"):
            stop(f"{where}: say가 비었어요.")
        s, e = h.find(it["say"], where, it.get("nth", 1))
        it["t"], it["said"] = up(s), e
        for k in ("text", "note", "label", "value", "unit"):
            if it.get(k) is not None:
                it[k] = str(it[k])
                honest(it[k], it["say"], where)
        for k in ("points", "steps"):
            if it.get(k):
                it[k] = [fill(q, f"{where} {k} {n + 1}") for n, q in enumerate(it[k])]
        shown = squash(it.get("text", "") + it.get("label", ""))
        said = squash(it["say"])
        if shown and not any(shown[i:i + 2] in said for i in range(max(1, len(shown) - 1))):
            print(f"확인 필요: {where} \"{it.get('text') or it.get('label')}\"가 말 \"{it['say']}\"과 많이 달라요.")
        return it

    items = [fill(it, f"{n + 1}번 항목") for n, it in enumerate(items)]
    if kind == "chat":
        for n, it in enumerate(items):
            who = it.get("who", "나")
            if who not in ("나", "AI") or not it.get("text"):
                stop(f"{n + 1}번 항목: who는 \"나\"나 \"AI\"이고 text가 있어야 해요.")
            it["who"] = "me" if who == "나" else "ai"
        if items[0]["who"] != "me":
            stop("채팅은 \"나\"가 치는 말로 시작해야 해요.")
    if any(b["t"] <= a["t"] for a, b in zip(items, items[1:])):
        stop("항목은 말한 순서대로 적어야 해요.")
    title = plan.get("title") or {}
    if isinstance(title, str):
        title = {"text": title}
    first = items[0]["t"]
    start = max(0, first - .9)
    if title.get("say"):
        start = min(up(h.find(title["say"], "제목", title.get("nth", 1))[0]), max(0, first - .5))
    if title.get("text"):
        honest(title["text"], title.get("say", ""), "제목", allow=[len(items)])
    last = max([items[-1]["t"], *(q["t"] for it in items for k in ("points", "steps") for q in it.get(k, []))])
    end = min(dur, plan.get("end") or max(last + 2.2, items[-1]["said"] + (1.8 if kind == "chat" else 1.0)))
    if dur - end < 1.2:
        end = dur + 1  # 끝까지 남겨 두기
    if kind == "timeline":  # 영상 내내 편집 화면으로 보인다
        start, end = 0, dur + 1
    data = dict(effect=kind, title=title.get("text", ""), items=items, start=round(start, 4), end=round(end, 4),
                dur=dur, color=plan.get("color"), place=plan.get("place", "auto"),
                face=face_box(heard["faces"], start, min(end, dur)))
    if kind == "timeline":
        f = data["face"] or [380, 500, 700, 960]
        data["cropy"] = 2 * int(min(max((f[1] + f[3]) / 2 - .46 * (H - HOLE), 0), HOLE) // 2)
        data["thumbs"] = frames_at(heard, [(k + .5) * dur / n for n in [max(8, min(60, round(dur * 1.15)))] for k in range(n)], 240)
        db = envelope(run(["ffmpeg", "-v", "error", "-ss", heard["start"], "-t", dur, "-i", heard["video"], "-map",
                           f"0:{heard['info']['aindex']}", *ALIGN, "-ac", "1", "-ar", "16000", "-f", "s16le", "-"]))
        lo, hi = sorted(db)[len(db) // 12], max(db)
        n = int(dur * 14)
        peak = lambda i: float(max(db[int(i * len(db) / n):int((i + 1) * len(db) / n) + 1]))
        data["wave"] = [round(max(0.0, min(1.0, (peak(i) - float(lo)) / float(hi - lo))) ** 1.3, 3) for i in range(n)]
    return p, heard, data


def frames_at(heard, times, width):
    """편집 화면과 신문 사진에 쓸 실제 영상 장면."""
    import base64
    from concurrent.futures import ThreadPoolExecutor
    info = heard["info"]
    def one(t):
        b = run(["ffmpeg", "-v", "error", "-ss", heard["start"] + t, "-i", heard["video"], "-frames:v", "1", "-vf",
                 base_filter(info, heard["cx"]) + f",scale={width}:-2:in_color_matrix=bt709:out_color_matrix=bt601:out_range=pc,format=yuvj420p",
                 "-map", f"0:{info['vindex']}", "-f", "image2pipe", "-c:v", "mjpeg", "-q:v", "3", "-"])
        return "data:image/jpeg;base64," + base64.b64encode(b).decode()
    with ThreadPoolExecutor(4) as ex:
        return list(ex.map(one, times))


def news(plan, heard, h, up, dur):
    w = plan.get("word") or {}
    if isinstance(w, str):
        w = {"text": w, "say": w}
    if not w.get("text") or not w.get("say"):
        stop("뉴스컷에는 word가 필요해요.")
    heads = plan.get("headlines") or []
    if not 3 <= len(heads) <= 6:
        stop("뉴스컷 headlines는 3~6개여야 해요.")
    spoken = " ".join(q["w"] for q in heard["words"])
    for x in heads:
        if w["text"] not in x:
            stop(f"제목에 \"{w['text']}\"라는 단어가 없어요: {x}")
        honest(x, spoken, "제목")
    t = up(h.find(w["say"], "단어", w.get("nth", 1))[0])
    if dur - t < 1.6:
        stop("영상이 끝나기 1.6초 전에는 그 단어가 나와야 해요. 더 앞에 나온 말을 고르거나 nth를 바꾸세요.")
    end = min(dur, t + 2.7)
    ts = [min(dur - .1, max(.1, t + d)) for d in (-2.4, -1.2, 0, 1.2, 2.4)]
    return dict(effect="news", word=w["text"], headlines=heads, items=[dict(text=w["text"], say=w["say"], t=t)], start=t,
                end=round(end, 4), dur=dur, color=plan.get("color"), body=spoken, photos=frames_at(heard, ts, 720),
                face=face_box(heard["faces"], t - 2.4, t + 2.4))


# ---------- 그리기 ----------
def open_stage(pw, data):
    args = ["--allow-file-access-from-files", "--force-color-profile=srgb", "--hide-scrollbars"]
    b, errs = None, []
    for kw in ({}, {"channel": "chrome"}, {"channel": "msedge"}):
        try:
            b = pw.chromium.launch(args=args, **kw)
            break
        except Exception as e:
            errs.append(str(e).splitlines()[0])
    if not b:
        stop("쓸 수 있는 브라우저가 없어요. fx.py check를 실행하면 자동으로 설치해요.\n" + "\n".join(errs))
    page = b.new_page(viewport={"width": W, "height": H}, device_scale_factor=1)
    bad = []
    page.on("pageerror", lambda e: bad.append(str(e)))
    page.on("requestfailed", lambda r: bad.append("못 불러온 파일: " + r.url))
    page.goto((ASSETS / "effects" / "stage.html").as_uri(), wait_until="load")
    rep = None
    try:
        rep = page.evaluate("d => window.setup(d)", data) if not bad else None
    except Exception as e:
        bad.append(str(e).split("Error: ")[-1].splitlines()[0])
    if bad:
        stop("효과 화면 오류: " + " / ".join(bad))
    return b, page, rep


def shoot(page, t, ui, mask, clip):
    if not page.evaluate("t => window.renderAt(t)", t):
        return False
    page.screenshot(path=str(ui), omit_background=True, clip=clip)
    if mask:
        page.evaluate("document.body.classList.add('mask')")
        page.screenshot(path=str(mask), omit_background=True, clip=clip)
        page.evaluate("document.body.classList.remove('mask')")
    return True


def worker(job):
    data, frames, fps, folder, clip, glass = job
    from playwright.sync_api import sync_playwright
    with sync_playwright() as pw:
        b, page, _ = open_stage(pw, data)
        for i in frames:
            ui, mask = Path(folder) / f"u{i:06d}.png", Path(folder) / f"m{i:06d}.png"
            if not shoot(page, i * fps[1] / fps[0], ui, mask if glass else None, clip):
                shutil.copyfile(Path(folder) / "blank.png", ui)
                if glass:
                    shutil.copyfile(Path(folder) / "blank.png", mask)
        b.close()


def graph(info, cx, clip, glass, data=None):
    """원본 위에 얹기. 유리 뒤의 흐림은 원본 화질로 여기서 만든다."""
    x, y, w, h = (clip[k] for k in ("x", "y", "width", "height"))
    rgb = "scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuva444p"
    g = f"[0:{info['vindex']}]{base_filter(info, cx)},format=yuv444p"
    if glass:
        # 유리판은 살짝 어두운 맑은 유리(흰 글자가 읽히게), 나머지는 밝은 유리
        look = "gblur=sigma=15:steps=3,eq=contrast=0.62:brightness=-0.10:saturation=0.75" if data and data["effect"] == "glass" else "gblur=sigma=26:steps=3,eq=saturation=1.35:brightness=0.02"
        g += (f",split[a][b];[b]crop={w}:{h}:{x}:{y},{look}[bl];"
              f"[2:v]alphaextract[m];[bl][m]alphamerge[gl];[a][gl]overlay={x}:{y}:format=yuv444[base];")
    elif data and data["effect"] == "timeline":  # 얼굴 화면을 아래쪽으로 옮긴다
        g += f",split[a][b];[b]crop={W}:{H - HOLE}:0:{data['cropy']}[low];[a][low]overlay=0:{HOLE}:format=yuv444[base];"
    else:
        g += "[base];"
    return g + f"[1:v]{rgb}[ui];[base][ui]overlay={x}:{y}:format=yuv444:eof_action=repeat,format=yuv420p[v]"


TAGS = ["-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
        "-bsf:v", "h264_metadata=colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1:video_full_range_flag=0"]


# ---------- 조명: 사람만 밝게 ----------
CUT = (512, 896)  # 사람을 찾을 때 쓰는 크기


def person_model(threads=0):
    import onnxruntime as ort
    o = ort.SessionOptions()
    o.intra_op_num_threads, o.log_severity_level = threads, 3
    # 윈도우 한글 경로에서도 열리게 파일 내용으로 연다
    return ort.InferenceSession((ASSETS / "person.onnx").read_bytes(), o, providers=["CPUExecutionProvider"])


def person(model, rgb):
    x = (rgb.astype("float32") / 127.5 - 1).transpose(2, 0, 1)[None]
    m = model.run(None, {model.get_inputs()[0].name: x})[0][0, 0]
    return (m.clip(0, 1) * 255).round().astype("uint8")


def small_frames(info, cx, before, after=()):
    """원본 장면을 사람 찾는 크기로 차례차례 읽는다."""
    import numpy as np
    w, h = CUT
    cmd = ["ffmpeg", "-v", "error", *before, "-filter_complex", f"[0:{info['vindex']}]{base_filter(info, cx)},"
           f"scale={w}:{h}:flags=area:in_color_matrix=bt709,format=rgb24[o]", "-map", "[o]", *after, "-f", "rawvideo", "-"]
    p = subprocess.Popen([str(c) for c in cmd], stdout=subprocess.PIPE)
    while len(b := p.stdout.read(w * h * 3)) == w * h * 3:
        yield np.frombuffer(b, np.uint8).reshape(h, w, 3)
    p.wait()


def relight(ui, mask, k, face):
    """투명 그림 한 장에 '어두운 방'과 '사람 뒤 네온'을 함께 담는다. 원본 화질은 건드리지 않는다."""
    import cv2, numpy as np
    f = face or [380, 560, 700, 960]
    # 사람과 떨어진 얼룩은 버린다
    n, lab, stat, _ = cv2.connectedComponentsWithStats((mask > 70).astype("uint8"))
    sx, sy = CUT[0] / W, CUT[1] / H
    core = lab[int(max(f[1], 0) * sy):int(f[3] * sy) + 1, int(max(f[0], 0) * sx):int(f[2] * sx) + 1]
    seen = set(np.unique(core).tolist())
    keep = np.isin(lab, [i for i in range(1, n) if i in seen or stat[i, 4] > .03 * mask.size]).astype("uint8")
    mask = mask * cv2.dilate(keep, np.ones((9, 9), np.uint8))
    m = cv2.resize(mask, (W, H), interpolation=cv2.INTER_CUBIC).astype("float32") / 255
    m = np.clip((m - .12) / .8, 0, 1)
    m = m * m * (3 - 2 * m)
    # 빛은 얼굴과 가슴에 모이고 아래로 갈수록 어두워진다
    fh, cx, cy = max(f[3] - f[1], 160), (f[0] + f[2]) / 2, (f[1] + f[3]) / 2
    yy, xx = np.ogrid[:H, :W]
    q = np.clip((np.sqrt(((xx - cx) / (1.9 * fh)) ** 2 + ((yy - cy - .7 * fh) / (1.35 * fh)) ** 2) - .8) / 1.0, 0, 1)
    lit = (1 - .86 * q * q * (3 - 2 * q)).astype("float32")
    dark = k * (1 - (.06 + .94 * m * lit))
    a2 = ui[..., 3].astype("float32") / 255 * (1 - m)
    a = 1 - (1 - dark) * (1 - a2)
    rgb = ui[..., :3].astype("float32") * (a2 / np.maximum(a, 1e-4))[..., None]
    return np.dstack([rgb, a * 255]).round().clip(0, 255).astype("uint8")


def dimming(data, t):
    ease = lambda p: 4 * p ** 3 if p < .5 else 1 - (-2 * p + 2) ** 3 / 2
    c = lambda x: min(1.0, max(0.0, x))
    return ease(c((t - data["start"]) / .6)) * (1 - ease(c((t - data["end"] + .4) / .4)))


def light_up(heard, data, tmp, total, before, cache):
    """찍어 둔 네온 그림마다 그 순간의 사람 모양을 맞춰 넣는다."""
    import cv2, numpy as np
    from concurrent.futures import ThreadPoolExecutor
    fps = heard["info"]["fps"]
    on = [i for i in range(total) if data["start"] <= i * fps[1] / fps[0] < data["end"]]
    cpus = os.cpu_count() or 4
    crew = max(1, min(4, cpus // 4))
    key = f"{heard['video']}|{os.path.getmtime(heard['video'])}|{heard['start']}|{heard['dur']}|{heard['cx']}|{CUT}|{total}"
    masks = {}
    if cache.exists():
        z = np.load(cache)
        if str(z["key"]) == key:
            masks = dict(zip(z["at"].tolist(), z["masks"]))
    todo = {i for i in on if i not in masks}
    if todo:
        print(f"사람을 배경에서 떼어내는 중이에요. {len(todo)}장이라 몇 분 걸려요.", flush=True)
        model, t0, wait = person_model(max(1, cpus // 2 // crew)), time.time(), []
        with ThreadPoolExecutor(crew) as ex:
            for i, im in enumerate(small_frames(heard["info"], heard["cx"], before, ["-frames:v", max(todo) + 1])):
                if i in todo:
                    wait.append((i, ex.submit(person, model, im)))
                if len(wait) >= crew * 4:
                    j, job = wait.pop(0)
                    masks[j] = job.result()
            masks.update({j: job.result() for j, job in wait})
        np.savez_compressed(cache, key=key, at=np.array(sorted(masks)), masks=np.stack([masks[i] for i in sorted(masks)]))
        print(f"사람 떼어내기 끝 ({time.time() - t0:.0f}초)", flush=True)

    def one(i):
        # 앞뒤 장면과 견줘 한 장만 튀는 얼룩을 없앤다
        near = [masks[j] for j in (i - 1, i, i + 1) if j in masks]
        m = np.median(near, axis=0).astype("uint8") if len(near) == 3 else masks.get(i, near[0] if near else None)
        if m is None:
            return
        f = tmp / f"u{i:06d}.png"
        ui = cv2.imdecode(np.fromfile(f, np.uint8), cv2.IMREAD_UNCHANGED)
        out = relight(ui, m, dimming(data, i * fps[1] / fps[0]), data["face"])
        f.write_bytes(cv2.imencode(".png", out, [cv2.IMWRITE_PNG_COMPRESSION, 1])[1].tobytes())
    with ThreadPoolExecutor(crew) as ex:
        list(ex.map(one, on))


def prepare(data):
    from playwright.sync_api import sync_playwright
    with sync_playwright() as pw:
        b, page, rep = open_stage(pw, data)
        b.close()
    for w in rep["warn"]:
        print("확인 필요: " + w)
    return rep


def moments(data):
    ts = [data["start"] + .15, data["start"] + .7]
    for it in data["items"]:
        ts += [it["t"] + .08, it["t"] + .5]
        if data["effect"] == "chat":  # 다 친 순간과 보낸 뒤도 본다
            ts += [(it["t"] + it["said"]) / 2, it["said"] + .1, it["said"] + .8]
        for k in ("points", "steps"):
            ts += [q["t"] + .3 for q in it.get(k, [])]
    if data["effect"] == "news":
        ts = [data["start"] + x for x in (.02, .24, .46, .68, .9, 1.12, 1.34, 1.56, 1.9, 2.4)]
    if data["effect"] == "timeline":
        ts = [data["dur"] * k / 11 for k in range(11)]
    ts.append(min(data["end"], data["dur"]) - .15)
    return sorted({round(min(t, data["dur"] - .1), 2) for t in ts})


def sheet(pics, out, cols=6, tw=300):
    import cv2, numpy as np
    th = round(tw * H / W)
    rows = []
    for i in range(0, len(pics), cols):
        row = []
        for t, im in pics[i:i + cols]:
            im = cv2.resize(im, (tw, th), interpolation=cv2.INTER_AREA)
            cv2.rectangle(im, (0, 0), (92, 28), (0, 0, 0), -1)
            cv2.putText(im, f"{t:.2f}s", (6, 21), cv2.FONT_HERSHEY_SIMPLEX, .6, (255, 255, 255), 1, cv2.LINE_AA)
            row.append(im)
        row += [np.zeros((th, tw, 3), np.uint8)] * (cols - len(row))
        rows.append(np.hstack(row))
    ok, buf = cv2.imencode(".jpg", np.vstack(rows), [cv2.IMWRITE_JPEG_QUALITY, 90])
    Path(out).write_bytes(buf.tobytes())


def grab(path, t):
    import cv2, numpy as np
    raw = run(["ffmpeg", "-v", "error", "-ss", max(0, t), "-i", path, "-frames:v", "1", "-f", "image2pipe", "-c:v", "png", "-"])
    return cv2.imdecode(np.frombuffer(raw, np.uint8), 1)


def stills(a):
    tools()
    p, heard, data = load(a.plan)
    import cv2, numpy as np
    from playwright.sync_api import sync_playwright
    info, rep = heard["info"], prepare(data)
    ts = [float(x) for x in a.at.split(",")] if a.at else moments(data)
    model = person_model() if data["effect"] == "light" else None
    tmp, pics = Path(tempfile.mkdtemp(prefix="reelsfx_")), []
    try:
        with sync_playwright() as pw:
            b, page, _ = open_stage(pw, data)
            for i, t in enumerate(ts):
                out, ui, mk = tmp / f"o{i}.png", tmp / f"u{i}.png", tmp / f"m{i}.png"
                src = ["-ss", heard["start"] + t, "-i", heard["video"]]
                if shoot(page, t, ui, mk if rep["glass"] else None, rep["clip"]):
                    if data["effect"] == "light":
                        im = next(small_frames(info, heard["cx"], src, ["-frames:v", "1"]))
                        pic = cv2.imdecode(np.fromfile(ui, np.uint8), cv2.IMREAD_UNCHANGED)
                        pic = relight(pic, person(model, im), dimming(data, t), data["face"])
                        ui.write_bytes(cv2.imencode(".png", pic)[1].tobytes())
                    extra = ["-loop", "1", "-i", ui] + (["-loop", "1", "-i", mk] if rep["glass"] else [])
                    g = graph(info, heard["cx"], rep["clip"], rep["glass"], data) + ";[v]scale=in_color_matrix=bt709,format=rgb24[o]"
                else:
                    extra, g = [], f"[0:{info['vindex']}]{base_filter(info, heard['cx'])},scale=in_color_matrix=bt709,format=rgb24[o]"
                run(["ffmpeg", "-y", "-v", "error", *src, *extra, "-filter_complex", g, "-map", "[o]", "-frames:v", "1", out])
                pics.append((t, cv2.imdecode(np.frombuffer(out.read_bytes(), np.uint8), 1)))
            b.close()
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    sheet(pics, p.parent / "stills.jpg")
    k = min(range(len(ts)), key=lambda i: abs(ts[i] - (data["items"][-1]["t"] + .5)))
    (p.parent / "still_big.jpg").write_bytes(cv2.imencode(".jpg", pics[k][1])[1].tobytes())
    print(f"미리 보기: {p.parent / 'stills.jpg'} (순간별), {p.parent / 'still_big.jpg'} (크게)")


def make(a):
    tools()
    p, heard, data = load(a.plan)
    info, fps, rep = heard["info"], heard["info"]["fps"], prepare(data)
    total = int(heard["dur"] * fps[0] / fps[1] + 1e-6)
    src = Path(heard["video"])
    out = Path(a.out).resolve() if a.out else src.with_name(f"{src.stem}_{EFFECTS[data['effect']]}.mp4")
    if out == src:
        stop("원본 파일 이름으로는 저장하지 않아요.")
    t0, tmp = time.time(), Path(tempfile.mkdtemp(prefix="reelsfx_"))
    try:
        c = rep["clip"]
        import cv2, numpy as np
        (tmp / "blank.png").write_bytes(cv2.imencode(".png", np.zeros((c["height"], c["width"], 4), np.uint8))[1].tobytes())
        n = max(1, min(a.workers, total // 20 or 1))
        jobs = [(data, list(range(k, total, n)), fps, str(tmp), c, rep["glass"]) for k in range(n)]
        with ProcessPoolExecutor(n) as ex:
            list(ex.map(worker, jobs))
        rate = f"{fps[0]}/{fps[1]}"
        cut = ["-ss", heard["start"], "-t", heard["dur"]] if heard["start"] or heard["dur"] < info["dur"] - .05 else []
        if data["effect"] == "light":
            light_up(heard, data, tmp, total, [*cut, "-i", src], p.parent / "person.npz")
        audio = ["-c:a", "copy"] if not cut and info["acodec"] == "aac" else ["-c:a", "aac", "-b:a", "256k"]
        cmd = ["ffmpeg", "-y", "-v", "error", *cut, "-i", src, "-framerate", rate, "-i", tmp / "u%06d.png"]
        if rep["glass"]:
            cmd += ["-framerate", rate, "-i", tmp / "m%06d.png"]
        out.parent.mkdir(parents=True, exist_ok=True)
        part = out.with_name(out.stem + ".part.mp4")
        cmd += ["-filter_complex", graph(info, heard["cx"], c, rep["glass"], data), "-map", "[v]", "-frames:v", total, "-map", f"0:{info['aindex']}",
                "-map_metadata", "-1", "-c:v", "libx264", "-crf", "16", "-preset", "medium", *TAGS, *audio, "-movflags", "+faststart", part]
        run(cmd)
        os.replace(part, out)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    print(f"완성: {out}  ({total}프레임, {time.time() - t0:.0f}초 걸림)")
    verify(out, heard, data, p.parent, total)


def verify(out, heard, data, work, total):
    """소리가 원본과 같은 자리인지, 길이와 색 정보가 맞는지 스스로 확인한다."""
    import numpy as np
    pcm = lambda f, x: np.frombuffer(run(["ffmpeg", "-v", "error", *x, "-i", f, "-map", "0:a:0", *ALIGN, "-ac", "1", "-ar", "8000", "-f", "s16le", "-"]), np.int16).astype("float32")
    o, n = pcm(heard["video"], ["-ss", heard["start"], "-t", heard["dur"]]), pcm(out, [])
    m = min(len(o), len(n), 8000 * 60)
    size = 1 << (2 * m - 1).bit_length()
    c = np.fft.irfft(np.fft.rfft(n[:m], size) * np.conj(np.fft.rfft(o[:m], size)))
    k = int(np.argmax(c))
    off = (k - size if k > size // 2 else k) / 8
    q = float(c.max() / (np.linalg.norm(o[:m]) * np.linalg.norm(n[:m]) + 1e-9))
    s = probe(out)
    frames = int(run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-count_packets", "-show_entries", "stream=nb_read_packets", "-of", "csv=p=0", out]).split()[0].strip(b","))
    good = abs(frames - total) <= 2 and abs(off) <= 20 and q > .95 and abs(s["dur"] - heard["dur"]) < .15 and (s["w"], s["h"]) == (W, H)
    print(f"확인: 소리 어긋남 {off:.1f}ms, 원본 소리와 일치 {q * 100:.1f}%, 길이 {s['dur']:.2f}초(원본 {heard['dur']:.2f}초), {s['w']}x{s['h']}, 화면 {frames}장(계획 {total}장)")
    print("뜨는 시각: " + ", ".join(f"{i.get('text') or i.get('label') or i['say']} {i['t']:.2f}초" for i in data["items"]))
    sheet([(t, grab(out, t)) for t in moments(data)], work / "result.jpg")
    print(f"결과 확인용 그림: {work / 'result.jpg'}")
    if not good:
        stop("소리나 길이, 화면 수가 원본과 달라요. 이 영상은 쓰지 말고 다시 만드세요.")


def check(a):
    print(f"파이썬 {sys.version.split()[0]} 정상")
    tools()
    print("ffmpeg 정상: " + shutil.which("ffmpeg"))
    from playwright.sync_api import sync_playwright
    def ok():
        with sync_playwright() as pw:
            for kw in ({}, {"channel": "chrome"}, {"channel": "msedge"}):
                try:
                    pw.chromium.launch(**kw).close()
                    return kw.get("channel", "내장 브라우저")
                except Exception:
                    pass
    name = ok()
    if not name:
        print("그림을 그릴 브라우저를 내려받는 중이에요(약 150MB).", flush=True)
        subprocess.run([sys.executable, "-m", "playwright", "install", "chromium"], check=True)
        name = ok()
    if not name:
        stop("브라우저를 준비하지 못했어요.")
    print("브라우저 정상: " + name)
    import cv2, faster_whisper  # noqa: F401
    print("받아쓰기·얼굴 찾기 정상\n준비 끝")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sp = ap.add_subparsers(dest="cmd", required=True)
    sp.add_parser("check").set_defaults(f=check)
    q = sp.add_parser("listen"); q.set_defaults(f=listen)
    q.add_argument("video"); q.add_argument("--start", type=float); q.add_argument("--end", type=float)
    q.add_argument("--out"); q.add_argument("--lang", default="ko")
    q.add_argument("--model", default="large-v3-turbo", help="느린 컴퓨터는 small")
    q = sp.add_parser("stills"); q.set_defaults(f=stills)
    q.add_argument("plan"); q.add_argument("--at")
    q = sp.add_parser("make"); q.set_defaults(f=make)
    q.add_argument("plan"); q.add_argument("--out")
    q.add_argument("--workers", type=int, default=max(1, min(5, (os.cpu_count() or 2) // 3)))
    a = ap.parse_args()
    a.f(a)


if __name__ == "__main__":
    main()
