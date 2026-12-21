#!/usr/bin/env python3
"""Vidéo « voix off » ODELE : voix IA (Piper, voix française locale) + plans rapides + sous-titres mot par mot.

Usage : python3 -I voixoff.py quotidien/specs/<nom>.voix.json
  -> out/<nom>.mp4 (vidéo finale avec voix + musique originale discrète) + sheet-<nom>.jpg

Le fichier .voix.json décrit le script :
{ "voix": "fr_FR-siwis-medium", "vitesse": 0.9, "jaune": ["mot", ...],
  "segments": [ { "dit": "texte prononcé", "ecrit": "texte affiché (facultatif)", "plans": [ {plan}, ... ] }, ... ] }
Un plan : {"type":"carte","fond":"#E3262F","texte":"ATTENTION ⚠️"} | {"type":"produit","img":"wallet-rose","pal":"rose","anim":"zoom"}
          | {"type":"duo"|"grille","imgs":[...],"pal":"rose"} | {"type":"fin","imgs":["wallet-rose"],"pal":"rose","nom":"...","prix":"36,95 €","chips":[...]}
Les plans d'un segment se partagent sa durée à parts égales. Les voix (.onnx) se téléchargent dans voix/ (voir README).
"""
import json, os, re, subprocess, sys, wave, zlib
import numpy as np

DIR = os.path.dirname(os.path.abspath(__file__))
SR_GAP = 0.10  # silence entre deux segments (s)

def tts(texte, voix, vitesse, out):
    subprocess.run([sys.executable, '-m', 'piper', '-m', os.path.join(DIR, 'voix', voix + '.onnx'), '-f', out,
                    '--length-scale', str(vitesse), '--noise-scale', '0.6', '--noise-w-scale', '0.75'],
                   input=texte.encode(), check=True, capture_output=True)
    with wave.open(out) as w:
        sr = w.getframerate(); a = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32)
    env = np.abs(a) > 400
    i0 = max(0, np.argmax(env) - int(.02 * sr)); i1 = min(len(a), len(a) - np.argmax(env[::-1]) + int(.05 * sr))
    return a[i0:i1], sr

def poids(mot):
    return max(1, len(re.findall(r'[aeiouyàâäéèêëîïôöûùü]+', mot.lower()))) + (0.6 if re.search(r'[,.:;!?…]$', mot) else 0)

def enveloppe_bouche(voix, sr, fps=60):
    """Ouverture de la bouche (0..1, `fps` valeurs/s) d'après l'énergie de la voix dans la bande de la parole.
    Avance de 40 ms (la bouche s'ouvre avant le son), attaque rapide, retombée un peu plus lente."""
    a = voix.astype(np.float32)
    # filtre passe-bande grossier 200–3000 Hz (différence de deux moyennes glissantes)
    k1, k2 = max(1, int(sr / 3000)), max(2, int(sr / 200))
    c = np.cumsum(np.concatenate([[0], a]))
    m1 = (c[k1:] - c[:-k1]) / k1; m2 = (c[k2:] - c[:-k2]) / k2
    b = m1[:len(m2)] - m2
    hop = sr // fps; n = len(b) // hop
    rms = np.sqrt(np.mean(b[:n * hop].reshape(n, hop) ** 2, axis=1) + 1e-9)
    db = 20 * np.log10(rms / (rms.max() + 1e-9))
    o = np.clip((db + 38) / 30, 0, 1) ** 1.3
    sortie, v = np.zeros_like(o), 0.
    for i, x in enumerate(o):
        v = v + (x - v) * (0.65 if x > v else 0.35); sortie[i] = v
    sortie = np.concatenate([sortie[2:], np.zeros(2)])  # 2 images d'avance ≈ 33 ms
    return [round(float(x), 3) for x in sortie]


REGLAGES = json.load(open(os.path.join(DIR, 'img', 'decors', 'reglages.json'))) if os.path.exists(os.path.join(DIR, 'img', 'decors', 'reglages.json')) else {}


def main():
    src = sys.argv[1]
    S = json.load(open(src))
    nom = os.path.basename(src).replace('.voix.json', '')
    tmp = os.path.join(DIR, 'voix', 'out', nom); os.makedirs(tmp, exist_ok=True)
    jaune = {j.lower() for j in S.get('jaune', [])}
    t, audio, sr, plans, mots = 0.25, [], 22050, [], []
    for n, seg in enumerate(S['segments']):
        if 'silence' in seg:  # plan sans voix (musique seule), durée fixe en secondes
            a = np.zeros(int(seg['silence'] * sr), dtype=np.float32)
        else:
            a, sr = tts(seg['dit'], S.get('voix', 'fr_FR-siwis-medium'), S.get('vitesse', 0.9), os.path.join(tmp, f'{n:02d}.wav'))
        d = len(a) / sr
        audio.append((t, a))
        ps = seg['plans']
        for i, p in enumerate(ps):
            if p.get('type') == 'scene':  # réglages par défaut du décor (img/decors/reglages.json)
                p = {**REGLAGES.get(p['decor'], {}), **p}
            q = dict(p); q['t0'] = round(t + d * i / len(ps), 3); q['t1'] = round(t + d * (i + 1) / len(ps), 3)
            plans.append(q)
        ws = (seg.get('ecrit') or seg.get('dit', '')).split()
        tot = sum(poids(w) for w in ws) or 1; acc = 0
        for w in ws:
            p0 = acc / tot; acc += poids(w)
            clean = re.sub(r'[,.:;…]+$', '', w)
            mots.append({'t0': round(t + d * p0, 3), 't1': round(t + d * acc / tot, 3), 'txt': clean,
                         'jaune': re.sub(r'[^\wàâäéèêëîïôöûùüç%€-]', '', clean.lower()) in jaune})
        t += d + SR_GAP
    # Dernier plan (carte de fin) prolongé
    fin = S.get('tenue_fin', 1.6)
    plans[-1]['t1'] = round(t + fin, 3)
    dur = round(t + fin, 2)
    # Voix complète
    voix = np.zeros(int(dur * sr) + sr, dtype=np.float32)
    for t0, a in audio:
        i = int(t0 * sr); voix[i:i + len(a)] += a
    bouche = enveloppe_bouche(voix, sr)
    voix = np.clip(voix / max(1, np.abs(voix).max()) * 0.95 * 32767, -32767, 32767).astype(np.int16)
    vw = os.path.join(tmp, 'voix.wav')
    with wave.open(vw, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr); w.writeframes(voix.tobytes())
    spec = {'format': 'voixoff', 'dur': dur, 'plans': plans, 'mots': mots}
    if any(p.get('type') == '3d' and p.get('histoire') == 'parle-r' for p in plans):
        spec['bouche'], spec['bouche_fps'] = bouche, 60
    if S.get('accroche'): spec['accroche'] = S['accroche']
    sp = os.path.join(tmp, nom + '.json'); json.dump(spec, open(sp, 'w'), ensure_ascii=False)
    mid = [round(x, 2) for x in (0.4, dur * .2, dur * .4, dur * .6, dur * .8, dur - .4)]
    subprocess.run(['node', os.path.join(DIR, 'render.cjs'), 'spec', sp, ','.join(map(str, mid))], check=True)
    # Musique originale discrète sous la voix
    mus = os.path.join(tmp, 'musique.wav')
    subprocess.run([sys.executable, '-I', os.path.join(DIR, 'musique.py'), str(dur + 1), mus, str(zlib.crc32(nom.encode()) % 10**9)], check=True, capture_output=True)
    muet = os.path.join(DIR, 'out', nom + '.mp4'); final = os.path.join(DIR, 'out', nom + '-final.mp4')
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', muet, '-i', vw, '-i', mus, '-filter_complex',
                    '[1:a]highpass=f=80,acompressor=threshold=-18dB:ratio=3:attack=5:release=80,volume=1.6,asplit=2[v1][v2];'
                    f'[2:a]volume={S.get("musique", 0.13)}[m];'
                    '[m][v1]sidechaincompress=threshold=0.05:ratio=6:attack=20:release=300[md];'
                    '[v2][md]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95[a]',
                    '-map', '0:v', '-map', '[a]', '-c:v', 'libx264', '-crf', '17', '-preset', 'slow', '-tune', 'film', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-c:a', 'aac', '-b:a', '192k', '-shortest', final], check=True)
    print(final)

if __name__ == '__main__':
    main()
