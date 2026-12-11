"""Generates assets/music/sample-ambient.wav, an original royalty-free ambient loop
used by the example post. Run: python tools/make_sample_music.py"""
import math, random, struct, wave, os

SR = 22050
CHORD_SEC = 5.0
chords = [  # Cmaj7, Am7, Fmaj7, G6 (MIDI notes)
    [48, 55, 59, 64], [45, 52, 55, 60], [41, 48, 52, 57], [43, 50, 55, 59],
]
seq = chords * 2
total = int(SR * CHORD_SEC * len(seq))
buf = [0.0] * total
f = lambda m: 440.0 * 2 ** ((m - 69) / 12)

# Pad: soft detuned sines with long fades
for ci, chord in enumerate(seq):
    start = int(ci * CHORD_SEC * SR)
    length = int((CHORD_SEC + 1.5) * SR)
    for note in chord:
        for det in (-0.12, 0.12):
            fr = f(note) * 2 ** (det / 12)
            w = 2 * math.pi * fr / SR
            for i in range(length):
                j = start + i
                if j >= total:
                    j -= total  # wrap so the loop is seamless
                t = i / SR
                env = min(1.0, t / 1.6) * min(1.0, max(0.0, (CHORD_SEC + 1.5 - t) / 1.8))
                buf[j] += 0.045 * env * (math.sin(w * i) + 0.25 * math.sin(2 * w * i))

# Bells: gentle arpeggio on top
random.seed(7)
for ci, chord in enumerate(seq):
    for k in range(4):
        note = random.choice(chord) + 24
        start = int((ci * CHORD_SEC + k * 1.25 + random.uniform(0, .2)) * SR)
        w = 2 * math.pi * f(note) / SR
        for i in range(int(2.5 * SR)):
            j = (start + i) % total
            env = math.exp(-i / SR * 2.2) * min(1.0, i / 200)
            buf[j] += 0.06 * env * (math.sin(w * i) + 0.3 * math.sin(3.01 * w * i) * math.exp(-i / SR * 4))

# Low-pass smoothing + normalize
out, prev = [], 0.0
for x in buf:
    prev += 0.35 * (x - prev)
    out.append(prev)
peak = max(abs(x) for x in out) or 1
os.makedirs("assets/music", exist_ok=True)
with wave.open("assets/music/sample-ambient.wav", "wb") as wv:
    wv.setnchannels(1); wv.setsampwidth(2); wv.setframerate(SR)
    wv.writeframes(b"".join(struct.pack("<h", int(x / peak * 0.8 * 32767)) for x in out))
print("wrote assets/music/sample-ambient.wav")
