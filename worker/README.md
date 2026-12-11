# Intermediario para Claude (Cloudflare Worker) — Cluedo Chat

## Para qué sirve

La web está en GitHub Pages, y **todo lo que hay ahí lo puede ver cualquiera**. Si la clave de Claude estuviera en la web, cualquiera podría copiarla y gastar tu crédito.

Por eso hay un intermediario:

```
Web (GitHub Pages)  →  Este Worker (Cloudflare)  →  Claude
  no tiene la clave       guarda la clave en secreto
```

- La web le manda al Worker: "el jugador pregunta esto a Hugo, vamos por tal punto del caso".
- El Worker monta las instrucciones del personaje (están en `src/stories/el-faro.js`), añade la clave y pregunta a Claude.
- Claude responde en el papel del personaje y la respuesta vuelve a la web.

Como las instrucciones del caso viven aquí y no en la web, **el Worker solo sirve para jugar**. Nadie puede usarlo como acceso general a Claude con tu clave.

Modelo: **Claude Haiku 5.5** (`claude-haiku-5-5`). Es el más barato y rápido. Una pregunta cuesta una fracción de céntimo. Para cambiarlo, edita `MODEL` en `src/index.js`.

## Qué necesitas

- Node.js instalado en tu ordenador.
- Una cuenta de Cloudflare (gratis).
- Una clave de API de Claude: créala en https://platform.claude.com, en **Settings → API Keys**. Recomendado: pon un **límite de gasto** en la misma consola.

## Paso a paso (en tu terminal, una sola vez)

1. Entra en la carpeta e instala lo necesario:

```bash
cd worker
npm install
```

2. Inicia sesión en Cloudflare (abre el navegador):

```bash
npx wrangler login
```

3. Guarda la clave de Claude como **secreto**. Te la pedirá en la terminal: pégala ahí. **Nunca la pegues en archivos, en el repo ni en un chat.**

```bash
npx wrangler secret put ANTHROPIC_API_KEY
```

4. (Opcional) Pon una contraseña, para que solo jueguen con IA quienes tú quieras. **Ahora mismo no hay ninguna puesta**: se quitó porque el gasto está limitado a 5 € y solo se comparte con amigos. Si la vuelves a poner, la web la pedirá sola:

```bash
npx wrangler secret put ACCESS_PASSWORD
```

5. Limita el Worker a tu web de GitHub Pages. Cuando te lo pida, escribe `https://jnozaleda.github.io` (sin barra al final):

```bash
npx wrangler secret put ALLOWED_ORIGIN
```

6. Publícalo:

```bash
npx wrangler deploy
```

Al final te dará una dirección como `https://cluedo-chat-proxy.TU-SUBDOMINIO.workers.dev`.

## Conectar la web

Tienes dos opciones:

- **Para todos a la vez (recomendado):** en `config.js`, en la raíz del repo, pon
  `aiEndpoint: "https://cluedo-chat-proxy.TU-SUBDOMINIO.workers.dev/api/chat"`.
  Esa dirección no es secreta. Si hay contraseña, cada jugador la escribe en el botón **IA** (o le pasas el enlace con `?clave=...`).
- **Solo en tu navegador:** en la web, pulsa **IA**, pega la dirección (acabada en `/api/chat`) y la contraseña.

## Comprobar que funciona

```bash
curl https://TU-WORKER.workers.dev/health
```

Debe responder `{"ok":true,...}`. También puedes usar el botón **Probar conexión** del diálogo IA.

## Panel de uso (ver si la gente lo usa)

El Worker puede guardar un registro **anónimo** de uso (aperturas, sesiones, turnos, casos resueltos). No guarda el texto de los mensajes, ni nombres, ni correos, ni IP.

1. Crea la base de datos (una sola vez) y copia el `database_id` que te devuelva:

```bash
npx wrangler d1 create cluedo-chat-db
```

2. Abre `worker/wrangler.toml` y pega ese `database_id` en `database_id = "..."`.

3. Aplica el esquema (crea la tabla):

```bash
npx wrangler d1 execute cluedo-chat-db --remote --file=./schema.sql
```

4. Crea un token privado para ver el panel (elige una frase larga y guárdala):

```bash
npx wrangler secret put ADMIN_TOKEN
```

5. Vuelve a desplegar:

```bash
npx wrangler deploy
```

6. Abre el panel (cambia TU-WORKER y TU_TOKEN):

`https://TU-WORKER.workers.dev/stats?token=TU_TOKEN`

También hay versión JSON: `https://TU-WORKER.workers.dev/api/admin/stats?token=TU_TOKEN&days=30`.

Qué cuenta:
- **Persona** = identificador anónimo aleatorio guardado en el navegador (localStorage).
- **Sesión** = una visita/partida (sessionStorage).
- **Turnos** = mensajes enviados al chat de grupo o a Mora.
- **Resueltos** = partidas que llegaron al final.

## Seguridad y coste

- La clave solo existe en Cloudflare, como secreto. Puedes cambiarla cuando quieras repitiendo el paso 3.
- Quien juegue gasta tu crédito, a precio de Haiku y con preguntas de 500 caracteres como máximo. Sin contraseña, cualquiera con el enlace puede jugar: pon un límite de gasto en la consola de Anthropic. Si quieres cerrarlo, pon contraseña con el paso 4.
- Cada respuesta devuelve `usage` (tokens usados), por si quieres vigilar el gasto.
- El panel `/stats` está protegido por `ADMIN_TOKEN`. No lo compartas.
