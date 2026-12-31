"""Rapor klasörünün BİÇİMİNİ denetler: python3 -I check_report.py <RAPOR>   (0 = biçim geçti, 1 = sorun var, 2 = kullanım)

bulgular.json alanları, karar kuralı, bulan/doğrulayan model ailesi, eksik kalan taramaların not_checked'te olması,
rapor.md ile eşleşme, gizli değer ve imza izi. Bulguların doğruluğunu denetlemez. Değer yazdırmaz.
"""
import json
import os
import re
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ortak import candidates  # noqa: E402
from triage import coverage_of  # noqa: E402

SEV = ("engel", "yuksek", "orta", "dusuk")
TOP = ("version", "skill", "app", "repo", "commit", "dirty", "date", "verdict", "findings", "not_checked")
KEYS = ("id", "title", "severity", "confidence", "where", "evidence", "scenario", "rule", "fix", "effort",
        "decided_by", "found_by", "verified_by", "status")
SIGN = re.compile(r"(?i)co-authored-by|generated (?:with|by) (?:claude|codex|gemini)|claude\.ai/|noreply@anthropic")
MAIL = re.compile(r"[\w.+-]+@[\w-]+\.(?:com|net|org|dev|io|me)\b")
TOOLS = ("betterleaks-history", "betterleaks-files", "envfiles", "bundle", "osv", "semgrep", "mobsfscan", "zizmor", "supabase")
RANK = {"tam": 4, "gerekmez": 3, "kismi": 2, "yok": 1, "secilmedi": 0}


def family(spec):
    """backend:model → model ailesi. agy başka ailelerin modelini de çalıştırır, bu yüzden backend'e değil ada bakılır."""
    n = (spec or "").lower().rsplit(":", 1)[-1]
    if re.search(r"claude|opus|sonnet|haiku|fable", n):
        return "claude"
    if re.search(r"gpt|codex|^o\d", n):
        return "gpt"
    return "gemini" if "gemini" in n else None


def scan_coverage(root):
    """tarama*/summary.json → araç başına en iyi kapsam (tekrar koşusu ayrı klasördedir). Özet hiç yoksa None."""
    best = None
    for name in sorted(os.listdir(root)):
        if not re.match(r"tarama(-\d+)?$", name):
            continue
        try:
            with open(os.path.join(root, name, "summary.json"), encoding="utf-8") as f:
                tools = json.load(f)["tools"]
        except (OSError, ValueError, KeyError, TypeError):
            continue
        best = best or {}
        for t in TOOLS:
            cov = coverage_of(tools.get(t))
            if t not in best or RANK.get(cov[0], 0) > RANK.get(best[t][0], 0):
                best[t] = cov
    return best


def check_finding(x, rapor):
    i, bad = x.get("id") or "?", []
    bad += ["%s: eksik alan %s" % (i, k) for k in KEYS if k not in x]
    if not re.match(r"SEC-\d{3}$", i):
        bad.append("%s: ID biçimi SEC-001 olmalı" % i)
    for key, allowed in (("severity", SEV), ("confidence", ("kesin", "olasi")), ("effort", ("S", "M", "L")),
                         ("decided_by", ("gelistirici", "avukat", "mali_musavir"))):
        if x.get(key) not in allowed:
            bad.append("%s: %s geçersiz" % (i, key))
    if not isinstance(x.get("where"), list) or not x.get("where"):
        bad.append("%s: where boş" % i)
    if i not in rapor:
        bad.append("%s rapor.md içinde yok" % i)
    finder, checker = family(x.get("found_by")), family(x.get("verified_by"))
    if not finder:
        bad.append("%s: found_by boş ya da model ailesi tanınmadı" % i)
    if x.get("verified_by") and not checker:
        bad.append("%s: verified_by içindeki model ailesi tanınmadı" % i)
    if finder and finder == checker:
        bad.append("%s: bulan ve doğrulayan aynı model ailesinden (%s)" % (i, finder))
    if x.get("severity") in ("engel", "yuksek") and not x.get("verified_by"):
        if x.get("confidence") == "kesin":
            bad.append("%s: bağımsız doğrulaması olmayan %s bulgu 'kesin' olamaz" % (i, x["severity"]))
        if "bağımsız doğrulama yapılmadı" not in rapor.lower():
            bad.append("%s doğrulanmamış ama rapor 'bağımsız doğrulama yapılmadı' demiyor" % i)
    return bad


def check_coverage(root, d, rapor):
    cov = scan_coverage(root)
    listed = [str(x.get("item") or "").lower() + " " + str(x.get("reason") or "").lower()
              for x in d.get("not_checked") or [] if isinstance(x, dict)]
    bad = []
    if cov is None:
        if not any("tarama" in x for x in listed):
            bad.append("tarama/summary.json yok ya da bozuk ve not_checked 'tarama' maddesi içermiyor")
        cov = {}
    _, _, tail = rapor.partition("## Bakılamadı")
    for t, (c, why) in cov.items():
        if c in ("tam", "gerekmez"):
            continue
        # araç adı tam sözcük olarak geçmeli
        rx = re.compile(r"(?<![\w-])%s(?![\w-])" % re.escape(t))
        if not any(rx.search(x) for x in listed):
            bad.append("%s taraması eksik (%s) ama not_checked içinde adı yok" % (t, c))
        if not rx.search(tail.lower()):
            bad.append("%s taraması eksik (%s) ama rapor.md > Bakılamadı içinde adı yok" % (t, c))
    for name, tool in (("triage-secrets.json", "betterleaks"), ("triage-deps.json", "osv")):
        paths = [os.path.join(root, x, name) for x in os.listdir(root) if re.fullmatch(r"tarama(?:-\d+)?", x)]
        paths = [p for p in paths if os.path.isfile(p)]
        complete = bool(paths)
        for path in paths:
            try:
                with open(path, encoding="utf-8") as f:
                    data = json.load(f)
                expected = ("osv",) if tool == "osv" else ("betterleaks-history", "betterleaks-files", "bundle")
                inputs = data.get("inputs", {})
                complete = complete and (data.get("complete") is True and isinstance(inputs, dict) and
                    all(isinstance(inputs.get(t), dict) and inputs[t].get("kapsam") in ("tam", "gerekmez") for t in expected))
            except (OSError, ValueError, AttributeError, TypeError):
                complete = False
        explained = any(("eleme" in x or "triage" in x) and (tool in x or name in x) for x in listed)
        if not complete and not explained:
            bad.append("%s eksik/bozuk veya girdileri tamamlanmamış; not_checked içinde %s eleme gerekçesi gerekli" % (name, tool))
    return bad


def main():
    if len(sys.argv) != 2 or not os.path.isdir(sys.argv[1]):
        print(__doc__)
        return 2
    root, bad = sys.argv[1], []
    try:
        with open(os.path.join(root, "bulgular.json"), encoding="utf-8") as f:
            d = json.load(f)
        with open(os.path.join(root, "rapor.md"), encoding="utf-8") as f:
            rapor = f.read()
        if not isinstance(d, dict) or not isinstance(d.get("findings"), list) or \
                not all(isinstance(x, dict) for x in d["findings"]):
            raise ValueError("beklenen yapıda değil")
    except (OSError, ValueError) as e:
        print("SORUN: bulgular.json ya da rapor.md okunamadı (%s)" % type(e).__name__)
        return 1
    bad += ["eksik alan: " + k for k in TOP if k not in d]
    found = d["findings"]
    ids = [x.get("id") for x in found]
    if len(set(ids)) != len(ids):
        bad.append("yinelenen id")
    for x in found:
        bad += check_finding(x, rapor)
    sevs = [x.get("severity") for x in found]
    want = "yayinlama" if "engel" in sevs else "duzelt" if "yuksek" in sevs else "hazir"
    if d.get("verdict") != want:
        bad.append("verdict kurala göre %s olmalı" % want)
    if [x for x in d.get("not_checked") or [] if not isinstance(x, dict) or not x.get("item") or not x.get("reason")]:
        bad.append("not_checked: gerekçesiz madde")
    if "## Bakılamadı" not in rapor:
        bad.append("rapor.md içinde '## Bakılamadı' bölümü yok")
    bad += check_coverage(root, d, rapor)
    n = 0
    for base, _, files in os.walk(root):
        for name in files:
            p = os.path.join(base, name)
            rel = os.path.relpath(p, root)
            if name.startswith(".DS_Store"):
                continue
            n += 1
            try:
                with open(p, encoding="utf-8", errors="replace") as f:
                    lines = list(f)
            except OSError:
                bad.append("okunamadı: %s" % rel)
                continue
            for no, line in enumerate(lines, 1):
                for kind, why, size, prio in candidates(line, name):
                    if kind == "GİZLİ" or prio == 3 and "GİZLENDİ" not in line:
                        bad.append("gizli değer olabilir (%s, uzunluk %d): %s:%d" % (why, size, rel, no))
                if os.path.dirname(rel) == "" and (SIGN.search(line) or MAIL.search(line)):
                    bad.append("imza ya da e-posta izi: %s:%d" % (rel, no))
    if bad:
        print("\n".join("SORUN: " + b for b in bad))
        return 1
    unchecked = [x["id"] for x in found if not x.get("verified_by")]
    print("Biçim kontrolü geçti: %d bulgu, %d dosya. Bu, bulguların doğru ya da uygulamanın temiz olduğu anlamına gelmez." % (
        len(found), n))
    if unchecked:
        print("Bağımsız doğrulaması olmayan: %s" % ", ".join(unchecked))
    return 0


if __name__ == "__main__":
    sys.exit(main())
