#!/bin/bash
# Deterministik güvenlik taraması. Asıl iş scan.py içinde (bash 3.2 uyumlu sarmalayıcı).
set -eu

usage() {
  cat <<'EOF'
Kullanım: scan.sh <repo> <out_dir> [--supabase-app <ad>] [--only a,b]

          scan.sh --katalog liste           hazır katalog sorgularının adları
          scan.sh --katalog <ad> <sorgu>    canlı DB'de o hazır sorgu (yapı okur, satır okumaz)

Araç adları: betterleaks-history, betterleaks-files, envfiles, bundle, osv,
             semgrep, mobsfscan, zizmor, supabase
             ("betterleaks" iki betterleaks adımını birden seçer)

Her koşu <out_dir> içindeki eski tarama sonuçlarını siler; --only ile ayrı klasör kullanın.

supabase: canlı DB'ye yalnız skill'le gelen sabit SELECT'leri gönderir (splinter lint'leri +
          şema, policy, yetki ve fonksiyon listesi). Dışarıdan SQL almaz, kullanıcı satırı okumaz.
          Supabase CLI sürümü denenmiş değilse istek göndermez.

Çıkış kodu: 0 = seçilen her adım tam çalıştı ya da bu repoda gerekmiyor (bulgu olabilir)
            1 = en az bir adım çalışmadı ya da eksik kaldı (sonuç "temiz" sayılamaz)
            2 = kullanım hatası
Ortam: SCAN_TIMEOUT=<saniye> her aracın zaman sınırını değiştirir.
EOF
}

case "${1:-}" in
  -h|--help) usage; exit 0 ;;
esac

# Araçlar PATH'te yoksa bilinen kurulum dizinleri sona eklenir
PATH="$PATH:$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin"
export PATH

if ! command -v python3 >/dev/null 2>&1; then
  echo "Hata: python3 bulunamadı. Kurulum: xcode-select --install" >&2
  exit 2
fi

here="$(cd "$(dirname "$0")" && pwd -P)"
exec python3 -I -B "$here/scan.py" "$@"
