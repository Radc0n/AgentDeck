#!/usr/bin/env python3
"""Canlı Supabase veritabanının YAPISINI tek sabit SELECT ile okur (db_structure.sql). Dışarıdan SQL almaz, satır okumaz.

Yerel test: python3 -I db_yapi.py --self-test
Kullanım: python3 -I db_yapi.py <sbx uygulama adı> <rapor klasörü>
  → <rapor klasörü>/db-yapi.json   {"uygulama":…, "sunucu_bolgesi":…, "yapi":{…}}

Supabase CLI, veritabanı parolası boşsa sorgudan önce canlı veritabanında geçici giriş rolü açar. Sorgu Management API ile
gider ve parolayı kullanmaz; dolu bir yer tutucu yalnız o adımı atlatır. Bu davranış yalnız aşağıdaki CLI sürümünde
kaynağı okunarak doğrulandı (supabase/cli v2.114.0, internal/utils/flags/db_url.go); başka sürümde istek gönderilmez.
Sunucu bölgesi canlıya sorulmaz, link klasöründeki kayıttan okunur.
Çıkış: 0 = yapı kaydedildi, 1 = okunamadı (rapora "Bakılamadı" yaz), 2 = kullanım hatası
"""
import json
import os
import re
import shutil
import subprocess
import sys

TESTED_CLI = ("2.114.0",)
HERE = os.path.dirname(os.path.realpath(__file__))
BASE = os.path.expanduser("~/.supabase")


def fail(msg, code=1):
    sys.stderr.write("Hata: %s\n" % msg)
    sys.exit(code)


def git_root(path):
    """path'i içine alan git deposunun kökü ya da None (yalnız dosya sistemine bakar)."""
    p = os.path.realpath(path)
    while True:
        if os.path.exists(os.path.join(p, ".git")):
            return p
        if os.path.dirname(p) == p:
            return None
        p = os.path.dirname(p)


def find_app(name):
    try:
        with open(os.path.join(BASE, "apps.json"), encoding="utf-8") as f:
            apps = json.load(f)["apps"]
    except (OSError, ValueError, KeyError):
        fail("~/.supabase/apps.json okunamadı")
    for app, a in apps.items():
        if name.lower() in [app, a.get("ref")] + [x.lower() for x in a.get("aliases") or []]:
            return app
    fail("bilinmeyen uygulama (sbx list ile bakın)")


def sql_known_secret(value):
    return bool(re.search(r"eyJ[\w-]{16,}(?:\.[\w-]+)*|\b(?:sb_secret_|sbp_|sk[-_]|rk_|gh[pousr]_|github_pat_|whsec_|xox\w-|AKIA)[\w-]{12,}", value))


# Yorum/tanımlayıcıları atlayarak sabitleri ve dış gövde sarmalayıcısını ayırır.
_SQL_TOKEN = re.compile(r"--[^\n]*|/\*.*?\*/|\"(?:[^\"]|\"\")*\"|(?P<d>\$(?:[A-Za-z_][A-Za-z_0-9]*)?\$)(?P<body>.*?)(?P=d)|[eE]'(?:[^'\\]|\\.|'')*'|'(?:[^']|'')*'", re.S)
_SQL_SECRET = re.compile(r"(?i)pass|parola|pwd|pin|sifre|secret|token|key|credential|access.*code|code.*access|invite.*code|verification.*code|otp")
_SQL_IDENT = r'(?:"[^"]+"|[A-Za-z_][\w.$]*)'


def mask_sql_constants(text):
    """Şema/biçim sabitlerini korur; sır bağlamı okunabilirlikten önce gelir."""
    def token(m):
        raw = m.group(0)
        if raw.startswith(('--', '/*')):
            return '/* yorum gizlendi */' if _SQL_SECRET.search(raw) else raw
        if raw.startswith('"'):
            return raw
        before, after = text[:m.start()], text[m.end():]
        if m.group('d'):
            left = right = m.group('d')
            value = m.group('body')
            if re.search(r"(?i)\b(?:as|do)\s*$", before):
                return left + mask_sql_constants(value) + right
        else:
            left, right = raw[:raw.index("'") + 1], "'"
            value = raw[raw.index("'") + 1:-1].replace("''", "'")
        if value.startswith('[GİZLENDİ'):
            return raw
        # Son atama/karşılaştırmanın hedefi; önceki ifadeler bağlama taşınmaz.
        target = re.search(r'(?i)(' + _SQL_IDENT + r')\s*(?:(?:::|\s)\s*[\w.]+\s*)?(?::=|=>|=|<>|!=|<=|>=|<|>|\bdefault|\blike|\bin\s*\()\s*$', before)
        reverse = re.match(r'(?i)\s*(?:::\s*[\w.]+)?\s*(?:=|<>|!=|<=|>=|<|>)\s*(' + _SQL_IDENT + r')', after)
        json_value = re.search(r"'([^']+)'\s*,\s*$", before)
        secret = any(_SQL_SECRET.search(x.group(1)) for x in (target, reverse, json_value) if x)
        # Sır alanına boş değer atanması da sır taşımaz.
        known = sql_known_secret(value)
        if not value:
            return raw
        search_path = re.search(r'(?i)\bsearch_path\s*(?:to|=)\s*[^;\n]*$', before)
        call = re.search(r'(?i)\bjsonb?_build_object\s*\(([^;]*)$', before)
        json_key = bool(re.search(r'(?:->>?|#>>?)\s*$', before))
        if call:
            args = _SQL_TOKEN.sub('X', call.group(1))
            depth, commas = 0, 0
            for ch in args:
                if ch == '(':
                    depth += 1
                elif ch == ')':
                    depth -= 1
                elif ch == ',' and depth == 0:
                    commas += 1
            json_key = depth == 0 and commas % 2 == 0
        name = re.search(r'(?i)\b(?:to_regclass|to_regtype|to_regnamespace|to_regrole|set_config|current_setting)\s*\(\s*$', before)
        name = name or (target and re.search(r'(?i)(?:^|[._"])(?:(?:schema|table|column|type|role)(?:_name)?|search_path)"?$', target.group(1)))
        name = name or re.match(r'(?i)\s*::\s*(?:pg_catalog\.)?reg(?:class|type|namespace|role)\b', after)
        error = (re.search(r'(?i)\b(?:fail|raise_exception|raise_error)\s*\([^;]*$', before)
                 or re.search(r'(?i)(?:sqlstate\s*(?:=|<>)?|errcode\s*=|message\s*=|raise\s+(?:exception|warning|notice))\s*$', before))
        pattern = (re.search(r'(?i)\b(?:to_char|to_date|to_timestamp)\s*\([^;]*,\s*$', before)
                   or re.fullmatch(r'(?:YYYY|YY|MM|DD|HH24|HH12|MI|SS|MS|US|TZ|OF|FM|Mon|Day|[T Z:/.,_ %"-])+', value))
        readable = (re.fullmatch(r'[a-z_]+', value) or search_path or json_key or name or error or pattern)
        return raw if not known and not secret and readable else left + '[GİZLENDİ]' + right
    return _SQL_TOKEN.sub(token, text)


def mask(x):
    """Policy ve kısıt metninde sır olabilecek sabitleri gizler; yapı bozulmaz."""
    if isinstance(x, dict):
        return {k: mask(v) for k, v in x.items()}
    if isinstance(x, list):
        return [mask(v) for v in x]
    if not isinstance(x, str):
        return x
    return mask_sql_constants(x)


def self_test():
    """Sahte değerlerle, ağa çıkmadan regresyon denetimi."""
    source = "CREATE FUNCTION public.f() RETURNS void LANGUAGE plpgsql SECURITY DEFINER\nSET search_path TO '' AS $fn$ BEGIN\nIF auth.uid() IS NULL THEN PERFORM private.fail('AUTH_401'); END IF;\nIF status IN ('pending', 'in_progress', 'done') THEN\nx := jsonb_build_object('userId', auth.uid(), 'status', 'pending');\np_pin := $$7392$$; password := 'lowerfake'; p_token := $v$FakeToken9!$v$;\np_pwd text DEFAULT 'FakePass4!'; END IF; END $fn$;"
    out = mask({"qual": source})["qual"]
    assert all(v not in out for v in ("7392", "lowerfake", "FakeToken9!", "FakePass4!"))
    assert all(v in out for v in ("SET search_path TO ''", "in_progress", "AUTH_401", "userId", "auth.uid()", "SECURITY DEFINER"))
    assert mask(out) == out
    for sql in ("''", "$$status_value$$", "'YYYY-MM-DD'", "'CamelTable'::regclass", "'SomeType'::regtype", "jsonb_build_object('apiKey', v_key, 'mixedCase2', v)", "private.fail('ERR_42')", "SET search_path TO 'public, private'"):
        assert mask(sql) == sql
    for sql in ("password := 'lowerfake'", "'lowerfake' = p_password", "p_pin text DEFAULT $$7392$$", "x = 'Mixed9!'", "x = $a$Mixed9!$a$"):
        assert '[GİZLENDİ]' in mask(sql)
    known = 'sk_' + 'live_' + 'Abcdef0123456789Abcdef01'
    assert known not in mask("jsonb_build_object('" + known + "', v)")
    escaped = "SELECT '\\', E'\\\\', 'YYYY-MM-DD'; password := 'lowerfake';"
    result = mask(escaped)
    assert 'lowerfake' not in result and "'YYYY-MM-DD'" in result
    assert mask(result) == result
    print("Yerel maskeleme testleri geçti")
    return 0


def main():
    if sys.argv[1:] == ['--self-test']:
        return self_test()
    if len(sys.argv) != 3 or sys.argv[1].startswith("-"):
        sys.stderr.write(__doc__)
        return 2
    out = os.path.realpath(sys.argv[2])
    if not os.path.isdir(out):
        fail("rapor klasörü yok: %s" % out, 2)
    if git_root(out):
        fail("rapor klasörü bir git deposunun içinde olamaz: %s" % out, 2)
    app = find_app(sys.argv[1])
    target = os.path.join(out, "db-yapi.json")
    if os.path.exists(target):
        os.remove(target)  # eski yapı, başarısız koşudan sonra güncel sanılmasın
    link = os.path.join(BASE, "apps", app, "supabase", ".temp", "pooler-url")
    if not os.path.isfile(link):
        # sbx bu durumda kendiliğinden "supabase link" çalıştırır; onu tetikleme
        fail("'%s' için link klasörü yok; önce kullanıcı onayıyla: sbx %s relink" % (app, app))
    env = dict(os.environ, SUPABASE_DB_PASSWORD="kullanilmiyor", SUPABASE_TELEMETRY_DISABLED="1", NO_COLOR="1")
    env["PATH"] = env.get("PATH", "") + ":" + os.path.expanduser("~/.local/bin") + ":/opt/homebrew/bin:/usr/local/bin"
    if not shutil.which("sbx", path=env["PATH"]):
        fail("sbx kurulu değil")
    try:
        v = subprocess.run(["supabase", "--version"], env=env, cwd=out, stdin=subprocess.DEVNULL,
                           stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=60).stdout.decode("utf-8", "replace")
    except (OSError, subprocess.TimeoutExpired):
        v = ""
    m = re.search(r"\b\d+\.\d+\.\d+\b", v)
    if not m or m.group(0) not in TESTED_CLI:
        fail("Supabase CLI sürümü doğrulanmadı (%s; denenen: %s). Canlıya istek gönderilmedi" % (
            m.group(0) if m else "okunamadı", ", ".join(TESTED_CLI)))
    with open(os.path.join(HERE, "db_structure.sql"), encoding="utf-8") as f:
        sql = f.read().strip()
    if not re.match(r"select\b", sql) or ";" in sql.rstrip(";"):
        fail("db_structure.sql bozuk: tek SELECT olmalı")
    try:
        r = subprocess.run(["sbx", app, "query", sql, "-o", "json"], env=env, cwd=out, stdin=subprocess.DEVNULL,
                           stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=180)
    except (OSError, subprocess.TimeoutExpired):
        fail("sorgu tamamlanmadı (zaman aşımı ya da sbx çalışmadı)")
    err = r.stderr.decode("utf-8", "replace")
    if re.search(r"(?i)login role", err):
        fail("CLI sorgudan önce canlı veritabanında giriş rolü açtı; sonuç kaydedilmedi, CLI sürümünü inceleyin")
    try:
        data = json.loads(r.stdout.decode("utf-8", "replace"))
        rows = data.get("rows") if isinstance(data, dict) else data
        yapi = rows[0]["yapi"]
        if isinstance(yapi, str):
            yapi = json.loads(yapi)
        if r.returncode or not isinstance(yapi, dict):
            raise ValueError
    except (ValueError, KeyError, IndexError, TypeError, AttributeError):
        # ileti sorgu metni ya da adres taşıyabilir: yazılmaz
        fail("yapı okunamadı (çıkış kodu %d%s). İleti yazılmadı" % (
            r.returncode, "; giriş kilidi: bekleyip bir kez daha deneyin" if "ECIRCUITBREAKER" in err else ""))
    with open(link, encoding="utf-8") as f:
        region = re.search(r"@aws-\d+-([a-z0-9-]+)\.pooler\.", f.read())
    with open(target, "w", encoding="utf-8") as f:
        json.dump({"uygulama": app, "sunucu_bolgesi": region.group(1) if region else "bilinmiyor", "yapi": mask(yapi)},
                  f, ensure_ascii=False, indent=1)
    print("Yapı kaydedildi: %s (sunucu bölgesi: %s)" % (target, region.group(1) if region else "bilinmiyor"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
