#!/usr/bin/env python3
"""artifact-planner: plan JSON -> tek dosyalık HTML sayfası.

Kullanım: python3 -I build.py <plan.json> <çıktı.html>

Şablon (assets/template.html) sabittir; bu betik yalnızca planı doğrular ve
sayfaya gömer. Hata varsa neyin eksik olduğunu yazar ve 1 ile çıkar.
"""

import html
import json
import re
import sys
from pathlib import Path

TEMPLATE = Path(__file__).resolve().parent.parent / "assets" / "template.html"
ID = re.compile(r"^[a-z0-9][a-z0-9-]*$")


def validate(plan: dict) -> list:
    errors = []
    if not str(plan.get("title") or "").strip():
        errors.append("title eksik")
    if not ID.match(str(plan.get("id") or "")):
        errors.append("id eksik ya da geçersiz (küçük harf, rakam, tire)")
    questions = plan.get("questions")
    if not isinstance(questions, list) or not questions:
        return errors + ["questions boş"]
    seen = set()
    for n, q in enumerate(questions, 1):
        where = f"soru {n}"
        qid = str(q.get("id") or "")
        if not ID.match(qid):
            errors.append(f"{where}: id geçersiz")
        elif qid in seen:
            errors.append(f"{where}: id tekrar ediyor ({qid})")
        seen.add(qid)
        if not str(q.get("question") or "").strip():
            errors.append(f"{where}: question eksik")
        if q.get("short") and len(q["short"]) > 24:
            errors.append(f"{where}: short 24 karakteri geçmesin (ölçek etiketi)")
        options = q.get("options")
        if not isinstance(options, list) or not 2 <= len(options) <= 4:
            errors.append(f"{where}: 2-4 seçenek olmalı")
            continue
        oids = [str(o.get("id") or "") for o in options]
        if len(set(oids)) != len(oids) or not all(ID.match(o) for o in oids):
            errors.append(f"{where}: seçenek id'leri benzersiz ve geçerli olmalı")
        recs = sum(1 for o in options if o.get("recommended"))
        if recs != 1:
            errors.append(f"{where}: tam olarak bir seçenek recommended olmalı (şu an {recs})")
        for o in options:
            if not str(o.get("label") or "").strip():
                errors.append(f"{where}: etiketsiz seçenek")
            mock = o.get("mock") or ""
            if re.search(r"<\s*/?\s*(script|iframe|style|link)\b|\son\w+\s*=", mock, re.I):
                errors.append(f"{where}/{o.get('id')}: mock içinde script/style/olay özniteliği olmaz")
    return errors


def main() -> None:
    if len(sys.argv) != 3:
        sys.exit("kullanım: build.py <plan.json> <çıktı.html>")
    plan = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    errors = validate(plan)
    if errors:
        print("Plan geçersiz:\n- " + "\n- ".join(errors), file=sys.stderr)
        sys.exit(1)
    data = json.dumps(plan, ensure_ascii=False).replace("<", "\\u003c")
    search = (
        f"{plan['title']}: tasarım, UX ve mimari seçeneklerini mockup'larla gösteren karar sayfası. "
        "Her soruda bir seçenek seçilir, not eklenir; sonunda seçimler sohbete yapıştırılacak bir prompt olarak kopyalanır."
    )[:590]
    page = TEMPLATE.read_text(encoding="utf-8")
    page = page.replace("__TITLE__", html.escape(plan["title"]), 1)
    page = page.replace("__SEARCH__", html.escape(search), 1)
    page = page.replace("__PLAN_JSON__", data, 1)
    out = Path(sys.argv[2])
    out.write_text(page, encoding="utf-8")
    q = len(plan["questions"])
    o = sum(len(x["options"]) for x in plan["questions"])
    print(f"tamam: {out} ({q} soru, {o} seçenek, {out.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
