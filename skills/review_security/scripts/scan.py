"""scan.sh'ın asıl gövdesi. Repoya yazmaz; ham çıktılar temizlenip out_dir'e konur."""
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
from concurrent.futures import ThreadPoolExecutor

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.realpath(__file__)))
import ortak  # noqa: E402
from ortak import inside, redact, redact_sql  # noqa: E402,F401

TOOLS = ["betterleaks-history", "betterleaks-files", "envfiles", "bundle",
         "osv", "semgrep", "mobsfscan", "zizmor", "supabase"]
# Eski taramadan kalıp yenisine karışabilecek ek dosyalar
EXTRA_OUTPUTS = ["supabase-advisors.json", "triage-secrets.json", "triage-deps.json", "supabase-schema.json", "supabase-functions.sql"]
HERE = os.path.dirname(os.path.realpath(__file__))
INSTALL = {
    "betterleaks": "brew install betterleaks",
    "osv-scanner": "brew install osv-scanner",
    "semgrep": "uv tool install semgrep==1.190.0 --python 3.12",
    "mobsfscan": "uv tool install mobsfscan==1.2.0 --python 3.12",
    "zizmor": "uv tool install zizmor==1.33.1",
    "sbx": "sbx sarmalayıcısını ~/.local/bin içine kurun (~/.supabase/apps.json gerekir)",
    "git": "xcode-select --install",
}
# Dolu parola değişkeninin giriş rolü açmayı atlattığı, kaynağı okunarak doğrulanan CLI sürümleri.
# Yeni sürüm eklemeden önce vendor/SOURCES.md > "splinter ve Supabase CLI" adımını tekrarlayın.
TESTED_SUPABASE_CLI = ("2.114.0",)
TIMEOUTS = {"semgrep": 900, "mobsfscan": 900, "bundle": 900, "supabase": 120}

# Her yerde atlanan dizinler
SKIP_ALWAYS = {"node_modules", "Pods", "DerivedData", ".git", ".gradle", ".expo",
               ".next", "coverage", "__pycache__", ".venv", "venv"}
# Yalnız git'te izlenmiyorsa atlanan derleme çıktıları
SKIP_UNTRACKED = {"dist", "release", "build", "out", "web-build"}
SKIP_PREFIX = ("vendor/bundle/", "src-tauri/target/")
# Hedef repodaki tarayıcı ayarları bulgu gizleyebilir; kopyaya alınmaz
SCANNER_CONFIGS = {".semgrepignore", ".semgrepconfig.yml", ".mobsf", "osv-scanner.toml",
                   "zizmor.yml", "zizmor.yaml", ".betterleaks.toml",
                   ".betterleaksignore", ".gitleaks.toml", ".gitleaksignore"}
MANIFESTS = {"package.json", "Podfile", "Package.swift", "build.gradle", "build.gradle.kts", "requirements.txt",
             "pyproject.toml", "Cargo.toml", "go.mod", "Gemfile", "pubspec.yaml", "composer.json"}


def die(msg):
    sys.stderr.write("Hata: %s\n" % msg)
    sys.exit(2)


def parse_args(argv):
    pos, app, only = [], None, None
    i = 0
    while i < len(argv):
        a = argv[i]
        if a in ("--supabase-app", "--only"):
            if i + 1 >= len(argv):
                die("%s bir değer ister" % a)
            if a == "--only":
                only = argv[i + 1]
            else:
                app = argv[i + 1]
            i += 2
            continue
        if a.startswith("-"):
            die("bilinmeyen seçenek: %s (bkz. scan.sh --help)" % a)
        pos.append(a)
        i += 1
    if len(pos) != 2:
        die("kullanım: scan.sh <repo> <out_dir> [--supabase-app <ad>] [--only a,b]")
    selected = list(TOOLS)
    if only is not None:
        names = [n.strip() for n in only.split(",") if n.strip()]
        selected = []
        for n in names:
            if n == "betterleaks":
                selected += TOOLS[:2]
            elif n in TOOLS:
                selected.append(n)
            else:
                die("bilinmeyen araç adı: %s. Geçerli: %s" % (n, ", ".join(TOOLS)))
        if not selected:
            die("--only boş")
    return pos[0], pos[1], app, selected


def clean_sql(sql):
    """Yorumları atar (sbx SQL'i argüman alır; '--' ile başlarsa bayrak sanılır) ve sondaki ';'i siler."""
    out, i = [], 0
    token = re.compile(r"'(?:[^']|'')*'|\"[^\"]*\"|(\$[A-Za-z_]*\$).*?\1|(--[^\n]*)|(/\*.*?\*/)", re.S)
    for m in token.finditer(sql):
        out.append(sql[i:m.start()])
        out.append(" " if m.group(2) or m.group(3) else m.group(0))
        i = m.end()
    out.append(sql[i:])
    return "".join(out).strip().rstrip(";").strip()


def not_select(sql):
    """Skill'le gelen sorgu bozulmuşsa nedenini döner. Güvenlik sınırı değildir: SELECT de yazan fonksiyon çağırabilir.
    Asıl sınır, dışarıdan SQL alınmaması ve yalnız scripts/sql ile vendor/splinter dosyalarının gönderilmesidir."""
    bare = re.sub(r"'(?:[^']|'')*'|\"[^\"]*\"|(\$[A-Za-z_]*\$).*?\1", " ", sql, flags=re.S).lower()
    if not re.match(r"\(*\s*(select|with)\b", bare):
        return "SELECT ile başlamıyor"
    if ";" in bare:
        return "birden fazla ifade"
    m = re.search(r"\b(insert|update|delete|merge|truncate|create|alter|drop|grant|revoke|do|call|copy|"
                  r"set|reset|lock|vacuum|analyze|refresh|reindex|execute|into|nextval|setval|set_config|"
                  r"pg_terminate_backend|pg_cancel_backend|dblink\w*|http_\w+|lo_\w+|pg_read_\w+|"
                  r"pg_sleep\w*|pg_notify|pg_advisory\w*)\b", bare)
    return m.group(1) if m else None


def uid_check(fn, all_fns):
    """auth.uid() gövdede doğrudan mı, yoksa onu çağıran bir yardımcıyla mı geçiyor? (varlık, doğruluk değil)"""
    if fn["body_mentions_uid"]:
        return "doğrudan"
    for h in all_fns:
        if h["body_mentions_uid"] and h is not fn and \
                "%s.%s(" % (h["schema_name"], h["function_name"]) in (fn.get("definition") or ""):
            return "yardımcı: %s.%s" % (h["schema_name"], h["function_name"])
    return "yok"


def safe_config(cfg):
    """Fonksiyon ayarlarından yalnız zararsız olanların değeri kalır (SET app.secret=... gizli olabilir)."""
    keep = ("search_path", "role", "statement_timeout", "lock_timeout", "timezone", "row_security")
    return re.sub(r"(?s)([\w.]+)=(.*?)(?=,[\w.]+=|$)",
                  lambda m: m.group(0) if m.group(1).lower() in keep else m.group(1) + "=[GİZLENDİ]", cfg) if cfg else cfg


def trigger_text(text):
    """Trigger tanımı; fonksiyona verilen sabitler (webhook adresi, başlık, anahtar) yazılmaz."""
    head, sep, tail = text.partition("EXECUTE FUNCTION ")
    return redact_sql(head) + sep + re.sub(r"'(?:[^']|'')*'", "'[GİZLENDİ]'", tail)


# Çalışan alt süreçler; betik durdurulursa hepsi kapatılır
ACTIVE, ACTIVE_LOCK, STOPPING = set(), threading.Lock(), threading.Event()


def stop_all(*_):
    STOPPING.set()
    with ACTIVE_LOCK:
        for pid in ACTIVE:
            try:
                os.killpg(pid, signal.SIGKILL)
            except OSError:
                pass


def on_signal(num, _frame):
    stop_all()
    sys.exit(128 + num)


def run(cmd, timeout, cwd=None, env=None):
    """(rc, stdout, stderr); zaman aşımında rc=None ve süreç grubu öldürülür."""
    with tempfile.TemporaryFile() as o, tempfile.TemporaryFile() as e:
        try:
            with ACTIVE_LOCK:
                if STOPPING.is_set():
                    return 130, "", "durduruldu"
                p = subprocess.Popen(cmd, cwd=cwd, env=env, stdin=subprocess.DEVNULL,
                                     stdout=o, stderr=e, start_new_session=True)
                ACTIVE.add(p.pid)
        except OSError as ex:
            return 127, "", str(ex)
        try:
            rc = p.wait(timeout=timeout)
        except BaseException as ex:
            try:
                os.killpg(p.pid, signal.SIGKILL)
            except OSError:
                pass
            p.wait()
            if not isinstance(ex, subprocess.TimeoutExpired):
                raise
            rc = None
        finally:
            with ACTIVE_LOCK:
                ACTIVE.discard(p.pid)
        o.seek(0)
        e.seek(0)
        return rc, o.read().decode("utf-8", "replace"), e.read().decode("utf-8", "replace")


class Scan:
    def __init__(self, repo, out, app, selected, tmp):
        self.repo, self.out, self.app, self.selected, self.tmp = repo, out, app, selected, tmp
        self.role_opened = False
        self.results = {}
        self.ignored_configs = []
        self.env = ortak.git_env()
        for k in ("BETTERLEAKS_CONFIG", "BETTERLEAKS_CONFIG_TOML", "BETTERLEAKS_VALIDATE",
                  "BETTERLEAKS_ANALYZE", "SEMGREP_RULES", "ZIZMOR_CONFIG",
                  "GH_TOKEN", "GITHUB_TOKEN", "ZIZMOR_GITHUB_TOKEN"):
            self.env.pop(k, None)
        self.env.update(GIT_OPTIONAL_LOCKS="0", SEMGREP_SEND_METRICS="off",
                        SUPABASE_TELEMETRY_DISABLED="1", NO_COLOR="1")
        self.has_git = bool(repo) and bool(shutil.which("git")) and self.git("rev-parse", "--git-dir")[0] == 0
        # .git var ama git okuyamıyor (kurulu değil, sahiplik hatası...): "git deposu değil" sayılamaz
        self.git_broken = bool(repo) and not self.has_git and len(ortak.repo_roots(repo)) > 1 or \
            bool(repo) and not self.has_git and os.path.exists(os.path.join(repo, ".git"))
        self.tracked, self.changed, self.untracked = [], [], []
        if repo:
            self.collect_files()

    # ---- dosya listesi ve kopya (stage) ----
    def git(self, *args):
        return run(["git", "-c", "core.fsmonitor=false", "-C", self.repo] + list(args),
                   120, env=self.env)

    def git_list(self, *args):
        rc, out, err = self.git(*args)
        if rc != 0:
            die("git komutu başarısız (%s, çıkış kodu %s)" % (args[0], rc))
        return [x for x in out.split("\0") if x]

    def collect_files(self):
        if self.has_git:
            self.tracked = self.git_list("ls-files", "-z", "--cached")
            self.untracked = self.git_list("ls-files", "-z", "--others", "--exclude-standard")
            self.changed = self.git_list("ls-files", "-z", "--modified")
            if self.git("rev-parse", "--verify", "-q", "HEAD")[0] == 0:
                self.changed += self.git_list("diff", "--cached", "--name-only", "--relative", "-z")
        else:
            for root, dirs, files in os.walk(self.repo):
                dirs[:] = [d for d in dirs if d not in SKIP_ALWAYS | SKIP_UNTRACKED]
                for f in files:
                    self.untracked.append(os.path.relpath(os.path.join(root, f), self.repo))

    def stage(self, name, files):
        """Seçilen dosyaları geçici dizine kopyalar; (dizin, adet) döner."""
        dest = os.path.join(self.tmp, name)
        os.makedirs(dest)
        tracked = set(self.tracked)
        count = 0
        for rel in sorted(set(files)):
            parts = rel.split("/")
            if SKIP_ALWAYS.intersection(parts[:-1]) or rel.startswith(SKIP_PREFIX):
                continue
            if rel not in tracked and SKIP_UNTRACKED.intersection(parts[:-1]):
                continue
            src = os.path.join(self.repo, rel)
            if os.path.islink(src) or not os.path.isfile(src):
                continue
            if parts[-1] in SCANNER_CONFIGS:
                if rel not in self.ignored_configs:
                    self.ignored_configs.append(rel)
                continue
            target = os.path.join(dest, rel)
            os.makedirs(os.path.dirname(target), exist_ok=True)
            shutil.copyfile(src, target)
            count += 1
        return dest, count

    # ---- ortak yardımcılar ----
    def timeout(self, tool):
        try:
            return int(os.environ["SCAN_TIMEOUT"])
        except (KeyError, ValueError):
            return TIMEOUTS.get(tool, 600)

    def no_git(self, tool):
        if self.git_broken:
            return self.error(tool, "git deposu var ama okunamadı; geçmiş taranmadı")
        self.skip(tool, "git deposu değil")

    # Kapsam ayrı tutulur: tam | kismi | yok | gerekmez | secilmedi. Yalnız "tam" ve "gerekmez" eksiksiz sayılır.
    def skip(self, tool, reason, coverage="gerekmez"):
        self.results[tool] = {"status": "skipped", "coverage": coverage, "reason": reason}

    def error(self, tool, reason, **extra):
        r = {"status": "error", "coverage": "kismi" if extra.get("findings") else "yok", "reason": reason}
        r.update(extra)
        self.results[tool] = r

    def done(self, tool, severities, note=None, **extra):
        """note doluysa tarama eksiktir: bulgu sayısı korunur ama kapsam 'kismi' olur ve çıkış kodu 1'e döner."""
        n = sum(severities.values())
        r = {"status": "findings" if n else "error" if note else "ok", "coverage": "kismi" if note else "tam",
             "findings": n}
        if n:
            r["by_severity"] = severities
        if note:
            r["reason"] = note
        r.update(extra)
        self.results[tool] = r

    def need(self, tool, binary):
        if shutil.which(binary):
            return True
        self.skip(tool, "%s kurulu değil. Kurulum: %s" % (binary, INSTALL[binary]), "yok")
        return False

    def scrub(self, text):
        """Geçici dizin yollarını kısaltır. Gizli değer maskelemez; onu ortak.redact yapar."""
        for d in ("stage", "changed"):
            p = os.path.join(self.tmp, d)
            for v in (os.path.realpath(p), p):
                text = text.replace(v + "/", "").replace(v, ".")
        return text

    def save(self, name, data):
        """Her JSON çıktısının tek yolu: yollar kısaltılır, her metin ortak maskelemeden geçer."""
        ortak.save_json(os.path.join(self.out, name), json.loads(self.scrub(json.dumps(data, ensure_ascii=False))))

    def fail_reason(self, tool, rc, err):
        """Araç iletisi kaynak satırı ya da gizli değer taşıyabilir: metni alınmaz, yalnız türü yazılır."""
        if rc is None:
            return "zaman aşımı (%d sn)" % self.timeout(tool)
        kinds = [n for n, rx in (
            ("yetki", r"unauthor|forbidden|denied|\b40[13]\b|not logged in|access token"),
            ("ağ", r"network|timed? ?out|connection|dial tcp|no such host|resolve|\b50[234]\b"),
            ("istek sınırı", r"rate limit|too many|\b429\b|ECIRCUITBREAKER"),
            ("SQL hatası", r"SQLSTATE|syntax error|does not exist"),
            ("kural/ayar", r"config|rule|registry"), ("bellek", r"out of memory|killed"),
            ("dosya", r"no such file|not a directory|not found")) if re.search("(?i)" + rx, err or "")]
        m = re.search(r"SQLSTATE:? ?([0-9A-Z]{5})", err or "")
        return "çıkış kodu %s; tür: %s%s. İleti yazılmadı, ayrıntı için aracı elle çalıştırın" % (
            rc, ", ".join(kinds) or "bilinmiyor", " (SQLSTATE %s)" % m.group(1) if m else "")

    def load_json(self, path_or_text, is_path=False):
        try:
            if is_path:
                with open(path_or_text, encoding="utf-8") as f:
                    return json.load(f)
            return json.loads(path_or_text)
        except (OSError, ValueError):
            return None

    # ---- betterleaks ----
    def betterleaks(self, tool, sub, targets, cwd=None, extra=()):
        rep = os.path.join(self.tmp, tool + ".json")
        if os.path.exists(rep):
            os.remove(rep)
        cmd = ["betterleaks", sub] + targets + [
            "--redact", "--validate=false", "--analyze=false", "--exit-code=10",
            "--no-banner", "--silent", "--no-color", "-o", rep] + list(extra)
        rc, _, err = run(cmd, self.timeout(tool), cwd=cwd, env=self.env)
        data = self.load_json(rep, True)
        if data is None or rc not in (0, 10):
            return None, self.fail_reason(tool, rc, err), None
        note = None
        state = data.get("scan", {}).get("state")
        if state != "complete":
            note = "tarama eksik kaldı (durum: %s)" % re.sub(r"[^a-z_ -]", "", str(state).lower())[:30]
        elif re.search(r"skipp", err, re.I):
            note = "bazı içerikler atlandı (boyut sınırı vb.)"
        found = []
        for f in data.get("findings") or []:
            loc, att = f.get("location") or {}, f.get("attributes") or {}
            item = {"rule_id": f.get("rule_id"), "confidence": f.get("confidence") or "unknown",
                    "path": loc.get("path") or att.get("path"), "line": loc.get("start_line")}
            for k, v in att.items():
                if k.split(".")[-1] in ("sha", "date"):
                    item[k] = v
            found.append(item)
        return found, note, data.get("scan", {}).get("bytes_scanned")

    def finish_leaks(self, tool, found, note, **extra):
        sev, rules = {}, {}
        for f in found:
            sev[f["confidence"]] = sev.get(f["confidence"], 0) + 1
            rules[f["rule_id"]] = rules.get(f["rule_id"], 0) + 1
        self.save(tool + ".json", {"findings": found})
        self.done(tool, sev, note, severity_basis="confidence", by_rule=rules, **extra)

    def t_betterleaks_history(self):
        t = "betterleaks-history"
        if not self.has_git:
            return self.no_git(t)
        if not self.need(t, "betterleaks"):
            return
        if self.git("rev-parse", "--verify", "-q", "HEAD")[0] != 0:
            return self.skip(t, "henüz commit yok")
        top = self.git("rev-parse", "--show-toplevel")[1].strip() or self.repo
        extra = []
        if os.path.isfile(os.path.join(top, ".git")):
            extra.append("--allow-external-objects")  # git worktree
        found, note, _ = self.betterleaks(t, "git", [top], extra=extra)
        if found is None:
            return self.error(t, note)
        if self.git("rev-parse", "--is-shallow-repository")[1].strip() == "true":
            note = note or "shallow clone: geçmişin tamamı yok"
        self.finish_leaks(t, found, note)

    def t_betterleaks_files(self):
        t = "betterleaks-files"
        if not self.need(t, "betterleaks"):
            return
        files = self.changed + self.untracked
        d, n = self.stage("changed", files)
        if not n:
            return self.skip(t, "commit'lenmemiş veya izlenmeyen dosya yok")
        found, note, _ = self.betterleaks(t, "fs", ["."], cwd=d)
        if found is None:
            return self.error(t, note)
        self.finish_leaks(t, found, note, files_scanned=n)

    def t_bundle(self):
        t = "bundle"
        dirs = [d for d in ("dist", "release", "web-build")
                if os.path.isdir(os.path.join(self.repo, d))]
        closed = sorted(set(os.path.splitext(f)[1].lower() for d in dirs
                            for _, _, fs in os.walk(os.path.join(self.repo, d)) for f in fs
                            if f.lower().endswith((".dmg", ".exe", ".msi", ".appimage", ".deb", ".rpm", ".pkg"))))
        if not dirs:
            return self.skip(t, "taranacak paket yok (dist/, release/, web-build/); kullanıcıya giden dosyalar görülmedi", "yok")
        if not self.need(t, "betterleaks"):
            return
        # mutlak yol verilir; repoya yazılmaz, symlink izlenmez
        found, note, size = self.betterleaks(t, "fs", [os.path.join(self.repo, d) for d in dirs])
        if found is None:
            return self.error(t, note)
        for f in found:
            f["path"] = (f["path"] or "").replace(self.repo + "/", "")
        if closed:
            note = (note + "; " if note else "") + "içi açılamayan paketler var: " + ", ".join(closed)
        self.finish_leaks(t, found, note, dirs=dirs, bytes_scanned=size)

    # ---- .env ----
    def t_envfiles(self):
        t = "envfiles"
        if not self.has_git:
            return self.no_git(t)

        def is_env(p):
            b = os.path.basename(p).lower()
            return (b == ".env" or b.startswith(".env.") or b.endswith(".env")) and \
                not re.search(r"(example|sample|template|dist)", b)

        tracked = sorted(p for p in self.tracked if is_env(p))
        history = []
        if self.git("rev-parse", "--verify", "-q", "HEAD")[0] == 0:
            rc, out, err = self.git("log", "--all", "--no-renames", "--diff-filter=A",
                                    "--name-only", "--format=", "-z")
            if rc != 0:
                return self.error(t, self.fail_reason(t, rc, err))
            names = set(x.strip("\n") for x in out.split("\0"))
            history = sorted(p for p in names if p and is_env(p) and p not in tracked)
        self.save("envfiles.json", {"tracked": tracked, "in_history_only": history})
        sev = {}
        if tracked:
            sev["high"] = len(tracked)
        if history:
            sev["medium"] = len(history)
        self.done(t, sev)

    # ---- osv-scanner ----
    def t_osv(self):
        t = "osv"
        if not self.need(t, "osv-scanner"):
            return
        d = self.main_stage()
        rc, out, err = run(["osv-scanner", "scan", "source", "-r", "--format", "json",
                            "--verbosity", "error", "."],
                           self.timeout(t), cwd=d, env=self.env)
        if rc == 128:
            manifest = sorted(set(os.path.basename(n) for n in self.main_names()) & MANIFESTS)
            if manifest:
                return self.skip(t, "bağımlılık bildirimi var (%s) ama okunabilen lockfile yok" % ", ".join(manifest), "yok")
            return self.skip(t, "lockfile veya paket kaynağı bulunamadı")
        data = self.load_json(out)
        if rc not in (0, 1) or data is None:
            return self.error(t, self.fail_reason(t, rc, err))
        sev, sources = {}, []
        for res in data.get("results") or []:
            sources.append(res.get("source", {}).get("path"))
            for pkg in res.get("packages") or []:
                for g in pkg.get("groups") or []:
                    try:
                        s = float(g.get("max_severity"))
                        level = ("critical" if s >= 9 else "high" if s >= 7
                                 else "medium" if s >= 4 else "low")
                    except (TypeError, ValueError):
                        level = "unknown"
                    sev[level] = sev.get(level, 0) + 1
        self.save("osv.json", data)
        note = None
        if rc == 1 and not sev:
            note = "osv-scanner bulgu bildirdi ama çıktı ayrıştırılamadı"
        elif re.search(r"(?i)\b(error|failed|could not|unable)\b", err):
            note = "osv-scanner bazı paket kaynaklarını okuyamadı"
        self.done(t, sev, note, sources_with_findings=[self.scrub(s or "") for s in sources])

    # ---- semgrep ----
    def stack(self):
        names = self.main_names()
        exts = set(os.path.splitext(n)[1].lower() for n in names)
        deps = {}
        for n in names:
            if os.path.basename(n) == "package.json":
                p = self.load_json(os.path.join(self.main_stage(), n), True)
                if isinstance(p, dict):
                    for k in ("dependencies", "devDependencies"):
                        deps.update(p.get(k) or {})
        base = set(os.path.basename(n) for n in names)
        return {
            "js": bool(exts & {".js", ".jsx", ".mjs", ".cjs"}),
            "ts": bool(exts & {".ts", ".tsx"}),
            "react": "react" in deps,
            "electron": "electron" in deps,
            "python": ".py" in exts,
            "swift": ".swift" in exts,
            "kotlin": ".kt" in exts,
            "java": ".java" in exts,
            "rust": ".rs" in exts,
            "mobile": bool("react-native" in deps or "expo" in deps or ".swift" in exts
                           or "AndroidManifest.xml" in base),
        }

    def t_semgrep(self):
        t = "semgrep"
        if not self.need(t, "semgrep"):
            return
        s = self.stack()
        configs = ["p/security-audit"]
        for key, cfg in (("js", "p/javascript"), ("ts", "p/typescript"), ("react", "p/react"),
                         ("electron", "p/electron-desktop-app"), ("python", "p/python"),
                         ("swift", "p/swift"), ("kotlin", "p/kotlin"), ("java", "p/java"),
                         ("rust", "p/rust")):
            if s[key]:
                configs.append(cfg)
        cmd = ["semgrep", "scan", "--metrics=off", "--disable-version-check", "--json",
               "--quiet", "--no-git-ignore", "--timeout", "30"]
        for c in configs:
            cmd += ["--config", c]
        rc, out, err = run(cmd + ["."], self.timeout(t), cwd=self.main_stage(), env=self.env)
        data = self.load_json(out)
        if rc != 0 or data is None:
            return self.error(t, self.fail_reason(t, rc, err), configs=configs)
        sev, items = {}, []
        for r in data.get("results") or []:
            x = r.get("extra") or {}
            m = x.get("metadata") or {}
            level = str(x.get("severity", "unknown")).lower()
            sev[level] = sev.get(level, 0) + 1
            # kaynak satırı, metavar'lar ve onları içine alan "message" gizli değer taşıyabilir: alınmaz
            items.append({"check_id": r.get("check_id"), "path": r.get("path"),
                          "line": (r.get("start") or {}).get("line"),
                          "end_line": (r.get("end") or {}).get("line"), "severity": level,
                          "url": m.get("shortlink") or m.get("source"), "cwe": m.get("cwe"),
                          "confidence": m.get("confidence")})
        errors = [{"type": e.get("type"), "rule_id": e.get("rule_id"), "level": e.get("level"), "path": e.get("path")}
                  for e in data.get("errors") or []]
        scanned = len((data.get("paths") or {}).get("scanned") or [])
        self.save("semgrep.json", {"configs": configs, "results": items, "errors": errors,
                                   "files_scanned": scanned})
        note = None
        if not scanned:
            note = "semgrep hiç dosya taramadı"
        elif errors:
            note = "%d ayrıştırma/kural hatası: kapsam eksik (semgrep.json > errors)" % len(errors)
        self.done(t, sev, note, configs=configs, files_scanned=scanned)

    # ---- mobsfscan ----
    def t_mobsfscan(self):
        t = "mobsfscan"
        if not self.stack()["mobile"]:
            return self.skip(t, "mobil kod bulunamadı")
        if not self.need(t, "mobsfscan"):
            return
        cfg = os.path.join(self.tmp, "mobsf.yml")
        with open(cfg, "w") as f:
            f.write("---\nignore-paths:\n  - node_modules\n")
        rep = os.path.join(self.tmp, "mobsfscan.json")
        rc, _, err = run(["mobsfscan", "--json", "-c", cfg, "-o", rep, "."],
                         self.timeout(t), cwd=self.main_stage(), env=self.env)
        data = self.load_json(rep, True)
        if data is None or "results" not in data or rc not in (0, 1):
            return self.error(t, self.fail_reason(t, rc, err))
        sev, items = {}, []
        for rule, d in data["results"].items():
            m = d.get("metadata") or {}
            level = str(m.get("severity", "unknown")).lower()
            sev[level] = sev.get(level, 0) + 1
            items.append({"rule_id": rule, "severity": level, "description": m.get("description"),
                          "cwe": m.get("cwe"), "masvs": m.get("masvs"),
                          # match_string kaynak kod içerir: alınmaz
                          "files": [{"path": x.get("file_path"), "lines": x.get("match_lines")}
                                    for x in d.get("files") or []]})
        errors = data.get("errors") or []
        self.save("mobsfscan.json", {"results": items, "error_count": len(errors)})
        note = None
        if errors or re.search(r"checks failed|Traceback", err):
            note = "mobsfscan bazı kontrolleri tamamlayamadı"
        self.done(t, sev, note, unit="kural")

    # ---- zizmor ----
    def t_zizmor(self):
        t = "zizmor"
        if not any(n.startswith(".github/workflows/") and n.endswith((".yml", ".yaml"))
                   for n in self.main_names()):
            return self.skip(t, ".github/workflows yok")
        if not self.need(t, "zizmor"):
            return
        rc, out, err = run(["zizmor", "--offline", "--no-config", "--format=json-v1",
                            "--no-progress", "."],
                           self.timeout(t), cwd=self.main_stage(), env=self.env)
        data = self.load_json(out)
        if not isinstance(data, list) or rc not in (0, 11, 12, 13, 14):
            return self.error(t, self.fail_reason(t, rc, err))
        sev, items = {}, []
        for f in data:
            if f.get("ignored"):
                continue
            det = f.get("determinations") or {}
            level = str(det.get("severity", "unknown")).lower()
            sev[level] = sev.get(level, 0) + 1
            locs = []
            # birincil konum başa
            for l in sorted(f.get("locations") or [],
                            key=lambda x: (x.get("symbolic") or {}).get("kind") != "Primary"):
                key = ((l.get("symbolic") or {}).get("key") or {})
                point = (((l.get("concrete") or {}).get("location") or {}).get("start_point") or {})
                local = key.get("Local") or {}
                path = local.get("verbatim_path") or local.get("given_path")
                locs.append({"path": path, "line": point.get("row", -1) + 1})
            items.append({"ident": f.get("ident"), "desc": f.get("desc"), "url": f.get("url"),
                          "severity": level, "confidence": det.get("confidence"),
                          "locations": locs})
        self.save("zizmor.json", {"findings": items})
        note = None
        if re.search(r"(?m)^\s*(WARN|ERROR)\b", err):
            note = "zizmor bazı girdileri okuyamadı"
        self.done(t, sev, note)

    # ---- Supabase: yalnız SELECT ----
    def uses_supabase(self):
        """package.json dosyalarında @supabase paketi var mı?"""
        for n in self.tracked + self.untracked:
            if os.path.basename(n) == "package.json" and "node_modules" not in n.split("/"):
                try:
                    with open(os.path.join(self.repo, n), encoding="utf-8", errors="replace") as f:
                        if '"@supabase/' in f.read():
                            return True
                except OSError:
                    pass
        return False

    def supabase_link_problem(self):
        """sbx, link'i eksik uygulamada önce 'supabase link' çalıştırır; onu tetiklememek için bakılır."""
        base = os.path.expanduser("~/.supabase")
        reg = self.load_json(os.path.join(base, "apps.json"), True)
        if not isinstance(reg, dict):
            return "~/.supabase/apps.json okunamadı"
        q = self.app.lower()
        for name, a in (reg.get("apps") or {}).items():
            if q == name or q == a.get("ref") or q in [x.lower() for x in a.get("aliases") or []]:
                if os.path.isfile(os.path.join(base, "apps", name, "supabase", ".temp", "pooler-url")):
                    return None
                return "'%s' için link klasörü yok; önce kullanıcı onayıyla: sbx %s relink" % (name, name)
        return "bilinmeyen uygulama: %s (sbx list ile bakın)" % self.app

    def cli_problem(self):
        """Giriş rolü yan etkisi yalnız denenmiş CLI sürümünde kapatılabiliyor; başka sürümle canlıya istek gitmez."""
        rc, out, err = run(["supabase", "--version"], 60, cwd=self.tmp, env=self.env)
        m = re.search(r"\b(\d+\.\d+\.\d+)\b", out)
        if rc == 0 and m and m.group(1) in TESTED_SUPABASE_CLI:
            return None
        return "Supabase CLI sürümü doğrulanmadı (%s; denenen: %s). Canlıya istek gönderilmedi" % (
            m.group(1) if m else "okunamadı", ", ".join(TESTED_SUPABASE_CLI))

    def select(self, sql):
        """Skill'in kendi sorgularından birini canlı DB'de çalıştırır; (satırlar, hata) döner. Dışarıdan SQL almaz."""
        if self.role_opened:
            return None, "CLI sorgudan önce giriş rolü açtı; kalan sorgular gönderilmedi (CLI sürümünü inceleyin)"
        bad = not_select(sql)
        if bad:
            return None, "skill'in SQL dosyası bozuk (%s)" % bad
        # CLI, DB parolası boşsa sorgudan önce canlı DB'de geçici giriş rolü açıyor ("Initialising login role...").
        # Sorgu Management API ile gider, parola hiç kullanılmaz; dolu bir değer yalnız o adımı atlatır.
        # Kaynak: supabase/cli v2.114.0, internal/utils/flags/db_url.go ve internal/db/query/query.go
        # API'nin salt okunur ucu (/database/query/read-only) var ama CLI ve sbx onu sunmuyor.
        env = dict(self.env, SUPABASE_DB_PASSWORD="kullanilmiyor")
        rc, out, err = run(["sbx", self.app, "query", sql, "-o", "json"],
                           self.timeout("supabase"), cwd=self.tmp, env=env)
        if re.search(r"(?i)login role", err):
            # CLI davranışı değişmişse sessizce yan etki üretme: dur ve söyle
            self.role_opened = True
        data = self.load_json(out) if rc == 0 else None
        if isinstance(data, dict):
            data = data.get("rows")
        if rc == 0 and data is None and out.strip() == "null":
            data = []
        if not isinstance(data, list):
            return None, self.fail_reason("supabase", rc, err)
        return data, None

    def select_many(self, queries):
        """[(ad, sql)] → [(satırlar, hata)]; önce tek istekte, olmazsa sırayla tek tek."""
        union = " union all ".join(
            "select %d as i, coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(q%d)), '[]'::pg_catalog.jsonb)::text as j "
            "from (%s) as q%d" % (i, i, q, i) for i, (_, q) in enumerate(queries))
        rows, err = self.select(union)
        if not err:
            try:
                got = dict((int(x["i"]), json.loads(x["j"])) for x in rows)
                return [(got[i], None) for i in range(len(queries))]
            except (KeyError, TypeError, ValueError):
                pass
        return [self.select(q) for _, q in queries]

    def catalog_sql(self):
        """scripts/sql altındaki sabit katalog sorguları: {ad: sql}."""
        d, out = os.path.join(HERE, "sql"), {}
        for name in sorted(os.listdir(d)):
            if name.endswith(".sql"):
                with open(os.path.join(d, name), encoding="utf-8") as f:
                    out[name[3:-4]] = clean_sql(f.read())
        return out

    def lint_sql(self, has_storage):
        """splinter'ın güvenlik lint'leri: view başlığı atılır, gövde SELECT olarak kullanılır."""
        d = os.path.join(HERE, "..", "vendor", "splinter", "lints")
        out = []
        for name in sorted(os.listdir(d)):
            if not name.endswith(".sql"):
                continue
            with open(os.path.join(d, name), encoding="utf-8") as f:
                body, n = re.subn(r'(?i)^\s*create view lint\."[^"]+" as\s', "", f.read(), count=1)
            if n != 1:
                raise ValueError("beklenmeyen lint biçimi: %s" % name)
            if name.startswith("0025"):
                if not has_storage:
                    continue
                # özgün script bucket listesini DO bloğuyla bir ayara yazıyor; burada doğrudan okunur
                setting = "pg_catalog.current_setting('splinter.public_buckets', true)"
                if setting not in body:
                    raise ValueError("0025 lint'i değişmiş")
                body = body.replace(setting, "(select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object("
                                    "'bucket_id', id::text, 'bucket_name', name::text))::text "
                                    "from storage.buckets where public)")
            out.append((name[:-4], clean_sql(body)))
        return out

    def t_supabase(self):
        t = "supabase"
        if not self.app:
            uses = os.path.isdir(os.path.join(self.repo, "supabase")) or self.uses_supabase()
            return self.skip(t, "--supabase-app verilmedi" + ("; repo Supabase kullanıyor" if uses else ""),
                             "yok" if uses else "gerekmez")
        if not self.need(t, "sbx"):
            return
        problem = self.supabase_link_problem() or self.cli_problem()
        if problem:
            return self.error(t, problem)
        catalog = self.catalog_sql()
        rows, err = self.select(catalog.pop("has-storage"))
        if err or not rows:
            return self.error(t, err or "sorgu boş döndü")
        if self.role_opened:
            return self.error(t, "CLI sorgudan önce canlı DB'de giriş rolü açtı; şema okunmadı (CLI sürümünü inceleyin)")
        has_storage = rows[0].get("has_storage") in (True, "true", "t")

        # Bütün lint'ler tek istekte, bütün katalog tek istekte; biri bozulursa tek tek denenir
        lints = self.lint_sql(has_storage)
        queries = [(k, q) for k, q in catalog.items() if k != "buckets" or has_storage]
        with ThreadPoolExecutor(2) as pool:
            lint_job = pool.submit(self.select_many, lints)
            answers = self.select_many(queries)
            lint_answers = lint_job.result()
        findings, failed = [], []
        for (name, _), (r, e) in zip(lints, lint_answers):
            if e:
                failed.append("%s: %s" % (name, e[:150]))
            else:
                findings += [dict((k, x.get(k)) for k in ("name", "level", "detail", "remediation", "metadata"))
                             for x in r]

        schema, functions = {}, []
        for (key, _), (r, e) in zip(queries, answers):
            if e:
                failed.append("%s: %s" % (key, e[:150]))
                continue
            for x in r:
                if key == "functions":
                    x["uid_check"] = uid_check(x, r)
                    x["config"] = safe_config(x.get("config"))
                    functions.append("-- %s.%s(%s)\n%s;\n" % (
                        x["schema_name"], x["function_name"], x["args"], redact_sql(x["definition"] or "")))
                elif key == "triggers":
                    x["definition"] = trigger_text(x["definition"] or "")
                elif key == "policies":
                    x["qual"], x["with_check"] = [redact_sql(v) if v else v for v in (x["qual"], x["with_check"])]
            schema[key] = [dict((k, v) for k, v in x.items() if (key, k) not in
                                (("functions", "definition"), ("functions", "body_mentions_uid"))) for x in r]
        if functions:
            ortak.write_text(os.path.join(self.out, "supabase-functions.sql"), "\n".join(functions))
        schema["not_read"] = ["Auth ayarları (e-posta onayı, OTP süresi, sızmış parola koruması, hız sınırları)",
                              "Edge Function kaynakları ve verify_jwt durumu", "satır verisi (bilerek)"]
        self.save("supabase-schema.json", schema)
        sev, rules = {}, {}
        for x in findings:
            level = str(x.get("level", "unknown")).lower()
            sev[level] = sev.get(level, 0) + 1
            rules[x.get("name")] = rules.get(x.get("name"), 0) + 1
        self.save("supabase.json", findings)
        extra = {"app": self.app, "by_rule": rules,
                 "lints_run": len(lints) - len([x for x in failed if x[:4].isdigit()]),
                 "objects": dict((k, len(v)) for k, v in schema.items() if k != "not_read")}
        if failed:
            # eksik şema "tamam" sayılmaz; bulunanlar yine dosyada kalır
            return self.error(t, "çalışmayan sorgular: %s" % " | ".join(failed),
                              findings=len(findings), **extra)
        self.done(t, sev, None, **extra)

    # ---- sürücü ----
    def main_stage(self):
        if not hasattr(self, "_main"):
            self._main, _ = self.stage("stage", self.tracked + self.untracked)
        return self._main

    def main_names(self):
        if not hasattr(self, "_names"):
            d = self.main_stage()
            self._names = [os.path.relpath(os.path.join(r, f), d)
                           for r, _, fs in os.walk(d) for f in fs]
        return self._names

    def step(self, t):
        sys.stderr.write("… %s çalışıyor\n" % t)
        start = time.time()
        try:
            getattr(self, "t_" + t.replace("-", "_"))()
        except Exception as ex:  # bir araç çökerse diğerleri sürer
            self.error(t, "tarama betiği hatası: %s (satır %s)" % (
                type(ex).__name__, ex.__traceback__.tb_next.tb_lineno if ex.__traceback__.tb_next else "?"))
        self.results[t]["seconds"] = round(time.time() - start, 1)
        if self.results[t].get("reason"):
            self.results[t]["reason"] = redact(self.scrub(self.results[t]["reason"]), bare=False)

    def go(self):
        for t in TOOLS:
            if t not in self.selected:
                self.skip(t, "--only ile seçilmedi", "secilmedi")
        # ortak kopya iş parçacıkları başlamadan hazır olmalı
        if set(self.selected) & {"osv", "semgrep", "mobsfscan", "zizmor"}:
            self.main_names()
        # en uzun iş başta; aynı anda en çok 3 araç
        order = sorted(self.selected, key=lambda t: ("semgrep", "mobsfscan").index(t)
                       if t in ("semgrep", "mobsfscan") else 9)
        with ThreadPoolExecutor(3) as pool:
            list(pool.map(self.step, order))


def version_of(b):
    if not shutil.which(b):
        return None
    cmd = [b, "--version"] + (["--disable-version-check"] if b == "semgrep" else [])
    rc, o, e = run(cmd, 60)
    m = re.search(r"\d+\.\d+\.\d+", o + e)
    return m.group(0) if rc == 0 and m else "?"


def versions():
    names = ("betterleaks", "osv-scanner", "semgrep", "mobsfscan", "zizmor")
    with ThreadPoolExecutor(3) as pool:
        return dict(zip(names, pool.map(version_of, names)))


def line_for(tool, r):
    s = r["status"]
    if s == "ok":
        text = "ok (bulgu yok)"
    elif s == "findings":
        order = ["critical", "error", "high", "warning", "warn", "medium", "low", "info", "unknown"]
        sev = r["by_severity"]
        keys = sorted(sev, key=lambda k: order.index(k) if k in order else 99)
        basis = " güven" if r.get("severity_basis") == "confidence" else ""
        text = "bulgu:%d (%s)%s" % (r["findings"], ", ".join("%s=%d" % (k, sev[k]) for k in keys), basis)
    elif s == "error":
        text = "HATA: " + r["reason"]
    else:
        text = "atlandı: " + r["reason"]
    if s == "findings" and r["coverage"] != "tam":
        text += "  [EKSİK KAPSAM: %s]" % r.get("reason", "")
    elif s == "skipped" and r["coverage"] == "yok":
        text += "  → Bakılamadı"
    return "  %-20s %s" % (tool, text)


def one_catalog(argv):
    """scan.sh --katalog <uygulama> <ad>: skill'le gelen sabit sorgulardan birini çalıştırır."""
    probe = Scan.catalog_sql(None)
    if argv == ["liste"]:
        print("\n".join(sorted(probe)))
        sys.exit(0)
    if len(argv) != 2 or argv[1] not in probe:
        die("kullanım: scan.sh --katalog <uygulama> <ad>. Adlar: %s" % ", ".join(sorted(probe)))
    try:
        ortak.guard(os.getcwd() if ortak.git_out(os.getcwd(), "rev-parse", "--git-dir") else None)
    except ortak.YolHatasi as e:
        die(str(e))
    with tempfile.TemporaryDirectory(prefix="review-security-") as tmp:
        scan = Scan("", tmp, argv[0], [], os.path.realpath(tmp))
        if not shutil.which("sbx"):
            die("sbx kurulu değil")
        problem = scan.supabase_link_problem() or scan.cli_problem()
        if problem:
            die(problem)
        rows, err = scan.select(probe[argv[1]])
    if err:
        sys.stderr.write("Hata: %s\n" % err)
        sys.exit(1)
    for x in rows:
        if "definition" in x:
            x["definition"] = (trigger_text if "trigger_name" in x else redact_sql)(x["definition"] or "")
        if "config" in x:
            x["config"] = safe_config(x["config"])
    print(json.dumps(ortak.redact_data(rows), indent=1, ensure_ascii=False))
    sys.exit(0)


def main():
    if sys.argv[1:2] == ["--katalog"]:
        signal.signal(signal.SIGTERM, on_signal)
        signal.signal(signal.SIGINT, on_signal)
        one_catalog(sys.argv[2:])
    repo, out, app, selected = parse_args(sys.argv[1:])
    if not os.path.isdir(repo):
        die("repo dizini yok: %s" % repo)
    repo = os.path.realpath(repo)
    out = os.path.abspath(out)
    try:
        ortak.guard(repo, out)  # hiçbir dosya ya da dizin oluşturulmadan önce
    except ortak.YolHatasi as e:
        die(str(e))
    os.makedirs(out, mode=0o700, exist_ok=True)
    # eski sonuçlar yeni taramaya karışmasın
    for n in [x + ".json" for x in TOOLS + ["summary"]] + EXTRA_OUTPUTS:
        try:
            os.remove(os.path.join(out, n))
        except OSError:
            pass
    signal.signal(signal.SIGTERM, on_signal)
    signal.signal(signal.SIGINT, on_signal)
    signal.signal(signal.SIGHUP, on_signal)
    with tempfile.TemporaryDirectory(prefix="review-security-") as tmp:
        tmp = os.path.realpath(tmp)
        scan = Scan(repo, out, app, selected, tmp)
        scan.go()
        incomplete = [{"item": t, "coverage": r["coverage"], "reason": r.get("reason", "")}
                      for t, r in scan.results.items() if r["coverage"] not in ("tam", "gerekmez", "secilmedi")]
        unselected = [t for t in TOOLS if scan.results[t]["coverage"] == "secilmedi"]
        summary = {
            "repo": repo,
            "scope": "git'in yok saydığı dosyalar (.gitignore) yalnız bundle adımında, "
                     "o da dist/release/web-build için taranır",
            "date": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
            "versions": versions(),
            "repo_scanner_configs_ignored": scan.ignored_configs,
            "incomplete": incomplete,
            "not_selected": unselected,
            "tools": scan.results,
        }
        scan.save("summary.json", summary)
    print("Güvenlik taraması: %s" % repo)
    for t in TOOLS:
        print(line_for(t, summary["tools"][t]))
    if summary["repo_scanner_configs_ignored"]:
        print("Not: repodaki tarayıcı ayarları uygulanmadı: %s"
              % ", ".join(summary["repo_scanner_configs_ignored"]))
    print("Ayrıntı: %s" % out)
    if unselected:
        print("Bu klasör tam tarama değildir; seçilmeyenler: %s" % ", ".join(unselected))
    if incomplete:
        print("EKSİK: %s. Bunlar rapora 'Bakılamadı' olarak girer; sonuç 'temiz' sayılamaz."
              % ", ".join(x["item"] for x in incomplete))
    sys.exit(1 if incomplete else 0)


if __name__ == "__main__":
    main()
