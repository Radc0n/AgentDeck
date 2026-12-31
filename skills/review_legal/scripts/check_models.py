#!/usr/bin/env python3
"""Ekipteki modeller bu makinede var mı? Kullanım: python3 -I check_models.py opus gpt-6.1-sol gemini-...
Yalnız model listelerini okur (codex önbelleği, `agy models`). Çıkış: 0 hepsi var, 1 biri yok ya da doğrulanamadı."""
import json, os, shutil, subprocess, sys

ALIASES = {"opus", "sonnet", "haiku", "fable"}


def codex_models():
    try:
        with open(os.path.expanduser("~/.codex/models_cache.json"), encoding="utf-8") as f:
            return {m["slug"] for m in json.load(f)["models"]}
    except (OSError, ValueError, KeyError, TypeError):
        return None


def agy_models():
    exe = shutil.which("agy") or os.path.expanduser("~/.local/bin/agy")
    try:
        p = subprocess.run([exe, "models"], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=40)
    except (OSError, subprocess.TimeoutExpired):
        return None
    names = {l.split()[0] for l in p.stdout.decode("utf-8", "replace").splitlines() if "\t" in l or "(" in l}
    return names if p.returncode == 0 and names else None


def main():
    cache, bad = {}, 0
    for spec in sys.argv[1:]:
        pre, _, name = spec.rpartition(":")
        if pre == "codex" or (not pre and name.startswith("gpt-")):
            src, load = "codex", codex_models
        elif pre == "agy" or (not pre and name.startswith("gemini-")):
            src, load = "agy", agy_models
        elif name in ALIASES:
            print("VAR             %s (takma ad)" % spec)
            continue
        else:
            print("DOĞRULANAMADI   %s (tam ad için liste yok; takma ad kullan: %s)" % (spec, ", ".join(sorted(ALIASES))))
            bad += 1
            continue
        if src not in cache:
            cache[src] = load()
        known = cache[src]
        state = "DOĞRULANAMADI" if known is None else "VAR" if name in known else "YOK"
        bad += state != "VAR"
        print("%-15s %s%s" % (state, spec, "" if state != "YOK" else "  → var olanlar: " + ", ".join(sorted(known))))
    return 1 if bad or not sys.argv[1:] else 0


if __name__ == "__main__":
    sys.exit(main())
