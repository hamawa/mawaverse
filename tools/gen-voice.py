# 게임에 실리는 목소리 파일(public/voice/v1)을 만드는 도구. 게임은 만들어 둔 MP3 만 쓴다: 확성기 대사를 더하거나 목소리를 바꿀 때만 돌린다.
#
# 목소리는 Supertonic 3 로 뽑는다 (코드 MIT · 모델 OpenRAIL-M. AI 로 만든 목소리라고 밝혀야 한다: 상점의 글에 적혀 있다).
# 약 400MB 이고 게임이 돌 때는 필요 없어서 저장소에 넣지 않는다. 받을 것:
#   https://github.com/supertone-oss-archive/supertonic 의 py 폴더            → {폴더}/code/py
#   https://huggingface.co/supertone-oss-archive/supertonic-3 의 onnx · voice_styles → {폴더}/assets
#   파이썬 패키지: numpy onnxruntime soundfile
#
# 쓰는 법 (한 번에 하나만 돌릴 것: 둘을 같이 돌리면 CPU 를 다투어 훨씬 느려진다)
#   확성기 대사:   python tools/gen-voice.py mega {폴더} "21|읽는 글" ["22|읽는 글" …]
#     번호는 src/shared/mega.ts 의 MEGA_LINES 순서(1부터)다. 대사는 끝에만 더한다.
#     읽는 글은 화면의 글과 달라도 된다. 소리 나는 대로 적는다: 웃음은 "하하하하하!", 한숨은 "하아...".
#     목소리마다 세 번 뽑아 말이 빠지지 않은 것 가운데 길이가 중간인 것을 고른다. 그래도 꼭 들어 볼 것: 말이 한 덩어리 빠진 채 나온 적이 있다.
#   채팅 목소리 팩의 글자 소리:   python tools/gen-voice.py pieces {폴더}
#     브라우저가 1년 동안 옛 파일을 쓰므로(firebase.json) 다시 만들면 폴더를 v2 로 바꾸고 src/shared/voice.ts 의 VOICE_DIR 도 고친다.
#   --out {폴더}: 다른 곳에 만들어 본다 (기본은 public/voice/v1)
import io
import os
import sys

import numpy as np
import soundfile as sf

SR = 44100
# Supertonic 의 목소리 · 게임의 파일 이름 · 글자 소리를 높이는 배수. 저장소 주인이 들어 보고 고른 넷이다 (게임의 "남자 2" 는 Supertonic 의 M3)
VOICES = (('F1', 'f1', 1.95), ('F2', 'f2', 2.0), ('M1', 'm1', 1.95), ('M3', 'm2', 1.9))


# ---------- 귀여운 변조 (확성기): 2.1배 빨리 감아 높인 뒤, 높이는 그대로 두고 모음 위주로 다시 늘여 원래 말하던 빠르기로 되돌린다 ----------
def spec(w, f):
    n = len(w)
    return np.fft.irfft(np.fft.rfft(w) * f(np.fft.rfftfreq(n, 1 / SR) + 1e-9), n)


def level(w, r=.16, peak=.93):
    return w * min(r / np.sqrt(np.mean(w[np.abs(w) > .02 * np.abs(w).max()] ** 2)), peak / np.abs(w).max())


def rms(w, n):
    return np.sqrt(np.mean(w[:len(w) // n * n].reshape(-1, n) ** 2, axis=1))


def runs(q):
    i = 0
    while i < len(q):
        j = i
        while j < len(q) and q[j] == q[i]:
            j += 1
        yield i, j, q[i]
        i = j


def trim(w):
    on = np.where(rms(w, 441) > .02 * rms(w, 441).max())[0]
    return w[max(0, on[0] - 2) * 441:(on[-1] + 6) * 441]


# 0.22초 넘게 쉬는 곳에서 나눈 말 덩어리들 [시작, 끝] (초)
def phrases(w, gap=.22):
    m = []
    for a, b, quiet in runs(rms(w, 441) < .03 * rms(w, 441).max()):
        if quiet or b - a <= 3:
            continue
        if not m or a * .01 - m[-1][1] > gap:
            m.append([a * .01, b * .01])
        else:
            m[-1][1] = b * .01
    return m


# 쉬는 틈을 뺀, 말한 시간 (초)
def talk(w):
    return sum(b - a for a, b in phrases(trim(w)))


# 쉬는 틈은 most 초까지만
def tight(w, most):
    e, out = rms(w, 441), []
    for a, b, quiet in runs(e < .03 * e.max()):
        x = w[a * 441:b * 441]
        if quiet and (b - a) * .01 > most:
            h = int(SR * most / 2)
            x = np.concatenate([x[:h], x[-h:]])
        out.append(x)
    return np.concatenate(out)


# p 배 빨리 감는다 (살짝 떨리게)
def higher(w, p, wig=.02, hz=6.2):
    w = spec(w, lambda f: 1 / (1 + (f / (.45 * SR / p)) ** 12))
    t = np.arange(int(len(w) / p * 1.1)) / SR
    pos = np.concatenate([[0], np.cumsum(p * (1 + wig * np.sin(2 * np.pi * hz * t)))[:-1]])
    pos = pos[pos < len(w) - 1]
    return spec(np.interp(pos, np.arange(len(w)), w), lambda f: 1 / (1 + (110 / f) ** 4) / (1 + (f / 12500) ** 6))


# 칸(hop)마다 0~1: 모음처럼 고르게 이어지는 소리인가. 둘째 값은 조용한 칸
def steady(x, hop):
    N = 1024
    n = max(1, (len(x) - N) // hop)
    win, r, e, S = np.hanning(N), np.zeros(n), np.zeros(n), np.zeros((n, 60))
    for i in range(n):
        s = x[i * hop:i * hop + N]
        e[i] = np.sqrt(np.mean(s ** 2))
        X = np.abs(np.fft.rfft(s * win, 2 * N)) ** 2
        a = np.fft.irfft(X)[:N]
        r[i] = a[SR // 900:SR // 150].max() / (a[0] + 1e-9)
        S[i] = np.log(X[:240].reshape(60, 4).sum(1) + 1e-6)
    flux = np.zeros(n)
    flux[1:-1] = np.abs(S[2:] - S[:-2]).mean(1)
    calm = np.clip(1.6 - flux / (np.median(flux[e > .1 * e.max()]) + 1e-9) * .8, 0, 1)
    k = np.hanning(9)
    return np.convolve(np.clip((r - .45) / .3, 0, 1) * calm * (e > .08 * e.max()), k / k.sum(), 'same'), e < .03 * e.max()


# 말소리 전체를 k 배로 늘인다: 모음은 많이, 자음·숨소리는 덜 (다 같이 늘이면 뭉개진다)
def longer(x, k, least=1.25, most=4.2):
    if k <= 1.02:
        return x
    hop = 220
    s, q = steady(x, hop)
    base = min(max(least, .66 * k), k)
    lo, hi = base, most
    for _ in range(30):
        K = (lo + hi) / 2
        if np.where(q, 1.0, base + s * (K - base))[~q].mean() < k:
            lo = K
        else:
            hi = K
    cum = np.concatenate([[0], np.cumsum(np.where(q, 1.0, base + s * ((lo + hi) / 2 - base))) * hop])
    L, N, H, R = int(cum[-1]), int(SR * .028), int(SR * .014), int(SR * .007)
    win, y, g, prev = np.hanning(N), np.zeros(L + 2 * N), np.zeros(L + 2 * N), None
    z = np.concatenate([np.zeros(R), x, np.zeros(2 * N + 2 * R)])
    for o in range(0, L, H):
        a = int(np.interp(o, cum, np.arange(len(cum)) * hop)) + R
        if a + R + N >= len(z):
            break
        if prev is not None:  # 앞 토막과 물결이 가장 잘 이어지는 자리를 찾아 붙인다
            t, seg = z[prev + H:prev + H + N], z[a - R:a + R + N]
            c = np.correlate(seg, t, 'valid')
            u = np.concatenate([[0], np.cumsum(seg ** 2)])
            a = a - R + int(np.argmax(c / np.sqrt(u[N:N + len(c)] - u[:len(c)] + 1e-6)))
        y[o:o + N] += win * z[a:a + N]
        g[o:o + N] += win
        prev = a
    return y[:L] / np.maximum(g[:L], .3)


# 저장소 주인이 고른 값: 높이 2.1배, 빠르기는 원래 말하던 그대로 (2026-12-23)
def cute(w, p=2.1, rest=.17):
    y = longer(tight(higher(trim(w), p), rest), p)
    a, b = int(SR * .006), int(SR * .05)
    y[:a] *= np.linspace(0, 1, a)
    y[-b:] *= np.linspace(1, 0, b) ** 1.5
    return level(y)


# ---------- 뽑기 ----------
def engine(root):
    sys.path.insert(0, os.path.join(root, 'code', 'py'))
    from helper import load_text_to_speech, load_voice_style
    tts = load_text_to_speech(os.path.join(root, 'assets', 'onnx'))
    assert tts.sample_rate == SR, tts.sample_rate

    def say(texts, voices, seed, steps, speed):
        np.random.seed(seed)
        w, d = tts.batch(texts, ['ko'] * len(texts), load_voice_style([os.path.join(root, 'assets', 'voice_styles', v + '.json') for v in voices]), steps, speed)
        return [np.asarray(w[i, :int(SR * d[i].item())], dtype=np.float64) for i in range(len(texts))]
    return say


def save(path, w):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    sf.write(path, w, SR, format='MP3', bitrate_mode='VARIABLE', compression_level=.55)
    return f'{len(w) / SR:.1f}초 · {os.path.getsize(path) / 1024:.0f}KB'


def mega(root, out, jobs):
    say = engine(root)
    for job in jobs:
        n, text = job.split('|', 1)
        takes = [say([text] * 4, [v for v, _, _ in VOICES], seed, 16, .85) for seed in (31, 41, 51)]
        usual = np.median([talk(w) for t in takes for w in t])
        for i, (_, name, _) in enumerate(VOICES):
            row = sorted((t[i] for t in takes), key=talk)
            whole = [w for w in row if talk(w) > .75 * usual] or row[-1:]  # 말이 빠진 것(다른 녹음보다 훨씬 짧다)은 거른다
            w = whole[len(whole) // 2]
            print(f'{int(n):02d}-{name}:', save(os.path.join(out, 'mega', f'{int(n):02d}-{name}.mp3'), cute(w)), '' if talk(w) > .75 * usual else '← 말이 빠졌을 수 있다')


# 채팅 목소리 팩: 첫소리 14 × 가운뎃소리 12 = 168글자를 하나씩 읽혀 정해진 간격으로 늘어놓는다. 짜임은 src/game/voice.ts 의 PIECE_* · src/shared/voice.ts 의 pieceOf 와 같다
# (맨 앞의 짧은 신호음은 브라우저마다 MP3 앞에 붙는 빈 시간이 달라서 자리를 다시 재는 데 쓴다)
CI = (0, 2, 3, 5, 6, 7, 9, 11, 12, 14, 15, 16, 17, 18)
VI = (0, 1, 2, 4, 6, 8, 9, 12, 13, 17, 18, 20)
ORDER = [chr(0xAC00 + (c * 21 + v) * 28) for c in CI for v in VI]
LEAD, FROM, GAP, LEN = .1, .2, .16, .135


# 읽은 소리에서 글자 하나를 잘라 낸다. 너무 짧거나 비었으면 None (다시 뽑는다)
def cut(x):
    k = int(SR * .005)
    e = np.sqrt(np.convolve(x ** 2, np.ones(k) / k, 'same'))
    if e.max() < .03:
        return None
    on = np.where(e > .05 * e.max())[0][0]
    y = x[max(0, on - int(SR * .008)):on + int(SR * .24)]
    if len(y) < int(SR * .15):
        return None
    z = rms(y, int(SR * .02))
    return y if (z > .15 * z.max()).sum() * .02 >= .08 else None


def piece(x, p):
    x = spec(x, lambda f: 1 / (1 + (f / (.45 * SR / p)) ** 12))
    y = np.interp(np.arange(0, len(x) - 1, p), np.arange(len(x)), x)[:int(SR * LEN)]
    y = y / (np.sqrt(np.mean(y ** 2)) + 1e-6) * .12
    y *= min(1, .8 / np.abs(y).max())
    k = int(SR * .012)
    y[-k:] *= np.linspace(1, 0, k)
    return y


def pieces(root, out, only):
    say = engine(root)
    for v, name, p in VOICES:
        if only and name not in only:
            continue
        got = {}
        for seed in range(3, 11):
            left = [c for c in ORDER if c not in got]
            for i in range(0, len(left), 28):
                part = left[i:i + 28]
                for c, x in zip(part, say([c + '!' for c in part], [v] * len(part), seed * 100 + i, 12, 1.0)):
                    y = cut(x)
                    if y is not None:
                        got[c] = y
            if len(got) == len(ORDER):
                break
        assert len(got) == len(ORDER), f'{name}: 못 뽑은 글자 ' + ''.join(c for c in ORDER if c not in got)
        w = np.zeros(int(SR * (LEAD + FROM + GAP * len(ORDER) + .2)))
        m, a = int(SR * .01), int(SR * LEAD)
        w[a:a + m] = .95 * np.sin(2 * np.pi * 1000 * np.arange(m) / SR + np.pi / 2)
        for i, c in enumerate(ORDER):
            y, k = piece(got[c], p), int(SR * (LEAD + FROM + GAP * i))
            w[k:k + len(y)] += y
        print(f'{name}:', save(os.path.join(out, f'{name}.mp3'), w))


if __name__ == '__main__':
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8', line_buffering=True)
    sys.dont_write_bytecode = True
    args = sys.argv[1:]
    dest = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'voice', 'v1')
    if '--out' in args:
        at = args.index('--out')
        dest = args[at + 1]
        del args[at:at + 2]
    if len(args) >= 3 and args[0] == 'mega':
        mega(args[1], dest, args[2:])
    elif len(args) >= 2 and args[0] == 'pieces':
        pieces(args[1], dest, args[2:])  # 뒤에 f1 f2 m1 m2 를 적으면 그 목소리만
    else:
        sys.exit('쓰는 법은 이 파일의 머리말을 볼 것')
