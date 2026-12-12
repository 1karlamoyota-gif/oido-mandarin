#!/usr/bin/env python3
"""
Genera los datos de la app a partir de fuentes abiertas:

  * audio-cmn (https://github.com/hugolpz/audio-cmn), carpeta 64k/:
      - syllabs/  -> voz de Chen Wang (CC BY-SA 3.0, según los metadatos de cada MP3)
      - hsk/      -> voz de Yue Tan (CC BY-SA, colección Shtooka cmn-caen-tan)
  * CC-CEDICT (CC BY-SA 4.0) para comprobar caracteres tradicionales, pinyin
    y las notas "Taiwan pr." (pronunciación de Taiwán).
  * data-src/palabras.tsv: lista de partida con traducciones al español hechas
    para esta app.

Uso:
  python3 scripts/build_data.py --audio-cmn RUTA/audio-cmn --cedict RUTA/cedict.u8 --list-needed
      (imprime los archivos de audio-cmn que hacen falta)
  python3 scripts/build_data.py --audio-cmn RUTA/audio-cmn --cedict RUTA/cedict.u8
      (copia los audios a public/audio/ y escribe src/data/*.json)
"""
import argparse
import collections
import json
import os
import re
import shutil
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RARE_SYLLABLES = {'cei', 'fe', 'fiao', 'nun', 'tei', 'yai'}  # dialectales o muy raras


def load_cedict(path):
    by_trad = collections.defaultdict(list)
    by_simp = collections.defaultdict(list)
    header = []
    with open(path, encoding='utf8') as f:
        for line in f:
            if line.startswith('#'):
                header.append(line.rstrip('\n'))
                continue
            m = re.match(r'(\S+) (\S+) \[([^\]]+)\] /(.*)/\s*$', line)
            if not m:
                continue
            t, s, p, g = m.groups()
            e = {'t': t, 's': s, 'p': p.replace('u:', 'v'), 'g': g}
            by_trad[t].append(e)
            by_simp[s].append(e)
    return by_trad, by_simp, header


def is_bad(e):
    first = e['g'].split('/')[0]
    if re.match(r'(old |archaic |Japanese )?variant of|used in |see ', first):
        return True
    if first.startswith('surname '):
        return True
    return False


def taiwan_char_map(by_trad):
    """(carácter, lectura) -> lectura de Taiwán, según las notas de CC-CEDICT."""
    out = {}
    for t, es in by_trad.items():
        if len(t) != 1:
            continue
        for e in es:
            if not e['p'][:1].islower():
                continue
            tw = unconditional_taiwan(e['g'])
            if tw:
                out[(t, e['p'])] = tw
    return out


def unconditional_taiwan(gloss):
    """Lectura de Taiwán solo si la nota vale para toda la entrada.

    Las notas que van dentro de un paréntesis o con condiciones ("for the
    behavior-conduct sense", "in some compounds") se ignoran, porque valen solo
    para un significado.
    """
    for seg in gloss.split('/'):
        m = re.fullmatch(r'Taiwan pr\. \[([^\]]+)\]', seg.strip())
        if m:
            return m.group(1)
    return None


def norm_p(p):
    return ' '.join(x.lower() for x in p.split())


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--audio-cmn', required=True)
    ap.add_argument('--cedict', required=True)
    ap.add_argument('--list-needed', action='store_true')
    args = ap.parse_args()

    by_trad, by_simp, header = load_cedict(args.cedict)
    tw_char = taiwan_char_map(by_trad)
    hsk_dir = os.path.join(args.audio_cmn, '64k', 'hsk')
    syl_dir = os.path.join(args.audio_cmn, '64k', 'syllabs')

    # Lista de audios HSK disponibles (nombres en caracteres simplificados).
    import subprocess
    names = subprocess.run(
        ['git', '-c', 'core.quotepath=off', 'ls-tree', '-r', '--name-only', 'HEAD', '64k/hsk'],
        cwd=args.audio_cmn, capture_output=True, text=True, check=True,
    ).stdout.split('\n')
    hsk_available = {n[len('64k/hsk/cmn-'):-4] for n in names if n.endswith('.mp3')}

    rows = []
    with open(os.path.join(ROOT, 'data-src', 'palabras.tsv'), encoding='utf8') as f:
        for line in f:
            line = line.rstrip('\n')
            if not line or line.startswith('#'):
                continue
            parts = line.split('\t')
            if len(parts) != 4:
                print('Fila mal formada:', line, file=sys.stderr)
                continue
            rows.append(parts)

    report = collections.defaultdict(list)
    items = []
    needed = []
    seen = set()
    for trad, pin, es, grp in rows:
        pin = norm_p(pin)
        key = (trad, pin)
        if key in seen:
            report['duplicada'].append(trad)
            continue
        seen.add(key)
        cands = [e for e in by_trad.get(trad, []) if norm_p(e['p']) == pin]
        if not cands:
            got = sorted({e['p'] for e in by_trad.get(trad, [])})
            report['pinyin distinto de CC-CEDICT'].append(f'{trad} {pin} (CEDICT: {got})')
            continue
        simp = cands[0]['s']
        gloss = ' / '.join(e['g'] for e in cands)
        item = {'id': f'{trad}:{pin.replace(" ", "")}', 'h': trad, 'p': pin, 'es': es, 'g': grp}

        # Notas de Taiwán (palabra entera o carácter por carácter).
        tw = []
        word_tw = unconditional_taiwan(gloss)
        if word_tw:
            tw.append(f'En Taiwán se pronuncia {word_tw}.')
        syls = pin.split()
        if len(syls) == len(trad):
            for ch, sy in zip(trad, syls):
                if (ch, sy) in tw_char and not (len(trad) == 1 and word_tw):
                    tw.append(f'En Taiwán {ch} se pronuncia {tw_char[(ch, sy)]}.')
        if tw:
            item['tw'] = ' '.join(tw)

        # ¿Hay grabación y es inequívoca?
        audio_ok = simp in hsk_available
        if not audio_ok:
            report['sin audio en audio-cmn'].append(trad)
        else:
            others = [e for e in by_simp.get(simp, []) if not is_bad(e)]
            readings = {norm_p(e['p']) for e in others}
            trads = {e['t'] for e in others}
            if len(readings) > 1 or len(trads) > 1:
                report['grabación ambigua (varias lecturas); sin audio'].append(f'{trad} {sorted(readings)}')
                audio_ok = False
            elif 'also pr.' in ' '.join(e['g'] for e in others):
                report['tiene otra pronunciación posible ("also pr."); sin audio'].append(trad)
                audio_ok = False
        if audio_ok:
            item['simp'] = simp
            needed.append(f'64k/hsk/cmn-{simp}.mp3')
        items.append(item)

    if args.list_needed:
        print('\n'.join(needed))
        return

    # Copiar audios de palabras (Yue Tan) con nombres ASCII.
    out_yt = os.path.join(ROOT, 'public', 'audio', 'yt')
    out_cw = os.path.join(ROOT, 'public', 'audio', 'cw')
    for d in (out_yt, out_cw):
        if os.path.isdir(d):
            shutil.rmtree(d)
        os.makedirs(d)
    used_slugs = collections.Counter()
    for it in items:
        simp = it.pop('simp', None)
        if not simp:
            it['a'] = []
            continue
        src = os.path.join(hsk_dir, f'cmn-{simp}.mp3')
        if not os.path.exists(src):
            report['falta descargar'].append(simp)
            it['a'] = []
            continue
        slug = it['p'].replace(' ', '')
        used_slugs[slug] += 1
        if used_slugs[slug] > 1:
            slug += f'-{used_slugs[slug]}'
        shutil.copyfile(src, os.path.join(out_yt, slug + '.mp3'))
        it['a'] = [{'f': f'yt/{slug}.mp3', 'v': 'yt'}]

    # Sílabas (Chen Wang).
    syllables = []
    for fn in sorted(os.listdir(syl_dir)):
        if not fn.endswith('.mp3') or not fn.startswith('cmn-'):
            continue
        name = fn[4:-4]
        if name.startswith('_'):
            continue
        base = re.sub(r'[0-9]$', '', name)
        if base in RARE_SYLLABLES:
            continue
        # Las sílabas sueltas con tono neutro (*5) son un juego incompleto y varias están cortadas.
        if name.endswith('5'):
            continue
        syllables.append(name)
        shutil.copyfile(os.path.join(syl_dir, fn), os.path.join(out_cw, name + '.mp3'))
    with open(os.path.join(out_cw, '_list.txt'), 'w', encoding='utf8') as f:
        f.write('\n'.join(syllables) + '\n')

    data_dir = os.path.join(ROOT, 'src', 'data')
    os.makedirs(data_dir, exist_ok=True)
    with open(os.path.join(data_dir, 'items.json'), 'w', encoding='utf8') as f:
        json.dump(items, f, ensure_ascii=False, separators=(',', ':'))
    with open(os.path.join(data_dir, 'syllables.json'), 'w', encoding='utf8') as f:
        json.dump(syllables, f, separators=(',', ':'))
    cedict_date = next((h.split('=', 1)[1] for h in header if h.startswith('#! date=')), '?')
    with open(os.path.join(data_dir, 'meta.json'), 'w', encoding='utf8') as f:
        json.dump({'cedictDate': cedict_date, 'items': len(items),
                   'withAudio': sum(1 for i in items if i['a']), 'syllables': len(syllables)}, f)

    print(f'Ítems: {len(items)} (con audio: {sum(1 for i in items if i["a"])}); sílabas: {len(syllables)}')
    for k, v in report.items():
        print(f'\n## {k} ({len(v)})')
        print('  ' + '\n  '.join(v))


if __name__ == '__main__':
    main()
