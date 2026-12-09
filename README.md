# Cluedo Chat (prototipo)

Prototipo estático (GitHub Pages) de una historia de ficción interactiva que ocurre dentro de un chat grupal.

- **Caso incluido:** `El Faro` (misterio tipo Cluedo)
- **Mecánica:** guion por nodos (beats) + decisiones del usuario + pistas + ritmo configurable
- **Modos:** tiempo realista / rápido (demo) / instantáneo
- **Estado:** se guarda en `localStorage` (puedes reiniciar el caso)

## Ejecutar en local

```bash
python3 -m http.server 8765
```

Abre `http://localhost:8765`.

## Publicar en GitHub Pages

1. Crea un repo nuevo en GitHub y sube este contenido a la rama `main`.
2. En GitHub: **Settings → Pages → Build and deployment**.
3. Source: **Deploy from a branch**.
4. Branch: `main` / folder: `/ (root)`.
5. Guarda y abre la URL que te da GitHub Pages.

## Estructura

- `index.html` — interfaz de chat
- `styles.css` — estilos
- `app.js` — motor (reproduce beats, guarda progreso, ritmo, pistas)
- `stories/el-faro.js` — guion del caso en formato de grafo de nodos
- `config.js` — dirección pública del Worker de IA (sin secretos)
- `worker/` — intermediario con Claude; `worker/src/stories/el-faro.js` es lo que sabe cada personaje

## Cómo editar/crear un caso

Cada caso es un objeto `window.STORY` con:
- `characters`: personajes (`name`, `color`, `initial`)
- `start`: nodo inicial
- `nodes`: nodos con
  - `messages`: mensajes `{ from, text, delay }`
  - `choices`: opciones `{ text, next, clue }` (la respuesta del usuario se muestra automáticamente)
  - `end`: cierre `{ title, text }` (opcional)

Para añadir otro caso, crea `stories/mi-caso.js` y cárgalo en `index.html`.

## Nota

Esto es una demo de ficción. Los personajes y hechos no son reales. El “tiempo realista” está simulado para la demo; un producto real necesitaría un scheduler/backend para notificaciones a horas exactas.

## Modo IA (con Claude)

Además del guion, puedes escribir **preguntas libres** a los personajes. Responden en su papel con Claude (Haiku 5.5). Cada personaje solo sabe lo que sabría en ese punto de la historia, así que no destripan el caso. El guion, las pistas y el final siguen igual.

- La clave de Claude **no** está en la web: la guarda un Worker de Cloudflare que hace de intermediario. Instrucciones en [worker/README.md](./worker/README.md).
- Después, pon la dirección del Worker en [`config.js`](./config.js), o pégala en el botón **IA** de la web junto con la contraseña.
- Sin configurar, el juego funciona exactamente igual que antes.
