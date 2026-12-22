"""Build the web editor's National Gugak Center sound banks (Python 3, numpy, scipy, soundfile, pyloudnorm).
Usage: python3 tools/build-web-voices.py /directory/of/KOGL-downloads
Name each source after the Center's numeric download ID (no extension).
Use only the listed public digital instruments. Do not pass private SF2 or NIA recordings.
"""

import math, sys, json, hashlib, gzip
from pathlib import Path
import numpy as np
import scipy.signal as sg
from scipy.ndimage import binary_closing, gaussian_filter1d
import pyloudnorm as pyln
import soundfile as sf

R = 32000
source = Path(sys.argv[1])
out = Path(__file__).resolve().parents[1] / "assets" / "jeongak-web"
out.mkdir(parents=True, exist_ok=True)


def load(n):
    x, sr = sf.read(source / str(n), always_2d=True)
    x = x.mean(axis=1)
    d = math.gcd(sr, R)
    x = sg.resample_poly(x, R // d, sr // d, window=("kaiser", 10))
    x = sg.sosfiltfilt(sg.butter(2, 36, btype="highpass", fs=R, output="sos"), x)
    return (x / max(abs(x))).astype("float32")


def spans(n, x):
    a = x[: len(x) // 320 * 320].reshape(-1, 320)
    r = 10 * np.log10(1e-12 + np.mean(a * a, axis=1))
    b = binary_closing(np.pad(r > np.percentile(r, 99) - 31, 18), structure=np.ones(18))[18:-18]
    edge = np.diff(np.r_[0, b, 0])
    return [
        (s / 100, e / 100)
        for s, e in zip(np.flatnonzero(edge == 1), np.flatnonzero(edge == -1))
        if e - s > 40
        and not (n == 2684 and 500 < s < 600)
        and not (n == 2690 and (1800 < s < 1900 or 4200 < s < 4300))
    ]


def hz(k):
    return 440 * 2 ** ((k - 69) / 12)


def cents(y, k, bell=False):
    size = 32768
    F = np.abs(np.fft.rfft(y * np.hanning(len(y)), size))
    f = hz(k) * size / R
    peaks = []
    for h in range(1, 2 if bell else min(14, int(10000 / hz(k))) + 1):
        target = h * f
        width = min(0.047 * target, 0.39 * f)
        a, b = round(target - width), round(target + width)
        p = a + np.argmax(F[a : b + 1])
        if p in [a, b] or F[p] < (0.01 if bell else 0.036) * F.max():
            continue
        m = np.log(F[p - 1 : p + 2] + 1e-15)
        est = p + 0.5 * (m[0] - m[2]) / (m[0] - 2 * m[1] + m[2] + 1e-20)
        peaks.append((1200 * np.log2(est / target), F[p] ** 1.25))
    if not peaks:
        return np.nan
    peaks.sort()
    return peaks[np.searchsorted(np.cumsum([w for _, w in peaks]), sum(w for _, w in peaks) / 2)][0]


def loop(x):
    # Match amplitude, phase and texture over the entire crossfade.
    n = min(len(x) - 500, round(R * 2.10))
    w = min(round(0.084 * R), n // 9)
    best = (-np.inf, None, None)
    power = np.r_[0, np.cumsum(x[:n] ** 2, dtype=float)]
    lo = int(n * 0.74)
    for a in np.linspace(max(w + 40, round(n * 0.22)), int(n * 0.43), 14).astype(int):
        dots = sg.correlate(x[lo - w : n], x[a - w : a], mode="valid", method="fft")
        score = 2 * dots / (power[a] - power[a - w] + power[lo:] - power[lo - w : -w] + 1e-15)
        objective = score + np.linspace(0, 0.044, len(score)) - 0.025 * a / n
        objective[: max(0, a + round(R * 0.32) - lo)] = -np.inf
        i = objective.argmax()
        if objective[i] > best[0]:
            best = (objective[i], int(a), lo + int(i))
    score, a, b = best
    t = 0.5 - 0.5 * np.cos(np.linspace(0, np.pi, w))
    x[b - w : b] = (x[b - w : b] * (1 - t) + x[a - w : a] * t) / np.sqrt(
        1 - 2 * t * (1 - t) * (1 - np.clip(score, 0, 1))
    )
    x[b - 8 : b] = x[a - 8 : a]
    assert a > w and b - a > 0.26 * R and score > 0.15, (a, b, score)
    return x[: b + 300], [a, b]


def trim(x, hit):
    # Search a short window around the strike, retaining hammer or pick contact.
    a = x[: len(x) // 64 * 64].reshape(-1, 64)
    vol = np.mean(a**2, axis=1) ** 0.5
    ref = max(vol[:130])
    start = np.flatnonzero(vol >= ref * (0.085 if hit else 0.11))[0]
    return x[max(0, start - 4) * 64 :]


banks = {}


def begin(slug):
    global zones, audio, name
    name = slug
    zones = []
    audio = []


def pack(slug, pairs):
    zones, clips = zip(*pairs)
    mono = np.concatenate(clips)
    assert len(mono) < R * 180 and np.isfinite(mono).all()
    pcm = (np.clip(mono, -0.99, 0.99) * 32768).round().astype("int16")
    # Second differences of PCM16, low bytes followed by high bytes. gzip can
    # compress the high-byte stream well. Restore in two running sums, modulo
    # 2**16. This avoids both FLAC sniffing and resampling by browser decoders.
    delta = np.diff(pcm, n=2, prepend=np.zeros(2, dtype=np.int16))
    planes = np.stack((delta & 255, delta >> 8)).astype("uint8")
    data = gzip.compress(planes.tobytes(), compresslevel=6, mtime=0)
    low, high = np.frombuffer(gzip.decompress(data), dtype="uint8").reshape(2, -1)
    diff = low.astype(np.int16) | high.astype(np.int16) << 8
    decoded = np.cumsum(np.cumsum(diff, dtype=np.int16), dtype=np.int16)
    assert np.array_equal(pcm, decoded)
    digest = hashlib.sha256(data).hexdigest()[:10]
    asset = out / (slug + "-" + digest + ".pcm.gz")
    asset.write_bytes(data)
    print(
        slug,
        len(zones),
        round(len(mono) / R, 1),
        "s",
        round(asset.stat().st_size / 1e6, 2),
        "MB",
        flush=True,
    )
    return dict(file=asset.name, rate=R, frames=len(mono), zones=zones)


def save():
    # Plain scores and the pitch palette need only the main file.
    plain, gestures = [], []
    for zone, clip in zip(zones, audio):
        group = plain if zone["art"].endswith("기본음") or zone["art"] == "연주" else gestures
        group.append((zone, clip))
    banks[name] = pack(name, plain)
    if gestures:
        banks[name]["gestures"] = pack(name + "-art", gestures)


meter = pyln.Meter(R, block_size=0.16)


def soften_drift(x):
    # Keep short attack, breath and bow detail. Only reduce slow changes that would
    # otherwise be repeated at full depth every time a sustain loop wraps.
    hop = R // 100
    blocks = x[: len(x) // hop * hop].reshape(-1, hop)
    power = gaussian_filter1d(np.mean(blocks**2, axis=1), sigma=11)
    level = 10 * np.log10(power + 1.0e-10)
    delta = np.clip(np.median(level) - level, -8, 8)
    adj = 0.73 * np.sign(delta) * np.maximum(0, np.abs(delta) - 0.75)
    adj[:14] = adj[14]
    adj[-12:] = adj[-12]
    x *= np.interp(np.arange(len(x)), (np.arange(len(adj)) + 0.5) * hop, 10 ** (adj / 20))


def strike_head(y, head):
    # Residual ringing can cross the level threshold well before a fresh pluck.
    # Confirm a late attack in both the broadband signal and its high partials.
    # Preserve 5 ms of contact noise, and leave an already prompt attack alone.
    segment = y[: round(R * 0.18)]
    high = sg.sosfilt(sg.butter(3, 1200, btype="highpass", fs=R, output="sos"), segment)
    energy = np.mean(np.stack((segment, high)).reshape(2, -1, R // 1000) ** 2, axis=2)
    first = np.argmax(energy >= 0.24**2 * energy.max(axis=1, keepdims=True), axis=1)
    if first.min() >= 25 and np.ptp(first) <= 5:
        return max(head, (int(first.min()) - 5) / 1000)
    return head


def add(n, k, y, kind="기본음", sustain=False, rough=0, body=False, octave=0):
    y = y.astype(float)
    hit = name in ["gayageum", "geomungo", "yanggeum", "banghyang", "pyeonjong", "pyeongyeong"]
    bell = name in ["banghyang", "pyeonjong", "pyeongyeong"]
    if not body:
        y = trim(y, hit)
    if hit:
        length = 2.7 if name in ["pyeonjong", "yanggeum"] else 1.95
        if kind == "여린 기본음":
            length = 1.05
        if kind == "채굴림":
            length = 2
        y = y[: round(R * length)]
    expected = k + rough + octave
    if bell:
        tuning = cents(y[:12500], expected, True) + 100 * rough
    else:
        pos = np.arange(
            0.055 if hit else 0.14,
            min(len(y) / R - 0.14, 0.34 if hit else 0.85 if not sustain else 1.6),
            0.071,
        )
        vals = [cents(y[round(p * R) : round((p + 0.14) * R)], expected) for p in pos]
        tuning = np.nanmedian(vals) + 100 * rough
    if not np.isfinite(tuning) or abs(tuning) > 215:
        raise ValueError((name, n, k, tuning))
    if sustain:
        soften_drift(y)
        y, lp = loop(y)
    else:
        lp = None
        m = min(round(R * (0.105 if hit else 0.048)), len(y) // 4)
        y[-m:] *= 0.5 + 0.5 * np.cos(np.linspace(0, np.pi, m))
    m = round(R * (0.0015 if hit else 0.006))
    y[:m] *= 0.5 - 0.5 * np.cos(np.linspace(0, np.pi, m))
    width = R // 200
    env = np.sqrt(np.mean(y[: len(y) // width * width].reshape(-1, width) ** 2, axis=1))
    if hit:
        ref = np.sqrt(np.mean(env[2:40] ** 2))
    elif lp:
        ref = np.median(env[lp[0] // width : lp[1] // width])
    else:
        ref = np.percentile(env, 69)
    head = min(0.11, int(np.flatnonzero(env >= ref * 0.16)[0]) * 0.005)
    if name in ("gayageum", "yanggeum") and kind in ("연주", "튕김"):
        head = strike_head(y, head)
    # Match both the first beat and the loop in perceptual loudness, without
    # compressing the attack of a pluck. The editor lifts the two plucked lutes.
    first = meter.integrated_loudness(y[: round(R * 0.73)])
    if lp:
        held = meter.integrated_loudness(y[lp[0] : lp[1]])
        measured = 0.62 * first + 0.38 * held
    else:
        measured = first
    target = {
        "haegeum": -19.7,
        "ajaeng": -19.9,
        "daegeum": -17.2,
        "piri": -20.2,
        "gayageum": -23.1,
        "geomungo": -23.2,
        "yanggeum": -21.3,
    }.get(name, -21.9)
    if kind == "여린 기본음":
        target -= 1.4
    elif kind == "강한 기본음":
        target += 0.35
    elif kind == "자출":
        target -= 0.7
    gain = min(10 ** ((target - measured) / 20), (0.72 if hit else 0.67) / max(abs(y)))
    y *= gain
    assert abs(y).max() > 0.04
    print(
        n,
        k,
        kind,
        round(tuning, 1),
        round(len(y) / R, 3),
        round(head * 1000),
        round(ref * gain, 3),
        lp or "-",
        file=log,
    )
    z = dict(
        root=int(k),
        art=kind,
        source=n,
        cents=round(float(tuning), 2),
        frames=len(y),
        head=head,
    )
    if body:
        z["body"] = True
    if lp:
        z["loop"] = lp
    zones.append(z)
    audio.append(y)


def scale(n, keys, kind="기본음", sustain=False, rough=0, octave=0, keep=None):
    x = load(n)
    parts = spans(n, x)
    if len(parts) != len(keys):
        raise ValueError((n, len(keys), parts))
    for i, (k, (s, e)) in enumerate(zip(keys, parts)):
        if k is None or (keep and k not in keep):
            continue
        shift = rough[i] if isinstance(rough, list) else rough
        end = min(e - 0.10, s + (1.35 if n == 2385 else 2.24)) if sustain else e + 0.065
        y = x[max(0, round((s - 0.024) * R)) : round(end * R)]
        add(n, k, y, kind, sustain, shift, False, octave)


def phrases(n, rows, wind=False):
    # Entry points chosen inside clean solo phrases. Never loop plucked strings.
    x = load(n)
    for k, start, end, shift in rows:
        if not wind:
            start -= 0.102
        y = x[round(start * R) : round(end * R)]
        add(n, k, y, "연주", wind, shift, wind)


def wind_expression(n, keys, keep, art, rough):
    # The instrument's own vibrato and bends start several seconds into each long note.
    # Keep only the expressive part so the movement lands inside the written beat.
    x = load(n)
    sections = spans(n, x)
    assert len(sections) == len(keys)
    repeat = art == "요성표"
    for k, (a, b) in zip(keys, sections):
        if k not in keep:
            continue
        start, end = (b - 2.7, b - 0.5) if repeat else (b - 1.36, b)
        assert start > a
        add(n, k, x[round(start * R) : round(end * R)], art, repeat, rough, True)


def gesture(n, k, art, shift, index=0, cut=None):
    x = load(n)
    a, b = spans(n, x)[index]
    if cut:
        b = min(b, a + cut)
    add(n, k, x[round((a - 0.015) * R) : round(b * R)], art, False, shift)


log = sys.stderr
gay = [39, 41, 44, 46, 51, 53, 56, 58, 60, 63, 65, 68]
geomD = [39, 41, 44, 46, 48, 50, 51, 53]
geomU = [48, 51, 53, 55, 56, 58, 60, 62, 64, 66, 67]
yang = [51, 53, 56, 58, 60, 63, 65, 67, 68, 70, 72, 73, 75, 77, 80]
hae = [56, 58, 60, 61, 63, 65, 67, 68, 70, 72, 73, 75, 77, 79]
aja = [44, 46, 48, 53, 56, 58, 60, 63]
dae = [58, 60, 61, 63, 65, 67, 68, 70, 72, 73, 75, 77, 79, 80, 82, 84, 85, 87]
pi = [56, 58, 60, 61, 63, 65, 68, 70, 72, 73, 75, 77]
begin("haegeum")
scale(2406, hae, sustain=True)
scale(2474, hae, "여린 기본음", True, keep=[58, 60, 63, 65, 68, 70, 73, 75])
phrases(
    2567,
    [
        (58, 48.61, 49.66, 0),
        (63, 21.81, 22.79, 0.3),
        (65, 72.76, 74.21, 0.4),
        (68, 9.53, 11.46, 0.9),
        (70, 1.77, 3.68, 0.5),
        (73, 41.83, 42.84, 0.6),
        (75, 107.35, 108.36, 0.8),
    ],
    True,
)
gesture(2493, 63, "미는표", 0)
gesture(2475, 63, "흘림표", 1.7)
gesture(2476, 63, "요성표", 0.8, cut=2.28)
gesture(2479, 68, "요성표", 0.8, cut=2.26)
gesture(2480, 68, "겹요성표", 0.8)
gesture(2500, 63, "겹요성표", 0.6)
save()
begin("ajaeng")
scale(2383, aja, sustain=True)
scale(2382, aja, "강한 기본음", True, keep=[44, 46, 48, 53, 56, 58, 60])
phrases(
    2393,
    [
        (48, 130.42, 132.31, 0),
        (50, 126.43, 128.17, -0.2),
        (53, 9.14, 11.10, -0.1),
        (55, 67.55, 69.44, 0),
        (56, 47.75, 49.59, 0.9),
        (60, 51.86, 53.31, 0),
        (62, 50.12, 51.44, 0),
    ],
    True,
)
# Several jangdan use the fourth open string pulled up to Tae. Supply Hwang independently.
scale(2385, [None, 51, None], sustain=True)
gesture(2385, 51, "미는표", 0, 1)
gesture(2386, 56, "미는표", 0, 1)
gesture(2387, 53, "흘림표", -0.35, 1)
gesture(2388, 61, "요성표", 0.1, 1)
gesture(2389, 51, "겹요성표", 0.1, 1)
save()
begin("daegeum")
scale(2557, dae, sustain=True, rough=0.6)
wind_expression(2558, dae, [58, 61, 63, 65, 68, 70, 73, 75, 77, 80, 82, 85], "요성표", 0.6)
phrases(
    2627,
    [
        (65, 62.80, 63.63, 0),
        (68, 14.79, 16.05, 0.6),
        (70, 0.72, 1.64, 0.3),
        (73, 55.31, 56.36, 0.2),
        (75, 12.49, 13.38, 0.6),
        (77, 28.31, 29.07, 0.3),
    ],
    True,
)
save()
begin("piri")
scale(2505, pi, sustain=True, rough=1)
wind_expression(2506, pi, [56, 60, 63, 65, 68, 70, 73, 75, 77], "요성표", 1.1)
wind_expression(2508, pi, [58, 61, 63, 65, 68, 70, 73, 75], "미는표", 0.8)
wind_expression(2509, pi, [58, 61, 63, 65, 68, 70, 73, 75], "흘림표", 1)
phrases(
    2628,
    [
        (56, 28.42, 29.12, 0.9),
        (58, 91.56, 92.89, 0.3),
        (63, 85.03, 86.99, 0.5),
        (65, 45.43, 47.36, 0.1),
        (68, 76.94, 78.40, 0.6),
        (70, 56.23, 58.18, 0.4),
        (73, 8.55, 10.78, 1.1),
        (75, 65.62, 67.51, 0.8),
    ],
    True,
)
save()
begin("gayageum")
scale(2539, gay)
scale(2538, gay, "강한 기본음")
scale(2540, gay, "여린 기본음")
phrases(
    2622,
    [
        (46, 39.411, 40.80, -0.1),
        (51, 38.436, 38.975, -0.1),
        (53, 57.411, 57.89, -0.1),
        (56, 64.536, 65.39, 0.4),
        (58, 1.061, 1.44, 0),
        (63, 32.511, 32.93, 0),
        (65, 97.336, 98.15, 0),
        (68, 95.986, 96.31, 0.3),
    ],
)
scale(2542, gay, "전성")
scale(2545, gay, "튕김")
save()
begin("geomungo")
scale(2590, geomD, keep=[39, 41, 44, 46, 50])
scale(2596, geomU)
scale(2589, geomD, "강한 기본음", keep=[39, 41, 44, 46, 50])
scale(2595, geomU, "강한 기본음")
scale(2616, [51, 53, 55, 56, None, 60, 62, None, None, None], "자출")
phrases(
    2621,
    [
        (39, 60.686, 61.60, 0.2),
        (41, 24.186, 25.14, 0.3),
        (44, 17.411, 18.40, 0.1),
        (46, 9.636, 10.58, -0.1),
        (53, 37.586, 38.39, 0.1),
    ],
)
scale(2605, geomD, "전성", keep=[39, 41, 44, 46, 50])
scale(2611, geomU, "전성")
save()
begin("yanggeum")
scale(2684, yang, rough=0.85)
scale(2685, yang, "여린 기본음", rough=0.85)
phrases(
    2693,
    [
        (58, 39.011, 39.33, 0.8),
        (63, 72.486, 73.34, 0.8),
        (65, 25.286, 26.02, 0.8),
        (68, 32.961, 33.69, 1),
        (70, 13.711, 14.32, 0.8),
        (72, 0.561, 1.35, 0.7),
        (75, 54.736, 55.46, 0.9),
        (77, 61.111, 61.78, 0.8),
    ],
)
scale(2690, yang, "채굴림", rough=0.9)
save()
for slug, n, octave in [("pyeonjong", 2323, 0), ("pyeongyeong", 2319, 12), ("banghyang", 2266, 24)]:
    begin(slug)
    scale(n, list(range(60, 76)), octave=octave)
    save()
(out / "index.json").write_text(
    json.dumps(banks, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8"
)
