# SCS-C03 Study Guide (frontend)

Frontend estático de la plataforma personal de preparación para **AWS Certified Security - Specialty (SCS-C03)**, hosteado en GitHub Pages.

Este repo es **público y no contiene preguntas, teoría ni backend**. Sin sesión, el sitio solo muestra una pantalla de login. Tras iniciar sesión (Amazon Cognito, usuario único con MFA), el navegador descarga el contenido desde un API protegido. El contenido y el backend viven en el repo privado `scs-c03-studyguide-private`.

## Cómo funciona

```
GitHub Pages (este repo)         AWS (repo privado)
index.html, js, css   ─login──►  Cognito managed login (OAuth code + PKCE)
(sin contenido)       ◄─tokens─
                      ─Authorization: id_token─►  API Gateway + Cognito authorizer
                                                    GET /content  → preguntas + teoría
                                                    GET/POST /progress → DynamoDB
```

- `js/auth.js` — login PKCE, tokens en `localStorage`, refresh automático.
- `js/content.js` — descarga `GET /content` una vez por carga de página.
- `js/boot.js` — callback de OAuth → sesión → contenido → inyecta el resto de scripts.
- `js/config.js` — valores públicos del stack (URL del API, dominio de Cognito, client id).

## Configuración

Tras desplegar el backend (ver README del repo privado), copiar a `frontend/js/config.js` los Outputs del stack: `ApiBaseUrl`, `CognitoDomain` y `UserPoolClientId`.

## Desarrollo local

```bash
cd frontend && python3 -m http.server 8000
```

Abrir `http://localhost:8000/` (esa URL está en los callbacks permitidos del app client).

## Deploy

GitHub Action `deploy-pages.yml`: cada push a `main` que toque `frontend/` publica la carpeta `frontend/`.

## Dominios del examen (SCS-C03)

Verificado contra el exam guide oficial de AWS (2026-10-26): https://docs.aws.amazon.com/aws-certification/latest/examguides/security-specialty-03.html

| # | Dominio | Peso |
|---|---------|------|
| 1 | Detection | 16% |
| 2 | Incident Response | 14% |
| 3 | Infrastructure Security | 18% |
| 4 | Identity and Access Management | 20% |
| 5 | Data Protection | 18% |
| 6 | Security Foundations and Governance | 14% |
