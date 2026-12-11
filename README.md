# Cluedo Chat (prototipo)

Prototipo estático (GitHub Pages) de una historia de ficción interactiva que ocurre dentro de un chat grupal.

- **Caso incluido:** `El Faro` (misterio tipo Cluedo), con dos modos de juego:
  - **Chat de grupo** (`index.html`): hablas con Mora y los tres sospechosos a la vez.
  - **Solo con Mora** (`detective.html`): diriges la investigación por chat; el detective solo hace lo que le ordenas y cada cosa lleva su tiempo (ver más abajo).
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
- `detective.html`, `detective.js`, `stories/el-faro-detective.js` — modo «Solo con Mora»
- `config.js` — dirección pública del Worker de IA (sin secretos)
- `worker/` — intermediario con Claude; `worker/src/stories/el-faro.js` es el "cerebro" del caso: qué sabe cada personaje, qué pistas existen y cuándo puede revelarlas
- `worker/src/detective.js` y `worker/src/stories/el-faro-detective.js` — el "cerebro" del modo «Solo con Mora»: lugares, tiempos de viaje, qué se puede examinar y cómo decide Mora qué hacer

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

## Modo «Solo con Mora»

Una conversación entre tú y el detective. **Tú diriges; Mora es tus piernas.**

- Mora **solo hace lo que le ordenas**: ir a un sitio, preguntar algo a alguien o examinar algo. Si la orden no está clara, pregunta. Los interrogatorios son siempre en persona.
- **Todo lleva su tiempo** (en hora del caso): conducir entre lugares (20–60 min), preguntar algo (10 min), examinar (15–30 min). Arriba se ve la hora, qué hace Mora y hasta cuándo.
- Mientras conduce o interroga puedes seguir escribiéndole, pero no sabe nada nuevo hasta que acaba.
- **Límite:** a las 20:00 (hora del caso) el juez archiva el caso. Empiezas a las 08:00 en comisaría.
- **Ritmo ⏱:** cuánto dura la espera de verdad. Realista: 1 h del caso = 1 h real. Normal: 6 min. Rápido: 1 min. Sin esperas: al momento.
- Si cierras la página, el tiempo sigue corriendo: al volver, te encuentras lo que Mora ha hecho mientras tanto.
- **Volver atrás:** toca uno de tus mensajes y pulsa «↩ Volver aquí». La partida vuelve a como estaba justo antes (hora, lugar, pistas, lo que hacía Mora) y tu mensaje vuelve a la caja para escribirlo de otra forma. También sirve después de perder por tiempo. Al exportar el chat se ve cuántas veces has vuelto atrás.
- Mora **solo se mueve si se lo ordenas**: para ir a un sitio tiene que citar las palabras de tu orden («ve a…», «sí», «dale»), y el Worker comprueba que están en tu mensaje. Si no, te ofrece ir y espera.
- Las horas («llego a las 10:35») las calcula el Worker, no Claude, para que siempre cuadren.
- Lugares: comisaría (informe del forense), El Faro (Hugo, cámara del pasillo, puerta de servicio), casa de Lucía y casa de Carmen.

Cómo funciona por dentro:

1. Cuando escribes, la web manda al Worker (`/api/detective`) tu mensaje, la hora del caso, dónde está Mora, qué está haciendo y las pistas.
2. Claude, haciendo de Mora, contesta y dice si empieza una acción. El Worker comprueba que se puede hacer (por ejemplo, que Hugo esté donde está Mora).
3. Si la acción es preguntar a un sospechoso, el Worker se lo pregunta ya: es otra llamada a Claude, con lo que sabe solo ese sospechoso.
4. La web guarda la respuesta y la enseña cuando pasa el tiempo que dura la acción.

Cada mensaje cuesta 1 llamada a Claude, o 2 si Mora interroga a alguien. Los lugares y tiempos están dos veces, en la web y en el Worker. Si cambias unos, cambia los otros.

