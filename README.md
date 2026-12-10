# Cluedo Chat (prototipo)

Prototipo estático (GitHub Pages) de una historia de ficción interactiva que ocurre dentro de un chat grupal.

- **Caso incluido:** `El Faro` (misterio tipo Cluedo)
- **Mecánica:** chat 100% abierto: escribes a quien quieras y los personajes responden con IA (Claude). La historia avanza cuando descubres pistas.
- **Modo IA necesario:** sin el Worker no se puede jugar (ahora mismo no pide contraseña)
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
- `app.js` — motor (reproduce la intro y el final, envía tus preguntas, guarda progreso y pistas)
- `stories/el-faro.js` — intro y final del caso (lo que se ve en el chat)
- `config.js` — dirección pública del Worker de IA (sin secretos)
- `worker/` — intermediario con Claude; `worker/src/stories/el-faro.js` es el "cerebro" del caso: qué sabe cada personaje, qué pistas existen y cuándo puede revelarlas

## Cómo editar/crear un caso

Un caso tiene dos partes:

1. **En la web** (`stories/mi-caso.js`): un objeto `window.STORY` con
   - `characters`: personajes (`name`, `color`, `initial`)
   - `start`: nodo de la intro
   - `nodes`: `intro` y `ending_good`, cada uno con `messages` `{ from, text, delay }`; la intro lleva `system` (aviso final) y el final lleva `end` `{ title, text }`
2. **En el Worker** (`worker/src/stories/mi-caso.js`): la lista de pistas (quién puede revelar cada una, cuáles son clave y cuáles necesitan otras antes) y lo que sabe cada personaje según las pistas que ya tienes. El caso se resuelve cuando aparece la pista de la confesión.

Carga el archivo de la web en `index.html` y registra el del Worker en `worker/src/index.js`.

## Nota

Esto es una demo de ficción. Los personajes y hechos no son reales. El “tiempo realista” está simulado para la demo; un producto real necesitaría un scheduler/backend para notificaciones a horas exactas.

## Modo IA (con Claude)

No hay opciones prefijadas: eliges a quién escribir y preguntas lo que quieras. Responden en su papel con Claude (Haiku 5.5).

- Cada pista la puede revelar solo cierto personaje, y solo si le preguntas bien (por ejemplo, presionando o tranquilizando).
- Hugo solo confiesa cuando ya tienes a los dos testigos. Así no se puede "saltar" el caso.
- Si te atascas, pregunta a la detective Mora: te orienta según lo que ya has descubierto.
- Puedes escribir **a todos** a la vez: el Worker pregunta a cada personaje por separado (cada uno sigue sabiendo solo lo suyo) y contesta quien tenga algo que decir.
- Los mensajes tardan en aparecer según lo largos que sean, como si los escribieran de verdad.
- **Modo pistas** (apagado por defecto, se activa en «?»): avisa en el chat de cada pista nueva. Apagado, las pistas se siguen guardando (hacen avanzar la historia), pero no se anuncian.
- **Bombilla 💡**: da una pista según lo que ya has descubierto (la 1.ª suave, la 2.ª muy clara). Se calcula en la web, sin IA: es instantánea y gratis. Las pistas están en `hints` de `stories/el-faro.js` y no se envían a los personajes.
- **Exportar el chat** (icono de compartir arriba, o al terminar el caso): por correo, «Compartir…» del móvil, descarga .txt o copiar. Incluye horas, pistas descubiertas y pistas pedidas. Para que el correo vaya siempre a una dirección, ponla en `exportEmail` de `config.js` (será pública).

- La clave de Claude **no** está en la web: la guarda un Worker de Cloudflare que hace de intermediario. Instrucciones en [worker/README.md](./worker/README.md).
- Después, pon la dirección del Worker en [`config.js`](./config.js), o pégala en el botón **IA** de la web. La contraseña es opcional (ver [worker/README.md](./worker/README.md)).
- Sin configurar, solo se ve la intro: para jugar hace falta el modo IA.
