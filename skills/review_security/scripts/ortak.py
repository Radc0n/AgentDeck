"""Ortak güvenlik katmanı: yol sınırları, gizli değer sınıflama ve maskeleme. Diğer script'ler bunu kullanır.

Kural: gizli olabilecek hiçbir metin bu modülden geçmeden dosyaya ya da ekrana yazılmaz.
"""
import base64
import collections
import json
import math
import os
import re
import subprocess
import tempfile


class YolHatasi(Exception):
    pass


# ---- yollar ----------------------------------------------------------------
def inside(path, root):
    """path, root'un içinde mi? (gerçek yol + inode; büyük/küçük harf duyarsız dosya sistemi için)"""
    p = os.path.realpath(path)
    while True:
        if os.path.exists(p) and os.path.samefile(p, root):
            return True
        parent = os.path.dirname(p)
        if parent == p:
            return False
        p = parent


def git_env():
    env = dict(os.environ, GIT_OPTIONAL_LOCKS="0", GIT_TERMINAL_PROMPT="0")
    for k in ("GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR", "GIT_OBJECT_DIRECTORY"):
        env.pop(k, None)
    return env


def git_out(repo, *args):
    """git çıktısı (bytes) ya da None. Geçici dosya kullanmaz."""
    try:
        r = subprocess.run(["git", "-c", "core.fsmonitor=false", "-C", repo] + list(args),
                           stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                           env=git_env(), timeout=120)
    except (OSError, subprocess.TimeoutExpired):
        return None
    return r.stdout if r.returncode == 0 else None


def repo_roots(repo):
    """Yazılmaması gereken kökler: verilen dizin, gerçek git kökü, üst proje ve ortak .git dizini."""
    repo = os.path.realpath(repo)
    if not os.path.isdir(repo):
        raise YolHatasi("repo dizini yok: %s" % repo)
    roots, found = [repo], False
    for flag in ("--show-toplevel", "--show-superproject-working-tree", "--git-common-dir"):
        v = (git_out(repo, "rev-parse", flag) or b"").decode("utf-8", "replace").strip()
        if v:
            found = True
            root = os.path.realpath(os.path.join(repo, v))
            roots.append(root)
            if flag == "--git-common-dir" and os.path.basename(root) == ".git":
                roots.append(os.path.dirname(root))  # bağlı worktree'nin asıl çalışma kopyası
    if not found:  # git yoksa ya da depo okunamadıysa elle yukarı bak
        p = repo
        while True:
            if os.path.exists(os.path.join(p, ".git")):
                roots.append(p)
                break
            if os.path.dirname(p) == p:
                break
            p = os.path.dirname(p)
    return list(collections.OrderedDict.fromkeys(r for r in roots if os.path.isdir(r)))


def guard(repo, *outputs):
    """Hiçbir şey oluşturmadan önce çağrılır: çıktı ve geçici dizin repo dışında mı? Kökleri döner.

    tempfile.gettempdir() aday dizine deneme dosyası yazdığı için kontrolden önce çağrılmaz.
    """
    roots = repo_roots(repo) if repo else []
    for o in outputs:
        for r in roots:
            if inside(o, r):
                raise YolHatasi("çıktı yolu reponun içinde olamaz: %s" % o)
    tmp = next((os.environ[k] for k in ("TMPDIR", "TEMP", "TMP") if os.environ.get(k)), "/tmp")
    tmp = os.path.realpath(tmp)
    for r in roots:
        if inside(tmp, r):
            raise YolHatasi("geçici dizin (TMPDIR) reponun içinde olamaz: %s" % tmp)
    if not os.path.isdir(tmp) or not os.access(tmp, os.W_OK):
        raise YolHatasi("geçici dizin kullanılamıyor: %s" % tmp)
    tempfile.tempdir = tmp
    os.environ["TMPDIR"] = tmp  # alt süreçler de aynı yeri kullansın
    return roots


def write_text(path, text):
    """Yanına yazıp yerine koyar; hedef bir bağlantıysa bağlantının gösterdiği dosyaya dokunmaz."""
    fd, part = tempfile.mkstemp(prefix=".yaz-", dir=os.path.dirname(os.path.abspath(path)))
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(text)
        os.replace(part, path)
    except BaseException:
        os.unlink(part)
        raise


# ---- gizli değerler ----------------------------------------------------------
JWT = re.compile(r"eyJ[A-Za-z0-9_-]{8,400}\.(eyJ[A-Za-z0-9_-]{8,2000})\.[A-Za-z0-9_-]{10,200}")
KNOWN = [
    ("supabase secret key", r"sb_secret_[A-Za-z0-9_-]{16,}"), ("supabase access token", r"sbp_[A-Za-z0-9]{30,}"),
    ("stripe secret", r"(?:sk|rk)_live_[A-Za-z0-9]{16,}"), ("aws key id", r"(?:AKIA|ASIA)[A-Z0-9]{16}"),
    ("github token", r"(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})"),
    ("gitlab token", r"glpat-[A-Za-z0-9_-]{20,}"), ("npm token", r"npm_[A-Za-z0-9]{36}"),
    ("private key", r"-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED |PGP )?PRIVATE KEY(?: BLOCK)?-----"),
    ("openai/anthropic key", r"sk-(?:ant-|proj-|svcacct-)?[A-Za-z0-9_-]{24,}"),
    ("slack token", r"xox[abeoprs]-[A-Za-z0-9-]{10,}"), ("google api key", r"AIza[A-Za-z0-9_-]{35}"),
    ("resend key", r"re_[A-Za-z0-9]{8,}_[A-Za-z0-9]{16,}"), ("webhook secret", r"whsec_[A-Za-z0-9+/=_-]{16,}"),
    ("sendgrid key", r"SG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}"),
]
KNOWN = [(n, re.compile(r)) for n, r in KNOWN]
# Biçimi başka metinlerle karışan ya da yetkisi koddan belli olmayan önekler
MAYBE = [("stripe test key", re.compile(r"(?:sk|rk)_test_[A-Za-z0-9]{16,}")),
         ("posthog personal key", re.compile(r"phx_[A-Za-z0-9]{30,}"))]
PUBLIC = re.compile(r"sb_publishable_[A-Za-z0-9_-]{10,}")
CONN = re.compile(r"://[^\s:/@'\"`]{1,80}:([^\s@/'\"`]{1,200})@")
WORD = (r"(?:password|passwd|passphrase|pwd|parola|sifre|secret|token|bearer|credential|"
        r"api[_-]?key|private[_-]?key|access[_-]?key|service[_-]?role|key)")
ASSIGN = re.compile(r"(?i)" + WORD + r"[\w-]{0,30}[\"'`\]]{0,2}\s*(?::[^=\n\"'`]{0,40}=|:=|=>|!={1,2}|={1,3}|:)\s*")
CALLED = re.compile(r"(?i)" + WORD + r"[\w-]{0,30}\s*\([^()]*$")  # setPassword("...")
COMMENT = re.compile(r"//|/\*|^\s*\*|#|--")
LITERAL = re.compile(r"\"((?:[^\"\\]|\\.)*)\"|'((?:[^'\\]|\\.)*)'|`((?:[^`\\]|\\.)*)`")
# Değerin TAMAMI başka bir yere gönderme ise (ortam değişkeni, <doldur>) sabit değildir. Varsayılan değer taşıyan
# biçimler (${AD:-gercek}, env('AD','gercek')) ve küçük harf + rakam karışık $ad'lar gönderme sayılmaz.
REFERENCE = re.compile(r"^(?:\$\{[\w.]+\}|\$\(\w+\)|\$[A-Z_][A-Z0-9_]*|\$[a-z_]+|<[^<>\d]*>|\{\{[^{}'\"]*\}\}|%[A-Z_][A-Z0-9_]*%|"
                       r"env\(['\"]?\w+['\"]?\)|process\.env\.\w+|import\.meta\.env\.\w+)$")
CODE_EXT = (".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".py", ".swift", ".kt", ".java", ".rs", ".go", ".rb",
            ".sql", ".php", ".dart", ".cs", ".m", ".mm", ".c", ".cpp", ".h", ".vue", ".svelte", ".css", ".scss",
            ".html", ".map")
RANK = {"değer değil": 0, "herkese açık": 1, "bak": 2, "GİZLİ": 3}


def entropy(s):
    c = collections.Counter(s)
    return -sum(n / len(s) * math.log2(n / len(s)) for n in c.values()) if s else 0.0


def jwt_role(payload):
    try:
        return json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4))).get("role")
    except (ValueError, AttributeError):
        return None


def value_kind(v):
    """Değeri göstermeden türünü anlatır."""
    if re.search(r"\s", v):
        return "boşluklu metin"
    sets = [n for n, r in (("harf", r"[^\W\d_]"), ("rakam", r"\d"), ("simge", r"[\W_]")) if re.search(r, v)]
    return "+".join(sets) or "boş"


def strong(v):
    """Rastgele üretilmişe benziyor mu? (yalnız öncelik ve atama dışı sabitler için; elemez)"""
    return len(v) >= 8 and not re.search(r"\s", v) and bool(re.search(r"\d", v)) and entropy(v) >= 2.75 \
        and not re.match(r"https?://[^/?#]+/?$", v)


def judge_value(v, where):
    """Atanan sabit için (karar, tür, uzunluk, öncelik). Yalnız boş değer ve tam gönderme 'değer değil' olur."""
    v = v.strip()
    if not v:
        return ("değer değil", "boş değer", 0, 0)
    if REFERENCE.match(v):
        return ("değer değil", "ortam değişkeni ya da şablon göndermesi", len(v), 0)
    high = strong(v) or (where == "tırnaksız değer" and not re.search(r"\s", v))
    return ("bak", "%s, %s" % (where, value_kind(v)), len(v), 2 if high else 1)


def loose(text, where):
    """Atamayla açıklanamayan metindeki rastgele görünen parçalar; düşük öncelikle 'bak'."""
    return [("bak", "%s, %s" % (where, value_kind(t)), len(t), 1)
            for t in re.split(r"[\s\"'`;,(){}\[\]<>=]+", text) if strong(t) and not REFERENCE.match(t)]


def literals(text):
    """[(başlangıç, değer)]"""
    return [(x.start(), next(g for g in x.groups() if g is not None)) for x in LITERAL.finditer(text)]


def judge_segment(seg, code, had_known):
    """Gizli bir adın atama işaretinden sonraki parça."""
    out, lits = [], literals(seg)
    head = seg[:lits[0][0]] if lits else seg
    if re.match(r"\s*[\"'`]", head):
        return [("bak", "tırnak satırda kapanmıyor", len(head.strip()), 2)]
    out += [judge_value(v, "tırnaklı sabit") for _, v in lits if v.strip() or not had_known]
    if code:
        # kodda tırnaksız sır olmaz; yalnız etiket arası metin (<p>Parola: ...</p>) ve rastgele görünen parça tutulur
        if re.match(r"\s*[^\s<>{}]+\s*</", head):
            out.append(("bak", "etiket arası metin", len(head.strip()), 1))
        out += loose(LITERAL.sub(" ", seg), "kod içinde tırnaksız parça")
        if not out:
            out.append(("değer değil", "kod ifadesi, tip ya da ad", len(seg.strip()), 0))
        return out
    value, _, note = re.sub(r"\s+#", "\0", head, count=1).partition("\0")
    value = value.strip().rstrip(",;")
    if value and not (lits and re.match(r"^[\w.]*[(\[{]*$", value)):  # f( , [ , { : asıl değer tırnaklı kısımda
        out.append(judge_value(value, "tırnaksız değer"))
    elif not out and not had_known:
        out.append(judge_value("", ""))
    return out + [("bak", "açıklamadaki parça, " + value_kind(t), len(t), 1) for t in note.split() if re.search(r"\d", t)]


def candidates(text, path=None):
    """Satırdaki BÜTÜN adaylar: (karar, tür, uzunluk, öncelik). Değer hiçbir zaman dönmez."""
    found, spans = [], []
    for m in JWT.finditer(text):
        role = jwt_role(m.group(1))
        spans.append(m.span())
        if role in ("service_role", "supabase_admin"):
            found.append(("GİZLİ", "%s JWT: RLS'i atlar" % role, len(m.group(0)), 3))
        elif role == "anon":
            found.append(("herkese açık", "Supabase anon JWT: istemcide olması normal", len(m.group(0)), 0))
        else:
            found.append(("bak", "JWT, rolü bilinmiyor", len(m.group(0)), 2))
    for name, rx in KNOWN:
        for m in rx.finditer(text):
            spans.append(m.span())
            glued = m.start() > 0 and re.match(r"[A-Za-z0-9_-]", text[m.start() - 1])
            fake = re.search(r"(?i)example|x{6,}|0{8,}", m.group(0))
            if glued or fake:
                found.append(("bak", "%s biçimi, %s" % (name, "başka metne bitişik" if glued else "örnek olabilir"),
                              len(m.group(0)), 2))
            else:
                found.append(("GİZLİ", name, len(m.group(0)), 3))
    for name, rx in MAYBE:
        for m in rx.finditer(text):
            spans.append(m.span())
            found.append(("bak", name + " biçimi", len(m.group(0)), 2))
    for m in PUBLIC.finditer(text):
        spans.append(m.span())
        found.append(("herkese açık", "Supabase publishable key", len(m.group(0)), 0))
    for m in CONN.finditer(text):
        spans.append(m.span(1))
        if not REFERENCE.match(m.group(1)):
            found.append(("bak", "adres içinde kullanıcı:parola", len(m.group(1)), 3))
    if "\0" in text or len(text) > 5000:  # derlenmiş dosya: satır/atama kavramı yok, yalnız bilinen biçimler aranır
        return found
    # Yukarıda karara bağlanan parçalar çıkarılır ki aynı değer ikinci kez sayılmasın
    rest = list(text)
    for a, b in spans:
        rest[a:b] = " " * (b - a)
    rest = "".join(rest)
    code = (path or "").lower().endswith(CODE_EXT)
    marks = list(ASSIGN.finditer(rest))
    for i, m in enumerate(marks):
        seg = rest[m.end():marks[i + 1].start() if i + 1 < len(marks) else len(rest)]
        found += judge_segment(seg, code and not COMMENT.search(rest[:m.start()]), bool(spans))
    # atama dışında kalan baş kısım: başka bir adayın "değer değil" ya da "herkese açık" çıkması onu aklamaz
    outside = rest[:marks[0].start()] if marks else rest
    found += loose(outside, "atama dışı parça")
    found += [judge_value(v, "tırnaklı sabit") for at, v in literals(outside) if v.strip() and CALLED.search(outside[:at])]
    return found


def classify(text, path=None):
    """En riskli aday kazanır: (karar, neden). Aday yoksa 'bak' (tarayıcı bir şey gördü, biz göremedik)."""
    found = candidates(text, path)
    if not found:
        return "bak", "satırda tanınan bir atama yok (uzunluk %d)" % len(text)
    best = max(found, key=lambda x: (RANK[x[0]], x[3]))
    return best[0], "%s (uzunluk %d)" % (best[1], best[2])


# ---- maskeleme ---------------------------------------------------------------
_CALL = r"(?:[A-Za-z_][\w.]*\(\s*){0,4}"
_AFTER = (r"[\w.-]{0,40}(?:[\"'`\])]{1,3}\s*,|(?:[\"'`\])]{1,3}|(?![\"'`]))"  # virgül yalnız tırnaklı addan sonra: ('token', '...')
          r"(?:(?:\s+[a-z]+){1,4}(?=\s+default\b))?\s*(?:::\s*\w+\s*)?"
          r"(?::=|=>|<>|!=|={1,3}|:|\b(?:is|like|default|to)\b|\()?)\s*")
_NEAR = re.compile(r"(?i)(" + WORD + _AFTER + _CALL + r"[eE]?)(\"(?:[^\"\\\n]|\\.)+\"|'(?:[^'\\\n]|\\[^'\n]|''|\\'(?=[^\n]*'))+\\?'|`[^`\n]+`)")
_BARE = re.compile(r"(?i)(" + WORD + r"[\w-]{0,30}\s*(?:=|:)\s*)([^\s\"'`,;)}\]]+)")
_AUTH = re.compile(r"(?i)\b(bearer|basic)\s+(?!\[GİZLENDİ)[^\s\"',;]{6,}")
_RANDOM = re.compile(r"(['\"`])([^\s'\"`]{16,})\1")
_MIXED = re.compile(r"(['\"`])(?=[^\s'\"`]*\d)(?=[^\s'\"`]*[A-Za-z])(?=[^\s'\"`]*[!@#$&*?])([^\s'\"`%^\\(){}\[\]]{8,})\1")
_PAIR = re.compile(r"(?i)(" + WORD + r"[\w-]{0,30}\s*(?:=|:)\s*)(?=[^\s\"'`,;)}\]&]*\d)([^\s\"'`,;)}\]&(]{8,})(?!\()")
_COMMENT = re.compile(r"(?i)(--[^\n]*|/\*.*?\*/)", re.S)


def redact(text, bare=False):
    """Bilinen biçimleri, gizli adların yanındaki sabitleri ve rastgele görünen uzun sabitleri maskeler.

    bare=True: tırnaksız ad=değer çiftlerini de maskeler (tek satırlık ayar ve iletiler için).
    """
    text = JWT.sub("[GİZLENDİ:jwt]", text)
    text = re.sub(r"eyJ[A-Za-z0-9_-]{16,}(?:\.[A-Za-z0-9_-]+)*", "[GİZLENDİ:jwt]", text)
    for name, rx in KNOWN + MAYBE:
        text = rx.sub("[GİZLENDİ:%s]" % name, text)
    text = CONN.sub(lambda m: m.group(0)[:m.start(1) - m.start(0)] + "[GİZLENDİ]@", text)
    text = _AUTH.sub(r"\1 [GİZLENDİ]", text)
    text = _NEAR.sub(lambda m: "%s%s[GİZLENDİ]%s" % (m.group(1), m.group(2)[0], m.group(2)[-1]), text)

    def rnd(m):
        v = m.group(2)
        if "GİZLENDİ" in v or not (re.search(r"\d", v) and re.search(r"[A-Za-z]", v)) or entropy(v) < 3.5 \
                or re.match(r"\^|%[sIL]", v) or re.search(r"\[\^?[a-zA-Z0]-|YYYY|HH24", v):  # düzenli ifade / biçim
            return m.group(0)
        return "%s[GİZLENDİ]%s" % (m.group(1), m.group(1))
    text = _RANDOM.sub(rnd, text)
    text = _MIXED.sub(r"\1[GİZLENDİ]\1", text)  # kısa ama parola gibi: harf + rakam + simge
    text = _PAIR.sub(r"\1[GİZLENDİ]", text)
    if bare:
        text = _BARE.sub(r"\1[GİZLENDİ]", text)
    return text


def sql_known_secret(value):
    quoted = "'" + value + "'"
    return redact(quoted) != quoted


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


def redact_sql(text):
    """Fonksiyon/policy metni: gizli bir addan söz eden yorumlar da atılır."""
    return mask_sql_constants(text)


SECRET_FIELD = re.compile(r"(?i)(?:password|passwd|passphrase|secret|token|api_?key|private_?key|credential)s?$")


def redact_data(x):
    """JSON yapısındaki her metni maskeler; anahtar adları ve yapı bozulmaz."""
    if isinstance(x, str):
        return redact(x)
    if isinstance(x, dict):
        return type(x)((k, "[GİZLENDİ]" if isinstance(v, str) and v and SECRET_FIELD.search(str(k)) else redact_data(v))
                       for k, v in x.items())
    if isinstance(x, (list, tuple)):
        return [redact_data(v) for v in x]
    return x


def save_json(path, data):
    write_text(path, json.dumps(redact_data(data), indent=1, ensure_ascii=False) + "\n")


def say(text):
    print(redact(text))
