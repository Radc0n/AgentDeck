"""Strix için reponun arındırılmış kopyasını hazırlar. Repoya dokunmaz, ağa çıkmaz, Strix'i başlatmaz.

Kullanım:
  python3 -I strix_hazirla.py <repo> <yeni_klasör> [--hedef <yerel URL>] [--canli <host|ref>]... [--canli-yok]
  python3 -I strix_hazirla.py --denetle <repo> <kopya> [--canli <host|ref>]...

<yeni_klasör>  repo dışında, henüz var olmayan ya da boş bir klasör
--hedef        canlı adreslerin yerine yazılacak yerel test adresi (localhost, 127.0.0.1, host.docker.internal ya da
               noktasız bir container adı). Verilmezse hiçbir yere gitmeyen canli-kapatildi.invalid yazılır
--canli        script'in bulamayacağı canlı adres ya da proje kodu (kendi alan adınız gibi); yinelenebilir
--canli-yok    repoda hiç canlı adres bulunamadıysa bunun doğru olduğunu onaylar
--denetle      hazır bir kopyayı yeniden denetler

.git klasörü ve uzak adresleri, .env dosyaları, anahtar/sertifika dosyaları ve derleme çıktıları kopyaya girmez;
bilinen biçimdeki anahtarlar silinir. Kopyada bilinen bir canlı adres ya da proje kodu kalırsa kopya silinir.
Çıkış: 0 = kopya hazır, 1 = canlı iz kaldı ya da canlı adres listesi çıkarılamadı (Strix'i başlatma), 2 = kullanım
"""
import json
import os
import re
import shutil
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ortak  # noqa: E402

SKIP_DIRS = {".git", "node_modules", "Pods", "DerivedData", ".gradle", ".expo", ".next", "dist", "release", "build", "out",
             "web-build", "coverage", ".venv", "venv", ".temp", ".branches", "target", ".claude", ".codex", ".cursor",
             ".vscode", ".idea", ".ssh", ".aws", ".hermes", ".claude-flow", ".playwright-mcp", ".electron-devtools",
             ".electron-static"}
KEY_FILE = re.compile(
    r"(?i)^(\.env.*|.*\.env|.*\.(p8|p12|pfx|pem|key|keystore|jks|mobileprovision|provisionprofile|cer|der|crt|asc|gpg|kdbx|"
    r"sqlite3?|db|dump|log)|google-services\.json|googleservice-info\.plist|credentials.*\.json|.*service[-_]?account.*\.json|"
    r"secrets?\..*|id_(rsa|dsa|ecdsa|ed25519).*|\.npmrc|\.netrc|\.pypirc|\.pgpass|\.mcp\.json|\.git|\.gitmodules)$")
SUPA = re.compile(r"(?i)\b([a-z0-9]{20})\.(?:functions\.)?supabase\.(?:co|in|net|red)\b")
SUPA_DB = re.compile(r"(?i)\bpostgres\.([a-z0-9]{20})\b")
URL = re.compile(r"(?i)\b(?:https?|wss?|postgres(?:ql)?|redis|mongodb(?:\+srv)?|mysql|amqps?)://(?:[^\s/@\"'`]*@)?(\[[0-9a-f:]+\]|[a-z0-9._-]+)")
LOCAL = re.compile(r"(?i)^(localhost|127(\.\d+){3}|0\.0\.0\.0|\[?::1\]?|10(\.\d+){3}|192\.168(\.\d+){2}|.*\.(local|localhost|invalid|test|example)|"
                   r"(.*\.)?example\.(com|org|net)|host\.docker\.internal|[a-z0-9_-]+)$")
POOLER = re.compile(r"(?i)\baws-\d-[a-z0-9-]+\.pooler\.supabase\.com\b")
DEAD = "canli-kapatildi.invalid"
DEAD_REF = "yerel-test-projesi"


def listing(repo):
    """git'in izlediği ve yok saymadığı dosyalar; git yoksa bütün ağaç."""
    raw = ortak.git_out(repo, "ls-files", "-z", "--cached", "--others", "--exclude-standard")
    if raw is not None:
        return sorted(set(x for x in raw.decode("utf-8", "surrogateescape").split("\0") if x))
    out = []
    for root, dirs, files in os.walk(repo):
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
        out += [os.path.relpath(os.path.join(root, f), repo) for f in files]
    return sorted(out)


def read(path):
    with open(path, "rb") as f:
        return f.read()


def env_files(repo):
    """git'in yok saydıkları dahil bütün .env dosyaları."""
    for root, dirs, files in os.walk(repo):
        dirs[:] = [d for d in dirs if d not in {"node_modules", ".git", "Pods"}]
        for f in files:
            if re.match(r"(?i)^(\.env.*|.*\.env)$", f):
                yield os.path.join(root, f)


def live_facts(repo, texts, extra):
    """(canlı host'lar, proje kodları, .env değerleri). Değerler hiçbir yere yazılmaz."""
    hosts, refs, secrets = set(), set(), set()

    def take(text, env):
        refs.update(m.lower() for m in SUPA.findall(text) + SUPA_DB.findall(text))
        hosts.update(m.group(0).lower() for rx in (SUPA, POOLER) for m in rx.finditer(text))
        if env:
            hosts.update(h.lower() for h in URL.findall(text) if not LOCAL.match(h))
    for p in env_files(repo):
        text = read(p).decode("utf-8", "replace")
        take(text, True)
        for line in text.splitlines():
            m = re.match(r"\s*(?:export\s+)?[\w.]+\s*=\s*(.*)$", line)
            v = m.group(1).strip().strip("\"'") if m else ""
            if len(v) >= 12 and re.search(r"\d", v) and not re.search(r"\s", v):
                secrets.add(v)
    for t in texts:
        take(t, False)
    base = os.path.expanduser("~/.supabase/apps.json")
    try:
        with open(base, encoding="utf-8") as f:
            refs.update(str(a["ref"]).lower() for a in (json.load(f).get("apps") or {}).values() if a.get("ref"))
    except (OSError, ValueError, AttributeError):
        pass
    for p in (os.path.join(repo, "supabase", ".temp", "project-ref"),):
        if os.path.isfile(p):
            refs.add(read(p).decode("utf-8", "replace").strip().lower())
    for p in ("CNAME", os.path.join("public", "CNAME")):
        if os.path.isfile(os.path.join(repo, p)):
            hosts.add(read(os.path.join(repo, p)).decode("utf-8", "replace").strip().lower())
    remotes = ortak.git_out(repo, "config", "--get-regexp", r"^remote\..*\.url$") or b""
    for line in remotes.decode("utf-8", "replace").splitlines():
        m = re.search(r"[:/]([\w.-]+/[\w.-]+?)(?:\.git)?/?$", line)
        if m:
            hosts.add(m.group(1).lower())
    for x in extra:
        x = re.sub(r"(?i)^[a-z+]+://(?:[^/@]*@)?", "", x).split("/")[0].split(":")[0].lower()
        (refs if re.match(r"^[a-z0-9]{20}$", x) else hosts).add(x)
    return set(h for h in hosts if h), set(r for r in refs if len(r) >= 8), secrets


def network(hosts):
    """git deposu adı (kişi/repo) ağ adresi değildir."""
    return [h for h in hosts if "/" not in h]


def traces(data, needles):
    """Baytlarda kalan iz sayısı (utf-8 ve utf-16, büyük/küçük harf duyarsız)."""
    low = data.lower()
    return sum(low.count(n.encode()) + low.count(n.encode("utf-16-le")) for n in needles)


def cleaned(text, hosts, refs, secrets, target):
    """(yeni metin, değişen adres, silinen anahtar)"""
    keys = 0
    for v in sorted(secrets, key=len, reverse=True):
        if not any(h in v.lower() for h in hosts):  # adresler aşağıda, biçimi korunarak değişir
            keys += text.count(v)
            text = text.replace(v, "KALDIRILDI")
    for rx in [ortak.JWT, ortak.PUBLIC] + [r for _, r in ortak.KNOWN + ortak.MAYBE]:
        text, n = rx.subn("KALDIRILDI", text)
        keys += n
    # özel anahtarın gövdesi de gitsin
    text = re.sub(r"KALDIRILDI[\s\S]{0,20000}?-----END [A-Z ]*PRIVATE KEY(?: BLOCK)?-----", "KALDIRILDI", text)
    text = ortak.CONN.sub(lambda m: "://KALDIRILDI@", text)
    count, netloc = 0, re.sub(r"^\w+://", "", target).rstrip("/") if target else DEAD
    for h in sorted(hosts, key=len, reverse=True):
        if target:
            text, n = re.subn(r"(?i)https?://%s(?::\d+)?" % re.escape(h), target.rstrip("/"), text)
            count += n
        text, n = re.subn("(?i)" + re.escape(h), netloc if "/" not in h else DEAD, text)
        count += n
    for r in sorted(refs, key=len, reverse=True):
        text, n = re.subn("(?i)" + re.escape(r), DEAD_REF, text)
        count += n
    return text, count, keys


def check(copy, hosts, refs, secrets):
    """Kopyayı baştan okur: canlı izi olan dosyalar + kalan dış host'lar."""
    bad, other = [], set()
    needles = hosts | refs | set(s.lower() for s in secrets)
    for root, dirs, files in os.walk(copy):
        for name in dirs + files:
            p = os.path.join(root, name)
            rel = os.path.relpath(p, copy)
            if name in dirs:
                if name == ".git":
                    bad.append((rel, ".git klasörü"))
                continue
            if os.path.islink(p):
                bad.append((rel, "bağlantı"))
                continue
            if KEY_FILE.match(name):
                bad.append((rel, "gizli dosya türü"))
            data = read(p)
            if traces(data, needles) or traces(rel.encode("utf-8", "replace"), needles):
                bad.append((rel, "canlı adres, proje kodu ya da .env değeri"))
            text = data.decode("utf-8", "replace")
            if any(v == "GİZLİ" for v, *_ in ortak.candidates(text)) if "\0" in text else \
                    any(v == "GİZLİ" for line in text.splitlines() for v, *_ in ortak.candidates(line, name)):
                bad.append((rel, "bilinen biçimde anahtar"))
            other.update(h.lower() for h in URL.findall(text) if not LOCAL.match(h))
    return bad, other


def prepare(repo, dest, target, extra, none_ok):
    kept, dropped, texts, blobs = [], [], [], []
    for rel in listing(repo):
        src, parts = os.path.join(repo, rel), rel.split("/")
        if SKIP_DIRS.intersection(parts[:-1]) or KEY_FILE.match(parts[-1]) or os.path.islink(src) or not os.path.isfile(src):
            dropped.append(rel)
            continue
        data = read(src)
        try:
            text = data.decode("utf-8")
            if "\0" in text:
                raise ValueError
            texts.append((rel, text))
        except ValueError:
            blobs.append((rel, data))
        kept.append(rel)
    hosts, refs, secrets = live_facts(repo, [t for _, t in texts], extra)
    if not network(hosts) and not none_ok:
        print("DUR: repoda hiç canlı adres bulunamadı, bu yüzden kopyanın arındığı kanıtlanamaz.\n"
              "     Adresi --canli <host> ile verin; gerçekten yoksa --canli-yok ekleyin.")
        return 1
    needles = hosts | refs | set(s.lower() for s in secrets)
    os.makedirs(dest, mode=0o700, exist_ok=True)
    changed = keys = 0
    try:
        for rel, text in texts:
            text, a, k = cleaned(text, hosts, refs, secrets, target)
            changed, keys = changed + a, keys + k
            put(dest, rel, text.encode("utf-8"))
        for rel, data in blobs:
            if traces(data, needles):  # ikili dosyada güvenle değiştirilemez
                dropped.append(rel)
                continue
            put(dest, rel, data)
        bad, other = check(dest, hosts, refs, secrets)
    except BaseException:
        shutil.rmtree(dest, ignore_errors=True)
        raise
    if bad:
        shutil.rmtree(dest, ignore_errors=True)
        print("DUR: kopyada canlı iz kaldı, kopya silindi. Strix'i başlatma.")
        report_bad(bad)
        return 1
    print("Kopya hazır: %s" % dest)
    print("  %d dosya, %d dosya alınmadı, %d adres değişti, %d anahtar silindi" % (
        len(kept) - sum(1 for r, _ in blobs if r in dropped), len(dropped), changed, keys))
    report_other(other)
    return 0


def put(dest, rel, data):
    p = os.path.join(dest, rel)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "wb") as f:
        f.write(data)


def report_bad(bad):
    for rel, why in bad[:30]:
        print("  %s: %s" % (rel, why))
    if len(bad) > 30:
        print("  … %d dosya daha" % (len(bad) - 30))


def report_other(other):
    if other:
        print("  Kopyada kalan başka dış adresler (sizin canlı sunucunuz varsa --canli ile verip yeniden hazırlayın):")
        print("    " + ", ".join(sorted(other)[:60]) + (" … toplam %d" % len(other) if len(other) > 60 else ""))


def main():
    a, pos, extra, target, none_ok, audit = sys.argv[1:], [], [], None, False, False
    while a:
        x = a.pop(0)
        if x in ("--canli", "--hedef") and a:
            if x == "--canli":
                extra.append(a.pop(0))
            else:
                target = a.pop(0)
        elif x == "--canli-yok":
            none_ok = True
        elif x == "--denetle":
            audit = True
        elif x in ("-h", "--help") or x.startswith("-"):
            print(__doc__)
            return 0 if x in ("-h", "--help") else 2
        else:
            pos.append(x)
    if len(pos) != 2:
        print(__doc__)
        return 2
    if target and not re.match(r"^https?://(localhost|127\.0\.0\.1|host\.docker\.internal|[a-z0-9_-]+)(:\d{1,5})?/?$", target):
        print("Hata: --hedef yalnız yerel bir adres olabilir (localhost, 127.0.0.1, host.docker.internal, container adı)")
        return 2
    repo, dest = os.path.realpath(pos[0]), os.path.abspath(pos[1])
    try:
        ortak.guard(repo, dest)
        if os.path.isdir(dest) and ortak.inside(repo, dest):
            raise ortak.YolHatasi("kopya klasörü repoyu içine alamaz")
    except ortak.YolHatasi as e:
        print("Hata: %s" % e)
        return 2
    if audit:
        texts = [read(os.path.join(repo, r)).decode("utf-8", "replace") for r in listing(repo)
                 if os.path.isfile(os.path.join(repo, r)) and not SKIP_DIRS.intersection(r.split("/")[:-1])]
        hosts, refs, secrets = live_facts(repo, texts, extra)
        if not os.path.isdir(dest) or not os.listdir(dest):
            print("DUR: kopya yok ya da boş")
            return 1
        if not network(hosts) and not none_ok:
            print("DUR: repoda hiç canlı adres bulunamadı; --canli ile verin ya da --canli-yok ekleyin")
            return 1
        bad, other = check(dest, hosts, refs, secrets)
        if bad:
            print("DUR: kopyada canlı iz var. Strix'i başlatma.")
            report_bad(bad)
            return 1
        print("Denetim geçti: bilinen canlı adres, proje kodu ve anahtar yok.")
        report_other(other)
        return 0
    if os.path.exists(dest) and (not os.path.isdir(dest) or os.listdir(dest)):
        print("Hata: kopya klasörü boş olmalı: %s" % dest)
        return 2
    return prepare(repo, dest, target, extra, none_ok)


if __name__ == "__main__":
    sys.exit(main())
