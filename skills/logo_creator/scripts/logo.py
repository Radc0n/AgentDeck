#!/usr/bin/env python3
"""logo_creator yardımcıları.
  init SPEC.json RUN_DIR            klasörler, ajan brief'leri, board.json, başlatma komutları
  check SPEC.json RUN_DIR [ID ...]  dosya/JSON kontrolü + kontrol sayfası (sheet-ID.png)
  blind SPEC.json RUN_DIR [ID ...]  kör inceleme: karışık, adsız kopyalar + reviewer brief'i + başlatma komutu
  judge SPEC.json RUN_DIR           reviewer'ın "bu ne uygulaması?" cevaplarını logo numaralarıyla eşler
  gallery SPEC.json RUN_DIR --picks 5-1,3-1 [--drop 5-6]   tek dosyalık galeri (OUT/galeri/index.html)
  icon KAYNAK.png HEDEF_KLASÖR      macOS PNG (1024, şeffaf kenar) + .icns + Windows .ico
"""
import argparse, base64, json, os, random, re, shutil, subprocess, sys, tempfile
HERE = os.path.dirname(os.path.realpath(__file__)); ASSETS = os.path.join(HERE, '..', 'assets')

def images(*args):
    src, d = f'{HERE}/images.swift', os.path.expanduser('~/.cache/logo_creator'); exe = f'{d}/images'
    if not os.path.exists(exe) or os.path.getmtime(exe) < os.path.getmtime(src):
        os.makedirs(d, exist_ok=True)
        tmp = f'{exe}.{os.getpid()}'; subprocess.run(['swiftc', '-O', src, '-o', tmp], check=True); os.replace(tmp, exe)
    p = subprocess.run([exe, *map(str, args)], capture_output=True, text=True)
    if p.stdout.strip(): print(p.stdout.strip())
    if p.returncode: sys.exit(p.stderr or f'images {args[0]} başarısız')

def spec(path):
    s = json.load(open(path)); s.setdefault('count', 6); s.setdefault('lang', 'Turkish'); s.setdefault('model', 'gpt-6.1-sol'); s.setdefault('effort', 'medium'); s.setdefault('reviewer', 'gemini-4-neon-medium')
    if not s.get('category') or not s.get('anchors'): sys.exit('spec\'te "category" (ör. "weightlifting / gym app") ve "anchors" (alanı ele veren nesneler) zorunlu')
    s['out'] = os.path.abspath(os.path.expanduser(s['out']))
    for i, c in enumerate(s['concepts'], 1):
        if not re.fullmatch(r'[a-z0-9][a-z0-9-]*', c['id']): sys.exit(f"geçersiz id: {c['id']} (küçük harf, rakam, tire)")
        c['n'], c['dir'] = i, f"{i}-{c['id']}"
    if len({c['id'] for c in s['concepts']}) != len(s['concepts']): sys.exit('id tekrar ediyor')
    return s

def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True); tmp = f'{path}.tmp-{os.getpid()}'
    open(tmp, 'w').write(text); os.replace(tmp, path)

def init(s, run):
    n, tpl = s['count'], open(f'{ASSETS}/brief.md').read()
    fresh = (f"These are starting points, not a list to execute. Bring your own ideas and stay inside this concept, because the others are covered by other designers.\n\n"
             f"Make {n} alternatives, each a different take on the concept (different composition or metaphor, not the same drawing recolored). Across them, vary the style: at least one strict pure-white-on-pure-black flat mark, at least one with a bold color palette of your choice, and at least one with depth or material. The rest is up to you.")
    for c in s['concepts']:
        d = f"{s['out']}/{c['dir']}"
        if os.path.exists(f'{d}/concept.json'): sys.exit(f'{d} zaten dolu; yeni tur için spec\'te başka bir "out" ver')
        os.makedirs(d, exist_ok=True); task = fresh
        if c.get('reference'):
            ref = os.path.abspath(os.path.expanduser(c['reference']))
            if not os.path.exists(ref): sys.exit(f'referans yok: {ref}')
            task = (f"The owner picked this logo and wants to push it further: {ref}\nLoad it with `view_image` first and use it as the reference.\n\n"
                    f"Make {n} variations that keep its core idea recognizable. Each one changes something that matters: silhouette, proportion, weight, colour, material, or how far it is simplified. Include one faithful but cleaner version and one bold departure.")
        keep = ('\n## Keep from the current logo\nThe owner wants these kept. They override any style variation asked for below.\n' + ''.join(f'- {x}\n' for x in s['keep'])) if s.get('keep') else ''
        cons = ''.join(f'- {x}\n' for x in s.get('constraints', []))
        v = dict(product=s['product'], title=c['title'], idea=c['idea'], task=task, sketches=n + 4, count=n, max_calls=n + max(2, n // 2), dir=d, lang=s['lang'], constraints=cons, category=s['category'], anchors=', '.join(s['anchors']), keep=keep)
        write(f"{run}/{c['id']}.prompt.md", re.sub(r'\{\{(\w+)\}\}', lambda m: str(v[m[1]]), tpl))
    units = [dict(id=f"U{c['n']}", title=c['name'], agent=c['id'], model=f"codex:{s['model']}", effort=s['effort'], mode='rw', isolation='shared', size='M', risk='low', deps=[]) for c in s['concepts']]
    draw = [u['id'] for u in units]; rev = [f'R{i + 1}' for i in range(-(-len(draw) * n // BATCH))]
    units += [dict(id=r, title=f'Kör inceleme {r[1:]}', agent=f'blind-{r[1:]}', model=s['reviewer'], effort='medium', mode='ro', isolation='shared', size='S', risk='low', deps=draw) for r in rev]
    write(f'{run}/board.json', json.dumps(dict(version=1, title=f"{s['app']} logo fikirleri", goal=f"{len(s['concepts'])} fikir, fikir başına {n} logo", waves=[dict(id='W1', label='Logo fikirleri', units=draw), dict(id='W2', label='Kör inceleme', units=rev)], units=units), ensure_ascii=False, indent=1))
    runner = os.path.expanduser('~/.claude/skills/terminal_manager/run_agent.py')
    print('Her satırı ayrı bir arka plan Bash çağrısıyla, hepsini aynı mesajda başlat:\n')
    for c in s['concepts']: print(f"python3 {runner} {c['id']} codex:{s['model']} '{s['out']}/{c['dir']}' '{run}/{c['id']}.prompt.md' --run-dir '{run}' --effort {s['effort']} --timeout 2400")

def concept(s, c):
    d = f"{s['out']}/{c['dir']}"
    try: j = json.load(open(f'{d}/concept.json'))
    except (OSError, ValueError) as e: return None, f'concept.json okunamadı: {e}'
    items = j.get('items', []); miss = [x.get('file') for x in items if not x.get('file') or not os.path.exists(f"{d}/{x['file']}")]
    if len(items) != s['count'] or miss: return j, f"{len(items)}/{s['count']} öğe, eksik dosya: {miss or 'yok'}"
    return j, None

def check(s, run, ids):
    bad = 0
    for c in s['concepts']:
        if ids and c['id'] not in ids: continue
        j, err = concept(s, c); bad += bool(err)
        print(f"{'HATA' if err else 'TAMAM'} {c['id']} ({c['name']}) {err or ''}")
        if j:
            for x in j.get('items', []): print(f"   {x.get('file')} {x.get('name')}: {x.get('note')}")
            out = f"{run}/sheet-{c['id']}.png"; images('sheet', f"{s['out']}/{c['dir']}", s['count'], out); print('   ', out)
    sys.exit(1 if bad else 0)

BATCH = 12  # reviewer başına logo: paralel biter, yan yana logolardan ipucu da azalır

def logos(s, ids=()):
    for c in s['concepts']:
        if ids and c['id'] not in ids: continue
        j, _ = concept(s, c)
        for i, x in enumerate((j or {}).get('items', []), 1):
            p = f"{s['out']}/{c['dir']}/{x.get('file')}"
            if x.get('file') and os.path.exists(p): yield f"{c['n']}-{i}", x.get('name', ''), p

def blind(s, run, ids):
    # Klasör adı ve dosya adları uygulamayı ele vermesin; eşleme yalnızca RUN_DIR'de durur.
    all_ = list(logos(s, ids))
    if not all_: sys.exit('incelenecek görsel yok')
    if s['reviewer'].startswith('gemini'):  # model adları sık değişiyor
        have = subprocess.run([os.path.expanduser('~/.local/bin/agy'), 'models'], capture_output=True, text=True).stdout
        names = re.findall(r'^(\S+)\t', have, re.M)
        if names and s['reviewer'] not in names: sys.exit(f"reviewer modeli yok: {s['reviewer']}; spec'te \"reviewer\" olarak bunlardan birini ver: {', '.join(names)}")
    random.shuffle(all_); m = {}
    parts = -(-len(all_) // BATCH); print('Her satırı ayrı bir arka plan Bash çağrısıyla, hepsini aynı mesajda başlat:\n')
    for n in range(1, parts + 1):
        a, d = f'blind-{n}', tempfile.mkdtemp(prefix='icons-'); m[a] = {}
        for i, (k, _, p) in enumerate(all_[n - 1::parts], 1):
            images('tile', p, f'{d}/{i:02d}.jpg'); m[a][f'{i:02d}'] = dict(k=k, mtime=os.path.getmtime(p))
        write(f'{run}/{a}.prompt.md', open(f'{ASSETS}/blind.md').read().replace('{{dir}}', d).replace('{{count}}', f'{len(m[a]):02d}'))
        print(f"python3 {os.path.expanduser('~/.claude/skills/terminal_manager/run_agent.py')} {a} {s['reviewer']} '{d}' '{run}/{a}.prompt.md' --run-dir '{run}' --ro --timeout 1200")
    write(f'{run}/blind-map.json', json.dumps(m))

def results(run):
    try: return json.load(open(f'{run}/blind-result.json'))
    except (OSError, ValueError): return {}

def judge(s, run):
    m, res = json.load(open(f'{run}/blind-map.json')), results(run); names = {k: n for k, n, _ in logos(s)}
    seen, miss = [], []
    for a, icons in m.items():
        f = f'{run}/{a}.last'; fresh = os.path.exists(f) and os.path.getmtime(f) > os.path.getmtime(f'{run}/blind-map.json')  # eski turun cevabı yeni eşlemeyle okunmasın
        rows = {r[1]: r for r in re.finditer(r'^\W*(\d\d)\s*\|([^|\n]+)\|([^|\n]+)\|([^\n]+)$', open(f).read() if fresh else '', re.M)}
        for i, x in icons.items():
            if i not in rows: miss.append(x['k']); continue
            r = rows[i]; seen.append(x['k']); res[x['k']] = dict(guess=r[2].strip(), sure=r[3].strip(), sees=r[4].strip(' |'), mtime=x['mtime'])
    write(f'{run}/blind-result.json', json.dumps(res, ensure_ascii=False, indent=1))
    print(f"Beklenen: {s['category']}\n")
    for k in sorted(seen, key=lambda k: [int(x) for x in k.split('-')]): print(f"{k} {names.get(k, '')} | {res[k]['guess']} | {res[k]['sure']} | {res[k]['sees']}")
    if miss: sys.exit(f"\nHATA: reviewer {len(miss)} görsele cevap vermedi: {', '.join(miss)}")

def gallery(s, run, picks, drop):
    data, img, tmp, res = [], {}, tempfile.mkdtemp(), results(run)
    known = {k: p for k, _, p in logos(s)}
    if set(drop) - set(known): sys.exit(f'bilinmeyen --drop: {sorted(set(drop) - set(known))}')
    if set(drop) & set(picks): sys.exit(f'hem öneri hem elenmiş: {sorted(set(drop) & set(picks))}')
    old = [k for k, p in known.items() if k not in drop and res.get(k, {}).get('mtime') != os.path.getmtime(p)]
    if old: sys.exit(f"kör incelemeden geçmemiş (ya da sonradan yeniden çizilmiş): {', '.join(old)}; önce blind + judge")
    for c in s['concepts']:
        j, err = concept(s, c)
        if not j or not j.get('items'): print(f"ATLANDI {c['id']}: {err}"); continue
        if err: print(f"UYARI {c['id']}: {err}")
        items = []
        for i, x in enumerate(j['items'], 1):
            p = f"{s['out']}/{c['dir']}/{x.get('file')}"
            if not x.get('file') or not os.path.exists(p): continue
            k = f"{c['n']}-{i}"
            if k in drop: continue
            images('tile', p, f'{tmp}/t.jpg')
            img[k] = base64.b64encode(open(f'{tmp}/t.jpg', 'rb').read()).decode()
            items.append(dict(k=k, name=x['name'], note=x['note'], path=f"{c['dir']}/{x['file']}"))
        if items: data.append(dict(name=c['name'], idea=j.get('idea', ''), items=items))
    shutil.rmtree(tmp)
    unknown = [p for p in picks if p not in img]
    if unknown: sys.exit(f'bilinmeyen öneri: {unknown}; geçerli: {sorted(img)}')
    if not img: sys.exit('galeriye konacak görsel yok')
    js = lambda o: json.dumps(o, ensure_ascii=False).replace('<', '\\u003c')
    esc = lambda t: t.replace('&', '&amp;').replace('<', '&lt;').replace('"', '&quot;')
    v = {'APP': esc(s['app']), 'NC': str(len(data)), 'NL': str(len(img)), 'DATA': js(data), 'PICKS': js(picks), 'NP': str(len(picks)), 'IMG': js(img), 'KEY': js('logo-picks:' + s['out'])}
    html = re.sub(r'\{\{(\w+)\}\}', lambda m: v[m[1]], open(f'{ASSETS}/gallery.html').read())
    out = f"{s['out']}/galeri/index.html"; write(out, html); print(out, f'{len(html) / 1e6:.1f} MB, {len(img)} logo')

def icon(src, dest):
    os.makedirs(dest, exist_ok=True); png = f'{dest}/icon-mac.png'
    for f in ('icon-mac.png', 'icon.icns', 'icon.ico'):
        if os.path.exists(f'{dest}/{f}'): sys.exit(f'{dest}/{f} zaten var; üzerine yazmıyorum, başka klasör ver')
    images('icon', src, png); images('ico', src, f'{dest}/icon.ico')
    with tempfile.TemporaryDirectory() as t:
        os.mkdir(f'{t}/i.iconset')
        for z in (16, 32, 128, 256, 512):
            for m, suf in ((1, ''), (2, '@2x')): subprocess.run(['sips', '-z', str(z*m), str(z*m), png, '--out', f'{t}/i.iconset/icon_{z}x{z}{suf}.png'], check=True, stdout=subprocess.DEVNULL)
        subprocess.run(['iconutil', '-c', 'icns', f'{t}/i.iconset', '-o', f'{dest}/icon.icns'], check=True)
    print(png); print(f'{dest}/icon.icns'); print(f'{dest}/icon.ico')

ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
sp = ap.add_subparsers(dest='cmd', required=True)
for n in ('init', 'check', 'blind', 'judge', 'gallery'):
    p = sp.add_parser(n); p.add_argument('spec'); p.add_argument('run')
    if n in ('check', 'blind'): p.add_argument('ids', nargs='*')
    if n == 'gallery': p.add_argument('--picks', default=''); p.add_argument('--drop', default='')
p = sp.add_parser('icon'); p.add_argument('src'); p.add_argument('dest')
a = ap.parse_args()
if a.cmd == 'icon': icon(a.src, a.dest)
else:
    s, run = spec(a.spec), os.path.abspath(a.run)
    if a.cmd == 'init': init(s, run)
    elif a.cmd == 'check': check(s, run, a.ids)
    elif a.cmd == 'blind': blind(s, run, a.ids)
    elif a.cmd == 'judge': judge(s, run)
    else: gallery(s, run, *([x for x in v.split(',') if x] for v in (a.picks, a.drop)))
