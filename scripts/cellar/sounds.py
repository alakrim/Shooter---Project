"""Every sound in the cellar in one file: python -I sounds.py <oga> <unpacked> <repo> <out>

Cuts, slows, layers and levels CC0 recordings from OpenGameArt, adds a few that
are made from nothing (the tone, the hum, the bell), and lays them end to end.
  -> <out>/sounds.ogg (mono, 32 kHz) and <out>/sounds.json {name: [[start, length], ...]}
"""
import glob, json, os, subprocess, sys
import numpy as np

oga, box, repo, out = sys.argv[1:5]
R = 32000
rng = np.random.default_rng(9)
cache = {}


def load(name, a=0.0, b=None):
    """name: '<page>/<file>' in either folder, or a path below the repo."""
    if name not in cache:
        page, _, file = name.partition('/')
        hits = [name] if os.path.exists(name) else glob.glob(f'{box}/{page}/**/{glob.escape(file)}', recursive=True) + glob.glob(f'{oga}/{page}/{glob.escape(file)}') + glob.glob(f'{repo}/{name}')
        assert hits, name
        q = subprocess.run(['ffmpeg', '-v', 'error', '-i', hits[0], '-ac', '1', '-ar', str(R), '-f', 'f32le', '-'], capture_output=True)
        cache[name] = np.frombuffer(q.stdout, np.float32).astype(float)
    x = cache[name]
    return x[int(a * R): None if b is None else int(b * R)].copy()


def slow(x, k):
    """Lower and longer by the same amount."""
    n = int(len(x) / k)
    return np.interp(np.arange(n) * k, np.arange(len(x)), eq(x, hi=min(15000, 15000 / max(k, 1e-3))) if k > 1 else x)


def eq(x, lo=0, hi=1e9, tilt=0.0, bumps=()):
    """Cut below lo and above hi; tilt in dB an octave round 1 kHz; bumps (hz, dB, octaves)."""
    n = len(x) + 4096
    F = np.fft.rfft(x, n)
    f = np.maximum(np.fft.rfftfreq(n, 1 / R), 1)
    g = 1 / np.sqrt(1 + (lo / f) ** 6) / np.sqrt(1 + (f / hi) ** 6) * 10 ** (tilt * np.log2(f / 1000) / 20)
    for hz, db, w in bumps:
        g *= 10 ** (db / 20 * np.exp(-(np.log2(f / hz) / w) ** 2))
    return np.fft.irfft(F * g, n)[: len(x)]


def small(x, k=5, to=900):
    """A phone cannot play a deep note. It can play what a deep note does to a
    cheap loudspeaker, and the ear puts the note back."""
    b = eq(x, 25, 240)
    h = np.tanh(b / (np.abs(b).max() + 1e-9) * k)
    return mix((x, 1), (eq(np.abs(h) + 0.6 * h, 170, to), 0.8))


def drive(x, k):
    p = np.abs(x).max() + 1e-9
    return np.tanh(x / p * k) / np.tanh(k) * p


def mix(*layers):
    """(sound, gain[, delay in s])"""
    n = max(len(l[0]) + int((l[2] if len(l) > 2 else 0) * R) for l in layers)
    y = np.zeros(n)
    for l in layers:
        d = int((l[2] if len(l) > 2 else 0) * R)
        x = l[0]
        y[d: d + len(x)] += x / (loud(x) + 1e-9) * l[1]
    return y


def loud(x, w=0.05):
    n = max(1, int(w * R))
    k = len(x) // n
    if k < 1:
        return np.sqrt((x ** 2).mean()) + 1e-9
    e = np.sqrt((x[: k * n].reshape(k, n) ** 2).mean(1))
    return np.percentile(e, 92)


def trim(x, floor=0.02, lead=0.004, tail=0.05):
    e = np.abs(x) > floor * np.abs(x).max()
    i = np.nonzero(e)[0]
    return x[max(0, i[0] - int(lead * R)): i[-1] + int(tail * R)]


def fade(x, a=0.004, b=0.06):
    x = x.copy()
    n, m = min(len(x) // 2, int(a * R)), min(len(x) // 2, int(b * R))
    if n:
        x[:n] *= np.linspace(0, 1, n)
    if m:
        x[-m:] *= np.linspace(1, 0, m) ** 1.5
    return x


def loop(x, seam=1.0):
    """Ends where it begins."""
    n = int(seam * R)
    t = np.linspace(0, 1, n)
    y = x[:-n].copy()
    y[:n] = x[:n] * np.sqrt(t) + x[-n:] * np.sqrt(1 - t)
    return y


def noise(s, lo=0, hi=1e9, tilt=0.0):
    return eq(rng.normal(size=int(s * R)), lo, hi, tilt)


def env(x, *pts):
    """pts: (seconds, level)"""
    t = np.arange(len(x)) / R
    return x * np.interp(t, [p[0] for p in pts], [p[1] for p in pts])


def thump(hz=95, to=42, s=0.35):
    t = np.arange(int(s * R)) / R
    f = to + (hz - to) * np.exp(-t * 22)
    return np.sin(2 * np.pi * np.cumsum(f) / R) * np.exp(-t * 13)


Z, C, D, M = 'zombies-sound-pack/zombie-%d.wav', '80-cc0-creature-sfx/%s.ogg', '80-cc0-creture-sfx-2/%s.ogg', '16-monster-growls/monster.%d.ogg'
SFX, RPG, DOOR = '100-cc0-sfx-2/sfx100v2_%s.ogg', '50-rpg-sound-effects/%s.ogg', 'door-open-door-close-set/qubodup-Door%s.flac'
SPLAT, METAL = '8-wet-squish-slurp-impacts/impactsplat%02d.mp3.flac', 'metal-footsteps-on-concrete/metal_steps_%02d.wav'
GUN = json.load(open(repo + '/src/sounds.json'))
gun = lambda k: load('src/field.ogg', GUN[k][0], sum(GUN[k]))
bank = {}


def put(name, level, *sounds, **kw):
    """level: loudness in dB below full; peaks are rounded off, not cut."""
    a = bank.setdefault(name, [])
    for x in sounds:
        x = fade(x, **kw)
        x = x / loud(x) * 10 ** (level / 20)
        k = np.abs(x)
        x = np.where(k > 0.6, np.sign(x) * (0.6 + 0.38 * np.tanh((k - 0.6) / 0.38)), x)
        a.append(x)


# --- the dead ------------------------------------------------------------------------
ghoul = load('zombie-moans/darsycho__zombie-moans_0.ogg')
cut = lambda x, a, b: x[int(a * R): int(b * R)]
rasp = lambda i, k=0.7: slow(load(Z % i), k)
# Long and to nobody.
for i, (x, k, r) in enumerate([(load('undead-moans/undead-1.ogg'), 0.74, 17), (load('undead-moans/undead-2.ogg'), 0.8, 18), (load('undead-moans/undead-3.ogg'), 0.7, 16), (load('undead-moans/undead-4.ogg'), 0.68, 20), (cut(ghoul, 0.1, 3.1), 0.86, 21), (cut(ghoul, 3.4, 6.1), 0.8, 17), (cut(ghoul, 6.5, 8.8), 0.9, 19)]):
    y = slow(trim(x), k)
    b = rasp(r, 0.55)
    b = np.tile(b, 1 + len(y) // len(b))[: len(y)]
    put('moan', -20, env(mix((eq(y, 60, 3800), 1), (eq(b, 90, 2600), 0.42)), (0, 0.2), (0.35, 1), (len(y) / R - 0.6, 0.9), (len(y) / R, 0.0)), a=0.05, b=0.3)
for i in (16, 17, 18, 19, 21, 9):
    put('rattle', -23, eq(slow(load(Z % i), 0.78), 60, 4500), a=0.05, b=0.2)
for i, j in ((1, 6), (2, 15), (4, 7), (8, 10), (12, 5), (14, 3), (22, 23), (20, 13)):
    put('growl', -17, drive(mix((slow(load(Z % i), 0.82), 1), (slow(load(Z % j), 0.62), 0.5, 0.04)), 1.6), b=0.12)
howl = load('hungry-ghoul/hungry-ghoul_0.ogg')
e = np.abs(howl)
n = int(0.05 * R)
e = e[: len(e) // n * n].reshape(-1, n).mean(1) > 0.02
edge = np.nonzero(np.diff(e.astype(int)))[0] * 0.05
spans = [(a, b) for a, b in zip(edge[::2] if e[0] == 0 else edge[1::2], edge[1::2] if e[0] == 0 else edge[2::2]) if b - a > 0.45]
print('howls', [(round(float(a), 1), round(float(b - a), 1)) for a, b in spans])
for k, (a, b) in enumerate(sorted(spans, key=lambda s: s[0] - s[1])[:5]):
    y = load('hungry-ghoul/hungry-ghoul_0.ogg', a, b + 0.1)
    put('scream', -14, drive(mix((slow(trim(y), 0.88), 1), (slow(trim(load(M % (8, 9, 11, 15, 5)[k])), 0.8), 0.7, 0.03)), 2.2), b=0.25)
clicks = [D % f'bug_{i:02d}' for i in (5, 7, 8, 9, 10, 12, 13)] + [C % 'bug_02', C % 'bug_01']
for k in range(5):
    seq, t = [], 0.0
    for j in range(5 + k % 3):
        x = slow(trim(load(clicks[(k * 3 + j * 2) % len(clicks)])), 0.62 + 0.22 * rng.random())
        seq.append((x, 0.55 + 0.45 * rng.random(), t))
        t += 0.06 + 0.17 * rng.random()
    put('chitter', -21, mix(*seq, (eq(slow(load(C % ('burble_01', 'burble_02')[k % 2]), 0.7), 60, 1500), 0.4, 0.05)))
for k in range(3):
    put('pounce', -14, drive(mix((slow(load(C % ('scream_01', 'scream_02', 'monster_01')[k]), (1.05, 0.92, 0.85)[k]), 1), (slow(load('insect-or-alien-scream/insectoralien.flac'), 0.7), 0.5)), 2), b=0.2)
for i in (2, 4, 6, 8):
    put('mutter', -21, eq(mix((slow(load(D % f'human_{i:02d}'), 0.72), 1), (slow(load('ghost-breath/ghostbreath.flac', 0.6, 1.4), 1.1), 0.35)), 80, 3600), b=0.2)
put('dodge', -21, mix((env(noise(0.32, 250, 2600), (0, 0), (0.09, 1), (0.32, 0)), 1), (slow(load(RPG % 'cloth2'), 0.8), 0.6)), mix((env(noise(0.3, 300, 3200), (0, 0), (0.07, 1), (0.3, 0)), 1), (slow(load(RPG % 'cloth4'), 0.85), 0.6)))
for a, b in ((D % 'monster_19', 'monster-sound-effects-pack/monster-6.wav'), (D % 'monster_20', 'monster-sound-effects-pack/monster-8.wav'), (D % 'roar_05', 'monster-sound-effects-pack/monster-1.wav')):
    put('roar', -13, small(drive(mix((slow(load(a), 0.55), 1), (slow(load(b), 0.42), 0.9), (env(noise(2.2, 30, 160), (0, 0), (0.3, 1), (2.2, 0)), 0.25)), 2.4), 4, 1200), b=0.5)
for i in (3, 9, 14):
    put('boot', -17, small(mix((slow(load(METAL % i), 0.62), 0.8), (slow(load(D % 'stomp_01'), 0.8), 1), (thump(70, 34, 0.4), 1.1)), 6, 700))
for i in (1, 2, 4, 5, 10, 9):
    put('struck', -19, slow(load(f'zombie-skeleton-monster-voice-effects/zombieYell{i}.wav'), 0.8))
for i in (1, 3, 4):
    put('dying', -19, slow(load(f'zombie-skeleton-monster-voice-effects/zombieDeath{i}.wav'), 0.72), b=0.25)
put('dying', -20, slow(load(D % 'die_03'), 0.6), slow(cut(ghoul, 14.9, 15.8), 0.7), b=0.25)

# Sister Agathe hums, a children's round in the minor, to a ward that does not sleep.
def hum(notes, beat=0.62):
    y = []
    for f, l in notes:
        t = np.arange(int(l * beat * R)) / R
        if not f:
            y.append(0 * t)
            continue
        vib = 1 + 0.008 * np.sin(2 * np.pi * 5.1 * t + rng.random() * 6) * np.minimum(1, t * 3) + 0.004 * np.sin(2 * np.pi * 0.7 * t)
        ph = 2 * np.pi * np.cumsum(f * vib) / R
        v = sum(np.sin(k * ph) * a for k, a in ((1, 1), (2, 0.32), (3, 0.13), (4, 0.05), (5, 0.02)))
        y.append(v * np.minimum(1, t / 0.09) * np.minimum(1, (l * beat - t) / 0.12))
    y = np.concatenate(y)
    return y + 0.05 * eq(rng.normal(size=len(y)), 500, 2500) * np.convolve(np.abs(y), np.ones(900) / 900, 'same')


d, e_, f_, g_, a_ = 293.66, 329.63, 349.23, 392.0, 440.0
put('hum', -25, eq(hum([(d, 1), (e_, 1), (f_, 1), (d, 1.4), (0, 0.5), (d, 1), (e_, 1), (f_, 1), (d, 1.6), (0, 0.8), (f_, 1), (g_, 1), (a_, 2.4), (0, 0.6)]), 120, 1700), a=0.1, b=0.3)
strings = load('horror-sfx/horror_effect2.wav', 0.4, 6)
put('seen', -13, env(mix((slow(strings, 1.5)[: int(2.6 * R)], 1), (slow(load('female-high-pitched-scream-sfx/screams_0.ogg', 0, 1.4), 0.55), 0.45)), (0, 0), (0.05, 1), (0.6, 0.7), (2.6, 0)), a=0.02, b=0.8)

# --- flesh ---------------------------------------------------------------------------
for i, s in enumerate((SPLAT % 7, D % 'slime_03', D % 'slime_04', SPLAT % 8)):
    put('flesh', -17, mix((slow(load(s), 0.85)[: int(0.4 * R)], 1), (thump(120, 55, 0.16), 0.9), (load(SFX % f'hit_0{1 + i % 3}'), 0.4)), b=0.12)
for i in (1, 4, 6):
    put('burst', -14, mix((slow(load(SPLAT % i), 0.8), 1), (slow(load(SFX % 'wood_hit_01'), 1.1), 0.55), (thump(110, 40, 0.2), 0.8)), b=0.2)
for i in (1, 2, 3):
    put('drop', -18, small(mix((thump(78, 38, 0.35), 1), (slow(load(RPG % f'cloth{i}'), 0.7), 0.7), (slow(load(D % 'stomp_01'), 1.1), 0.7), (slow(load(RPG % 'dropLeather'), 0.8), 0.5, 0.09))), b=0.12)

# --- you -----------------------------------------------------------------------------
stone = load('different-steps-on-wood-stone-leaves-gravel-and-mud/stone01.ogg')
for i in range(8):
    grit = slow(load(RPG % f'footstep0{i}'), 0.8 + 0.05 * (i % 3))
    put('step', -24, eq(mix((slow(stone, 0.8 + 0.06 * (i % 4)), 0.8), (grit, 1), (thump(105, 60, 0.12), 0.45)), 45, 5200), b=0.05)
for i in (1, 2, 3):
    put('wet', -24, slow(load(SFX % f'footstep_wet_0{i}'), 0.85))
pant = load('breathing-tired/breathing_tired.wav')
put('pant', -27, loop(eq(pant, 150, 6000), 0.2), a=0, b=0)
put('beat', -21, eq(small(load('heartbeat-sounds/heartbeat_slow_0.wav', 0, 0.9), 9, 520), 30, 700), b=0.1)
for i in (1, 2, 5):
    put('hurt', -18, slow(load(f'zombie-skeleton-monster-voice-effects/humanYell{i}.wav'), 0.95))
put('last', -17, slow(load('zombie-skeleton-monster-voice-effects/humanDeath2.wav'), 0.85), b=0.3)
rip = env(noise(0.5, 900, 7000), (0, 0), (0.03, 0.5), (0.2, 0.7), (0.4, 1), (0.5, 0))
put('dress', -25, mix((rip, 0.8), (load(RPG % 'cloth1'), 1, 0.35), (load(RPG % 'cloth3'), 1, 0.7), (load(RPG % 'handleSmallLeather'), 0.8, 1.0)))
put('swap', -25, mix((load(RPG % 'beltHandle1'), 1), (load(RPG % 'metalLatch'), 0.5, 0.18)), mix((load(RPG % 'handleSmallLeather2'), 1), (load(RPG % 'metalClick'), 0.6, 0.2)))
put('search', -25, mix((load(RPG % 'handleSmallLeather'), 1), (load(RPG % 'bookPlace1'), 0.6, 0.3), (load(SFX % 'items_01'), 0.6, 0.5)), mix((load(RPG % 'cloth2'), 0.8), (load(RPG % 'metalPot1'), 0.5, 0.25), (load(RPG % 'bookFlip2'), 0.7, 0.45)), mix((load(SFX % 'items_02'), 0.9), (load(RPG % 'cloth4'), 0.8, 0.3)))
put('paper', -24, mix((load(RPG % 'bookFlip1'), 1), (load(RPG % 'bookFlip3'), 0.7, 0.25)))
put('take', -21, mix((load(RPG % 'metalPot2'), 0.8), (load(RPG % 'beltHandle2'), 1, 0.05)), mix((load(RPG % 'metalLatch'), 1), (load(RPG % 'handleCoins2'), 0.8, 0.1)))
put('rounds', -22, load(RPG % 'handleCoins'), load(RPG % 'handleCoins2'))
put('click', -23, load(RPG % 'metalClick'))
put('lamp', -26, slow(load(SFX % 'switch_01'), 1.0), slow(load(SFX % 'switch_02'), 1.0))

# --- what you carry ------------------------------------------------------------------
# A shot in a cellar is mostly the cellar.
def shot(x, k, deep, long=0.9):
    x = slow(x, k)
    t = np.arange(int(long * R)) / R
    boom = eq(rng.normal(size=len(t)), 35, 420) * np.exp(-t * 7)
    slap = sum(np.pad(x, (int(q * R), 0))[: int(long * R)] * g if len(x) + int(q * R) >= int(long * R) else np.pad(np.pad(x, (int(q * R), 0)), (0, int(long * R) - len(x) - int(q * R))) * g for q, g in ((0.017, 0.4), (0.029, 0.3), (0.046, 0.24), (0.071, 0.16)))
    return drive(mix((x, 1), (eq(slap, 100, 3200), 0.5), (boom, deep), (thump(130, 45, 0.3), deep * 1.1)), 2.6)


put('revolver', -9, shot(gun('fire10'), 0.92, 0.35, 0.7), shot(gun('fire11'), 0.88, 0.35, 0.7), b=0.3)
put('trenchgun', -7, shot(gun('fire00'), 0.8, 0.8), shot(gun('fire01'), 0.77, 0.8), b=0.35)
put('berthier', -8, shot(gun('fire30'), 0.98, 0.5), shot(gun('fire31'), 0.95, 0.5), b=0.35)
put('mp18', -12, shot(gun('fire10'), 1.12, 0.2, 0.4), shot(gun('fire11'), 1.08, 0.2, 0.4), shot(gun('fire12'), 1.14, 0.2, 0.4), b=0.2)
put('chauchat', -10, shot(gun('fire40'), 0.84, 0.45, 0.6), shot(gun('fire41'), 0.81, 0.45, 0.6), b=0.25)
put('lewis', -11, shot(gun('fire40'), 1.0, 0.3, 0.45), shot(gun('fire41'), 0.97, 0.3, 0.45), b=0.2)
put('bolt', -20, gun('bolt1'), gun('bolt2'))
put('pump', -19, mix((slow(gun('bolt1'), 0.85), 1), (load(RPG % 'doorClose_4'), 0.3, 0.02)))
put('open', -22, mix((load(RPG % 'metalLatch'), 1), (load(RPG % 'handleCoins2'), 0.8, 0.22)))
put('close', -20, mix((slow(load(RPG % 'metalLatch'), 1.15), 1), (load(RPG % 'metalClick'), 0.8, 0.05)))
put('shell', -22, slow(load(RPG % 'metalClick'), 0.7), slow(load(RPG % 'metalLatch'), 0.8))
put('swing', -23, env(noise(0.34, 180, 1700), (0, 0), (0.13, 1), (0.34, 0)))

# --- the house -----------------------------------------------------------------------
creak = load('tree-creaking/tree_creak.flac')
for i, (a, b) in enumerate(((0.1, 1.5), (3.0, 4.2), (4.0, 5.4))):
    put('door', -21, mix((load(DOOR % f'Open0{(1, 3, 2)[i]}'), 1), (slow(eq(cut(creak, a, b), 120, 5000), (0.8, 1.1, 0.95)[i]), 0.75, 0.08), (slow(load(RPG % f'creak{i + 1}'), 0.75), 0.5, 0.15)), b=0.2)
for k in ('Close04', 'Close06', 'Close10'):
    put('shut', -17, mix((slow(load(DOOR % k), 0.85), 1), (thump(85, 45, 0.25), 0.6)), b=0.2)
iron = lambda i, k=0.6: slow(load(SFX % f'metal_0{i}'), k)
put('iron', -18, mix((iron(3, 0.5), 0.8), (slow(cut(creak, 0.1, 1.5), 0.55), 0.6, 0.1), (load('old-elevator-door/old_elevator_door.mp3', 0.2, 1.4), 0.5)), b=0.3)
for i in (1, 2, 3):
    put('bang', -14, small(mix((slow(load(SFX % f'wood_hit_0{i}'), 0.6), 1), (thump(88, 38, 0.4), 1), (iron(i, 0.45)[: int(0.7 * R)], 0.18))), b=0.2)
wood = [load(SFX % f'wood_0{i}') for i in (1, 2, 3, 4)] + [load(RPG % 'chop')]
for k in range(2):
    put('break', -12, drive(mix(*[(slow(wood[(i + k) % 5], 0.55 + 0.4 * rng.random()), 1 - 0.09 * i, 0.05 * i + 0.05 * rng.random()) for i in range(7)], (slow(load(SFX % 'wood_hit_01'), 0.5), 1), (thump(90, 34, 0.45), 1.1)), 1.8), b=0.25)
for k in range(3):
    put('plank', -16, mix((slow(wood[k], 0.7), 1), (slow(wood[4], 0.75), 0.7, 0.04), (slow(load(RPG % f'creak{k + 1}'), 0.9), 0.55, 0.02)), b=0.2)
    put('nail', -17, mix((slow(load(SFX % f'metal_hit_0{1 + k % 2}'), 1.0 + 0.1 * k)[: int(0.3 * R)], 0.6), (slow(load(SFX % f'wood_hit_0{k + 1}'), 1.0), 1)), b=0.08)
put('pry', -19, mix((slow(cut(creak, 0.1, 1.5), 0.6), 1), (slow(load(RPG % 'creak2'), 0.6), 0.6, 0.2)), mix((slow(cut(creak, 4.0, 5.4), 0.62), 1), (slow(wood[2], 0.6), 0.6, 0.5)), b=0.2)


# A wheel nobody has oiled: it sticks and slips, once up and once down a turn.
def wheel(hz, s, seed):
    t = np.arange(int(s * R)) / R
    slip = 1 + 0.035 * np.sin(2 * np.pi * 31 * t + seed) + 0.02 * np.sin(2 * np.pi * 73 * t)
    y = np.zeros(len(t))
    for at, long, a, b in ((0.0, 0.42, 0.93, 1.09), (0.5, 0.36, 1.13, 0.97)):
        q = np.clip((t - at * s) / (long * s), 0, 1)
        ph = 2 * np.pi * np.cumsum(hz * (a + (b - a) * q) * slip) / R
        y += (np.sin(ph) + 0.45 * np.sin(2.003 * ph + 1) + 0.3 * np.sin(3.01 * ph) + 0.12 * np.sin(4.98 * ph)) * np.sin(np.pi * q) ** 0.6 * (0.55 + 0.45 * np.sin(2 * np.pi * 31 * t + seed) ** 2)
    roll = eq(rng.normal(size=len(t)), 90, 700) * 0.6
    return y + roll * 0.4


put('squeak', -26, wheel(1180, 0.62, 0), wheel(1310, 0.55, 2), wheel(1090, 0.7, 4), a=0.02, b=0.08)
put('stone', -21, *[slow(load(SFX % f'stones_0{i}'), 0.8) for i in (1, 2, 3)])
put('spark', -20, *[slow(load(SFX % f'stones_0{i}'), 1.35)[: int(0.35 * R)] for i in (1, 2, 3)])
put('breaker', -14, load('sfx-circuit-breaker/switch on.wav', 0.3, 0.94))
spin = load(SFX % 'loop_machine_03')
t = np.arange(int(4.2 * R)) / R
speed = 0.25 + 0.75 * np.clip(t / 3.6, 0, 1) ** 1.5
put('engine', -18, env(np.interp(np.cumsum(speed) % (len(spin) - 1), np.arange(len(spin)), spin), (0, 0.4), (3.6, 1), (4.2, 0.9)), b=0.6)
put('running', -20, loop(np.tile(eq(spin, 30, 2500), 3)[: int(4.5 * R)], 0.5), a=0, b=0)
hoist = load(SFX % 'loop_machine_01')
put('hoist', -20, loop(np.tile(slow(eq(hoist, 30, 1800), 0.7), 4)[: int(4.5 * R)], 0.5), a=0, b=0)
put('gate', -15, load('old-elevator-door/old_elevator_door.mp3'), b=0.3)
t = np.arange(int(2.8 * R)) / R
put('bell', -17, sum(np.sin(2 * np.pi * f * t) * a * np.exp(-t * k) for f, a, k in ((523, 0.5, 1.2), (1046 * 1.003, 1, 1.9), (1255, 0.55, 2.4), (1568 * 1.01, 0.42, 3.1), (2093 * 1.02, 0.3, 4.4), (2820, 0.2, 7))), b=0.4)
for i in (1, 2, 3):
    put('drip', -25, mix((slow(load(f'40-cc0-water-splash-slime-sfx/bubble_0{i}.ogg'), 1.3), 1), (env(noise(0.05, 2000, 7000), (0, 1), (0.05, 0)), 0.2)), b=0.05)
for i in (4, 5, 6):
    put('pipe', -21, eq(iron(i, 0.42), 60, 1800), b=0.4)
for a, b, k in ((0.0, 2.2, 0.35), (2.8, 4.4, 0.32), (3.9, 6.4, 0.4)):
    put('groan', -23, eq(slow(cut(creak, a, b), k), 40, 900), a=0.2, b=0.6)
put('rat', -29, slow(load('squeaky-rat/qubodupSqueakyRatPain.flac'), 0.9), slow(load('squeaky-rat/qubodupSqueakyRatDeath.flac'), 1.05))
breath = load('ghost-breath/ghostbreath.flac')
put('breath', -27, env(slow(breath, 0.9), (0, 0), (1.2, 1), (3.4, 0)), a=0.3, b=0.5)
put('drag', -24, eq(mix((np.tile(slow(load('different-steps-on-wood-stone-leaves-gravel-and-mud/gravel.ogg'), 0.6), 2), 1), (slow(load(RPG % 'cloth1'), 0.5), 0.6)), 60, 1600), a=0.1, b=0.3)
scream = load('female-high-pitched-scream-sfx/screams_0.ogg')
put('far', -26, eq(slow(cut(scream, 1.6, 3.2), 0.66), 150, 1100), eq(slow(cut(scream, 4.9, 6.4), 0.55), 120, 900), a=0.1, b=0.5)
# Rounds begin with something large a long way off.
put('round', -15, env(small(mix((slow(load('horror-sfx/horror_effect1.wav', 0, 5), 0.62)[: int(6 * R)], 1), (env(noise(6, 25, 90), (0, 0), (0.8, 1), (6, 0)), 0.5)), 3, 800), (0, 0), (0.9, 1), (2.6, 0.75), (6, 0)), a=0.4, b=1.6)
put('bad', -21, loop(eq(load('ambient-horror/ambient_horror.wav', 1, 15), 60, 1500), 2.0), a=0, b=0)
air = mix((eq(load('4-atmospheric-ghostly-loops/atmoseerie03.mp3.flac', 1, 17), 170, 1600), 1), (eq(load('4-atmospheric-ghostly-loops/atmoseerie04.mp3.flac', 1, 17), 70, 900), 0.6), (noise(16, 200, 700, -2), 0.25))
put('air', -26, loop(air, 2.0), a=0, b=0)

# --- money and what it buys ----------------------------------------------------------
secs = lambda s: np.arange(int(s * R)) / R
ping = lambda s, *parts: sum(np.sin(2 * np.pi * f * secs(s) + i) * a * np.exp(-secs(s) * k) for i, (f, a, k) in enumerate(parts))
clink = lambda k=1.0: ping(0.16, (2630 * k, 1, 34), (4170 * k, 0.7, 46), (6120 * k, 0.4, 60))
# One coin into a slot, and down a chute of tin. It goes on rolling until you
# no longer hear it. It does not land.
def chute(s, first, seed):
    t = secs(s)
    away = np.clip(t / s, 0, 1)
    turn = np.cumsum(9.5 + 5 * away + 0.6 * np.sin(t * 3.1 + seed)) / R
    wob = np.abs(np.sin(np.pi * turn)) ** 3
    grit = eq(rng.normal(size=len(t)), 1400, 6500, 0, ((2600, 9, 0.12), (4100, 7, 0.1)))
    near, far = grit * (0.25 + wob), eq(grit, 500, 2200) * (0.25 + wob)
    roll = near * (1 - away) ** 2.2 + 0.8 * far * np.minimum(1, away * 2.5) * (1 - away) ** 1.3
    hits = [(clink(0.95 + 0.1 * rng.random()), 0.55 * (1 - q / s) ** 1.6 + 0.02, q) for q in np.cumsum(0.13 + 0.10 * rng.random(int(s / 0.26)))  if q < s - 0.4]
    return mix((roll, 0.75), (load(RPG % 'metalClick'), 0.8), (slow(clink(), 0.9), 0.9, 0.03), *hits, (load(RPG % first), 0.5, 0.0))


put('coins', -23, chute(4.6, 'handleCoins', 0), chute(5.2, 'handleCoins2', 2), b=1.0)
put('tick', -31, clink(0.8), clink(0.87), clink(0.76), a=0.001, b=0.03)
put('paid', -21, mix((ping(1.1, (2093, 1, 4), (4200, 0.5, 7), (5300, 0.25, 9)), 1), (load(RPG % 'handleCoins'), 0.7, 0.05)), b=0.3)
# Two gongs and a hammer that cannot decide.
def gongs(s, off):
    t = secs(s)
    y = np.zeros(len(t))
    for i, at in enumerate(np.arange(0, s - 0.35, 1 / 21)):
        n = int(at * R)
        y[n:] += ping(s, *(((1046 * off, 1, 9), (2610 * off, 0.6, 12), (4500 * off, 0.3, 18)) if i % 2 else ((1318 * off, 1, 9), (3290 * off, 0.6, 12), (5400 * off, 0.3, 18))))[: len(t) - n] * (0.8 + 0.2 * rng.random())
    return y


put('ring', -17, gongs(2.1, 1.0), b=0.35)
line = lambda x: drive(eq(x, 380, 2300, 0, ((1500, 6, 0.5),)), 3)
talk = mix(*[(slow(load(D % f'human_{i:02d}'), k), 1, at) for i, k, at in ((2, 1.05, 0), (4, 1.12, 0.55), (6, 1.0, 1.0), (8, 1.15, 1.6), (4, 0.98, 2.1))])
put('line', -24, mix((load(RPG % 'metalLatch'), 0.9), (line(talk), 1, 0.35), (line(noise(3.2, 200, 3000)), 0.16, 0.1), (ping(3.2, (50, 0, 0), (412, 0.5, 0)), 0.05, 0.1)), b=0.15)
put('nobody', -27, mix((load(RPG % 'metalLatch'), 1), (line(slow(breath, 1.1)), 0.7, 0.4), (line(noise(4.0, 200, 3000)), 0.2, 0.1), (load(RPG % 'metalClick'), 0.8, 4.1)), b=0.1)
# The dumb waiter: a rope over a dry wheel, a box that knocks against the shaft.
rope = mix(*[(wheel(640 + 25 * i, 0.72, i), 0.5 + 0.1 * i, 0.15 + 0.68 * i) for i in range(6)], (eq(np.tile(slow(load(SFX % 'loop_machine_01'), 0.5), 6)[: int(4.3 * R)], 40, 900), 0.55), *[(slow(load(SFX % f'wood_hit_0{1 + i % 3}'), 0.7), 0.10 + 0.13 * i, 0.5 + 0.8 * i) for i in range(5)])
put('rope', -20, env(rope, (0, 0.35), (3.9, 1), (4.4, 0)), b=0.2)
put('counter', -21, ping(1.5, (1760, 1, 3.4), (3560, 0.6, 5), (5230, 0.3, 8)), b=0.4)
put('shutter', -16, mix((slow(load(DOOR % 'Close06'), 0.7), 1), (env(noise(0.3, 200, 2500), (0, 0), (0.2, 1), (0.3, 0)), 0.5), (thump(95, 45, 0.25), 0.6, 0.02)), mix((slow(load(DOOR % 'Close04'), 0.8), 1), (env(noise(0.24, 200, 2500), (0, 0), (0.17, 1), (0.24, 0)), 0.5)), b=0.2)
put('snap', -14, mix((slow(wood[4], 1.3), 1), (slow(eq(cut(creak, 3.0, 4.2), 300, 6000), 1.9), 0.6, 0.02), *[(slow(load(SFX % f'wood_hit_0{1 + i % 3}'), 0.8 - 0.05 * i), 0.8 * 0.6 ** i, 0.35 + 0.42 * i) for i in range(7)]), b=0.6)
glug = lambda f: np.sin(2 * np.pi * np.cumsum(f * (1 + 1.4 * np.clip(secs(0.15) / 0.15, 0, 1) ** 2)) / R) * np.sin(np.pi * np.clip(secs(0.15) / 0.15, 0, 1)) ** 0.7
put('drink', -23, mix((thump(420, 180, 0.08), 1), (env(noise(0.06, 800, 5000), (0, 1), (0.06, 0)), 0.5), *[(glug(230 + 26 * i), 1, 0.5 + 0.29 * i) for i in range(4)], (env(slow(breath, 1.7)[: int(0.9 * R)], (0, 0), (0.12, 1), (0.9, 0)), 0.6, 1.75)), b=0.2)
hit = lambda k: mix((slow(load(SFX % 'metal_hit_01'), k)[: int(0.4 * R)], 0.8), (slow(load(SFX % 'wood_hit_02'), 1.1), 0.5), (thump(120, 60, 0.15), 0.5))
put('bench', -18, mix((slow(gun('bolt1'), 0.6), 0.8), (hit(1.1), 1, 0.45), (hit(1.16), 1, 0.85), (hit(1.02), 1.1, 1.25), (slow(gun('bolt2'), 0.7), 0.7, 1.7)), b=0.2)
put('file', -21, mix(*[(env(noise(0.17, 1500, 6500, 0), (0, 0), (0.05, 1), (0.17, 0)), 0.8, 0.27 * i) for i in range(9)], *[(slow(load(RPG % 'metalClick'), 0.5), 0.5, 0.27 * i + 0.12) for i in range(0, 9, 2)]), b=0.1)
put('ratchet', -22, mix(*[(slow(load(RPG % 'metalClick'), 0.75 + 0.02 * i), 1, 0.085 * i + 0.01 * (i % 3)) for i in range(16)]))
# --- what only the hatch sends
put('mauser', -10, shot(gun('fire10'), 1.03, 0.25, 0.5), shot(gun('fire11'), 1.0, 0.25, 0.5), shot(gun('fire12'), 1.02, 0.25, 0.5), b=0.25)
flutter = lambda s: 0.72 + 0.28 * np.interp(secs(s), np.linspace(0, s, int(s * 19)), rng.random(int(s * 19)))
fire_ = lambda s: mix((noise(s, 60, 900, -3) * flutter(s), 1), (noise(s, 700, 5200, -2) * flutter(s) ** 2, 0.42))
put('flame', -15, loop(fire_(3.4), 0.5), a=0, b=0)
put('light', -15, env(fire_(0.9), (0, 0), (0.05, 1), (0.3, 0.7), (0.9, 0)), b=0.2)
put('burn', -24, loop(mix((noise(3.0, 300, 3500, -2) * flutter(3.0) ** 3, 1), *[(env(noise(0.03, 1500, 8000), (0, 1), (0.03, 0)), 0.5 + 0.8 * rng.random(), 2.9 * rng.random()) for _ in range(26)]), 0.4), a=0, b=0)
# The note of the chapel, upside down, through eleven leaves of tin.
q = secs(2.6)
low = 138 * (1 + 0.5 * np.exp(-q * 9)) * (1 - 0.05 * np.clip(q - 0.7, 0, 2))
ph = 2 * np.pi * np.cumsum(low) / R
blast = drive(sum(np.sin(k * ph + 0.35 * np.sin(ph * 0.503)) / k ** 0.6 for k in (1, 2, 3, 4, 5, 6, 8, 11)) * (1 + 0.35 * np.sin(2 * np.pi * 23 * q)), 2.5)
put('horn', -8, env(mix((small(blast, 4, 1400), 1), (noise(2.6, 60, 1800, -2), 0.3), (thump(70, 30, 0.6), 0.9)), (0, 0), (0.03, 1), (0.75, 0.9), (2.6, 0)), b=0.6)
# The front, a long way off, through a roof without glass.
for k in range(3):
    put('front', -22, small(mix(*[(eq(thump(62 + 8 * rng.random(), 26, 1.4), 20, 260) + 0.25 * env(noise(1.4, 30, 260), (0, 0), (0.05, 1), (1.4, 0)), 0.5 + 0.5 * rng.random(), q_) for q_ in np.cumsum(0.25 + 0.7 * rng.random(3 + k))]), 3, 420), a=0.05, b=1.2)

# --- the quarry
# Three charges in the rock: a blow, the roof thinking about it, and then stones.
stones = [(slow(eq(cut(load(SFX % f'wood_hit_0{1 + i % 3}'), 0, 0.3), 200, 2600), 0.45 + 0.7 * rng.random()), 0.12 + 0.35 * rng.random(), 0.5 + 4.6 * (i / 46) ** 1.5) for i in range(46)]
put('blast', -8, small(mix((thump(78, 24, 1.5), 1.2), (thump(120, 34, 0.7), 1, 0.06), (thump(96, 30, 0.9), 1, 0.15), (env(noise(6, 40, 900, -3), (0, 0), (0.02, 1), (0.5, 0.5), (2.2, 0.22), (6, 0)), 1), (env(noise(1.2, 300, 6000, -3), (0, 1), (0.25, 0.3), (1.2, 0)), 0.35), *stones), 4, 700), a=0.002, b=1.0)
tick = lambda: env(eq(noise(0.05), 900 + 1500 * rng.random(), 5200), (0, 1), (0.05, 0))
put('trickle', -30, loop(mix((env(noise(6, 500, 4200, -3), (0, 1), (6, 1)), 0.16), *[(tick(), 0.3 + rng.random(), 5.8 * rng.random()) for _ in range(90)]), 0.6), a=0, b=0)

# --- end to end ----------------------------------------------------------------------
gap = np.zeros(int(0.03 * R))
line, at, index = [], 0, {}
for name, l in bank.items():
    for x in l:
        index.setdefault(name, []).append([round(at / R, 4), round(len(x) / R, 4)])
        line += [x, gap]
        at += len(x) + len(gap)
y = np.concatenate(line)
q = subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(R), '-ac', '1', '-i', '-', '-c:a', 'libvorbis', '-q:a', '3', '-map_metadata', '-1', out + '/sounds.ogg'], input=y.astype(np.float32).tobytes(), capture_output=True)
print(q.stderr.decode()[:400])
json.dump(index, open(out + '/sounds.json', 'w'), separators=(',', ':'))
print('sounds', len(index), 'names', sum(map(len, index.values())), 'takes', round(at / R, 1), 's', os.path.getsize(out + '/sounds.ogg') // 1024, 'KB')
