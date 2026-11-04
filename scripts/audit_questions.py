#!/usr/bin/env python3
"""Auditoría heurística de dificultad del banco de preguntas SCS-C03.

No juzga si una pregunta es correcta: marca señales de que se puede
responder sin conocer la mecánica (sesgo de longitud, enunciado corto,
distractores débiles, correcta que repite palabras del enunciado).

Uso:
    python3 scripts/audit_questions.py              # resumen + top 40
    python3 scripts/audit_questions.py --all        # todas con puntaje
    python3 scripts/audit_questions.py --csv out.csv
"""
import argparse
import csv
import glob
import json
import os
import re
import statistics
from collections import Counter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
QDIR = os.path.join(ROOT, "frontend", "data", "questions")

STOP = set("""a an the and or of to in for on with by from at is are be that this
which what when must should can will each all any only it its as not no their
they them than then use using used new existing company security team account
accounts aws amazon solution meets requirements""".split())

# Frases que delatan un enunciado tipo examen real: restricciones que cierran vías.
CONSTRAINT_PAT = re.compile(
    r"\b(cannot|can't|must not|without|only|no other|already|has been|have been|"
    r"verified|except|including|regardless|even if|missing|remain)\b",
    re.I,
)


def words(s):
    return [w for w in re.findall(r"[a-z0-9:\-\*/]+", s.lower()) if w not in STOP and len(w) > 2]


def score_question(q):
    """Devuelve (puntaje_de_debilidad, lista_de_señales). Más alto = más fácil."""
    flags = []
    pts = 0
    qtype = q["type"]
    stem = q["question"]
    stem_words = len(stem.split())
    opts = q.get("options", [])

    if stem_words < 45:
        pts += 2
        flags.append(f"enunciado corto ({stem_words} palabras)")
    elif stem_words < 70:
        pts += 1
        flags.append(f"enunciado medio ({stem_words} palabras)")

    n_constraints = len(CONSTRAINT_PAT.findall(stem))
    if n_constraints == 0:
        pts += 2
        flags.append("sin restricciones explícitas")
    elif n_constraints == 1:
        pts += 1
        flags.append("1 restricción explícita")

    if qtype in ("single", "scenario", "multiple") and opts:
        lens = [len(o["text"]) for o in opts]
        correct = set(q["correct"])
        clens = [len(o["text"]) for o in opts if o["id"] in correct]
        wlens = [len(o["text"]) for o in opts if o["id"] not in correct]
        mean = statistics.mean(lens)

        # Sesgo de longitud: la correcta es la más larga con margen claro
        if qtype != "multiple" and clens and wlens and clens[0] == max(lens) and clens[0] > 1.3 * statistics.mean(wlens):
            pts += 3
            flags.append("correcta es la más larga (>1.3x)")
        if qtype == "multiple" and wlens and statistics.mean(clens) > 1.3 * statistics.mean(wlens):
            pts += 2
            flags.append("correctas más largas que distractores")

        # Heterogeneidad: opciones de largos muy distintos
        cv = statistics.pstdev(lens) / mean if mean else 0
        if cv > 0.45:
            pts += 2
            flags.append(f"opciones heterogéneas (cv={cv:.2f})")

        # Distractores telegráficos (< 60 caracteres)
        short_wrong = sum(1 for l in wlens if l < 60)
        if short_wrong >= 2:
            pts += 2
            flags.append(f"{short_wrong} distractores muy cortos")

        # Solapamiento léxico: la correcta repite más palabras del enunciado
        sw = set(words(stem))
        def overlap(t):
            w = set(words(t))
            return len(w & sw) / max(len(w), 1)
        c_ov = statistics.mean(overlap(o["text"]) for o in opts if o["id"] in correct)
        w_ov = statistics.mean(overlap(o["text"]) for o in opts if o["id"] not in correct) if wlens else 0
        if c_ov > w_ov + 0.15:
            pts += 2
            flags.append(f"correcta repite el enunciado ({c_ov:.2f} vs {w_ov:.2f})")

    if qtype == "matching":
        # Matching servicio ↔ descripción: se resuelve por definición
        short_opts = sum(1 for o in opts if len(o["text"]) < 30)
        if short_opts >= len(opts) - 1:
            pts += 3
            flags.append("matching de nombres de servicio (definiciones)")

    return pts, flags


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--all", action="store_true")
    ap.add_argument("--csv")
    ap.add_argument("--top", type=int, default=40)
    args = ap.parse_args()

    rows = []
    pos = Counter()
    pos_by_domain = {}
    for path in sorted(glob.glob(os.path.join(QDIR, "*.json"))):
        dom = os.path.basename(path)[:-5]
        data = json.load(open(path, encoding="utf-8"))
        c = Counter()
        for q in data["questions"]:
            pts, flags = score_question(q)
            rows.append((pts, dom, q["id"], q["type"], q["question"].split("\n")[0][:90], "; ".join(flags)))
            if q["type"] in ("single", "scenario"):
                c[q["correct"][0]] += 1
                pos[q["correct"][0]] += 1
        pos_by_domain[dom] = c

    rows.sort(key=lambda r: (-r[0], r[1], r[2]))

    print("== Distribución de la respuesta correcta (single/scenario) ==")
    total = sum(pos.values())
    print("  global: " + "  ".join(f"{k.upper()}={v} ({v*100//total}%)" for k, v in sorted(pos.items())))
    for dom, c in pos_by_domain.items():
        t = sum(c.values()) or 1
        print(f"  {dom:24s} " + "  ".join(f"{k.upper()}={v*100//t}%" for k, v in sorted(c.items())))

    print("\n== Puntaje de debilidad (0 = tipo examen, ≥6 = fácil) ==")
    buckets = Counter("fuerte (0-2)" if r[0] <= 2 else "media (3-5)" if r[0] <= 5 else "débil (6+)" for r in rows)
    for k in ("fuerte (0-2)", "media (3-5)", "débil (6+)"):
        print(f"  {k:14s} {buckets[k]:4d}")
    by_dom = {}
    for r in rows:
        by_dom.setdefault(r[1], []).append(r[0])
    for dom, v in by_dom.items():
        weak = sum(1 for x in v if x >= 6)
        print(f"  {dom:24s} media={statistics.mean(v):.1f}  débiles={weak}/{len(v)}")

    show = rows if args.all else rows[: args.top]
    print(f"\n== {'Todas' if args.all else f'Top {args.top} más débiles'} ==")
    for pts, dom, qid, qtype, head, flags in show:
        print(f"  [{pts:2d}] {qid:8s} {qtype:9s} {head}")
        print(f"        {flags}")

    if args.csv:
        with open(args.csv, "w", newline="", encoding="utf-8") as f:
            w = csv.writer(f)
            w.writerow(["score", "domain", "id", "type", "stem", "flags"])
            w.writerows(rows)
        print(f"\nCSV: {args.csv}")


if __name__ == "__main__":
    main()
