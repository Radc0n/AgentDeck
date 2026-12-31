#!/usr/bin/env python3
"""Yayın öncesi hukuk/mağaza incelemesi için salt okunur envanter.

Kullanım:
  python3 -I inventory.py <repo> --out <repo dışında bir .json> [--max 25]

Yalnızca standart kütüphane (macOS python3 3.9). Ağa çıkmaz, repoya yazmaz, başka komut
olarak sadece `git ls-files` / `git rev-parse` / `git status` çalıştırır.
Karar vermez: her kayıt "buraya bak" demektir (dosya:satır). Gizli değerleri ve kişisel veriyi
maskeler; .env dosyalarını ve repo dışına çıkan bağlantıları (symlink) açmaz.
"""
import argparse
import json
import os
import plistlib
import re
import subprocess
import sys
import time

VERSION = "1.1.0"
MAX_BYTES = 1500000

SKIP_DIRS = {
    ".git", "node_modules", "Pods", "Carthage", "DerivedData", ".build", "build", "dist",
    "release", "coverage", "vendor", ".gradle", ".expo", ".next", ".turbo", ".cache",
    "target", ".venv", "venv", "__pycache__", ".idea", ".vscode", ".claude", ".claude-flow",
    ".agents", ".codex", ".cursor", ".impeccable", ".playwright-mcp", ".hermes", "xcuserdata",
    ".swiftpm", "SourcePackages", ".bundle", ".dart_tool", "test-results", "playwright-report",
}
CODE_EXT = {".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".swift", ".m", ".mm", ".kt",
            ".java", ".rs", ".dart", ".py", ".html", ".vue", ".svelte"}
TEXT_EXT = CODE_EXT | {".sql", ".json", ".md", ".txt", ".plist", ".xml", ".strings",
                       ".xcstrings", ".yml", ".yaml", ".toml", ".gradle", ".kts",
                       ".properties", ".entitlements", ".xcprivacy", ".pbxproj"}
LOCKS = {"package-lock.json", "yarn.lock", "pnpm-lock.yaml", "bun.lock", "Podfile.lock",
         "Cargo.lock", "Gemfile.lock", "Package.resolved", "npm-shrinkwrap.json"}
ASSET_EXT = {".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg", ".ico", ".icns", ".pdf",
             ".mp3", ".wav", ".m4a", ".aac", ".ogg", ".mp4", ".mov", ".lottie", ".riv"}
FONT_EXT = {".ttf", ".otf", ".woff", ".woff2", ".ttc"}

# ---------------------------------------------------------------- maskeleme
SECRET_RES = [
    re.compile(r"eyJ[A-Za-z0-9_\-]{8,}(?:\.[A-Za-z0-9_\-]+){0,2}"),
    re.compile(r"\b(?:sk|pk|rk|sbp|sb_secret|sb_publishable|ghp|gho|ghs|github_pat|xox[abprs]|glpat)[-_][-_A-Za-z0-9]{6,}"),
    re.compile(r"\b(?:AIza|AKIA|ya29)[-_.A-Za-z0-9]{8,}"),
    re.compile(r"-----BEGIN [A-Z ]+-----.*", re.S),
]
# Uzun rastgele dizi. Dosya yollarına uygulanmaz: uzun dosya adı da bu desene uyar.
RANDOM_RE = re.compile(r"\b(?=[A-Za-z0-9+/_\-]{0,200}\d)(?=[A-Za-z0-9+/_\-]{0,200}[A-Za-z])[A-Za-z0-9+_\-]{36,}={0,2}")
KEYWORD = (r"(?:secret|passwd|password|passphrase|pwd|api[_-]?key|private[_-]?key|service[_-]?role|"
           r"credential|token|parola|şifre(?!l))")
VALUE = r"(?:(?P<q>['\"`])(?:\\.|(?!(?P=q)).)*(?:(?P=q)|$)|(?!(?:string|number|boolean|null|undefined|true|false|any|text|varchar)\b)[^\s,;(){}<>\[\]'\"`]+)"
# ad: 'değer' | ad = değer | ad: string = 'değer' | "ad": "değer". Değerin uzunluğuna bakılmaz.
ASSIGN_RE = re.compile(r"(?i)(?P<k>" + KEYWORD + r"[\w\-]*['\"]?\]?\??\s*(?::\s*[\w<>|\[\] ]{1,60}?(?=\s*=))?\s*(?::=|=>|={1,3}|!==?|:)\s*)" + VALUE)
CALL_RE = re.compile(r"(?i)(?P<k>" + KEYWORD + r"\w*\(\s*)(?P<q>['\"`])(?:\\.|(?!(?P=q)).)*(?:(?P=q)|$)")
XML_RE = re.compile(r"(?i)(?P<k><key>[^<]*" + KEYWORD + r"[^<]*</key>\s*<(?:string|data)>|<\w+[^>]*name=['\"][^'\"]*" + KEYWORD + r"[^'\"]*['\"][^>]*>)[^<]+")
XML_ATTR_RE = re.compile(r"(?i)(?P<k>name=['\"][^'\"]*" + KEYWORD + r"[^'\"]*['\"]\s+(?:\w+:)?value=)(?P<q>['\"]).*?(?:(?P=q)|$)")
AUTH_RE = re.compile(r"(?i)(?P<k>\bbearer\s+|\bauthorization['\"]?\s*[:=,]\s*['\"`]?(?:basic\s+)?)[^\s'\"`,;]+")
QUERY_RE = re.compile(r"(?i)(?P<k>[?&](?:key|sig|signature|auth|code)=)[^&\s'\"`]+")
URL_AUTH_RE = re.compile(r"(\w+://)[^/\s@'\"`]+@")
EMAIL_RE = re.compile(r"[^\s@<>'\"`:;,()/|]+@([A-Za-z0-9\-]+(?:\.[A-Za-z0-9\-]+)*\.[A-Za-z]{2,})\b")
PERSONAL_RES = [
    re.compile(r"\+\d[\d ().\-]{7,}\d"),                                                   # +90 ... telefon
    re.compile(r"(?<![\w/.\-])(?:90|0)?[ ]?\(?[2-5]\d{2}\)?[ .\-]?\d{3}[ .\-]?\d{2}[ .\-]?\d{2}(?!\w)"),  # TR telefon
    re.compile(r"(?<![\w/.\-])[1-9]\d{10}(?!\w)"),                                         # 11 haneli kimlik no
    re.compile(r"\bTR\d{2}(?: ?\d{4}){5} ?\d{2}\b"),                                       # IBAN
]


def _hide(m):
    return m.group("k") + "***"


def mask(text, path=False):
    """Tam metni maskeler. Kırpma HER ZAMAN bundan sonra yapılır."""
    out = URL_AUTH_RE.sub(r"\1***@", text)
    out = EMAIL_RE.sub(r"***@\1", out)
    for rx in SECRET_RES:
        out = rx.sub("***", out)
    if path:
        return out
    for rx in (XML_RE, XML_ATTR_RE, AUTH_RE, QUERY_RE, CALL_RE, ASSIGN_RE):
        out = rx.sub(_hide, out)
    out = RANDOM_RE.sub("***", out)
    for rx in PERSONAL_RES:
        out = rx.sub("***", out)
    return out


def excerpt(line, start=0, width=170):
    s = mask(line.strip("\r\n"))
    if len(s) > width:
        a = max(0, min(len(mask(line[:start])), len(s)) - 50)
        s = ("…" if a else "") + s[a:a + width] + "…"
    return re.sub(r"\s+", " ", s).strip()


def safe_data(v, repo):
    """Çıktıya giden HER metni tek yerden maskeler (JSON ve ekran)."""
    if isinstance(v, dict):
        out = {}
        for k, x in v.items():
            nk = mask(k) if isinstance(k, str) else k
            while nk in out:
                nk += "#"
            out[nk] = safe_data(x, repo)
        return out
    if isinstance(v, (list, tuple)):
        return [safe_data(x, repo) for x in v]
    if isinstance(v, str):
        rel = re.sub(r":\d+$", "", v)
        return mask(v, path="\n" not in rel and len(rel) < 1000 and os.path.lexists(os.path.join(repo, rel)))
    return v


# ---------------------------------------------------------------- dosyalar
def run_git(repo, *args):
    try:
        p = subprocess.run(["git", "-C", repo, *args], stdout=subprocess.PIPE,
                           stderr=subprocess.DEVNULL, timeout=30,
                           env=dict(os.environ, GIT_OPTIONAL_LOCKS="0"))
        return p.stdout.decode("utf-8", "replace") if p.returncode == 0 else None
    except (OSError, subprocess.TimeoutExpired):
        return None


def skipped(rel):
    parts = rel.split("/")
    return any(p in SKIP_DIRS for p in parts[:-1])


def list_files(repo):
    out = run_git(repo, "ls-files", "-z", "-co", "--exclude-standard")
    if out is not None:
        files = sorted({f for f in out.split("\0") if f})
        return [f for f in files if not skipped(f) and os.path.isfile(os.path.join(repo, f))], True
    found = []
    for base, dirs, names in os.walk(repo):
        dirs[:] = sorted(d for d in dirs if d not in SKIP_DIRS)
        for n in names:
            found.append(os.path.relpath(os.path.join(base, n), repo))
    return sorted(found), False


def native_files(repo):
    """Üretilmiş native dosyalar .gitignore'da olabilir; yine de okunur."""
    want = re.compile(r"(Info\.plist|\.entitlements|PrivacyInfo\.xcprivacy|AndroidManifest\.xml|"
                      r"build\.gradle(\.kts)?|gradle\.properties|Podfile\.lock|project\.pbxproj|"
                      r"tauri\.conf\.json|libs\.versions\.toml)$")
    found = []
    for base, dirs, names in os.walk(repo):
        rel = os.path.relpath(base, repo)
        depth = 0 if rel == "." else rel.count(os.sep) + 1
        dirs[:] = sorted(d for d in dirs if d not in SKIP_DIRS and not d.startswith(".")
                         and not d.endswith((".app", ".xcarchive", ".framework", ".xcframework")))
        if depth > 7:
            dirs[:] = []
        for n in names:
            if want.search(n):
                found.append(os.path.normpath(os.path.join(rel, n)))
    return found


def is_env(name):
    n = name.lower()
    return n.startswith(".env") or n.endswith(".env")


def safe_path(repo, rel):
    """Gerçek hedef repo içinde, sıradan bir dosya/klasör ve .env değilse yolu verir; değilse None."""
    real = os.path.realpath(os.path.join(repo, rel))
    if real != repo and not real.startswith(repo.rstrip(os.sep) + os.sep):
        return None
    if any(is_env(p) for p in os.path.relpath(real, repo).split(os.sep) + rel.split("/")):
        return None
    return real if os.path.isfile(real) or os.path.isdir(real) else None


def read(path):
    try:
        if os.path.getsize(path) > MAX_BYTES:
            return None
        with open(path, "rb") as f:
            raw = f.read()
        if b"\0" in raw[:4096]:
            return None
        return raw.decode("utf-8", "replace")
    except OSError:
        return None


def kind_of(rel):
    low = rel.lower()
    base = os.path.basename(low)
    if re.search(r"(^|/)(__tests__|tests?|e2e|__mocks__|fixtures)/|\.(test|spec)\.|(^|/)jest\.", low):
        return "test"
    if low.endswith(".sql"):
        return "sql"
    if low.endswith((".md", ".txt")) or low.startswith(("docs/", "documents/")):
        return "doc"
    if re.search(r"(^|/)(i18n|locales?|translations|lang)/|\.(strings|xcstrings)$", low):
        return "i18n"
    if low.startswith(("scripts/", "fastlane/", ".github/")) or re.search(r"\.config\.[cm]?[jt]s$", base):
        return "tool"
    if os.path.splitext(low)[1] in CODE_EXT:
        return "code"
    return "config"


def line_of(text, needle, start=0):
    i = text.find(needle, start)
    return text.count("\n", 0, i) + 1 if i >= 0 else 1


# ---------------------------------------------------------------- işaretler
APP = ("code", "sql")
UI = ("i18n", "code")
C = re.compile
SIGNALS = {
    # ad: (bakılacak tür, desen, ilgili maddeler)
    "hesap_acma": (APP, C(r"\b(signUp|createUserWithEmailAndPassword|signInAnonymously|createUser)\s*\("), "TR-01 AP-01"),
    "giris_eposta": (APP, C(r"\b(signInWithPassword|signInWithEmailAndPassword|signInWithOtp|sendMagicLink)\s*\("), "AP-11"),
    "giris_sosyal": (APP, C(r"signInWithOAuth|signInWithIdToken|GoogleSignin\b|GIDSignIn|expo-auth-session|FBSDKLogin|LoginManager\.logIn"), "AP-03"),
    "giris_apple": (APP, C(r"expo-apple-authentication|ASAuthorizationAppleIDProvider|SignInWithAppleButton"), "AP-02 AP-03"),
    "apple_token_iptali": (APP, C(r"auth/revoke\b"), "AP-02"),
    "misafir": (APP, C(r"(?i)continueAsGuest|guestMode|isGuest\b|mode\s*===?\s*['\"]guest['\"]"), "AP-04"),
    "hesap_silme": (APP, C(r"(?i)\b(delete_?my_?account|delete_?account|deleteUser|remove_?account)\b"), "AP-01 GP-04 EU-05"),
    "veri_disa_aktarma": (APP, C(r"(?i)\bexport_?(my_?|user_?|all_?|account_?)?data\b|\bdata_?export\b"), "EU-05"),
    "yas_kapisi": (APP, C(r"(?i)DeclaredAgeRange|AgeRangeService|AgeSignals|PermissionKit|birth_?date|date_?of_?birth|\bageGate\b|minimum_?age"), "TR-09 US-02 US-04"),
    "kosul_kabulu": (APP, C(r"(?i)terms_?accepted|accept_?terms|TermsCheckbox|agreeTo(Terms|Privacy)"), "GP-05 EU-09"),
    "gizlilik_linki": (APP, C(r"(?i)PRIVACY_URL|privacy[-_]?policy|gizlilik[-_]politikas"), "AP-05 TR-01"),
    "sosyal": (APP, C(r"(?i)\b(friend_?(request|ship|invite)s?|friendships|followers?|leaderboard|challenge_members|chat_?(room|message)s?|send_?message)\b"), "TR-09 EU-09 AP-24"),
    "ugc_bildir": (APP, C(r"(?i)\b(report_?(user|content|post|abuse)|submitReport|ReportSheet|public\.reports?)\b"), "AP-06 GP-05"),
    "ugc_engelle": (APP, C(r"(?i)\b(block_?user|unblock_?user|user_blocks|blocked_?users)\b"), "AP-06 GP-05"),
    "ugc_filtre": (APP, C(r"(?i)profanity|is_clean_text|moderat(e|ion)\b|SensitiveContentAnalysis"), "AP-06"),
    "satin_alma": (APP, C(r"react-native-iap|expo-iap|react-native-purchases|RevenueCat|Purchases\.(configure|getOfferings|purchase)|StoreKit|SKPaymentQueue|Product\.products\(|BillingClient"), "AP-08 AP-09 AP-10 GP-13"),
    "geri_yukle": (APP, C(r"(?i)restorePurchases|AppStore\.sync\(|restoreCompletedTransactions"), "AP-10"),
    "harici_odeme": (APP, C(r"(?i)\b(stripe|paddle|lemonsqueezy|iyzico|paypal|gumroad|checkout\.com)\b"), "AP-08 GP-14 CM-01"),
    "ai_cagrisi": (APP, C(r"(?i)api\.openai\.com|api\.anthropic\.com|generativelanguage\.googleapis|openrouter\.ai|api\.groq\.com|api\.mistral\.ai|api\.deepseek\.com|GoogleGenerativeAI|new OpenAI\(|new Anthropic\(|FoundationModels|elevenlabs"), "AP-07 GP-06 AI-01 AI-02"),
    "analitik": (APP, C(r"(?i)posthog|mixpanel|amplitude|firebase.{0,3}analytics|@sentry|Sentry\.init|crashlytics|appsflyer|adjust\.com|datadog|plausible\.io|google-analytics|gtag\("), "EU-07 AP-20 GP-03"),
    "reklam_takip": (APP, C(r"(?i)GoogleMobileAds|admob|applovin|AdSupport|advertisingIdentifier|requestTrackingAuthorization|ATTrackingManager|expo-tracking-transparency"), "AP-20 GP-17"),
    "uzaktan_kod": (APP, C(r"expo-updates|Updates\.(fetchUpdateAsync|checkForUpdateAsync)|CodePush|electron-updater|Sparkle"), "AP-14 TR-04"),
    "uzaktan_bayrak": (APP, C(r"(?i)remote_?config\b|feature_?flags?\b|LaunchDarkly|Statsig|GrowthBook"), "AP-14"),
    "inceleme_algilama": (APP, C(r"(?i)sandboxReceipt|isTestFlight|isInReview|reviewMode\b|isReviewer"), "AP-14"),
    "izin_istegi": (APP, C(r"request\w*Permissions?(Async)?\s*\(|requestAuthorization\s*\("), "AP-17"),
    "saglik_kiti": (APP, C(r"HealthKit|HKHealthStore|react-native-health|Health ?Connect|androidx\.health"), "AP-19 GP-11 TR-03"),
    "ekran_suresi": (APP, C(r"FamilyControls|ManagedSettings|DeviceActivity|AccessibilityService|UsageStatsManager"), "AP-16 GP-08 GP-10"),
    "puan_isteme": (APP, C(r"StoreReview|requestReview\b|SKStoreReviewController"), "AP-27"),
    "webview": (APP, C(r"react-native-webview|WKWebView\b|android\.webkit"), "AP-15"),
    "kazima": (APP, C(r"\b(cheerio|puppeteer|playwright|jsdom)\b"), "IP-08"),
    "yer_tutucu": (("code", "i18n"), C(r"(?i)lorem ipsum|\bcoming soon\b|['\">]\s*yakında\s*['\"<]"), "AP-11"),
    "log_kisisel_veri": (("code",), C(r"(?i)console\.(log|warn|error|info)\([^)]*\b(email|password|access_?token|refresh_?token|session)\b"), "PR-04"),
    "istemci_gizli_anahtar": (("code",), C(r"\bservice_role\b|EXPO_PUBLIC_\w*(SECRET|SERVICE|PRIVATE_KEY)\w*|\bsk-[A-Za-z0-9]{12,}|sb_secret_"), "PR-02"),
    "acik_politika": (("sql",), C(r"(?i)using\s*\(\s*true\s*\)|with check\s*\(\s*true\s*\)|disable row level security"), "PR-01"),
    "saglik_sozcugu": (UI, C(r"(?i)\b(health|medication|mood|symptom\w*|therapy|depress\w*|anxiety|adhd|dehb|ilaç|kaygı|terapi|tedavi|ruh hali|kilo ver\w*)\b"), "TR-03 CL-03 AP-18"),
    "finans_sozcugu": (UI, C(r"(?i)\b(invest(ment|ing)|portfolio|loan|crypto|yatırım|portföy|kredi|borsa|hisse senedi)\b"), "AP-18 CL-04 GP-12"),
    "cocuk_sozcugu": (UI, C(r"(?i)\b(for kids|children|çocuk\w*|kinder|toddler)\b"), "AP-26 GP-17 US-02"),
    "diger_platform": (("i18n", "store"), C(r"\b(Android|Google Play|Play Store|Windows|Samsung)\b"), "AP-13"),
}
CLAIMS = {
    "sifreli_iddiasi": (C(r"(?i)uçtan uca|end[- ]to[- ]end|şifreli|şifrelen|\bencrypted\b|\bencryption\b|verschlüssel|cifrad[oa]|crittograf"), "CL-01"),
    "guvenlik_iddiasi": (C(r"(?i)güvenli (bulut|altyapı|şekilde|sunucu)|endüstri standard|industry[- ]standard|\bsecure (cloud|server|storage)|bank[- ]grade|%100 güven"), "CL-01"),
    "cihazda_kalir_iddiasi": (C(r"(?i)yalnızca (bu )?cihaz|cihazında kal|only (on|in) (your|this) device|stays? (only )?(on|in) (your|this) device|her zaman sana özel|always stay private|hiçbir zaman diğer"), "CL-02"),
    "veri_satmama_iddiasi": (C(r"(?i)verilerin(iz)? (hiçbir|satılmaz)|veri topla(nmaz|mıyoruz)|takip edilmez|never sold|(do not|don't) (collect|track|sell)|no data is collected|reklam yok|no ads\b"), "CL-02 PR-03"),
    "ustunluk_iddiasi": (C(r"(?i)\ben iyi (uygulama|alışkanlık|bütçe)|\bbir numara|\b1 numara|#1\b|number one|\bthe best\b|world'?s (best|first)|dünyanın (en|ilk)|milyonlarca kullanıcı"), "CL-05 AP-12"),
    "saglik_iddiasi": (C(r"(?i)\btedavi\b|\biyileştirir|klinik olarak|\bclinically|\bcures?\b|\btreats? (adhd|anxiety|depression)|doktor onaylı"), "CL-03"),
    "finans_iddiasi": (C(r"(?i)garanti(li)? (kazanç|getiri)|guaranteed (returns?|profit)|risksiz"), "CL-04"),
    "fiyat_iddiasi": (C(r"(?i)\bücretsiz\b|\bbedava\b|\bfor free\b|\b100% free\b"), "AP-12"),
}

# Bu işaretler kodda yalnız tırnak içindeki metinde sayılır (değişken adı değil).
STRING_ONLY = {"saglik_sozcugu", "finans_sozcugu", "cocuk_sozcugu"}
# Kod içinde adres geçmese de dışarı veri gönderen yaygın SDK'lar.
SDK_RECIPIENTS = {
    "@supabase/supabase-js": "Supabase (DB, kimlik; bölge panelde)", "expo-updates": "Expo / EAS Update",
    "expo-notifications": "Expo Push, APNs, FCM (kullanılıyorsa)", "@sentry/react-native": "Sentry",
    "@sentry/electron": "Sentry", "posthog-react-native": "PostHog", "posthog-js": "PostHog",
    "mixpanel-react-native": "Mixpanel", "@amplitude/analytics-react-native": "Amplitude",
    "firebase": "Google Firebase", "@react-native-firebase/app": "Google Firebase",
    "react-native-purchases": "RevenueCat", "openai": "OpenAI", "@anthropic-ai/sdk": "Anthropic",
    "@google/generative-ai": "Google Gemini", "@google/genai": "Google Gemini", "stripe": "Stripe",
    "@stripe/stripe-react-native": "Stripe", "resend": "Resend",
}

HOST_RE = re.compile(r"\b(https?|wss?)://([A-Za-z0-9\-]+(?:\.[A-Za-z0-9\-]+)+|localhost)(?::\d+)?")
HOST_IGNORE = re.compile(r"(^|\.)(w3\.org|apple\.com/DTDs|schemas\.android\.com|example\.(com|org)|json-schema\.org|xmlpull\.org)$|^(localhost|127\.0\.0\.1|0\.0\.0\.0|10\.0\.2\.2)$")

COPYLEFT = re.compile(r"(?i)\b(AGPL|GPL|LGPL|SSPL|OSL|EUPL|CC-BY-(SA|NC|ND)|CC-BY-NC)\b|GPL-|AGPL-|LGPL-")
WEAK = re.compile(r"(?i)\b(MPL|EPL|CDDL)\b|MPL-|EPL-|CDDL-")
SOURCE_AVAILABLE = re.compile(r"(?i)BUSL|Business Source|Elastic-|FSL-|UNLICENSED|SEE LICENSE")


NODE_LOCKS = {"package-lock.json", "npm-shrinkwrap.json", "yarn.lock", "pnpm-lock.yaml", "bun.lock", "bun.lockb"}


class Inv(object):
    def __init__(self, repo, limit):
        self.repo, self.limit = repo, limit
        self.data = {}
        self.notes = []

    def p(self, rel):
        return os.path.join(self.repo, rel)

    def text(self, rel):
        real = safe_path(self.repo, rel)
        return read(real) if real and os.path.isfile(real) else None

    def ls(self, rel):
        real = safe_path(self.repo, rel)
        try:
            return os.listdir(real) if real else []
        except OSError:
            return []

    def isdir(self, rel):
        real = safe_path(self.repo, rel)
        return bool(real) and os.path.isdir(real)


def has_native(inv, dep):
    base = os.path.dirname(dep["yer"].rsplit(":", 1)[0])
    for root in (os.path.join(base, "node_modules", dep["ad"]), os.path.join("node_modules", dep["ad"])):
        if inv.isdir(os.path.join(root, "ios")) or inv.isdir(os.path.join(root, "android")):
            return True
    return False


def quoted(line, pos):
    """Konum, boşluk ya da büyük harf içeren (kullanıcıya görünen) bir metin sabitinin içinde mi?"""
    for m in re.finditer(r"(['\"`])((?:(?!\1).)*)\1", line):
        if m.start() < pos < m.end():
            return bool(re.search(r"\s|[A-ZÇĞİÖŞÜ]", m.group(2)))
    return False


def scan_text(inv, files, store_files):
    sig = {k: {"maddeler": v[2], "toplam": 0, "kayitlar": []} for k, v in SIGNALS.items()}
    claims = {k: {"maddeler": v[1], "toplam": 0, "kayitlar": []} for k, v in CLAIMS.items()}
    hosts = {}
    imported = set()
    for rel in files:
        ext = os.path.splitext(rel)[1].lower()
        base = os.path.basename(rel)
        if ext not in TEXT_EXT or base in LOCKS or is_env(base):
            continue
        kind = "store" if rel in store_files else kind_of(rel)
        if kind in ("test", "tool"):
            continue
        t = inv.text(rel)
        if t is None:
            continue
        if kind in ("code", "config"):
            for m in re.finditer(r"(?:from|import|require\(|import\()\s*['\"]((?:@[\w.\-]+/)?[\w.\-]+)", t):
                imported.add(m.group(1))
        for no, line in enumerate(t.split("\n"), 1):
            full, line = line, line[:6000]  # arama kısa satırda, maskeleme tam satırda
            for name, (kinds, rx, _) in SIGNALS.items():
                if kind not in kinds:
                    continue
                m = rx.search(line)
                if m and kind == "code" and name in STRING_ONLY and not quoted(line, m.start()):
                    m = None
                if m:
                    b = sig[name]
                    b["toplam"] += 1
                    if len(b["kayitlar"]) < inv.limit:
                        b["kayitlar"].append({"yer": "%s:%d" % (rel, no), "satir": excerpt(full, m.start())})
            if kind in ("store", "i18n") or (kind == "code" and re.search(r"['\"`>]", line)):
                stripped = line.lstrip()
                if not (kind == "code" and stripped.startswith(("//", "*", "/*", "#"))):
                    for name, (rx, _) in CLAIMS.items():
                        m = rx.search(line)
                        if m:
                            b = claims[name]
                            b["toplam"] += 1
                            if len(b["kayitlar"]) < inv.limit:
                                b["kayitlar"].append({"yer": "%s:%d" % (rel, no), "satir": excerpt(full, m.start())})
            if kind in ("code", "config", "sql"):
                for m in HOST_RE.finditer(URL_AUTH_RE.sub(r"\1", line)):
                    h = m.group(2).lower()
                    if HOST_IGNORE.search(h):
                        continue
                    e = hosts.setdefault(h, {"host": h, "toplam": 0, "yerler": [], "tur": []})
                    e["toplam"] += 1
                    if kind not in e["tur"]:
                        e["tur"].append(kind)
                    if len(e["yerler"]) < 5:
                        e["yerler"].append("%s:%d" % (rel, no))
    inv.data["isaretler"] = {k: v for k, v in sig.items() if v["toplam"]}
    inv.data["bulunmayan_isaretler"] = sorted(k for k, v in sig.items() if not v["toplam"])
    inv.data["iddialar"] = {k: v for k, v in claims.items() if v["toplam"]}
    direct = [x for x in inv.data["npm"]["dogrudan"] if x["uretim"]]
    inv.data["veri_alan_sdk"] = [{"paket": x["ad"], "alici": SDK_RECIPIENTS[x["ad"]], "yer": x["yer"],
                                  "kodda_import": x["ad"] in imported} for x in direct if x["ad"] in SDK_RECIPIENTS]
    inv.data["importu_bulunmayan_native_paket"] = {
        "paketler": [{"paket": x["ad"], "yer": x["yer"]} for x in direct if x["ad"] not in imported and has_native(inv, x)],
        "not": "Altyapı/peer paket olabilir. İzin ya da entitlement getiriyorsa elle doğrula."}
    inv.data["hostlar"] = sorted(hosts.values(), key=lambda x: x["host"])


# ---------------------------------------------------------------- yapılandırma
def find_app_dirs(inv, files):
    dirs = set()
    for rel in files:
        if os.path.basename(rel) == "package.json":
            dirs.add(os.path.dirname(rel))
    return sorted(dirs, key=lambda d: (d.count("/"), d))


def scan_config(inv, files, natives):
    out = {"platformlar": [], "kimlikler": [], "izinler": [], "ios_metinleri": [],
           "gizlilik_bildirimi": [], "entitlement": [], "target_sdk": [], "ios_min": [],
           "sifreleme_beyani": [], "ota": [], "ad": []}
    plats = {}

    def plat(name, why):
        plats.setdefault(name, []).append(why)

    for rel in files:
        base = os.path.basename(rel)
        if base in ("app.json",) or re.match(r"app\.config\.(js|ts|json)$", base):
            t = inv.text(rel) or ""
            try:
                expo = json.loads(t).get("expo") if base == "app.json" else None
            except ValueError:
                expo = None
            if expo is None:
                if "expo" in t:
                    inv.notes.append("%s dinamik ya da ayrıştırılamadı; elle okunmalı" % rel)
                continue

            def at(key, parent=None):
                s = t.find('"%s"' % parent) if parent else 0
                return "%s:%d" % (rel, line_of(t, '"%s"' % key, max(s, 0)))
            out["ad"].append({"deger": expo.get("name"), "uzunluk": len(expo.get("name") or ""), "yer": at("name")})
            for p, idkey in (("ios", "bundleIdentifier"), ("android", "package")):
                sec = expo.get(p)
                if isinstance(sec, dict):
                    plat(p, at(p))
                    if sec.get(idkey):
                        out["kimlikler"].append({"platform": p, "deger": sec[idkey], "yer": at(idkey, p)})
            if expo.get("web") is not None:
                plat("web", at("web"))
            ios = expo.get("ios") or {}
            for k, v in (ios.get("infoPlist") or {}).items():
                if k.startswith("NS") and k.endswith("UsageDescription"):
                    out["ios_metinleri"].append({"anahtar": k, "metin": v, "yer": at(k)})
                if k == "ITSAppUsesNonExemptEncryption":
                    out["sifreleme_beyani"].append({"deger": v, "yer": at(k)})
            if ios.get("privacyManifests"):
                out["gizlilik_bildirimi"].append({"yer": at("privacyManifests"), "kaynak": "app.json"})
            for perm in (expo.get("android") or {}).get("permissions") or []:
                out["izinler"].append({"izin": perm, "kaynak": "app.json", "yer": at(perm)})
            if (expo.get("updates") or {}).get("url"):
                out["ota"].append({"yer": at("updates"), "not": "uzaktan JS güncelleme açık"})
            for pl in expo.get("plugins") or []:
                if isinstance(pl, list) and len(pl) > 1 and "expo-build-properties" in str(pl[0]):
                    tgt = ((pl[1] or {}).get("android") or {}).get("targetSdkVersion")
                    if tgt:
                        out["target_sdk"].append({"deger": tgt, "yer": at("targetSdkVersion")})
        if base == "package.json":
            t = inv.text(rel) or ""
            if re.search(r'"(electron|electron-builder|electron-forge)"\s*:', t):
                plat("desktop", "%s:%d" % (rel, line_of(t, '"electron')))
        if base == "project.yml":
            t = inv.text(rel) or ""
            for m in re.finditer(r"(PRODUCT_BUNDLE_IDENTIFIER|platform|deploymentTarget)\s*:\s*(\S+)", t):
                where = "%s:%d" % (rel, t.count("\n", 0, m.start()) + 1)
                if m.group(1) == "PRODUCT_BUNDLE_IDENTIFIER":
                    out["kimlikler"].append({"platform": "apple", "deger": m.group(2), "yer": where})
                elif m.group(1) == "platform":
                    plat(m.group(2).strip('"').lower(), where)

    for rel in sorted(set(natives)):
        base = os.path.basename(rel)
        t = inv.text(rel)
        if t is None:
            continue
        if base == "Info.plist" or rel.endswith("Info.plist"):
            if re.search(r"(?i)test", os.path.dirname(rel)):
                continue
            for m in re.finditer(r"<key>(NS\w+UsageDescription)</key>\s*<string>([^<]*)</string>", t):
                out["ios_metinleri"].append({"anahtar": m.group(1), "metin": m.group(2),
                                             "yer": "%s:%d" % (rel, t.count("\n", 0, m.start()) + 1)})
            m = re.search(r"<key>ITSAppUsesNonExemptEncryption</key>\s*<(true|false)/>", t)
            if m:
                out["sifreleme_beyani"].append({"deger": m.group(1), "yer": "%s:%d" % (rel, t.count("\n", 0, m.start()) + 1)})
        elif base.endswith(".entitlements"):
            for m in re.finditer(r"<key>([^<]+)</key>", t):
                out["entitlement"].append({"anahtar": m.group(1), "yer": "%s:%d" % (rel, t.count("\n", 0, m.start()) + 1)})
        elif base == "PrivacyInfo.xcprivacy":
            rec = {"yer": "%s:1" % rel, "kaynak": "dosya"}
            try:
                pl = plistlib.loads(t.encode("utf-8"))
                rec["takip"] = pl.get("NSPrivacyTracking")
                rec["toplanan_veri_turleri"] = [d.get("NSPrivacyCollectedDataType") for d in pl.get("NSPrivacyCollectedDataTypes", [])]
                rec["toplanan_veri_yeri"] = "%s:%d" % (rel, line_of(t, "NSPrivacyCollectedDataTypes"))
                rec["api_beyanlari"] = [d.get("NSPrivacyAccessedAPIType") for d in pl.get("NSPrivacyAccessedAPITypes", [])]
            except Exception as e:  # bozuk plist: raporla, durma
                rec["hata"] = mask(str(e))[:80]
            out["gizlilik_bildirimi"].append(rec)
        elif base == "AndroidManifest.xml":
            if "/src/main/" in "/" + rel:
                plat("android", rel + ":1")
            for m in re.finditer(r"<uses-permission[^>]*android:name=\"([^\"]+)\"", t):
                out["izinler"].append({"izin": m.group(1), "kaynak": "uygulama manifesti",
                                       "yer": "%s:%d" % (rel, t.count("\n", 0, m.start()) + 1)})
        elif base in ("build.gradle", "build.gradle.kts", "gradle.properties", "libs.versions.toml"):
            for m in re.finditer(r"(?i)target_?Sdk(Version)?\s*[=( ]\s*['\"]?(\d{2})\b", t):
                out["target_sdk"].append({"deger": int(m.group(2)), "yer": "%s:%d" % (rel, t.count("\n", 0, m.start()) + 1)})
        elif base == "project.pbxproj":
            plat("apple", rel + ":1")
            seen = set()
            for m in re.finditer(r"(IPHONEOS_DEPLOYMENT_TARGET|MACOSX_DEPLOYMENT_TARGET|PRODUCT_BUNDLE_IDENTIFIER) = ([^;]+);", t):
                key = (m.group(1), m.group(2))
                if key in seen:
                    continue
                seen.add(key)
                where = "%s:%d" % (rel, t.count("\n", 0, m.start()) + 1)
                if "BUNDLE" in m.group(1):
                    out["kimlikler"].append({"platform": "apple", "deger": m.group(2).strip('"'), "yer": where})
                else:
                    out["ios_min"].append({"anahtar": m.group(1), "deger": m.group(2), "yer": where})
        elif base == "tauri.conf.json":
            plat("desktop", rel + ":1")
    rn = "node_modules/react-native/gradle/libs.versions.toml"
    t = inv.text(rn)
    if t:
        m = re.search(r'targetSdk\s*=\s*"(\d+)"', t)
        if m:
            out["target_sdk"].append({"deger": int(m.group(1)), "yer": "%s:%d" % (rn, t.count("\n", 0, m.start()) + 1),
                                      "not": "React Native varsayılanı; uygulamada başka değer yoksa bu geçerli"})
    out["platformlar"] = [{"ad": k, "kanit": v[:3]} for k, v in sorted(plats.items())]
    inv.data["yapilandirma"] = out


# ---------------------------------------------------------------- bağımlılık ve lisans
def lic_string(v):
    if isinstance(v, str):
        return v.strip()
    if isinstance(v, dict):
        return str(v.get("type") or v.get("name") or "")
    if isinstance(v, list):
        return " OR ".join(filter(None, (lic_string(x) for x in v)))
    return ""


PERMISSIVE = {x.lower() for x in (
    "MIT", "MIT-0", "X11", "ISC", "0BSD", "BSD", "BSD-1-Clause", "BSD-2-Clause", "BSD-3-Clause", "BSD-2-Clause-FreeBSD",
    "Apache-2.0", "Apache2", "BlueOak-1.0.0", "Unlicense", "CC0-1.0", "CC-BY-3.0", "CC-BY-4.0", "WTFPL", "Zlib",
    "Python-2.0", "PSF-2.0", "OFL-1.1", "BSL-1.0", "Artistic-2.0", "NCSA", "PostgreSQL", "curl", "Unicode-3.0",
    "Unicode-DFS-2016", "CDLA-Permissive-2.0", "OpenSSL")}
ALIASES = {
    "mit license": "mit", "the mit license": "mit", "apache 2.0": "apache-2.0", "apache 2": "apache-2.0",
    "apache license 2.0": "apache-2.0", "apache license, version 2.0": "apache-2.0", "new bsd": "bsd-3-clause",
    "3-clause bsd": "bsd-3-clause", "simplified bsd": "bsd-2-clause", "bsd 3-clause": "bsd-3-clause",
    "public domain": "unlicense"}


def permissive(one):
    x = re.sub(r"\s+", " ", one.strip(" ()").lower())
    x = re.sub(r" with (llvm|swift)-exception$", "", x)
    return ALIASES.get(x, x) in PERMISSIVE


def classify(lic):
    """izinli | secmeli | copyleft | zayif_copyleft | ozel | bilinmiyor. Tanınmayan lisans asla izinli sayılmaz."""
    if not lic or not lic.strip():
        return "bilinmiyor"
    has_and = bool(re.search(r"(?i)\sAND\s", lic))
    alts = re.split(r"(?i)\s+OR\s+|(?<=[\w.])/(?=[A-Za-z])", lic) if not has_and else []
    free_choice = len(alts) > 1 and any(permissive(x) for x in alts)
    if COPYLEFT.search(lic):
        return "secmeli" if free_choice else "copyleft"
    if WEAK.search(lic):
        return "secmeli" if free_choice else "zayif_copyleft"
    if SOURCE_AVAILABLE.search(lic):
        return "secmeli" if free_choice else "ozel"
    if permissive(lic) or free_choice:
        return "izinli"
    if has_and and all(permissive(x) for x in re.split(r"(?i)\s+(?:AND|OR)\s+", lic)):
        return "izinli"
    return "bilinmiyor"


def lock_packages(data):
    """(yol, meta) listesi ya da None (biçim tanınmadı). v2/v3: packages; v1: iç içe dependencies."""
    if not isinstance(data, dict):
        return None
    if isinstance(data.get("packages"), dict):
        return [(p, m) for p, m in data["packages"].items() if isinstance(m, dict)]
    if not isinstance(data.get("dependencies"), dict):
        return None
    found, stack = [], [("", data["dependencies"])]
    while stack:
        prefix, deps = stack.pop()
        for name, meta in deps.items():
            if not isinstance(meta, dict):
                continue
            path = prefix + "node_modules/" + name
            found.append((path, meta))
            if isinstance(meta.get("dependencies"), dict):
                stack.append((path + "/", meta["dependencies"]))
    return found


def scan_npm(inv, files):
    result = {"dogrudan": [], "uretim_paketi": 0, "lisans_sayimi": {}, "dikkat": [],
              "lisans_dosyasi_olmayan": 0, "yontem": "", "okunamayan": 0}
    for d in find_app_dirs(inv, files):
        rel = os.path.join(d, "package.json") if d else "package.json"
        t = inv.text(rel) or "{}"
        try:
            pj = json.loads(t)
        except ValueError:
            continue
        for sec in ("dependencies", "devDependencies"):
            for name, ver in sorted((pj.get(sec) or {}).items()):
                result["dogrudan"].append({"ad": name, "surum": ver, "uretim": sec == "dependencies",
                                           "yer": "%s:%d" % (rel, line_of(t, '"%s"' % name, max(t.find('"%s"' % sec), 0)))})
    prod, covered, missing = {}, [], []
    result["kilit_dosyalari"] = []
    needs = {os.path.dirname(x["yer"].rsplit(":", 1)[0]) for x in result["dogrudan"] if x["uretim"]}
    for lock in [f for f in files if os.path.basename(f) in NODE_LOCKS]:
        root, base = os.path.dirname(lock), os.path.basename(lock)
        rec = {"yer": lock, "surum": None, "durum": "desteklenmiyor", "paket": 0}
        result["kilit_dosyalari"].append(rec)
        if base not in ("package-lock.json", "npm-shrinkwrap.json"):
            continue
        real, pk = safe_path(inv.repo, lock), None
        try:
            with open(real or os.devnull, encoding="utf-8") as f:
                data = json.load(f)
            rec["surum"] = data.get("lockfileVersion") if isinstance(data, dict) else None
            pk = lock_packages(data)
        except (OSError, ValueError, RecursionError):
            rec["durum"] = "okunamadı"
        if not pk:
            if pk == [] and root not in needs:
                rec["durum"] = "okundu"
            continue
        for path, meta in pk:
            if "node_modules/" not in path or meta.get("dev") or meta.get("link"):
                continue
            name = path.split("node_modules/")[-1]
            prod[os.path.join(root, path) if root else path] = (name, meta)
            rec["paket"] += 1
        rec["durum"] = "okundu" if rec["paket"] or root not in needs else "boş çıktı"
        if rec["durum"] == "okundu":
            covered.append(root)
    for x in result["dogrudan"]:
        base = os.path.dirname(x["yer"].rsplit(":", 1)[0])
        if not x["uretim"] or any(not c or base == c or base.startswith(c + "/") for c in covered):
            continue
        cands = (os.path.join(base, "node_modules", x["ad"]), os.path.join("node_modules", x["ad"]))
        prod[next((c for c in cands if inv.isdir(c)), cands[0])] = (x["ad"], {})
        missing.append(base or ".")
    result["eksik"] = sorted(set(missing))
    result["yontem"] = "package-lock.json / npm-shrinkwrap.json (v1, v2, v3) içindeki dev olmayan paketler"
    if missing:
        result["yontem"] = "EKSİK: 'eksik' klasörlerinde yalnız doğrudan üretim bağımlılıkları okundu, dolaylılar yok"
        inv.notes.append("Lisans listesi EKSİK (okunabilen npm kilit dosyası yok): %s" % ", ".join(result["eksik"]))
    # Dev bağımlılığı olduğu halde paketle birlikte dağıtılanlar
    for x in result["dogrudan"]:
        if x["ad"] == "electron" and not x["uretim"]:
            prod["node_modules/electron"] = ("electron", {"_not": "devDependency ama masaüstü paketinde dağıtılır"})
    native_perms = []
    for path, (name, meta) in sorted(prod.items()):
        pj_rel = path + "/package.json"
        t = inv.text(pj_rel)
        lic = ""
        if t:
            try:
                pj = json.loads(t)
                lic = lic_string(pj.get("license") or pj.get("licenses"))
            except ValueError:
                pass
            has = any(re.match(r"(?i)(licen[sc]e|copying)", n) for n in inv.ls(path))
            if not has:
                result["lisans_dosyasi_olmayan"] += 1
        else:
            result["okunamayan"] += 1
            lic = lic_string(meta.get("license"))
            if meta.get("optional") and not lic:
                continue
        result["uretim_paketi"] += 1
        c = classify(lic)
        result["lisans_sayimi"][lic or "(yok)"] = result["lisans_sayimi"].get(lic or "(yok)", 0) + 1
        if c != "izinli":
            where = "%s:%d" % (pj_rel, line_of(t, '"license')) if t else path
            result["dikkat"].append({"paket": name, "lisans": lic or "(yok)", "sinif": c, "yer": where})
        man = path + "/android/src/main/AndroidManifest.xml"
        mt = inv.text(man)
        if mt:
            for m in re.finditer(r"<uses-permission[^>]*android:name=\"([^\"]+)\"", mt):
                native_perms.append({"izin": m.group(1), "kaynak": name,
                                     "yer": "%s:%d" % (man, mt.count("\n", 0, m.start()) + 1)})
    # Platform başına ayrı paketler (ör. lightningcss-*) tek satırda toplanır.
    merged = {}
    for x in result["dikkat"]:
        key = (re.sub(r"[-/](android|darwin|linux|win32|freebsd|wasm32|openharmony)\b.*$", "", x["paket"]), x["lisans"])
        if key in merged:
            merged[key]["ornek_sayisi"] += 1
            if x["yer"].endswith(tuple("0123456789")) and "package.json" not in merged[key]["yer"]:
                merged[key]["yer"] = x["yer"]
        else:
            merged[key] = dict(x, paket=key[0], ornek_sayisi=1)
    result["dikkat"] = list(merged.values())
    result["lisans_sayimi"] = dict(sorted(result["lisans_sayimi"].items(), key=lambda kv: -kv[1]))
    inv.data["npm"] = result
    inv.data["yapilandirma"]["izinler"] += native_perms


def scan_native_deps(inv):
    out = {"pods": {"sayi": 0, "lisans_sayimi": {}, "dikkat": []}, "cargo": {"sayi": 0, "dikkat": []},
           "gradle": [], "swift": []}
    podnames, acked = set(), set()
    for base, dirs, names in os.walk(inv.repo):
        rel = os.path.relpath(base, inv.repo)
        depth = 0 if rel == "." else rel.count(os.sep) + 1
        dirs[:] = [d for d in dirs if d not in {"node_modules", ".git", "build", "DerivedData", "target", "dist", "release"}]
        if depth > 6:
            dirs[:] = []
        for n in names:
            r = os.path.normpath(os.path.join(rel, n))
            if n.endswith("-acknowledgements.plist"):
                try:
                    with open(safe_path(inv.repo, r) or os.devnull, "rb") as f:
                        specs = plistlib.load(f).get("PreferenceSpecifiers", [])
                except Exception:
                    continue
                for s in specs:
                    if s.get("Title") in acked:
                        continue
                    title = s.get("Title")
                    if not title or title == "Acknowledgements":
                        continue
                    lic = s.get("License") or ""
                    acked.add(title)
                    out["pods"]["sayi"] += 1
                    k = lic or "(yok)"
                    out["pods"]["lisans_sayimi"][k] = out["pods"]["lisans_sayimi"].get(k, 0) + 1
                    if classify(lic) != "izinli":
                        out["pods"]["dikkat"].append({"paket": title, "lisans": k, "sinif": classify(lic), "yer": r})
            elif n == "Podfile.lock":
                t = inv.text(r) or ""
                sec = t.split("\nDEPENDENCIES:")[0]
                names_ = {m.group(1).split("/")[0] for m in re.finditer(r"^  - \"?([\w+.\-/]+)", sec, re.M)}
                out["pods"]["podfile_lock_sayisi"] = len(names_)
                podnames = names_
            elif n == "Cargo.lock":
                t = inv.text(r) or ""
                reg = os.path.expanduser("~/.cargo/registry/src")
                regs = [os.path.join(reg, x) for x in os.listdir(reg)] if os.path.isdir(reg) else []
                for m in re.finditer(r'\[\[package\]\]\nname = "([\w\-]+)"\nversion = "([\w.+\-]+)"', t):
                    out["cargo"]["sayi"] += 1
                    lic = None
                    for g in regs:
                        ct = read(os.path.join(g, "%s-%s" % m.groups(), "Cargo.toml"))
                        if ct:
                            lm = re.search(r'^license\s*=\s*"([^"]+)"', ct, re.M)
                            lic = lm.group(1) if lm else ""
                            break
                    if lic is None or classify(lic) != "izinli":
                        out["cargo"]["dikkat"].append({"paket": m.group(1), "lisans": "okunamadı" if lic is None else (lic or "(yok)"),
                                                       "sinif": "bilinmiyor" if lic is None else classify(lic),
                                                       "yer": "%s:%d" % (r, t.count("\n", 0, m.start()) + 2)})
            elif n in ("build.gradle", "build.gradle.kts") and "Pods" not in r:
                t = inv.text(r) or ""
                for m in re.finditer(r"(?:implementation|api)\s*\(?\s*['\"]([\w.\-]+:[\w.\-]+:[^'\"]+)['\"]", t):
                    out["gradle"].append({"paket": m.group(1), "yer": "%s:%d" % (r, t.count("\n", 0, m.start()) + 1)})
            elif n == "Package.resolved":
                t = inv.text(r) or ""
                for m in re.finditer(r'"location"\s*:\s*"([^"]+)"', t):
                    out["swift"].append({"paket": m.group(1), "yer": "%s:%d" % (r, t.count("\n", 0, m.start()) + 1)})
    # Yerel podspec'ler (node_modules'tan gelenler) lisansı kendi JSON'unda taşır.
    for base, dirs, names in os.walk(inv.repo):
        dirs[:] = [d for d in dirs if d not in {"node_modules", ".git", "build", "DerivedData", "dist", "release", "src"}]
        if os.path.basename(base) != "Local Podspecs":
            continue
        for n in names:
            m = re.match(r"(.+)\.podspec\.json$", n)
            if not m or m.group(1) in acked:
                continue
            r = os.path.relpath(os.path.join(base, n), inv.repo)
            try:
                lic = lic_string(json.loads(inv.text(r) or "{}").get("license"))
            except ValueError:
                lic = ""
            acked.add(m.group(1))
            out["pods"]["sayi"] += 1
            out["pods"]["lisans_sayimi"][lic or "(yok)"] = out["pods"]["lisans_sayimi"].get(lic or "(yok)", 0) + 1
            if classify(lic) != "izinli":
                out["pods"]["dikkat"].append({"paket": m.group(1), "lisans": lic or "(yok)", "sinif": classify(lic), "yer": r})
    out["pods"]["lisansi_okunamayan"] = sorted(podnames - acked)
    if out["gradle"]:
        inv.notes.append("Gradle paketlerinin lisansı okunamaz (metadata yok); listeden elle bakılmalı")
    if out["swift"]:
        inv.notes.append("Swift paketlerinin lisansı okunmadı; repo sayfalarından bakılmalı")
    inv.data["native_bagimliliklar"] = out


# ---------------------------------------------------------------- varlıklar
def scan_assets(inv, files):
    records = []
    for rel in files:
        if re.search(r"(?i)(attribution|credits?|licen[sc]es?|ofl|telif|kaynaklar|notice)[^/]*\.(md|txt|json|csv)$", rel):
            records.append(rel)
    record_text = "\n".join(inv.text(r) or "" for r in records)
    noted, unnoted, fonts = 0, {}, []
    total = 0
    for rel in files:
        ext = os.path.splitext(rel)[1].lower()
        if ext in FONT_EXT:
            lic = [n for n in inv.ls(os.path.dirname(rel) or ".") if re.match(r"(?i)(ofl|licen[sc]e)", n)]
            fonts.append({"dosya": rel, "yaninda_lisans": lic})
        if ext not in ASSET_EXT or kind_of(rel) == "test":
            continue
        total += 1
        b = os.path.basename(rel)
        if b in record_text or rel in record_text:
            noted += 1
        else:
            unnoted.setdefault(os.path.dirname(rel) or ".", []).append(b)
    inv.data["varliklar"] = {
        "toplam": total, "kaydi_olan": noted, "kayit_dosyalari": records,
        "kaydi_olmayan": [{"klasor": k, "sayi": len(v), "ornek": sorted(v)[:12]} for k, v in sorted(unnoted.items())],
        "font_dosyalari": fonts,
        "font_paketleri": [x for x in inv.data["npm"]["dogrudan"] if "font" in x["ad"].lower() or "vector-icons" in x["ad"]],
        "not": "Kayıt yok = lisanssız demek değildir; kaynağı kullanıcıya sorulur.",
    }


# ---------------------------------------------------------------- mağaza metni
STORE_RE = re.compile(r"(?i)(app[-_ ]?store|play[-_ ]?store|store[-_ ]?(listing|metadata)|listing|magaza|mağaza)[^/]*\.(md|txt|json)$|(^|/)fastlane/metadata/|(^|/)metadata/.+\.(txt|json)$")
POLICY_RE = re.compile(r"(?i)(privacy|gizlilik|aydinlatma|kvkk|terms|kosul|koşul|eula)[^/]*\.(md|txt|html)$")
LIMITS = [  # (alan, başlık/dosya deseni, sınır, birim, kaynak)
    ("apple_ad", re.compile(r"(?i)^(ad|app name|uygulama adı|name)\b"), 30, "karakter"),
    ("apple_alt_baslik", re.compile(r"(?i)^(alt başlık|subtitle)\b"), 30, "karakter"),
    ("apple_tanitim", re.compile(r"(?i)^(tanıtım metni|promotional[_ ]text)\b"), 170, "karakter"),
    ("apple_anahtar_kelime", re.compile(r"(?i)^(anahtar kelimeler|keywords)\b"), 100, "bayt"),
    ("aciklama", re.compile(r"(?i)^(açıklama|description|full[_ ]description|tam açıklama)\b"), 4000, "karakter"),
    ("play_baslik", re.compile(r"(?i)^(play başlığı|title)\b"), 30, "karakter"),
    ("play_kisa_aciklama", re.compile(r"(?i)^(kısa açıklama|short[_ ]description)\b"), 80, "karakter"),
]


def scan_store(inv, files):
    store = [f for f in files if STORE_RE.search(f) and not skipped(f)]
    policy = [f for f in files if POLICY_RE.search(f)]
    checks = []

    def check(field, limit, unit, value, where):
        n = len(value.encode("utf-8")) if unit == "bayt" else len(value)
        checks.append({"alan": field, "uzunluk": n, "sinir": limit, "birim": unit,
                       "durum": "asiyor" if n > limit else "uygun", "yer": where, "metin": excerpt(value, 0, 110)})

    for rel in store:
        t = inv.text(rel) or ""
        stem = os.path.splitext(os.path.basename(rel))[0]
        if rel.endswith(".txt"):
            for field, rx, limit, unit in LIMITS:
                if rx.search(stem):
                    if field == "aciklama" and "short" in stem:
                        continue
                    check(field, limit, unit, t.strip(), rel + ":1")
                    break
        elif rel.endswith(".md"):
            lines = t.split("\n")
            heads = [i for i, l in enumerate(lines) if re.match(r"#{1,4} ", l)]
            for hi, i in enumerate(heads):
                title = re.sub(r"^#+ ", "", lines[i]).strip()
                end = heads[hi + 1] if hi + 1 < len(heads) else len(lines)
                body = "\n".join(lines[i + 1:end]).strip()
                for field, rx, limit, unit in LIMITS:
                    if rx.search(title) and body:
                        first = next(k for k in range(i + 1, end) if lines[k].strip())
                        check(field, limit, unit, body, "%s:%d" % (rel, first + 1))
                        break
    inv.data["magaza_metni"] = {"dosyalar": store, "politika_dosyalari": policy, "uzunluk": checks,
                                "not": "Dosya boşsa metin mağaza konsolundadır; kullanıcıdan istenir."}
    return set(store) | set(policy)


def main():
    ap = argparse.ArgumentParser(description="Salt okunur hukuk/mağaza envanteri")
    ap.add_argument("repo")
    ap.add_argument("--out", required=True, help="repo DIŞINDA bir .json yolu")
    ap.add_argument("--max", type=int, default=25, help="işaret başına en çok kayıt")
    a = ap.parse_args()
    t0 = time.time()
    repo = os.path.realpath(os.path.expanduser(a.repo))
    out = os.path.realpath(os.path.expanduser(a.out))
    if not os.path.isdir(repo):
        sys.exit("Klasör yok: %s" % repo)
    top = (run_git(repo, "rev-parse", "--show-toplevel") or repo).strip()
    for root in (repo, os.path.realpath(top)):
        if out == root or out.startswith(root + os.sep):
            sys.exit("Çıktı repo dışında olmalı: %s" % out)

    inv = Inv(repo, a.max)
    files, is_git = list_files(repo)
    unsafe = [f for f in files if not is_env(os.path.basename(f)) and not safe_path(repo, f)]
    if unsafe:
        files = [f for f in files if f not in set(unsafe)]
        inv.notes.append("Açılmadı (repo dışına ya da .env'e giden bağlantı, bozuk bağlantı): %d dosya" % len(unsafe))
    head = (run_git(repo, "rev-parse", "--short", "HEAD") or "").strip()
    status = run_git(repo, "status", "--porcelain")
    inv.data["atlanan_baglantilar"] = unsafe
    inv.data["meta"] = {"arac": "review_legal/inventory.py " + VERSION, "repo": repo, "commit": head,
                        "kirli": bool(status), "git": is_git, "dosya": len(files),
                        "tarih": time.strftime("%Y-%m-%d")}
    tracked = (run_git(repo, "ls-files", "-z") or "").split("\0")
    inv.data["env_dosyalari"] = [{"dosya": n, "git_takibinde": n in tracked, "not": "içerik okunmadı"}
                                 for n in sorted(set([f for f in files if is_env(os.path.basename(f))]
                                                     + [n for n in os.listdir(repo) if is_env(n)]))]
    scan_config(inv, files, native_files(repo))
    scan_npm(inv, files)
    scan_native_deps(inv)
    store_files = scan_store(inv, files)
    scan_text(inv, files, store_files)
    scan_assets(inv, files)
    if not is_git:
        inv.notes.append("Git reposu değil; commit bilgisi yok")
    inv.data["notlar"] = inv.notes
    inv.data["sinirlar"] = [
        "Desen araması: bulunmayan işaret 'özellik yok' kanıtı değildir.",
        "Birleştirilmiş Android manifesti değil; kütüphane manifestleri tek tek okundu.",
        "Dinamik kurulan adresler ve .env içindeki host'lar görünmez.",
    ]
    inv.data = safe_data(inv.data, repo)  # tek çıkış kapısı: JSON ve ekran yalnız bunu görür
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "w", encoding="utf-8") as f:
        json.dump(inv.data, f, ensure_ascii=False, indent=1)

    d = inv.data
    print("envanter: %s (%.1f sn, %d dosya)" % (mask(out, path=True), time.time() - t0, len(files)))
    print("platform: " + ", ".join(p["ad"] for p in d["yapilandirma"]["platformlar"]))
    print("işaretler: " + ", ".join("%s=%d" % (k, v["toplam"]) for k, v in d["isaretler"].items()))
    print("iddialar: " + ", ".join("%s=%d" % (k, v["toplam"]) for k, v in d["iddialar"].items()))
    print("host: " + ", ".join(h["host"] for h in d["hostlar"]))
    print("lisans: %d üretim paketi, dikkat=%d, pod=%d" % (d["npm"]["uretim_paketi"], len(d["npm"]["dikkat"]), d["native_bagimliliklar"]["pods"]["sayi"]))
    print("mağaza uzunluk: " + ", ".join("%s %d/%d %s" % (c["alan"], c["uzunluk"], c["sinir"], c["durum"]) for c in d["magaza_metni"]["uzunluk"]))
    for n in d["notlar"]:
        print("not: " + n)


if __name__ == "__main__":
    main()
