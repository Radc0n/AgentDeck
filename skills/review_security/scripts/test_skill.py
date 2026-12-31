"""review_security regresyon testleri: python3 -I -B test_skill.py   (ağa çıkmaz, canlı sisteme dokunmaz)

Bütün "gizli" değerler uydurmadır ve çalışma anında parçalardan kurulur. sbx, supabase ve tarayıcılar sahte
komutlarla değiştirilir; sahte sbx kendisine ne geldiğini kaydeder.
"""
import base64
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import check_report  # noqa: E402
import ortak  # noqa: E402
import triage  # noqa: E402


def b64(d):
    return base64.urlsafe_b64encode(json.dumps(d).encode()).decode().rstrip("=")


def jwt(role):
    return ".".join([b64({"alg": "HS256", "typ": "JWT"}), b64({"iss": "supabase", "role": role}), "uydurma" * 5])


ANON, SERVICE = jwt("anon"), jwt("service_role")
OPENAI = "sk-" + "proj-" + "Ab3dEf6hIj9kLmN2pQr5tUv8x"
STRIPE = "sk_" + "live_" + "4eC39HqLyjWDarjtT1zdp7dc"
SHORT = "Kq7!zR#2pw"  # 10 karakter, simgeli
REF = "abcd" * 5


class Temp(unittest.TestCase):
    def setUp(self):
        self.tmp = os.path.realpath(tempfile.mkdtemp(prefix="review-security-test-"))
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.env = {k: v for k, v in os.environ.items() if not k.startswith(("GIT_", "SUPABASE_", "SCAN_"))}
        self.env.update(TMPDIR=self.tmp, HOME=os.path.join(self.tmp, "ev"), GIT_CONFIG_NOSYSTEM="1")
        os.makedirs(self.env["HOME"])
        # gerçek tarayıcılar hiç çalışmaz (yavaş ve ağa çıkabilir); test kendi sahtesini üstüne yazar
        for name in ("betterleaks", "osv-scanner", "semgrep", "mobsfscan", "zizmor", "supabase", "sbx"):
            self.fake(name, "echo 0.0.0; exit 3\n")

    def write(self, rel, text, mode=None):
        p = os.path.join(self.tmp, rel)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, "wb" if isinstance(text, bytes) else "w") as f:
            f.write(text)
        if mode:
            os.chmod(p, mode)
        return p

    def read(self, rel):
        with open(os.path.join(self.tmp, rel), encoding="utf-8", errors="replace") as f:
            return f.read()

    def git(self, *a):
        subprocess.run(["git", "-C", os.path.join(self.tmp, "repo"), "-c", "user.name=t", "-c", "user.email=t@t"] + list(a),
                       check=True, env=self.env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    def repo(self, files, commit=True):
        for k, v in files.items():
            self.write("repo/" + k, v)
        os.makedirs(os.path.join(self.tmp, "repo"), exist_ok=True)
        self.git("init", "-q")
        if commit:
            self.git("add", "-A")
            self.git("commit", "-qm", "x")
        return os.path.join(self.tmp, "repo")

    def py(self, script, *a, **env):
        r = subprocess.run([sys.executable, "-I", "-B", os.path.join(HERE, script)] + list(a), env=dict(self.env, **env),
                           stdout=subprocess.PIPE, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL, timeout=120)
        return r.returncode, r.stdout.decode("utf-8", "replace")

    def fake(self, name, body):
        """PATH'in başına konan sahte komut."""
        self.write("bin/" + name, "#!/bin/sh\n" + body, 0o755)
        self.env["PATH"] = os.path.join(self.tmp, "bin") + ":" + os.environ.get("PATH", "")


class B01Siniflama(unittest.TestCase):
    def k(self, text, path="a.txt"):
        return ortak.classify(text, path)[0]

    def test_en_riskli_kazanir(self):
        for line in (ANON + " " + SERVICE, SERVICE + " " + ANON, 'a="%s"; b="%s"' % (ANON, STRIPE)):
            self.assertEqual(self.k(line), "GİZLİ")
        self.assertEqual(self.k('f("Zk93kdJs82hd", "%s")' % ANON, "a.ts"), "bak")  # komşusu anon anahtarla aklanmaz
        self.assertEqual(self.k("const k = " + ANON, "a.ts"), "herkese açık")

    def test_belirsiz_sabit_bakta_kalir(self):
        for line, path in (
                ("DB_PASSWORD=correcthorse", ".env"), ("DB_PASSWORD=" + SHORT, ".env"), ("password: degistirbeni", "a.yml"),
                ('password: process.env.PW || "%s"' % SHORT, "a.ts"), ('a.token = process.env.T; b.secret = "hunter2"', "a.ts"),
                ("PASSWORD=${PW:-hunter22}", ".env"), ("password=env('PW', 'hunter22')", "a.txt"),
                ("PASSWORD=hunter2 NOT=\"${AD}\"", ".env"), ("TOKEN=$T # eski: " + SHORT, ".env"),
                ("// parola: hunter2", "a.ts"), ("<p>Parola: hunter2</p>", "a.tsx"),
                ('init("Zk93kdJs82hd", {token: process.env.T})', "a.ts"), ('setPassword("hunter2"); token = f()', "a.ts"),
                ('password = "<ornek>" + "hunter2"', "a.py"), ("password: 'yarım kalan", "a.ts")):
            self.assertEqual(self.k(line, path), "bak", path)

    def test_gonderme_ve_kod_elenir(self):
        for line, path in (("PASSWORD=${DB_PASSWORD}", ".env"), ("token = process.env.TOKEN", "a.ts"), ("PASSWORD=", ".env"),
                           ("const token = await getToken();", "a.ts"), ("password: <parolanız>", "a.md")):
            self.assertEqual(self.k(line, path), "değer değil", line)

    def test_derlenmis_dosya(self):
        glued = triage.judge_line(("\0abc" + STRIPE).encode(), "a.hbc")
        self.assertEqual((glued[0], glued[2]), ("bak", 2))
        self.assertEqual(triage.judge_line(("\0" + ANON + "\0").encode(), "a.hbc")[0], "bak")
        self.assertEqual(triage.judge_line(("\0 " + SERVICE).encode(), "a.hbc")[0], "GİZLİ")


class B02Maskeleme(Temp):
    def test_sql_nested_constants(self):
        sql = "CREATE FUNCTION public.f() RETURNS void LANGUAGE plpgsql SECURITY DEFINER\nSET search_path TO '' AS $fn$ BEGIN\nIF auth.uid() IS NULL THEN PERFORM private.fail('AUTH_401'); END IF;\nIF status IN ('pending', 'in_progress', 'done') THEN\nx := jsonb_build_object('userId', auth.uid(), 'status', 'pending');\np_pin := $$7392$$; password := 'lowerfake'; p_token := $v$FakeToken9!$v$;\np_pwd text DEFAULT 'FakePass4!'; END IF; END $fn$;"
        out = ortak.redact_sql(sql)
        for value in ("7392", "lowerfake", "FakeToken9!", "FakePass4!"):
            self.assertNotIn(value, out)
        for value in ("SET search_path TO ''", "in_progress", "AUTH_401", "userId", "auth.uid()", "SECURITY DEFINER"):
            self.assertIn(value, out)
        self.assertEqual(ortak.redact_sql(out), out)

    def test_sql_readable_and_secret_contexts(self):
        readable = ["''", "$$status_value$$", "'YYYY-MM-DD'", "'CamelTable'::regclass", "'SomeType'::regtype", "jsonb_build_object('apiKey', v_key, 'mixedCase2', v)", "private.fail('ERR_42')", "SET search_path TO 'public, private'", "status IN ('in_progress', 'done')"]
        for sql in readable:
            self.assertEqual(ortak.redact_sql(sql), sql)
        for sql in ("password := 'lowerfake'", "'lowerfake' = p_password", "p_pin text DEFAULT $$7392$$", "x = 'Mixed9!'", "x = $a$Mixed9!$a$"):
            self.assertIn('[GİZLENDİ]', ortak.redact_sql(sql))

    def test_sql_standard_and_escape_strings(self):
        sql = "SELECT '\\', E'\\\\', 'YYYY-MM-DD'; password := 'lowerfake';"
        out = ortak.redact_sql(sql)
        self.assertNotIn('lowerfake', out)
        self.assertIn("'YYYY-MM-DD'", out)
        self.assertEqual(ortak.redact_sql(out), out)
        self.assertNotIn(STRIPE, ortak.redact_sql("jsonb_build_object('" + STRIPE + "', v)"))

    def test_incomplete_triage(self):
        self.write('out/tarama/summary.json', json.dumps({'tools': {t: {'coverage': 'tam', 'status': 'ok'} for t in check_report.TOOLS}}))
        root = os.path.join(self.tmp, 'out')
        for name in ('triage-secrets.json', 'triage-deps.json'):
            self.write('out/tarama/' + name, json.dumps({'complete': False, 'inputs': {}}))
        self.assertTrue(check_report.check_coverage(root, {'not_checked': []}, ''))
        notes = [{'item': tool + ' eleme', 'reason': 'Girdiler eksik'} for tool in ('betterleaks', 'osv')]
        self.assertEqual(check_report.check_coverage(root, {'not_checked': notes}, ''), [])
        for name in ('triage-secrets.json', 'triage-deps.json'):
            self.write('out/tarama/' + name, json.dumps({'complete': True, 'inputs': {}}))
        self.assertTrue(check_report.check_coverage(root, {'not_checked': []}, ''))

    def test_redact(self):
        lines = ["key " + OPENAI, "password := '%s'" % SHORT, "select f('%s')" % SHORT, "https://u:%s@h/x" % SHORT,
                 "Authorization: Bearer " + SHORT + "abc", "header 'x-api-key: Zk93kdJs82'", SERVICE, "p_secret text default '%s'" % SHORT,
                 "https://h/x?token=Zk93kdJs82", '{"password": "%s"}' % SHORT, "token = 'abc12\\'"]
        for line in lines:
            out = ortak.redact(line)
            for v in (OPENAI, SHORT, SERVICE, "Zk93kdJs82", "abc12"):
                self.assertNotIn(v, out)
        self.assertNotIn(SHORT, ortak.redact_sql("-- parola %s\nselect 1" % SHORT))
        self.assertNotIn(SHORT, json.dumps(ortak.redact_data({"a": [{"token": SHORT}]})))
        code = "jsonb_build_object('token', v_inv.token, 'expires_at', v_inv.expires_at)"
        self.assertEqual(ortak.redact(code), code)  # tırnak kayması kodu bozmaz
        self.assertNotIn(SHORT, ortak.redact("jsonb_build_object('token', '%s')" % SHORT))
        self.assertEqual(ortak.redact("where user_id = auth.uid() and role = 'member'"), "where user_id = auth.uid() and role = 'member'")

    def test_goster_degeri_yazmaz(self):
        repo = self.repo({"a.env.txt": "PASSWORD=%s\n" % SHORT})
        rc, out = self.py("triage.py", "goster", repo, "a.env.txt:1")
        self.assertEqual(rc, 0)
        self.assertIn("uzunluk 10", out)
        self.assertNotIn(SHORT, out)


class Supabase(Temp):
    """Sahte sbx/supabase ile: canlıya giden her şey kaydedilir."""
    def world(self, version="2.114.0", sbx_err="", rows='[{"has_storage": true}]'):
        self.write("ev/.supabase/apps.json", json.dumps({"apps": {"ornek": {"ref": REF, "aliases": ["takma"]}}}))
        self.write("ev/.supabase/apps/ornek/supabase/.temp/pooler-url", "x")
        self.fake("supabase", "echo %s\n" % version)
        # her çağrı ayrı dosyaya: tarama iki sorguyu aynı anda gönderebilir
        self.fake("sbx", 'printf "%%s" "PW=$SUPABASE_DB_PASSWORD|$*" > "%s/cagri.$$"\necho "%s" >&2\necho \'%s\'\n' % (
            self.tmp, sbx_err, rows))

    def calls(self):
        return [self.read(n) for n in sorted(os.listdir(self.tmp)) if n.startswith("cagri.")]

    def test_b03_disaridan_sql_yok(self):
        self.world()
        for args in (["--select", "ornek", "select yaz()"], ["--katalog", "ornek", "select yaz()"], ["--katalog", "ornek"],
                     ["--supabase-advisors"]):
            self.assertEqual(self.py("scan.py", *args)[0], 2)
        self.assertEqual(self.calls(), [])

    def test_b03_yalniz_sabit_sorgu_ve_dolu_parola(self):
        self.world()
        self.assertEqual(self.py("scan.py", "--katalog", "takma", "has-storage", SUPABASE_DB_PASSWORD="")[0], 0)
        repo = self.repo({"a.txt": "x"})
        self.py("scan.py", repo, os.path.join(self.tmp, "o"), "--supabase-app", "ornek", "--only", "supabase")
        # giden her sorgu ya skill'in sabit dosyalarından biridir ya da onların tek istekte birleşimi
        allowed = set(q for storage in (True, False) for q in self.queries(storage))
        got = self.calls()
        self.assertGreater(len(got), 30)
        for c in got:
            head, _, sql = c.partition(" query ")
            self.assertIn(head, ("PW=kullanilmiyor|ornek", "PW=kullanilmiyor|takma"))
            sql = sql[:-len(" -o json")]
            if sql not in allowed:
                parts = re.split(r" union all select \d+ as i, ", " union all " + sql)[1:]
                self.assertGreater(len(parts), 5)
                for i, x in enumerate(parts):
                    m = re.match(r"(?s)coalesce\(pg_catalog\.jsonb_agg\(pg_catalog\.to_jsonb\(q%d\)\), '\[\]'::pg_catalog\.jsonb\)"
                                 r"::text as j from \((.*)\) as q%d$" % (i, i), x)
                    self.assertIn(m.group(1), allowed)
        with open(os.path.join(HERE, "scan.py"), encoding="utf-8") as f:
            self.assertEqual(f.read().count('["sbx", '), 1)  # canlıya giden tek çağrı yeri

    def test_b05_denenmemis_cli_istek_gondermez(self):
        self.world(version="3.8.0")
        rc, out = self.py("scan.py", "--katalog", "ornek", "has-storage")
        self.assertEqual((rc, self.calls()), (2, []))
        self.assertIn("doğrulanmadı", out)

    def test_b05_rol_acilirsa_durur(self):
        self.world(sbx_err="Initialising login role...")
        repo = self.repo({"a.txt": "x"})
        rc, _ = self.py("scan.py", repo, os.path.join(self.tmp, "o"), "--supabase-app", "ornek", "--only", "supabase")
        self.assertEqual((rc, len(self.calls())), (1, 1))
        self.assertEqual(json.loads(self.read("o/summary.json"))["tools"]["supabase"]["coverage"], "yok")

    def queries(self, storage):
        import scan
        s = scan.Scan.__new__(scan.Scan)
        return list(s.catalog_sql().values()) + [q for _, q in s.lint_sql(storage)]

    def test_b05_sorgu_dosyalari_yalniz_select(self):
        import scan
        sqls = self.queries(True)
        self.assertGreater(len(sqls), 30)
        for q in sqls:
            self.assertIsNone(scan.not_select(q))


class B06Kapsam(Temp):
    def scan(self, *a, **env):
        out = os.path.join(self.tmp, "o")
        rc, text = self.py("scan.py", os.path.join(self.tmp, "repo"), out, *a, **env)
        return rc, text, json.loads(self.read("o/summary.json"))["tools"]

    def test_kismi_tarama(self):
        self.repo({"a.js": "x"})
        body = json.dumps({"results": [{"check_id": "k", "path": "a.js", "extra": {"severity": "ERROR", "message": SHORT}}],
                           "errors": [{"type": "PartialParsing", "path": "a.js", "message": SHORT}], "paths": {"scanned": ["a.js"]}})
        self.fake("semgrep", "cat <<'S'\n%s\nS\n" % body)
        rc, text, t = self.scan("--only", "semgrep")
        self.assertEqual((rc, t["semgrep"]["coverage"], t["semgrep"]["findings"]), (1, "kismi", 1))
        self.assertIn("EKSİK", text)
        self.assertNotIn(SHORT, self.read("o/semgrep.json") + self.read("o/summary.json") + text)

    def test_cokme_ve_iletisi(self):
        self.repo({"a.js": "x"})
        self.fake("semgrep", "echo 'hata parola=%s' >&2; exit 2\n" % SHORT)
        rc, text, t = self.scan("--only", "semgrep")
        self.assertEqual((rc, t["semgrep"]["coverage"]), (1, "yok"))
        self.assertNotIn(SHORT, text + self.read("o/summary.json"))

    def test_tam_tarama_sifir_doner(self):
        self.repo({"a.txt": "x"})
        rc, _, t = self.scan("--only", "envfiles")
        self.assertEqual((rc, t["envfiles"]["coverage"], t["osv"]["coverage"]), (0, "tam", "secilmedi"))

    def test_eksik_girdi_gerekmez_sayilmaz(self):
        self.repo({"package.json": '{"dependencies":{"@supabase/supabase-js":"2"}}'})
        self.fake("osv-scanner", "exit 128\n")
        rc, _, t = self.scan("--only", "osv,bundle,supabase")
        self.assertEqual((rc, t["osv"]["coverage"], t["bundle"]["coverage"], t["supabase"]["coverage"]), (1, "yok", "yok", "yok"))

    def test_okunamayan_git(self):
        self.write("repo/.git", "gitdir: /yok/boyle/yer\n")
        self.write("repo/a.txt", "x")
        rc, _, t = self.scan("--only", "betterleaks-history,envfiles")
        self.assertEqual((rc, t["betterleaks-history"]["coverage"], t["envfiles"]["coverage"]), (1, "yok", "yok"))


class B07Girdi(Temp):
    def test_eksik_girdi(self):
        repo = self.repo({"a.txt": "x"})
        out = os.path.join(self.tmp, "o")
        os.makedirs(out)
        for what in ("secrets", "deps"):
            rc, text = self.py("triage.py", what, repo, out)
            self.assertEqual(rc, 1)
            self.assertIn("EKSİK", text)
        ok = {"status": "ok", "coverage": "tam", "findings": 0}
        names = ("betterleaks-history", "betterleaks-files", "bundle")
        base = {"repo": repo, "date": "2026-12-30T10:00:00+0300", "tools": dict((n, dict(ok)) for n in names)}

        def go(**change):
            s = json.loads(json.dumps(base))
            s["tools"].update(change)
            self.write("o/summary.json", json.dumps(s))
            return self.py("triage.py", "secrets", repo, out)[0]
        self.assertEqual(go(), 1)  # özet "tam" diyor, dosyalar yok
        for n in names:
            self.write("o/%s.json" % n, '{"findings": []}')
        self.assertEqual(go(), 0)
        self.assertEqual(go(bundle={"status": "error", "reason": "x"}), 1)
        self.assertEqual(go(bundle=dict(ok, coverage="kismi")), 1)
        self.assertEqual(go(bundle=dict(ok, findings=3, status="findings")), 1)  # özet 3 diyor, dosyada 0
        self.write("o/bundle.json", "{}")
        self.assertEqual(go(), 1)
        self.write("o/bundle.json", '{"findings": []}')
        base["repo"] = "/baska/repo"
        self.assertEqual(go(), 1)


class B08Bagimlilik(Temp):
    def test_kovalar(self):
        def e(deps=None, **kw):
            return dict({"version": "1.0.0", "dependencies": dict.fromkeys(deps or [], "1")}, **kw)
        lock = {"packages": {
            "": {"dependencies": {"expo": "1", "calisan": "1"}, "devDependencies": {"@expo/metro-runtime": "1", "jest": "1", "arayuz": "1", "es": "1"}},
            "node_modules/expo": e(["@expo/cli"]), "node_modules/@expo/cli": e(["alt"]), "node_modules/alt": e(),
            "node_modules/@expo/metro-runtime": e(["whatwg"], dev=True), "node_modules/whatwg": e(dev=True),
            "node_modules/jest": e(["jalt"], dev=True), "node_modules/jalt": e(dev=True), "node_modules/calisan": e(),
            "node_modules/arayuz": e(["aralt"], dev=True), "node_modules/aralt": e(dev=True), "node_modules/es": e()}}
        repo = self.repo({"package-lock.json": json.dumps(lock), "src/a.ts": 'import x from "arayuz/z";\n',
                          "src/a.test.ts": 'import x from "jest";\n',
                          "dist/a.map": json.dumps({"sources": ["/x/node_modules/@expo/metro-runtime/a.js"]}), "dist/b.map": "bozuk"})
        names = ["alt", "@expo/metro-runtime", "jalt", "calisan", "aralt", "es", "agactayok"]
        pk = [{"package": {"name": n, "version": "1.0.0"}, "groups": [{"ids": ["GHSA-x"], "max_severity": "7"}]} for n in names]
        self.write("o/osv.json", json.dumps({"results": [{"source": {"path": "package-lock.json"}, "packages": pk}]}))
        self.write("o/summary.json", json.dumps({"repo": repo, "date": "2026-12-30T10:00:00+0300", "tools": {
            "osv": {"status": "findings", "coverage": "tam", "findings": 7}}}))
        rc, text = self.py("triage.py", "deps", repo, os.path.join(self.tmp, "o"))
        self.assertEqual(rc, 0, text)
        got = dict((r["package"], r["bucket"]) for r in json.loads(self.read("o/triage-deps.json"))["rows"])
        self.assertEqual(got, {"@expo/metro-runtime": "pakette var", "alt": "elle bak", "calisan": "elle bak", "aralt": "elle bak",
                               "jalt": "yalnız geliştirme", "es": "elle bak", "agactayok": "elle bak"})
        self.assertIn("OKUNAMADI: dist/b.map", text)


class B09Rapor(Temp):
    def go(self, change=None, tools=None, not_checked=None, md=""):
        f = {"id": "SEC-001", "title": "t", "severity": "yuksek", "confidence": "kesin", "where": ["a:1"], "evidence": "", "scenario": "",
             "rule": None, "fix": "", "effort": "S", "decided_by": "gelistirici", "found_by": "claude:opus",
             "verified_by": "codex:gpt-6.1-sol", "status": "acik"}
        f.update(change or {})
        d = {"version": 1, "skill": "review_security", "app": "a", "repo": "r", "commit": "c", "dirty": False, "date": "d",
             "verdict": "duzelt", "findings": [f], "not_checked": not_checked or []}
        all_tools = dict((t, {"status": "ok", "coverage": "tam"}) for t in check_report.TOOLS)
        all_tools.update(tools or {})
        self.write("r/bulgular.json", json.dumps(d))
        self.write("r/rapor.md", "SEC-001\n## Bakılamadı\n" + md)
        self.write("r/tarama/summary.json", json.dumps({"tools": all_tools}))
        for n in ("secrets", "deps"):
            inputs = ('osv',) if n == 'deps' else ('betterleaks-history', 'betterleaks-files', 'bundle')
            self.write("r/tarama/triage-%s.json" % n, json.dumps({'complete': True, 'inputs': {t: {'kapsam': 'tam'} for t in inputs}}))
        return self.py("check_report.py", os.path.join(self.tmp, "r"))

    def test_aileler(self):
        rc, out = self.go()
        self.assertEqual(rc, 0, out)
        self.assertIn("Biçim kontrolü geçti", out)
        self.assertNotIn("Temiz", out)
        for c in ({"verified_by": "claude:sonnet"}, {"verified_by": "agy:claude-opus"}, {"found_by": ""}, {"verified_by": "biri"},
                  {"verified_by": ""}):
            self.assertEqual(self.go(c)[0], 1, c)

    def test_tarama_hatasi_aciklanmali(self):
        bad = {"semgrep": {"status": "error", "reason": "x"}}
        self.assertEqual(self.go(tools=bad)[0], 1)
        nc = [{"item": "semgrep", "reason": "çöktü"}]
        self.assertEqual(self.go(tools=bad, not_checked=nc)[0], 1)  # rapor.md'de de olmalı
        self.assertEqual(self.go(tools=bad, not_checked=nc, md="- semgrep: çöktü")[0], 0)
        self.assertEqual(self.go(tools={"osv": {"status": "findings", "coverage": "kismi"}})[0], 1)

    def test_gizli_deger(self):
        rc, out = self.go(md="%s %s" % (ANON, SERVICE))
        self.assertEqual(rc, 1)
        self.assertNotIn(SERVICE, out)


class B10Yollar(Temp):
    def test_repo_icine_yazilmaz(self):
        repo = self.repo({"alt/a.txt": "x", "kardes/b.txt": "x"})
        before = sorted(os.listdir(repo)), sorted(os.listdir(os.path.join(repo, "kardes")))
        sub, inner, ok = os.path.join(repo, "alt"), os.path.join(repo, "kardes"), os.path.join(self.tmp, "o")
        for args, env in (([sub, os.path.join(inner, "yeni")], {}), ([sub, ok], {"TMPDIR": inner}), ([repo, repo.upper() + "/x"], {})):
            if args[1].isupper() and not os.path.exists(repo.upper()):
                continue
            self.assertEqual(self.py("scan.py", *args, "--only", "envfiles", **env)[0], 2, args)
        os.makedirs(ok, exist_ok=True)
        self.assertEqual(self.py("triage.py", "deps", sub, inner)[0], 2)
        self.assertEqual(self.py("triage.py", "deps", sub, ok, TMPDIR=inner)[0], 2)
        self.assertEqual(self.py("strix_hazirla.py", sub, os.path.join(inner, "k"))[0], 2)
        r = subprocess.run([sys.executable, "-I", "-B", os.path.join(HERE, "scan.py"), "--katalog", "ornek", "tables"], cwd=repo,
                           env=dict(self.env, TMPDIR=inner), stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        self.assertEqual(r.returncode, 2)
        self.assertIn("TMPDIR", r.stderr.decode())
        self.assertEqual(before, (sorted(os.listdir(repo)), sorted(os.listdir(inner))))


class B04Strix(Temp):
    def fixture(self):
        host = REF + ".supabase.co"
        repo = self.repo({
            ".gitignore": ".env\n", "src/api.ts": 'export const U = "https://%s/rest"; const K = "%s"; const H = "api.uydurma.app";\n' % (host, ANON),
            "belge.md": "Proje kodu %s, parola Zk93kdJs82hd\n" % REF.upper(), "imza.p8": "x", ".env.example": "A=1\n",
            "resim.bin": b"\0\1" + host.encode(), "utf16.txt": ("adres " + host).encode("utf-16"), "ok.bin": b"\0\1\2"})
        self.write("repo/.env", "URL=https://%s\nAPI=https://api.uydurma.app/v1\nPAROLA=Zk93kdJs82hd\n" % host)
        self.git("remote", "add", "origin", "https://github.com/uydurma-kisi/uydurma-repo.git")
        return repo

    def test_kopya_arinir(self):
        repo, dest = self.fixture(), os.path.join(self.tmp, "kopya")
        rc, out = self.py("strix_hazirla.py", repo, dest, "--hedef", "http://localhost:54321")
        self.assertEqual(rc, 0, out)
        files = sorted(os.path.relpath(os.path.join(r, f), dest) for r, _, fs in os.walk(dest) for f in fs)
        self.assertEqual(files, [".gitignore", "belge.md", "ok.bin", "src/api.ts"])
        text = self.read("kopya/src/api.ts") + self.read("kopya/belge.md")
        for v in (REF, REF.upper(), ANON, "api.uydurma.app", "Zk93kdJs82hd"):
            self.assertNotIn(v, text)
            self.assertNotIn(v, out)
        self.assertIn("http://localhost:54321/rest", text)
        self.assertEqual(self.py("strix_hazirla.py", "--denetle", repo, dest)[0], 0)
        for bad in ("https://%s" % REF, "api.UYDURMA.app", "Zk93kdJs82hd", STRIPE, "uydurma-kisi/uydurma-repo"):
            self.write("kopya/sonradan.txt", bad)
            rc, out = self.py("strix_hazirla.py", "--denetle", repo, dest)
            self.assertEqual(rc, 1)
            self.assertNotIn(bad, out)

    def test_reddeder(self):
        repo = self.fixture()
        for t in ("https://ornek.com", "http://%s.supabase.co" % REF):
            self.assertEqual(self.py("strix_hazirla.py", repo, os.path.join(self.tmp, "k"), "--hedef", t)[0], 2)
        # adı canlı kodu taşıyan dosya değiştirilemez: kopya silinir
        self.write("repo/%s.txt" % REF, "x")
        self.assertEqual(self.py("strix_hazirla.py", repo, os.path.join(self.tmp, "k"))[0], 1)
        self.assertFalse(os.path.exists(os.path.join(self.tmp, "k")))

    def test_canli_adres_bilinmiyorsa_durur(self):
        repo = self.repo({"a.txt": "x"})
        self.assertEqual(self.py("strix_hazirla.py", repo, os.path.join(self.tmp, "k"))[0], 1)
        self.assertEqual(self.py("strix_hazirla.py", repo, os.path.join(self.tmp, "k"), "--canli-yok")[0], 0)


def parallel():
    """Her test sınıfı ayrı süreçte, aynı anda en çok 4; biri bile kalırsa çıkış kodu 1."""
    names = [k for k, v in globals().items() if isinstance(v, type) and issubclass(v, unittest.TestCase) and v is not Temp]

    def one(n):
        r = subprocess.run([sys.executable, "-I", "-B", os.path.abspath(__file__), n], stdout=subprocess.PIPE,
                           stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL)
        text = r.stdout.decode("utf-8", "replace")
        ran = re.search(r"Ran (\d+) test", text)
        return n, r.returncode, int(ran.group(1)) if ran else 0, text
    with ThreadPoolExecutor(4) as pool:
        got = list(pool.map(one, names))
    for n, rc, count, text in got:
        print("  %-9s %s (%d test)" % ("tamam" if rc == 0 and count else "KALDI", n, count))
        if rc or not count:
            print(text)
    return 1 if [x for x in got if x[1] or not x[2]] else 0


if __name__ == "__main__":
    if len(sys.argv) > 1:
        unittest.main()
    sys.exit(parallel())
