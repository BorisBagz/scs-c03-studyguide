# Guía de redacción de preguntas (nivel examen real)

Basada en preguntas reales del SCS-C03. Objetivo: que una pregunta no se pueda responder por coincidencia de palabras clave, sino entendiendo una mecánica concreta.

## Reglas

1. **Una mecánica fina por pregunta.** El núcleo es un detalle semántico, no "qué servicio hace X". Ejemplos: governance vs. compliance, `ForAllValues` con clave ausente, conexiones tracked del security group, Warn vs. Enforce.
2. **Distractores casi correctos.** Cada distractor comparte el 70–80 % de la solución correcta y falla en un solo requisito. No usar servicios que no tienen relación con el problema.
3. **Restricciones explícitas que cierran vías.** "No other policies restrict these actions", "including administrators with full S3 permissions", "the only instance in its subnet". Toda vía alternativa razonable se descarta en el enunciado.
4. **Requisitos negativos.** Lo que no debe pasar es parte de la pregunta: "must remain inaccessible", "without an additional fixed retention period".
5. **Opciones homogéneas.** Misma estructura y largo similar (±30 %). La correcta no es la más larga ni la única que repite términos del enunciado.
6. **Enunciado de 70–150 palabras** en 2–3 párrafos: contexto, requisitos y restricciones, pregunta final con calificador (LEAST operational overhead, MOST secure, FIRST).
7. **`why_wrong` obligatorio** en single/scenario/multiple: una línea por distractor con el requisito concreto que incumple. Si no se puede escribir, el distractor es débil.
8. **Matching y ordering con mecánica**, no servicio ↔ definición. Ejemplo: emparejar requisitos con *el operador de condición* o *el modo de retención* correcto.

## Esquema

```json
{
  "id": "DP-137",
  "type": "scenario",
  "topic": "inmutabilidad-datos",
  "question": "Contexto...\n\nRequisitos y restricciones...\n\nWhich solution meets these requirements?",
  "options": [{ "id": "a", "text": "..." }],
  "correct": ["b"],
  "explanation": "Por qué la correcta cumple cada requisito (español).",
  "why_wrong": { "a": "Requisito que incumple.", "c": "...", "d": "..." },
  "reference": "https://docs.aws.amazon.com/..."
}
```

`why_wrong` es opcional en el esquema (la UI lo muestra si existe) y obligatorio para preguntas nuevas o reescritas.

## Trampas semánticas por dominio (banco de ideas)

- **Detection:** integrity validation (detecta) vs. Object Lock (previene); organization trail vs. trails por cuenta; data events no habilitados por defecto; agregación regional de Security Hub.
- **Incident Response:** conexiones tracked vs. NACL stateless; volatilidad (memoria, instance store) vs. snapshot; CreateImage reinicia por defecto; orden contención → preservación → erradicación.
- **Infrastructure Security:** reglas de WAF por prioridad y acción terminante; Shield Advanced vs. Standard; security group referenciado entre VPCs; endpoints con endpoint policy vs. bucket policy `aws:SourceVpce`.
- **IAM:** AND dentro de un bloque de condición vs. OR entre statements; `IfExists`; `ForAllValues`/`ForAnyValue` con claves multivalor; SCP/RCP no otorgan permisos; permission boundaries vs. session policies; `aws:PrincipalOrgID` vs. `aws:PrincipalOrgPaths` vs. `aws:ResourceOrgPaths`.
- **Data Protection:** retención compliance (no se acorta) vs. governance (bypass) vs. legal hold (sin fecha, removible); key policy vs. grants vs. IAM; claves multi-Region (mismo key material, recursos independientes); claves importadas (sin rotación automática).
- **Governance:** SCP no aplica a la cuenta de administración; Warn vs. Enforce en controles; delegated administrator vs. management account; StackSets service-managed con auto-deployment.

## Auditoría

`python3 scripts/audit_questions.py` puntúa señales de debilidad (0 = tipo examen, ≥6 = fácil). Calibración: las preguntas reales de referencia sacan 0–2. Usar `--csv` para priorizar la reescritura.

## Flujo de trabajo

El banco se genera desde `scripts/bank/<dominio>.py` (datos Python, más fáciles de revisar que JSON escapado). No edites los JSON a mano.

```
python3 scripts/bank/detection.py          # valida y escribe frontend/data/questions/detection.json
python3 scripts/audit_questions.py         # auditoría de dificultad
```

`scripts/bank/lib.py` valida el esquema (4 opciones en single, `(Select N.)` en multiple, `why_wrong` para cada distractor, referencia https) y reparte la posición de la respuesta correcta entre A–D de forma determinista. Las referencias se verificaron contra docs.aws.amazon.com detectando redirecciones (una página inexistente redirige a la raíz de la guía con HTTP 200).

## Orden de opciones en la app

El orden de las preguntas y el de las opciones se barajan en cada intento (`QuizEngine.shuffleOptions` en `frontend/js/quiz.js`). Las letras se reasignan según la posición mostrada y `correct` y `why_wrong` se reescriben, así que **el texto de las preguntas no debe citar letras** ("la opción B", "A y C"). En el simulacro la semilla se guarda (`shuffleSeed`), de modo que el orden es estable al retomarlo. Ordering y matching no cambian.
