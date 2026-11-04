"""Helpers para escribir preguntas como datos Python y fusionarlas en el banco JSON.

Uso desde un archivo de dominio:
    from lib import S, M, O, X, write_domain
    QS = [S(...), M(...), ...]
    write_domain("detection", QS)
"""
import json
import os
import string

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
QDIR = os.path.join(ROOT, "frontend", "data", "questions")
LETTERS = string.ascii_lowercase


def _opts(options):
    return [{"id": LETTERS[i], "text": t} for i, t in enumerate(options)]


def _why(why):
    return {k.lower(): v for k, v in why.items()}


def S(id, topic, question, options, correct, explanation, why, reference, type="scenario"):
    """Opción única (4 opciones). correct = letra."""
    return {
        "id": id, "type": type, "topic": topic, "question": question,
        "options": _opts(options), "correct": [correct.lower()],
        "explanation": explanation, "why_wrong": _why(why), "reference": reference,
    }


def M(id, topic, question, options, correct, explanation, why, reference):
    """Respuesta múltiple (5+ opciones). correct = 'ACE'."""
    return {
        "id": id, "type": "multiple", "topic": topic, "question": question,
        "options": _opts(options), "correct": sorted(c.lower() for c in correct),
        "explanation": explanation, "why_wrong": _why(why), "reference": reference,
    }


def O(id, topic, question, steps, explanation, reference, distractor_order=None):
    """Ordering. `steps` en el orden correcto; se guardan barajados de forma fija."""
    n = len(steps)
    order = distractor_order or [(i * 3 + 2) % n for i in range(n)]
    assert sorted(order) == list(range(n)), "distractor_order debe ser una permutación"
    options = [{"id": LETTERS[k], "text": steps[i]} for k, i in enumerate(order)]
    id_of = {i: LETTERS[k] for k, i in enumerate(order)}
    return {
        "id": id, "type": "ordering", "topic": topic, "question": question,
        "options": options, "correct": [id_of[i] for i in range(n)],
        "explanation": explanation, "reference": reference,
    }


def X(id, topic, question, prompts, answers, pairs, explanation, reference):
    """Matching. prompts = textos; answers = textos de respuesta; pairs = 'ACBDE' (respuesta por prompt)."""
    return {
        "id": id, "type": "matching", "topic": topic, "question": question,
        "prompts": [{"id": f"p{i+1}", "text": t} for i, t in enumerate(prompts)],
        "options": _opts(answers),
        "correct": {f"p{i+1}": c.lower() for i, c in enumerate(pairs)},
        "explanation": explanation, "reference": reference,
    }


def validate(q):
    t = q["type"]
    for k in ("id", "type", "topic", "question", "options", "correct", "explanation", "reference"):
        assert q.get(k), f"{q.get('id')}: falta {k}"
    assert q["reference"].startswith("https://"), f"{q['id']}: referencia inválida"
    ids = [o["id"] for o in q["options"]]
    if t in ("single", "scenario"):
        assert len(ids) == 4 and len(q["correct"]) == 1 and q["correct"][0] in ids, q["id"]
    elif t == "multiple":
        assert len(ids) >= 5 and 2 <= len(q["correct"]) < len(ids), q["id"]
        assert all(c in ids for c in q["correct"]), q["id"]
        n = len(q["correct"])
        word = {2: "TWO", 3: "THREE", 4: "FOUR"}[n]
        assert f"(Select {word}.)" in q["question"], f"{q['id']}: el enunciado debe decir (Select {word}.)"
    elif t == "ordering":
        assert 3 <= len(ids) <= 5 and sorted(q["correct"]) == sorted(ids), q["id"]
    elif t == "matching":
        assert 3 <= len(q["prompts"]) <= 7, q["id"]
        assert all(v in ids for v in q["correct"].values()), q["id"]
    else:
        raise AssertionError(f"{q['id']}: tipo {t}")
    if t in ("single", "scenario", "multiple"):
        wrong = set(ids) - set(q["correct"])
        assert set(q.get("why_wrong", {})) == wrong, f"{q['id']}: why_wrong debe cubrir {sorted(wrong)}"


def _move_correct(q, target):
    """Reubica las opciones para que la correcta quede en `target` (índice), remapeando ids y why_wrong."""
    opts = q["options"]
    cur = [o["id"] for o in opts].index(q["correct"][0])
    order = list(range(len(opts)))
    order[cur], order[target] = order[target], order[cur]
    old_ids = [opts[i]["id"] for i in order]
    new_opts = [{"id": LETTERS[k], "text": opts[i]["text"]} for k, i in enumerate(order)]
    remap = {old: LETTERS[k] for k, old in enumerate(old_ids)}
    q["options"] = new_opts
    q["correct"] = [remap[q["correct"][0]]]
    q["why_wrong"] = {remap[k]: v for k, v in q["why_wrong"].items()}
    q["why_wrong"] = dict(sorted(q["why_wrong"].items()))


def balance_positions(questions):
    """Distribuye la respuesta correcta de las single/scenario de forma pareja entre A-D (determinista)."""
    singles = [q for q in questions if q["type"] in ("single", "scenario")]
    for i, q in enumerate(singles):
        target = (i * 3 + len(q["id"]) ) % 4
        _move_correct(q, target)


def write_domain(domain, questions, balance=True):
    if balance:
        balance_positions(questions)
    path = os.path.join(QDIR, f"{domain}.json")
    data = json.load(open(path, encoding="utf-8"))
    seen = set()
    for q in questions:
        validate(q)
        assert q["id"] not in seen, f"ID duplicado {q['id']}"
        seen.add(q["id"])
    data["questions"] = questions
    with open(path, "w", encoding="utf-8") as f:
        f.write(json.dumps(data, ensure_ascii=False, indent=2) + "\n")
    types = {}
    for q in questions:
        k = "single" if q["type"] in ("single", "scenario") else q["type"]
        types[k] = types.get(k, 0) + 1
    pos = {}
    for q in questions:
        if q["type"] in ("single", "scenario"):
            pos[q["correct"][0]] = pos.get(q["correct"][0], 0) + 1
    print(f"{domain}: {len(questions)} preguntas {types} posiciones {dict(sorted(pos.items()))}")
