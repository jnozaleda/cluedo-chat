# Proxy Cloudflare (para Claude) — Cluedo Chat

Este Worker guarda tu `ANTHROPIC_API_KEY` como secreto y expone `POST /api/chat` para que el frontend (GitHub Pages) pueda usar Claude **sin que tus amigos vean el token**.

## Requisitos
- Node.js instalado
- Cuenta de Cloudflare (ya la tienes)

## Paso a paso (terminal)

1. Entra en la carpeta y instala dependencias:

```bash
cd worker
npm install
```

2. Inicia sesión en Cloudflare (abre el navegador una vez):

```bash
npx wrangler login
```

3. Sube tu token de Claude como **secreto** (NO lo pegues en archivos ni en el chat):

```bash
npx wrangler secret put ANTHROPIC_API_KEY
```
Te pedirá el valor: pégalo ahí en la terminal cuando lo pida. Queda guardado en Cloudflare, no en el repo.

4. (Recomendado) Pon una contraseña para que no lo use cualquiera:

```bash
npx wrangler secret put ACCESS_PASSWORD
```
Elige una contraseña (por ejemplo `faros-2026`). Quien use la web tendrá que escribirla.

5. (Recomendado cuando tengas la URL de Pages) Restringe el origen:

```bash
npx wrangler secret put ALLOWED_ORIGIN
```
Valor ejemplo: `https://TU-USUARIO.github.io` (o la URL exacta de tu Pages).

6. Despliega:

```bash
npx wrangler deploy
```

Al final te dará una URL tipo:
`https://cluedo-chat-proxy.<tu-subdominio>.workers.dev`

## Probarlo

Health check:
```bash
curl https://TU-WORKER.workers.dev/health
```

Prueba de chat (sustituye la URL y la contraseña):
```bash
curl -X POST https://TU-WORKER.workers.dev/api/chat \
  -H 'content-type: application/json' \
  -H 'x-access-password: TU_PASSWORD' \
  -d '{"system":"Responde en una frase.","messages":[{"role":"user","content":"Di hola"}]}'
```

## Conectar el frontend
En la web, configura:
- **Endpoint**: `https://TU-WORKER.workers.dev/api/chat`
- **Contraseña**: la que pusiste en `ACCESS_PASSWORD`

(El frontend guardará esto en `localStorage` del navegador; el token NUNCA va en el frontend.)

## Notas de seguridad / coste
- El token solo vive en Cloudflare como secreto.
- Como el link se comparte, cualquiera que conozca la contraseña consumirá tu crédito de Claude. Pon contraseña y, si puedes, `ALLOWED_ORIGIN` y límites.
- Puedes rotar el token cuando quieras repitiendo el paso 3.
