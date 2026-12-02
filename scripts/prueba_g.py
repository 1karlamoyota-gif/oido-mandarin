#!/usr/bin/env python3
"""
Prueba objetiva de servicios de evaluación de pronunciación (parte G).

Idea: usamos grabaciones NATIVAS de la app y le pedimos al servicio que las
evalúe contra un texto de referencia. En los casos "control" el audio coincide
con el texto (debería decir "bien"). En los casos con error a propósito el audio
es de OTRO tono (o de otra inicial) que el texto (debería marcar el error).

Así medimos, sin opiniones:
  - qué porcentaje de errores de TONO detecta,
  - qué porcentaje de errores de SONIDO (inicial) detecta,
  - cuántas falsas alarmas da cuando todo está bien.

Las claves NO van en este archivo: el proxy de la sesión las agrega a cada
petición. Por eso el script manda una clave falsa ("PROXY").

Uso:
  python3 scripts/prueba_g.py --dry-run              # solo arma los casos
  python3 scripts/prueba_g.py --azure eastasia       # prueba Azure (región)
  python3 scripts/prueba_g.py --toneperfect          # prueba TonePerfect API (máx. 45 llamadas)
"""
import argparse
import base64
import json
import os
import random
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
import uuid

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AUDIO = os.path.join(ROOT, 'public', 'audio')
OUT = os.path.join(ROOT, 'docs', 'prueba-G')

# Pares de iniciales con aire / sin aire para errores de sonido.
ASPIRATION = {'b': 'p', 'p': 'b', 'd': 't', 't': 'd', 'g': 'k', 'k': 'g', 'j': 'q', 'q': 'j', 'z': 'c', 'c': 'z'}
# Errores de tono más típicos de quien aprende.
CONFUSABLE = {1: [4, 2], 2: [3, 1], 3: [2, 4], 4: [1, 2]}


def load_cases(seed=7):
    items = json.load(open(os.path.join(ROOT, 'src', 'data', 'items.json'), encoding='utf8'))
    syls = set(open(os.path.join(AUDIO, 'cw', '_list.txt')).read().split())
    doubtful = {'很', '想', '冷', '肉', '晚', '外', '女', '右'}
    chars = [i for i in items if i['g'] == 'c' and len(i['p'].split()) == 1 and i['h'] not in doubtful]
    rnd = random.Random(seed)
    rnd.shuffle(chars)
    control, tone_err, init_err = [], [], []
    for it in chars:
        p = it['p']  # p. ej. "ma3"
        base, tone = p[:-1], int(p[-1])
        if p not in syls:
            continue
        if len(control) < 15:
            control.append(dict(kind='control', text=it['h'], pinyin=p, audio=f'cw/{p}.mp3', heard=p))
            continue
        if len(tone_err) < 20:
            for t2 in CONFUSABLE[tone]:
                if f'{base}{t2}' in syls:
                    tone_err.append(dict(kind='tono', text=it['h'], pinyin=p, audio=f'cw/{base}{t2}.mp3', heard=f'{base}{t2}'))
                    break
            continue
        if len(init_err) < 8:
            ini = base[:2] if base[:2] in ('zh', 'ch', 'sh') else base[:1]
            if ini in ASPIRATION:
                other = ASPIRATION[ini] + base[len(ini):] + str(tone)
                if other in syls:
                    init_err.append(dict(kind='inicial', text=it['h'], pinyin=p, audio=f'cw/{other}.mp3', heard=other))
    return control + tone_err + init_err


def to_wav(mp3):
    fd, path = tempfile.mkstemp(suffix='.wav')
    os.close(fd)
    subprocess.run(['ffmpeg', '-v', 'quiet', '-y', '-i', os.path.join(AUDIO, mp3), '-ac', '1', '-ar', '16000',
                    '-acodec', 'pcm_s16le', path], check=True)
    return path


def http(req, timeout=60, tries=4):
    for k in range(tries):
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.status, r.read().decode('utf8', 'replace')
        except urllib.error.HTTPError as e:
            if e.code in (429, 502, 503, 504) and k < tries - 1:
                time.sleep(2 * (k + 1))
                continue
            return e.code, e.read().decode('utf8', 'replace')
        except (urllib.error.URLError, ConnectionError, TimeoutError) as e:
            if k == tries - 1:
                return 0, f'error de conexión: {e}'
            time.sleep(2 * (k + 1))
    return 0, 'sin respuesta'


def azure(case, region, locale):
    wav = to_wav(case['audio'])
    cfg = {'ReferenceText': case['text'], 'GradingSystem': 'HundredMark', 'Granularity': 'Phoneme',
           'Dimension': 'Comprehensive', 'EnableMiscue': True}
    url = (f'https://{region}.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1'
           f'?language={locale}&format=detailed')
    req = urllib.request.Request(url, data=open(wav, 'rb').read(), method='POST', headers={
        'Ocp-Apim-Subscription-Key': 'PROXY',
        'Content-Type': 'audio/wav; codecs=audio/pcm; samplerate=16000',
        'Accept': 'application/json',
        'Pronunciation-Assessment': base64.b64encode(json.dumps(cfg).encode()).decode(),
    })
    os.remove(wav)
    return http(req)


def toneperfect(case):
    boundary = uuid.uuid4().hex
    audio = open(os.path.join(AUDIO, case['audio']), 'rb').read()
    parts = []
    def field(name, value):
        parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n{value}\r\n'.encode())
    field('reference_text', case['text'])
    field('text', case['text'])
    field('locale', 'zh-CN')
    parts.append((f'--{boundary}\r\nContent-Disposition: form-data; name="audio"; filename="a.mp3"\r\n'
                  'Content-Type: audio/mpeg\r\n\r\n').encode() + audio + b'\r\n')
    parts.append(f'--{boundary}--\r\n'.encode())
    req = urllib.request.Request('https://api.toneperfect.app/v1/assess', data=b''.join(parts), method='POST', headers={
        'Authorization': 'Bearer ' + os.environ.get('TONEPERFECT_API_KEY', 'PROXY'),
        'Content-Type': f'multipart/form-data; boundary={boundary}',
        'Idempotency-Key': f"oido-{case['kind']}-{case['pinyin']}-{case['heard']}",
    })
    return http(req)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--dry-run', action='store_true')
    ap.add_argument('--azure', metavar='REGION')
    ap.add_argument('--locale', default='zh-TW')
    ap.add_argument('--toneperfect', action='store_true')
    ap.add_argument('--limit', type=int, default=45)
    args = ap.parse_args()
    cases = load_cases()[: args.limit]
    os.makedirs(OUT, exist_ok=True)
    if args.dry_run or not (args.azure or args.toneperfect):
        for c in cases:
            print(f"{c['kind']:8} texto={c['text']} ({c['pinyin']})  audio={c['heard']}")
        print(len(cases), 'casos')
        return
    name = f'azure-{args.locale}' if args.azure else 'toneperfect'
    path = os.path.join(OUT, f'{name}.json')
    results = []
    for i, c in enumerate(cases):
        status, body = azure(c, args.azure, args.locale) if args.azure else toneperfect(c)
        results.append({**c, 'status': status, 'response': body})
        json.dump(results, open(path, 'w', encoding='utf8'), ensure_ascii=False, indent=1)
        print(f'[{i + 1}/{len(cases)}] {c["kind"]} {c["text"]} ← {c["heard"]}: HTTP {status}', file=sys.stderr)
        if status in (401, 403):
            print(body[:500], file=sys.stderr)
            break
        if i == 0 and status >= 400:
            print('Primera respuesta con error, me detengo para revisar:', body[:800], file=sys.stderr)
            break
        time.sleep(0.4)
    print('Guardado en', path)


if __name__ == '__main__':
    main()
