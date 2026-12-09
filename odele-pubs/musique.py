#!/usr/bin/env python3
"""Musique originale pour les vidéos ODELE (composée par programme : aucun droit d'auteur tiers).

Pop chic / house douce : kick, clap, charleston, basse, nappe d'accords, arpège.
Tempo, tonalité, grille d'accords et motifs changent avec la graine (par défaut : la date du jour).

    python3 musique.py <durée_s> <sortie.wav> [graine]
    python3 musique.py mux <video.mp4> <sortie.mp4> [graine]   # ajoute la musique à une vidéo muette

Seulement numpy (+ ffmpeg pour mux).
"""
import sys, wave, subprocess, datetime, json
import numpy as np

SR = 44100
GRILLES = [  # degrés (0 = tonique) de gammes majeures/mineures, 4 accords d'une mesure
    ("maj", [0, 4, 5, 3]), ("maj", [0, 5, 3, 4]), ("maj", [5, 3, 0, 4]), ("maj", [0, 3, 5, 4]),
    ("min", [0, 5, 2, 6]), ("min", [0, 3, 6, 5]), ("min", [0, 6, 5, 6]), ("min", [5, 6, 0, 0]),
]
GAMMES = {"maj": [0, 2, 4, 5, 7, 9, 11], "min": [0, 2, 3, 5, 7, 8, 10]}


def note_hz(midi):
    return 440.0 * 2 ** ((midi - 69) / 12)


def accord(tonique, mode, degre, octave=60):
    g = GAMMES[mode]
    return [tonique + octave + g[(degre + k) % 7] + 12 * ((degre + k) // 7) for k in (0, 2, 4, 6)]


def env(n, a=0.005, d=0.2, s=0.0, r=0.05):
    t = np.arange(n) / SR
    e = np.minimum(1, t / max(a, 1e-4))
    e *= s + (1 - s) * np.exp(-np.maximum(0, t - a) / max(d, 1e-4))
    rel = int(r * SR)
    if rel and rel < n:
        e[-rel:] *= np.linspace(1, 0, rel)
    return e


def saw(f, n, phase=0.0):
    t = np.arange(n) / SR
    return 2 * ((t * f + phase) % 1) - 1


def tri(f, n):
    return 2 * np.abs(saw(f, n)) - 1


def lowpass(x, fc):
    X = np.fft.rfft(x)
    fr = np.fft.rfftfreq(len(x), 1 / SR)
    return np.fft.irfft(X / np.sqrt(1 + (fr / fc) ** 4), len(x))


def highpass(x, fc):
    X = np.fft.rfft(x)
    fr = np.fft.rfftfreq(len(x), 1 / SR)
    h = (fr / fc) ** 2 / np.sqrt(1 + (fr / fc) ** 4)
    return np.fft.irfft(X * h, len(x))


def reverb(x, rng, dur=1.8, mix=0.22):
    n = int(dur * SR)
    ir = rng.standard_normal(n) * np.exp(-np.arange(n) / SR * 3.2)
    ir = lowpass(ir, 5000)
    ir /= np.sqrt(np.sum(ir ** 2))
    m = len(x) + n
    y = np.fft.irfft(np.fft.rfft(x, m) * np.fft.rfft(ir, m), m)[: len(x)]
    return (1 - mix) * x + mix * y


def composer(duree, graine):
    rng = np.random.default_rng(graine)
    bpm = int(rng.integers(100, 121))
    tonique = int(rng.integers(0, 12))
    mode, grille = GRILLES[int(rng.integers(len(GRILLES)))]
    beat = 60 / bpm
    n = int((duree + 2) * SR)
    pistes = {k: np.zeros(n) for k in ("kick", "clap", "hat", "bass", "pad", "arp")}
    sidechain = np.ones(n)

    def place(p, sig, t):
        i = int(t * SR)
        if i >= n:
            return
        j = min(n, i + len(sig))
        pistes[p][i:j] += sig[: j - i]

    # Motifs (choisis une fois par morceau)
    hat_ouvert = rng.random() < 0.5
    motif_basse = [[0, 0.5, 1.5, 2, 2.5, 3.5], [0.5, 1.5, 2.5, 3.5], [0, 0.75, 1.5, 2, 2.75, 3.5]][int(rng.integers(3))]
    motif_arp = rng.permutation([0, 1, 2, 3, 2, 1, 3, 0])
    debut_batterie = 0 if rng.random() < 0.4 else 4 * beat  # parfois une mesure d'intro sans batterie

    nb_temps = int((duree + 2) / beat) + 1
    for b in range(nb_temps):
        t = b * beat
        mesure = b // 4
        deg = grille[mesure % 4]
        ch = accord(tonique, mode, deg)
        if t >= debut_batterie:
            # kick
            m = int(0.35 * SR)
            tt = np.arange(m) / SR
            f = 50 + 110 * np.exp(-tt * 30)
            kick = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-tt * 7)
            place("kick", kick, t)
            k = np.ones(int(beat * SR))
            ramp = int(0.18 * SR)
            k[:ramp] = 0.35 + 0.65 * (np.arange(ramp) / ramp) ** 2
            i = int(t * SR)
            j = min(n, i + len(k))
            sidechain[i:j] = np.minimum(sidechain[i:j], k[: j - i])
            # clap sur 2 et 4
            if b % 2 == 1:
                m = int(0.25 * SR)
                c = lowpass(highpass(rng.standard_normal(m), 900), 4500) * env(m, 0.002, 0.07)
                place("clap", c * 0.7, t)
            # charleston sur les contretemps (et doubles croches légères)
            for sub, vol in ((0.5, 0.55), (0.25, 0.18), (0.75, 0.18)):
                m = int((0.18 if (hat_ouvert and sub == 0.5) else 0.05) * SR)
                h = highpass(rng.standard_normal(m), 7000) * env(m, 0.001, 0.03 if m < 3000 else 0.1)
                place("hat", h * vol, t + sub * beat)
        # basse
        if b % 4 == 0:
            for off in motif_basse:
                m = int(0.45 * beat * SR)
                f = note_hz(ch[0] - 24)
                s = (np.sin(2 * np.pi * f * np.arange(m) / SR) + 0.25 * saw(f, m)) * env(m, 0.005, 0.25, 0.4, 0.03)
                place("bass", s, t + off * beat)
        # nappe d'accords : une par mesure
        if b % 4 == 0:
            m = int(4 * beat * SR)
            s = np.zeros(m)
            for note in ch:
                for det in (-0.08, 0.08):
                    s += saw(note_hz(note + det), m, rng.random())
            s = lowpass(s, 1400) * env(m, 0.25, 3.0, 0.7, 0.3)
            place("pad", s / 8, t)
        # arpège en croches
        for k8 in range(2):
            idx = motif_arp[(b * 2 + k8) % 8]
            note = ch[idx % 4] + 12
            m = int(0.4 * SR)
            s = tri(note_hz(note), m) * env(m, 0.003, 0.18)
            place("arp", s, t + k8 * beat / 2)

    mix = (pistes["kick"] * 0.9 + pistes["clap"] * 0.3 + pistes["hat"] * 0.18 + pistes["bass"] * 0.45 * sidechain
           + pistes["pad"] * 0.55 * sidechain + reverb(pistes["arp"] * 0.18, rng, 1.2, 0.35))
    mix = reverb(mix, rng, 1.6, 0.12)[: int(duree * SR)]
    # fondus et volume
    f_in, f_out = int(0.3 * SR), int(1.2 * SR)
    mix[:f_in] *= np.linspace(0, 1, f_in)
    mix[-f_out:] *= np.linspace(1, 0, f_out)
    mix = np.tanh(mix / (np.sqrt(np.mean(mix ** 2)) * 5)) # léger compresseur
    mix *= 10 ** (-1.5 / 20) / np.max(np.abs(mix))
    stereo = np.stack([mix, np.roll(mix, int(0.004 * SR)) * 0.98], 1)
    return stereo, {"bpm": bpm, "tonique": tonique, "mode": mode, "grille": grille, "graine": graine}


def ecrire_wav(chemin, x):
    data = (np.clip(x, -1, 1) * 32767).astype("<i2")
    with wave.open(chemin, "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(data.tobytes())


def graine_du_jour(extra=""):
    return int(datetime.date.today().strftime("%Y%m%d")) * 7 + sum(map(ord, extra))


if __name__ == "__main__":
    a = sys.argv[1:]
    if a[0] == "mux":
        video, sortie = a[1], a[2]
        graine = int(a[3]) if len(a) > 3 else graine_du_jour(video)
        duree = float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", video]))
        x, info = composer(duree, graine)
        wav = sortie + ".wav"
        ecrire_wav(wav, x)
        subprocess.check_call(["ffmpeg", "-y", "-loglevel", "error", "-i", video, "-i", wav, "-map", "0:v", "-map", "1:a",
                               "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", sortie])
        subprocess.call(["rm", "-f", wav])
        print(json.dumps(info))
    else:
        duree, sortie = float(a[0]), a[1]
        graine = int(a[2]) if len(a) > 2 else graine_du_jour()
        x, info = composer(duree, graine)
        ecrire_wav(sortie, x)
        print(json.dumps(info))
