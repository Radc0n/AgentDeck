#!/usr/bin/env python3
"""review_legal raporunu denetler: şema, karar, kanıt yolları, belirsizlik kuralları.
Kullanım: python3 -I check_report.py <rapor klasörü> --repo <repo>
Hiçbir dosyayı değiştirmez. Çıkış: 0 temiz, 1 hata var."""
import argparse, json, os, re, sys

SEV = ['engel', 'yuksek', 'orta', 'dusuk']
KEYS = ['id', 'title', 'severity', 'confidence', 'where', 'evidence', 'scenario', 'rule', 'fix',
        'effort', 'decided_by', 'found_by', 'verified_by', 'status']
DISCLAIMER = 'hukuki görüş değildir'


def family(spec):
    """backend:model → model ailesi. agy başka ailelerin modelini de çalıştırır, bu yüzden önce ada bakılır."""
    n = (spec or '').lower().rsplit(':', 1)[-1]
    if re.search(r'claude|opus|sonnet|haiku|fable', n):
        return 'claude'
    if re.search(r'gpt|codex', n):
        return 'gpt'
    return 'gemini' if 'gemini' in n else None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('rapor')
    ap.add_argument('--repo', required=True)
    a = ap.parse_args()
    err, warn = [], []
    d = json.load(open(os.path.join(a.rapor, 'bulgular.json'), encoding='utf8'))
    md = open(os.path.join(a.rapor, 'rapor.md'), encoding='utf8').read()
    for k in ['version', 'skill', 'app', 'repo', 'commit', 'dirty', 'date', 'verdict', 'findings', 'not_checked']:
        if k not in d:
            err.append('üst alan eksik: ' + k)
    fs = d.get('findings', [])
    ids = [f.get('id') for f in fs]
    if len(ids) != len(set(ids)):
        err.append('yinelenen bulgu ID\'si')
    for f in fs:
        i = f.get('id', '?')
        for k in KEYS:
            if k not in f:
                err.append('%s: alan eksik: %s' % (i, k))
        if not re.match(r'LEG-\d{3}$', i):
            err.append('%s: ID biçimi LEG-001 olmalı' % i)
        if f.get('severity') not in SEV:
            err.append('%s: severity geçersiz' % i)
        if f.get('confidence') not in ('kesin', 'olasi'):
            err.append('%s: confidence geçersiz' % i)
        if f.get('effort') not in ('S', 'M', 'L'):
            err.append('%s: effort geçersiz' % i)
        if f.get('decided_by') not in ('gelistirici', 'avukat', 'mali_musavir'):
            err.append('%s: decided_by geçersiz' % i)
        if f.get('decided_by') != 'gelistirici' and f.get('confidence') == 'kesin':
            err.append('%s: uzman kararı gereken bulgu "kesin" olamaz' % i)
        rule = f.get('rule') or ''
        if rule and 'http' not in rule:
            err.append('%s: kuralda URL yok' % i)
        if re.search(r'ikincil|doğrulanamadı', rule) and f.get('confidence') == 'kesin':
            err.append('%s: ikincil/doğrulanamadı kaynağa dayanan bulgu "kesin" olamaz' % i)
        finder, checker = family(f.get('found_by')), family(f.get('verified_by'))
        if not finder:
            err.append('%s: found_by boş ya da model ailesi tanınmadı' % i)
        if f.get('verified_by') and not checker:
            err.append('%s: verified_by içindeki model ailesi tanınmadı' % i)
        if finder and finder == checker:
            err.append('%s: bulan ve doğrulayan aynı model ailesinden (%s)' % (i, finder))
        if f.get('severity') in ('engel', 'yuksek') and not f.get('verified_by'):
            if f.get('confidence') == 'kesin':
                err.append('%s: bağımsız doğrulaması olmayan %s bulgu "kesin" olamaz' % (i, f['severity']))
            else:
                warn.append('%s: bağımsız doğrulama yok, raporda söylenmeli' % i)
        if i not in md:
            err.append('%s: rapor.md içinde geçmiyor' % i)
        if not f.get('where'):
            err.append('%s: where boş' % i)
        for w in f.get('where', []):
            m = re.match(r'([\w@()./+\- ]+\.\w+):(\d+)(?:-(\d+))?$', w)
            if not m:
                continue
            p = os.path.join(a.repo, m.group(1))
            if not os.path.isfile(p):
                err.append('%s: dosya yok: %s' % (i, w))
                continue
            n = sum(1 for _ in open(p, encoding='utf8', errors='replace'))
            if int(m.group(3) or m.group(2)) > n:
                err.append('%s: satır dosyadan uzun: %s (%d)' % (i, w, n))
    sevs = {f.get('severity') for f in fs}
    want = 'yayinlama' if 'engel' in sevs else 'duzelt' if 'yuksek' in sevs else 'hazir'
    if d.get('verdict') != want:
        err.append('verdict %s olmalı, %s yazıyor' % (want, d.get('verdict')))
    n = len(re.findall(DISCLAIMER, md))
    if n != 1:
        err.append('"%s" cümlesi bir kez geçmeli, %d kez geçiyor' % (DISCLAIMER, n))
    if 'Bakılamadı' not in md:
        err.append('rapor.md içinde "Bakılamadı" bölümü yok')
    for x in d.get('not_checked', []):
        if not x.get('item') or not x.get('reason'):
            err.append('not_checked: gerekçesiz madde')
    if re.search(r'[\w.+-]+@[\w-]+\.\w{2,}', md + json.dumps(d, ensure_ascii=False)):
        err.append('raporda e-posta adresi var; maskele')
    for w in warn:
        print('UYARI ' + w)
    for e in err:
        print('HATA  ' + e)
    print('%d bulgu, %d hata, %d uyarı' % (len(fs), len(err), len(warn)))
    return 1 if err else 0


if __name__ == '__main__':
    sys.exit(main())
