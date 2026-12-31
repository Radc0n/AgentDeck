"""Ham tarayıcı sayılarını elenmiş aday listesine indirir. Hiçbir gizli değeri yazmaz.

Kullanım:
  python3 -I triage.py secrets <repo> <scan_out>   → <scan_out>/triage-secrets.json
  python3 -I triage.py deps    <repo> <scan_out>   → <scan_out>/triage-deps.json
  python3 -I triage.py goster  <repo> <dosya>:<satır> [--commit <sha>]
        satırdaki adayların yalnız yerini, türünü ve uzunluğunu yazar

Sonuç kanıt değil sıralamadır: "bak" ve "elle bak" satırları okunarak karara bağlanır.
Çıkış: 0 = girdiler tam, 1 = girdi eksik ya da kısmi (sonuç "temiz" sayılamaz), 2 = kullanım hatası
"""
import collections
import datetime
import json
import os
import re
import sys
import time

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ortak  # noqa: E402
from ortak import candidates, classify, git_out, say  # noqa: E402

GENERATED = re.compile(r"(^|/)(\.claude-flow|\.cursor|logs?|coverage|node_modules)/")


# ---- girdi durumu ----------------------------------------------------------
def coverage_of(r):
    """summary.json kaydı → (kapsam, neden). Kapsam: tam | kismi | yok | gerekmez | secilmedi."""
    if not isinstance(r, dict):
        return "yok", "tarama özetinde kaydı yok"
    if r.get("coverage"):
        return r["coverage"], r.get("reason") or r.get("warning") or ""
    # coverage alanından önceki özet biçimi
    if r.get("status") == "skipped":
        why = r.get("reason") or ""
        na = re.search(r"workflows yok|git deposu değil|henüz commit yok|dosya yok|mobil kod bulunamadı", why)
        return ("gerekmez" if na else "yok"), why
    if r.get("status") == "error":
        return "yok", r.get("reason") or "hata"
    if r.get("warning"):
        return "kismi", r["warning"]
    return ("tam", "") if r.get("status") in ("ok", "findings") else ("yok", "durum bilinmiyor")


def load_input(repo, out, tools):
    """Her aracın çıktısı ile özetteki durumunu eşleştirir; (veriler, durumlar, eksikler, tarama zamanı)."""
    summary, when, other = None, None, False
    try:
        with open(os.path.join(out, "summary.json"), encoding="utf-8") as f:
            top = json.load(f)
        summary = top.get("tools") or {}
        other = bool(top.get("repo")) and os.path.realpath(top["repo"]) != repo
        when = datetime.datetime.strptime(top["date"], "%Y-%m-%dT%H:%M:%S%z").timestamp()
    except (OSError, ValueError, AttributeError, KeyError, TypeError):
        pass
    data, states, missing = {}, {}, []
    for t in tools:
        cov, why = ("yok", "summary.json yok ya da okunamadı") if summary is None else coverage_of(summary.get(t))
        p = os.path.join(out, t + ".json")
        try:
            with open(p, encoding="utf-8") as f:
                data[t] = json.load(f)
        except (OSError, ValueError):
            if cov in ("tam", "kismi"):
                cov, why = "yok", "%s.json yok ya da bozuk" % t
        # beklenen yapı yoksa boş liste "bulgu yok" sanılmamalı
        rows = data[t].get("results" if t == "osv" else "findings") if isinstance(data.get(t), dict) else None
        if cov in ("tam", "kismi") and not isinstance(rows, list):
            cov, why = "yok", "%s.json beklenen yapıda değil" % t
            data.pop(t, None)
        elif cov == "tam" and t != "osv" and len(rows) != summary[t].get("findings", len(rows)):
            cov, why = "kismi", "%s.json içindeki kayıt sayısı özetle uyuşmuyor" % t
        elif cov == "tam" and t == "osv" and summary[t].get("findings") and not rows:
            cov, why = "kismi", "özet bulgu bildiriyor ama osv.json boş"
        if cov == "tam" and other:
            cov, why = "kismi", "tarama başka bir repo yolu için yapılmış"
        states[t] = {"kapsam": cov, "neden": why}
        if cov not in ("tam", "gerekmez"):
            missing.append(t)
    return data, states, missing, when


def report_missing(states, missing):
    for t in missing:
        say("  EKSİK GİRDİ: %s (%s): %s → Bakılamadı'ya yaz" % (t, states[t]["kapsam"], states[t]["neden"]))


# ---- secrets -------------------------------------------------------------
def secrets(repo, out):
    tools = ("betterleaks-history", "betterleaks-files", "bundle")
    data, states, missing, when = load_input(repo, out, tools)
    found, need = [], collections.OrderedDict()
    for tool in tools:
        for f in (data.get(tool) or {}).get("findings") or []:
            sha = next((v for k, v in f.items() if k.endswith("sha")), None)
            path = re.sub(r"^\./", "", f.get("path") or "")
            found.append((tool, f, sha, path, f.get("line") or 0))
            need.setdefault((sha, path), set()).add(f.get("line") or 0)
    # her dosya bir kez açılır, yalnız gereken satırlar sınıflanıp unutulur
    judged = {}
    for (sha, path), nums in need.items():
        for i, line in read_lines(repo, sha, path, nums):
            judged[(sha, path, i)] = judge_line(line, path)
    rows = []
    for tool, f, sha, path, n in found:
        verdict, why, prio, count = judged.get((sha, path, n), ("bak", "satır okunamadı", 2, 0))
        if verdict in ("değer değil", "herkese açık") and not sha and changed_after(repo, path, when):
            verdict, why, prio = "bak", "dosya taramadan sonra değişmiş, satır kaymış olabilir", 2
        rows.append({"tool": tool, "path": path, "line": n, "commit": (sha or "")[:8] or None,
                     "rule": f.get("rule_id"), "confidence": f.get("confidence"), "verdict": verdict, "why": why,
                     "priority": {3: "yüksek", 2: "yüksek", 1: "düşük", 0: "-"}[prio], "candidates": count,
                     "generated": bool(GENERATED.search(path))})
    ortak.save_json(os.path.join(out, "triage-secrets.json"),
                    {"inputs": states, "complete": not missing, "rows": rows})
    say("Gizli anahtar adayları: %s" % (len(rows) if not missing else "%d (EKSİK: sayı kesin değil)" % len(rows)))
    for v, n in collections.Counter(r["verdict"] for r in rows).most_common():
        say("  %-14s %d" % (v, n))
    report_missing(states, missing)
    seen = collections.OrderedDict()
    for r in rows:
        if r["verdict"] in ("GİZLİ", "bak"):
            k = (r["verdict"], r["priority"], r["path"] if not r["generated"] else os.path.dirname(r["path"]) + "/*",
                 re.sub(r" \(uzunluk \d+\)", "", r["why"]))
            seen.setdefault(k, []).append(r["line"])
    order = sorted(seen.items(), key=lambda x: (x[0][0] != "GİZLİ", x[0][1] != "yüksek"))
    say("Okunacaklar (dosya ve türe göre; tek tek: triage-secrets.json):")
    for (v, pr, p, w), ls in order[:80]:
        say("  [%s%s] %s:%s ×%d — %s" % (v, "" if v == "GİZLİ" else ", öncelik " + pr, p, ls[0], len(ls), w))
    if len(order) > 80:
        say("  … %d grup daha: triage-secrets.json" % (len(order) - 80))
    return 1 if missing else 0


def judge_line(line, path):
    """(karar, neden, öncelik, aday sayısı)"""
    text = line.decode("utf-8", "replace")
    got = candidates(text, path)
    best = max(got, key=lambda x: (ortak.RANK[x[0]], x[3])) if got else None
    if (b"\0" in line or len(text) > 5000) and (not best or ortak.RANK[best[0]] < ortak.RANK["bak"]):
        # derlenmiş dosyada satır kavramı yok: herkese açık bir anahtar satırın kalanını aklamaz
        return "bak", "derlenmiş dosya: bilinen gizli biçim yok%s" % (
            "; görülen: " + best[1] if best and best[0] == "herkese açık" else ""), 1, len(got)
    return classify(text, path) + (best[3] if best else 1, len(got))


def changed_after(repo, path, when):
    try:
        return when is not None and os.path.getmtime(os.path.join(repo, path)) > when
    except OSError:
        return False


def read_lines(repo, sha, path, nums):
    if sha:
        raw = git_out(repo, "show", "%s:%s" % (sha, path))
    else:
        try:
            with open(os.path.join(repo, path), "rb") as h:
                raw = h.read()
        except OSError:
            raw = None
    for i, line in enumerate(raw.split(b"\n") if raw is not None else [], 1):
        if i in nums:
            yield i, line


def show(repo, spec, sha):
    path, _, n = spec.rpartition(":")
    if not path or not n.isdigit():
        sys.exit("Hata: <dosya>:<satır> biçimi bekleniyor")
    for i, line in read_lines(repo, sha, path, {int(n)}):
        got = candidates(line.decode("utf-8", "replace"), path)
        say("%s:%d — %d aday" % (path, i, len(got)))
        for v, kind, size, _ in got:
            say("  %s | %s | uzunluk %d" % (v, kind, size))
        return 0
    say("Hata: satır okunamadı: %s" % spec)
    return 1


# ---- deps ----------------------------------------------------------------
# Yalnız ipucu: bu adların altındaki paketler çoğunlukla derleme makinesinde kalır. Karar değildir
# (ör. @expo/metro-runtime adı derleme aracı gibi görünür ama uygulamanın içine girer).
BUILD_HINT = re.compile(
    r"^(@expo/(cli|config|config-plugins|config-types|prebuild-config|metro|metro-config|fingerprint|"
    r"devcert|env|json-file|image-utils|osascript|package-manager|plist|xcpretty|code-signing-certificates|"
    r"schema-utils|server|spawn-async|sudo-prompt|ws-tunnel|mcp-tunnel)|metro($|-)|@react-native/(babel|codegen|community-cli|"
    r"debugger|dev-middleware|gradle|metro)|@babel/(?!runtime$)|babel-|react-native-codegen|tailwindcss$|postcss|"
    r"lightningcss|eslint|prettier|typescript$|jest|vite$|webpack|esbuild|rollup|electron-builder|"
    r"@electron/|chromium-edge-launcher|chrome-launcher|expo-modules-autolinking|@testing-library/)")
RUBY_TOOLS = {"fastlane", "cocoapods", "xcodeproj", "bundler", "xcpretty", "activesupport", "concurrent-ruby"}
B_RUNTIME, B_IN, B_LOOK = "gömülü çalışma zamanı", "pakette var", "elle bak"
B_TOOL, B_DEV = "derleme aracı", "yalnız geliştirme"
ORDER = [B_RUNTIME, B_IN, B_LOOK, B_TOOL, B_DEV]


def npm_graph(lock):
    pk = lock.get("packages") or {}

    def resolve(frm, name):
        base = frm
        while True:
            cand = (base + "/" if base else "") + "node_modules/" + name
            if cand in pk:
                return cand
            if not base:
                return None
            base = base.rpartition("/node_modules/")[0] if "/node_modules/" in base else ""

    def edges(key, dev=False):
        e = pk.get(key) or {}
        names = dict(e.get("dependencies") or {})
        names.update(e.get("optionalDependencies") or {})
        # eş bağımlılık kenarı "neden kurulu" sorusunu bulandırır, kullanılmaz
        if dev:
            names = dict(e.get("devDependencies") or {})
        return [r for r in (resolve(key, n) for n in names) if r]
    return pk, edges


def short(key):
    return key.rpartition("node_modules/")[2]


def reach(roots, edges, stop=lambda k: False):
    """BFS; key → önceki. stop(key) doğruysa altına inilmez."""
    prev = {}
    queue = collections.deque()
    for r in roots:
        if r not in prev:
            prev[r] = None
            queue.append(r)
    while queue:
        k = queue.popleft()
        if stop(k):
            continue
        for d in edges(k):
            if d not in prev:
                prev[d] = k
                queue.append(d)
    return prev


def chain(prev, key):
    out = []
    while key:
        out.append(short(key))
        key = prev.get(key)
    return " > ".join(reversed(out))


SPEC = re.compile(r"""(?:\bfrom|\brequire\(|\bimport\(?|\bresolve\()\s*['"]((?:@[^/'"\s]+/)?[^/'"\s.][^/'"\s]*)""")
SRC_EXT = (".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".vue", ".svelte", ".html")
SRC_SKIP = {"node_modules", ".git", "dist", "release", "build", "out", "web-build", "coverage", "Pods", ".expo", ".next"}


def imports(repo):
    """Uygulama kaynağının doğrudan içe aktardığı paketler → dosyalar (test ve yapılandırma dosyaları hariç)."""
    got = collections.defaultdict(list)
    for root, dirs, files in os.walk(repo):
        dirs[:] = sorted(d for d in dirs if d not in SRC_SKIP)
        for f in sorted(files):
            rel = os.path.relpath(os.path.join(root, f), repo)
            if not f.endswith(SRC_EXT) or re.search(r"(\.(test|spec)\.|__tests__|__mocks__|\.config\.|^scripts/)", rel):
                continue
            try:
                with open(os.path.join(root, f), encoding="utf-8", errors="replace") as h:
                    names = set(SPEC.findall(h.read()))
            except OSError:
                continue
            for n in names:
                got[n].append(rel)
    return got


def bundled(repo):
    """Kaynak haritalarından pakete gerçekten giren node_modules yolları → harita adları."""
    keys, maps, unread = {}, [], []
    for top in ("dist", "web-build", "build"):
        for root, dirs, files in os.walk(os.path.join(repo, top)):
            dirs[:] = [d for d in dirs if d != "node_modules"]
            for f in files:
                p = os.path.join(root, f)
                if not f.endswith(".map"):
                    continue
                rel = os.path.relpath(p, repo)
                try:
                    with open(p, encoding="utf-8") as h:
                        src = json.load(h).get("sources") or []
                except (OSError, ValueError, AttributeError):
                    unread.append(rel)
                    continue
                n = 0
                for s in src:
                    i = (s or "").find("node_modules/")
                    m = re.match(r"((?:.*node_modules/)(?:@[^/]+/)?[^/]+)/", s[i:]) if i >= 0 else None
                    if m:
                        keys.setdefault(m.group(1), set()).add(rel)
                        n += 1
                if n:
                    maps.append({"map": rel, "modules": n,
                                 "date": time.strftime("%Y-%m-%d", time.localtime(os.path.getmtime(p)))})
    return keys, maps, unread


def ruby_only_tools(lockpath):
    """Gemfile.lock'un doğrudan bağımlılıkları yalnız derleme araçları mı?"""
    try:
        with open(lockpath, encoding="utf-8", errors="replace") as f:
            m = re.search(r"(?ms)^DEPENDENCIES\n(.*?)(?:^\S|\Z)", f.read())
    except OSError:
        return False
    names = set(re.findall(r"(?m)^  ([\w-]+)", m.group(1))) if m else set()
    return bool(names) and names <= RUBY_TOOLS


def npm_bucket(name, ver, graph, in_bundle, maps, used):
    pk, prod, dev, soft = graph
    keys = [k for k, e in pk.items() if short(k) == name and e.get("version") == ver]
    hit = sorted(set(m for k in keys for m in in_bundle.get(k, ())))
    kp, kd = [k for k in keys if k in prod], [k for k in keys if k in dev]
    via = chain(prod, kp[0]) if kp else chain(dev, kd[0]) if kd else None
    row = {"via": via, "imported_by": used.get(name, [])[:3]}
    if name == "electron":
        return dict(row, bucket=B_RUNTIME, basis="uygulamayla birlikte dağıtılan motor")
    if hit:
        return dict(row, bucket=B_IN, basis="kaynak haritasında: " + ", ".join(hit))
    absent = "haritada görünmedi (yalnız o platform ve derleme için bilgi): " + \
        ", ".join("%s %s" % (m["map"], m["date"]) for m in maps) if maps else "kaynak haritası yok"
    if not keys:
        return dict(row, bucket=B_LOOK, basis="lockfile ağacında bulunamadı; " + absent)
    # npm'in kendi "dev" işareti de aranır: eş bağımlılıkla pakete giren kod bu ağaçta görünmez
    if kd and not kp and not row["imported_by"] and all(pk[k].get("dev") for k in keys):
        return dict(row, bucket=B_DEV, basis="yalnız devDependencies'ten erişiliyor, uygulama kodu içe aktarmıyor")
    if not [k for k in kp if k in soft] and not row["imported_by"]:
        absent += "; ipucu: bilinen her yol bir derleme aracından geçiyor"
        row["hint"] = "derleme aracı olabilir"
    return dict(row, bucket=B_LOOK, basis=absent)


def deps(repo, out):
    data, states, missing, _ = load_input(repo, out, ("osv",))
    rows = []
    in_bundle, maps, unread = bundled(repo)
    used = imports(repo)
    for res in (data.get("osv") or {}).get("results") or []:
        src = (res.get("source") or {}).get("path") or ""
        lockpath = os.path.join(repo, src)
        graph = None
        if src.endswith("package-lock.json") and os.path.isfile(lockpath):
            with open(lockpath, encoding="utf-8") as f:
                pk, edges = npm_graph(json.load(f))
            roots = [k for k in pk if k == "" or not k.startswith("node_modules/") and "/node_modules/" not in k]
            # kaynakta içe aktarılan devDependencies de pakete girer (Vite/Electron projelerinde olağan)
            tops = [d for r in roots for d in edges(r)] + \
                [d for r in roots for d in edges(r, True) if short(d) in used and short(d) != "electron"]
            graph = (pk, reach(tops, edges), reach([d for r in roots for d in edges(r, True)], edges),
                     reach([d for d in tops if not BUILD_HINT.match(short(d))],
                           lambda k: [d for d in edges(k) if not BUILD_HINT.match(short(d))]))
        for p in res.get("packages") or []:
            name, ver = p["package"]["name"], p["package"]["version"]
            groups = p.get("groups") or []
            score = max([float(g.get("max_severity") or 0) for g in groups] or [0])
            titles = dict((v.get("id"), (v.get("summary") or "")[:140]) for v in p.get("vulnerabilities") or [])
            row = {"source": src, "package": name, "version": ver, "advisories": len(groups), "max_severity": score,
                   "top": [{"id": g["ids"][0], "severity": g.get("max_severity"), "summary": titles.get(g["ids"][0])}
                           for g in sorted(groups, key=lambda g: -float(g.get("max_severity") or 0))[:4]]}
            if graph:
                row.update(npm_bucket(name, ver, graph, in_bundle, maps, used))
            elif src.endswith("Gemfile.lock") and ruby_only_tools(lockpath):
                row.update(bucket=B_TOOL, via=src, basis="Gemfile.lock yalnız derleme aracı istiyor (fastlane gibi)")
            else:
                row.update(bucket=B_LOOK, via=src, basis="bu lockfile türü için bağımlılık ağacı okunmuyor")
            rows.append(row)
    rows.sort(key=lambda r: (ORDER.index(r["bucket"]), "hint" in r, -r["max_severity"]))
    ortak.save_json(os.path.join(out, "triage-deps.json"),
                    {"inputs": states, "complete": not missing, "maps": maps, "unread_maps": unread, "rows": rows})
    c, a = collections.Counter(), collections.Counter()
    for r in rows:
        c[r["bucket"]] += 1
        a[r["bucket"]] += r["advisories"]
    say("Bağımlılık kayıtları: %d paket, %d zafiyet%s" % (len(rows), sum(a.values()),
                                                         " (EKSİK: sayı kesin değil)" if missing else ""))
    for b in ORDER:
        if c[b]:
            say("  %-22s %d paket, %d zafiyet" % (b, c[b], a[b]))
    report_missing(states, missing)
    if maps:
        say("Okunan kaynak haritaları (varlık kanıttır; yokluk başka platform, sürüm ya da derleme için hiçbir şey söylemez):")
        for m in maps:
            say("  %s, %s, %d modül" % (m["map"], m["date"], m["modules"]))
    else:
        say("Kaynak haritası yok: hiçbir paket için 'pakette var' denemez.")
    for m in unread:
        say("  OKUNAMADI: %s (bu paketin içeriği bilinmiyor)" % m)
    say("Tek tek bakılacaklar:")
    for r in rows:
        if r["bucket"] in ORDER[:3]:
            say("  [%s%s] %s@%s en yüksek %.1f, %d kayıt | %s%s" % (
                r["bucket"], ", " + r["hint"] if r.get("hint") else "", r["package"], r["version"], r["max_severity"],
                r["advisories"], r["via"], " | import: " + ", ".join(r["imported_by"]) if r.get("imported_by") else ""))
            for t in r["top"][:2]:
                say("      %s (%s) %s" % (t["id"], t["severity"], t["summary"]))
    return 1 if missing else 0


def main():
    a = sys.argv[1:]
    try:
        if len(a) in (3, 5) and a[0] == "goster" and (len(a) == 3 or a[3] == "--commit"):
            repo = os.path.realpath(a[1])
            ortak.repo_roots(repo)
            return show(repo, a[2], a[4] if len(a) == 5 else None)
        if len(a) != 3 or a[0] not in ("secrets", "deps"):
            sys.stderr.write(__doc__)
            return 2
        repo, out = os.path.realpath(a[1]), os.path.realpath(a[2])
        ortak.guard(repo, out)
        if not os.path.isdir(out):
            raise ortak.YolHatasi("tarama klasörü yok: %s" % out)
    except ortak.YolHatasi as e:
        sys.stderr.write("Hata: %s\n" % e)
        return 2
    return (secrets if a[0] == "secrets" else deps)(repo, out)


if __name__ == "__main__":
    sys.exit(main())
