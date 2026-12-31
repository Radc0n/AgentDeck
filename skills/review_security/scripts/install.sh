#!/bin/bash
# review_security araçlarını kurar (idempotent, bash 3.2). Sürümler sabit.
set -u

check=0
optional=0
for a in "$@"; do
  case "$a" in
    --check) check=1 ;;
    --optional) optional=1 ;;
    -h|--help)
      echo "Kullanım: install.sh [--check] [--optional]"
      echo "  --check     hiçbir şey kurmaz; neyin kurulu olduğunu yazar ve script testlerini çalıştırır (~1 dk, ağ yok)"
      echo "  --optional  isteğe bağlı katmanı da kapsar (zizmor, strix, colima, docker)"
      exit 0 ;;
    *) echo "Hata: bilinmeyen seçenek: $a" >&2; exit 2 ;;
  esac
done

PATH="$PATH:$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin"
export PATH
export HOMEBREW_NO_INSTALLED_DEPENDENTS_CHECK=1
export STRIX_TELEMETRY=0

failed=0

# komutun kurulu sürümü; yoksa boş
version_of() {
  command -v "$1" >/dev/null 2>&1 || return 0
  if [ "$1" = semgrep ]; then
    out=$(semgrep --version --disable-version-check 2>&1)
  else
    out=$("$1" --version 2>&1)
  fi
  v=$(printf '%s\n' "$out" | grep -Eo '[0-9]+\.[0-9]+\.[0-9]+' | head -n 1)
  echo "${v:-bilinmiyor}"
}

# tool <komut> <sabit sürüm> <brew|uv> <paket> [uv ek argümanları...]
tool() {
  cmd=$1; want=$2; kind=$3; pkg=$4
  shift 4
  have=$(version_of "$cmd")
  if [ "$have" = "$want" ]; then
    echo "  tamam     $cmd $have"
    return
  fi
  if [ "$check" = 1 ]; then
    if [ -z "$have" ]; then
      echo "  eksik     $cmd (beklenen $want)"
      failed=1
    else
      echo "  farklı    $cmd $have (araştırılan $want)"
    fi
    return
  fi
  if [ "$kind" = brew ]; then
    # brew eski sürümü kuramaz: kurulu olana dokunulmaz
    if [ -n "$have" ]; then
      echo "  farklı    $cmd $have (araştırılan $want); sürüm notlarını okuyun"
      return
    fi
    if ! command -v brew >/dev/null 2>&1; then
      echo "  HATA      $cmd: Homebrew yok (https://brew.sh)"
      failed=1
      return
    fi
    offered=$(brew info --json=v2 "$pkg" 2>/dev/null |
      python3 -I -c 'import json,sys;print(json.load(sys.stdin)["formulae"][0]["versions"]["stable"])' 2>/dev/null)
    if [ "$offered" != "$want" ]; then
      echo "  ATLANDI   $cmd: brew ${offered:-?} sunuyor, araştırılan $want."
      echo "            Sürüm notlarını/advisory'leri okuyup elle kurun: brew install $pkg"
      failed=1
      return
    fi
    brew install "$pkg" >/dev/null || { echo "  HATA      $cmd kurulamadı"; failed=1; return; }
    case "$cmd" in betterleaks|osv-scanner) brew pin "$pkg" >/dev/null 2>&1 ;; esac
  else
    if ! command -v uv >/dev/null 2>&1; then
      echo "  HATA      $cmd: uv yok (brew install uv)"
      failed=1
      return
    fi
    uv tool install "$pkg==$want" "$@" >/dev/null || { echo "  HATA      $cmd kurulamadı"; failed=1; return; }
  fi
  echo "  kuruldu   $cmd $(version_of "$cmd")"
}

echo "Çekirdek:"
tool betterleaks 2.0.3 brew betterleaks
tool osv-scanner 2.8.1 brew osv-scanner
tool semgrep 1.190.0 uv semgrep --python 3.12
tool mobsfscan 1.2.0 uv mobsfscan --python 3.12
# zizmor isteğe bağlı katmanda; scan.sh yoksa adımı atlar
if [ "$optional" = 1 ]; then
  echo "İsteğe bağlı:"
  tool zizmor 1.33.1 uv zizmor
  tool strix 1.8.1 uv strix-agent --python 3.12
  tool colima 0.10.3 brew colima
  tool docker 29.10.2 brew docker
  echo "  not: colima başlatılmaz, imaj indirilmez, hiçbir yere giriş yapılmaz."
fi
if [ "$check" = 1 ]; then
  echo "Script testleri:"
  here="$(cd "$(dirname "$0")" && pwd -P)"
  python3 -I -B "$here/test_skill.py" || failed=1
fi
exit $failed
