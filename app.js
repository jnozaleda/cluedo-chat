(() => {
  const story = window.STORY;
  if (!story) return;

  const messagesEl = document.getElementById("messages");
  const choicesEl = document.getElementById("choices");
  const cluesEl = document.getElementById("clues");
  const typingEl = document.getElementById("typing");
  const typingNameEl = document.getElementById("typingName");
  const statusTextEl = document.getElementById("statusText");
  const statusWrap = document.querySelector(".composer-status");
  const composerHintEl = document.getElementById("composerHint");
  const casePreviewEl = document.getElementById("casePreview");
  const caseBadgeEl = document.getElementById("caseBadge");
  const caseTimeEl = document.getElementById("caseTime");
  const speedSelect = document.getElementById("speedSelect");
  const restartBtn = document.getElementById("restartBtn");
  const chatBody = document.getElementById("chatBody");
  const chatSubtitle = document.getElementById("chatSubtitle");
  const askForm = document.getElementById("askForm");
  const askTarget = document.getElementById("askTarget");
  const askChips = document.getElementById("askChips");
  const hintBtn = document.getElementById("hintBtn");
  const exportBtn = document.getElementById("exportBtn");
  const exportDialog = document.getElementById("exportDialog");
  const exportStatus = document.getElementById("exportStatus");
  const exportShareBtn = document.getElementById("exportShare");
  const askInput = document.getElementById("askInput");
  const askSend = document.getElementById("askSend");
  const askError = document.getElementById("askError");
  const aiBtn = document.getElementById("aiBtn");
  const aiBtnText = document.getElementById("aiBtnText");
  const aiDialog = document.getElementById("aiDialog");
  const aiDialogForm = document.getElementById("aiDialogForm");
  const aiEndpointInput = document.getElementById("aiEndpoint");
  const aiPasswordInput = document.getElementById("aiPassword");
  const aiDialogStatus = document.getElementById("aiDialogStatus");
  const aiTestBtn = document.getElementById("aiTest");
  const aiOffBtn = document.getElementById("aiOff");
  const helpBtn = document.getElementById("helpBtn");
  const helpDialog = document.getElementById("helpDialog");
  const helpForm = document.getElementById("helpForm");
  const helpPasswordField = document.getElementById("helpPasswordField");
  const helpPassword = document.getElementById("helpPassword");
  const HELP_SEEN_KEY = "cluedo-chat-help-seen";
  const hintsToggle = document.getElementById("hintsToggle");
  // Modo pistas: si está activo, cada pista nueva sale como aviso en el chat.
  // Apagado por defecto. (Las pistas se guardan igual: hacen avanzar la historia.)
  const HINTS_KEY = "cluedo-chat-hints";

  // v2: modo 100% abierto (las partidas guardadas del modo con botones no sirven).
  const STORAGE_KEY = "cluedo-chat-v2";
  // perChar = milisegundos por letra al "escribir": un "vale" sale enseguida,
  // un párrafo tarda más. minType/maxType ponen un suelo y un techo.
  const SPEEDS = {
    real: { factor: 1, minDelay: 900, perChar: 55, minType: 1200, maxType: 9000 },
    fast: { factor: 0.15, minDelay: 350, perChar: 18, minType: 600, maxType: 3000 },
    instant: { factor: 0, minDelay: 0, perChar: 0, minType: 0, maxType: 0 }
  };
  const GROUP_ID = "todos";

  // Ajustes del modo IA: se guardan aparte para que "Reiniciar" no los borre.
  const AI_STORAGE_KEY = "cluedo-chat-ai";
  const AI_TIMEOUT_MS = 30000;
  const CONFIG = window.CLUEDO_CONFIG || {};
  const CLIENT_ID_KEY = "cluedo-chat-client-id";
  const SESSION_ID_KEY = "cluedo-chat-session-v2";

  function randomId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return "r" + Math.random().toString(36).slice(2) + Date.now().toString(36);
  }
  function getClientId() {
    try {
      let id = localStorage.getItem(CLIENT_ID_KEY);
      if (!id) { id = randomId(); localStorage.setItem(CLIENT_ID_KEY, id); }
      return id;
    } catch { return randomId(); }
  }
  function getSessionId() {
    try {
      let id = sessionStorage.getItem(SESSION_ID_KEY);
      if (!id) { id = randomId(); sessionStorage.setItem(SESSION_ID_KEY, id); }
      return id;
    } catch { return randomId(); }
  }
  const clientId = getClientId();
  const sessionId = getSessionId();

  function trackEvent(kind, meta) {
    try {
      const aiCfg = (typeof ai !== "undefined" && ai) ? ai : {};
      const endpoint = aiCfg.endpoint || CONFIG.aiEndpoint || "";
      if (!endpoint || !/^https?:\/\//.test(endpoint)) return;
      const payload = JSON.stringify({
        story: story.id,
        kind,
        mode: "group",
        clientId,
        sessionId,
        clues: (typeof state !== "undefined" && state && state.clues) ? state.clues.length : 0,
        ...(meta || {})
      });
      const headers = { "content-type": "application/json" };
      if (aiCfg.password) headers["x-access-password"] = aiCfg.password;
      fetch(endpoint.replace(/\/api\/chat\/?$/, "/api/event"), {
        method: "POST",
        headers,
        body: payload,
        keepalive: true
      }).catch(() => {});
    } catch {
      // nunca romper el juego por analítica
    }
  }

  let state = loadState();
  let timers = [];
  let playing = false;
  let ai = loadAi();
  let showHints = false;
  try {
    showHints = localStorage.getItem(HINTS_KEY) === "1";
  } catch {
    showHints = false;
  }
  takePasswordFromLink();
  let aiBusy = false;
  let aiController = null;

  function defaultState() {
    return {
      nodeId: story.start,
      msgIndex: 0,
      history: [],
      clues: [],
      hintLevels: {},
      seen: [],
      speed: "fast",
      finished: false,
      clock: Date.parse("2026-12-09T21:00:00")
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      const loaded = { ...defaultState(), ...parsed };
      if (!story.nodes[loaded.nodeId]) return defaultState();
      if (!Array.isArray(loaded.clues)) loaded.clues = [];
      if (!loaded.hintLevels || typeof loaded.hintLevels !== "object") loaded.hintLevels = {};
      return loaded;
    } catch {
      return defaultState();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore storage errors (private mode/quota)
    }
  }

  function clearTimers() {
    timers.forEach((t) => clearTimeout(t));
    timers = [];
  }

  function wait(ms) {
    return new Promise((resolve) => {
      const t = setTimeout(resolve, ms);
      timers.push(t);
    });
  }

  function speedCfg() {
    return SPEEDS[state.speed] || SPEEDS.fast;
  }

  function formatTime(ts) {
    const d = new Date(ts);
    return d.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
  }

  function scrollToBottom(smooth) {
    const behavior = smooth && speedCfg().factor !== 0 ? "smooth" : "auto";
    stickToBottom = true;
    requestAnimationFrame(() => {
      chatBody.scrollTo({ top: chatBody.scrollHeight, behavior });
    });
  }

  // Si estás viendo el final del chat, se queda pegado al final aunque cambie
  // el tamaño (aparece el teclado del móvil, cambia la zona de abajo...).
  let stickToBottom = true;
  chatBody.addEventListener(
    "scroll",
    () => {
      stickToBottom = chatBody.scrollHeight - chatBody.clientHeight - chatBody.scrollTop < 60;
    },
    { passive: true }
  );
  if (typeof ResizeObserver === "function") {
    new ResizeObserver(() => {
      if (stickToBottom) chatBody.scrollTop = chatBody.scrollHeight;
    }).observe(chatBody);
  }

  function setStatus(text, live) {
    statusTextEl.textContent = text;
    statusWrap.classList.toggle("live", !!live);
  }

  function showTyping(name, label) {
    typingNameEl.textContent = label || (name ? `${name} está escribiendo` : "");
    typingEl.classList.toggle("visible", !!(name || label));
    if (name || label) scrollToBottom(true);
  }

  function renderClues() {
    cluesEl.innerHTML = "";
    if (!state.clues.length) {
      const li = document.createElement("li");
      li.className = "clue-empty";
      li.textContent = "Aún no has recogido pistas.";
      cluesEl.appendChild(li);
      return;
    }
    state.clues.forEach((clue) => {
      const li = document.createElement("li");
      li.className = "clue" + (clue.key ? " key" : "");
      li.textContent = clue.text;
      cluesEl.appendChild(li);
    });
  }

  // Avisos de "Nueva pista" / "Pista clave" (las partidas antiguas no llevan la marca).
  function isClueEntry(entry) {
    return !!(entry && entry.type === "system" &&
      (entry.clue || /^(Nueva pista|Pista clave):/.test(entry.text || "")));
  }

  function renderMessage(entry) {
    if (isClueEntry(entry) && !showHints) return;
    const char = story.characters[entry.from] || { name: entry.from, color: "#888", initial: "?" };
    const mine = entry.from === "yo";

    if (entry.type === "system") {
      const sys = document.createElement("div");
      sys.className = entry.hint ? "system-event hint" : "system-event";
      sys.textContent = entry.text;
      messagesEl.appendChild(sys);
      return;
    }

    // Mensajes seguidos de la misma persona: se agrupan (sin repetir nombre ni avatar).
    const prev = messagesEl.lastElementChild;
    const continued = !!(prev && prev.classList.contains("message") && prev.dataset.from === entry.from);

    const row = document.createElement("div");
    row.className = `message ${mine ? "mine" : "theirs"}${continued ? " cont" : ""}`;
    row.dataset.from = entry.from;

    if (!mine) {
      const av = document.createElement("div");
      av.className = "msg-avatar";
      av.style.background = char.color;
      av.textContent = char.initial;
      av.setAttribute("aria-hidden", "true");
      row.appendChild(av);
    }

    const bubble = document.createElement("div");
    bubble.className = "bubble";

    if (!mine && !continued) {
      const name = document.createElement("span");
      name.className = "msg-name";
      name.style.color = char.color;
      name.textContent = char.name;
      bubble.appendChild(name);
    }

    // La hora va en la esquina de la burbuja. Un hueco invisible al final del
    // texto le reserva sitio en la última línea (y solo salta de línea si no cabe).
    const text = document.createElement("p");
    text.className = "msg-text";
    text.textContent = entry.text;
    const spacer = document.createElement("span");
    spacer.className = "msg-time-spacer";
    spacer.setAttribute("aria-hidden", "true");
    text.appendChild(spacer);
    bubble.appendChild(text);

    const time = document.createElement("span");
    time.className = "msg-time";
    time.textContent = formatTime(entry.ts);
    bubble.appendChild(time);

    row.appendChild(bubble);
    messagesEl.appendChild(row);
  }

  function renderHistory() {
    messagesEl.innerHTML = "";
    state.history.forEach(renderMessage);
    scrollToBottom(false);
  }

  // Añade las pistas nuevas que devuelve el Worker y las avisa en el chat
  // (en el móvil el panel de pistas no se ve).
  function addClues(list) {
    if (!Array.isArray(list)) return;
    list.forEach((clue) => {
      if (!clue || !clue.id || state.clues.some((c) => c.id === clue.id)) return;
      state.clues.push({ id: clue.id, text: clue.text, key: !!clue.key });
      addSystem(`${clue.key ? "Pista clave" : "Nueva pista"}: ${clue.text}`, { clue: true });
    });
    saveState();
    renderClues();
  }

  function pushMessage(entry) {
    state.history.push(entry);
    state.clock = entry.ts;
    saveState();
    renderMessage(entry);
    if (isClueEntry(entry) && !showHints) return; // oculto: ni vista previa ni scroll
    const char = story.characters[entry.from];
    if (entry.text) {
      casePreviewEl.textContent = (char ? `${char.name}: ${entry.text}` : entry.text).slice(0, 72);
    }
    caseTimeEl.textContent = formatTime(entry.ts);
    scrollToBottom(true);
  }

  function addSystem(text, extra) {
    const entry = { type: "system", text, ts: state.clock + 1000, ...(extra || {}) };
    pushMessage(entry);
  }

  // Zona de abajo: caja para escribir (o botón de reiniciar si el caso está cerrado).
  function renderComposer() {
    choicesEl.innerHTML = "";
    if (state.finished) {
      updateAskRow(false);
      composerHintEl.textContent = "Caso cerrado. Puedes reiniciarlo y jugar de otra forma.";
      const btn = document.createElement("button");
      btn.className = "choice-btn";
      btn.type = "button";
      btn.textContent = "Reiniciar caso";
      btn.addEventListener("click", restart);
      choicesEl.appendChild(btn);
      const exp = document.createElement("button");
      exp.className = "choice-btn";
      exp.type = "button";
      exp.textContent = "Exportar el chat";
      exp.addEventListener("click", openExport);
      choicesEl.appendChild(exp);
      return;
    }
    updateAskRow(isWaitingForUser());
  }

  // Cuánto tarda alguien en escribir este texto.
  function typingTime(text) {
    const cfg = speedCfg();
    if (cfg.factor === 0) return 0;
    const ms = String(text || "").length * cfg.perChar;
    return Math.min(cfg.maxType, Math.max(cfg.minType, ms));
  }

  function computeDelay(baseDelay) {
    const cfg = speedCfg();
    if (cfg.factor === 0) return 0;
    return Math.max(cfg.minDelay, Math.round(baseDelay * cfg.factor));
  }

  async function playNode(nodeId, fromIndex) {
    const node = story.nodes[nodeId];
    if (!node) return;
    playing = true;
    setStatus("en línea", true);
    updateAskRow(false);

    const startIndex = fromIndex || 0;
    for (let i = startIndex; i < (node.messages || []).length; i += 1) {
      state.nodeId = nodeId;
      state.msgIndex = i;
      saveState();

      const msg = node.messages[i];
      const char = story.characters[msg.from] || { name: msg.from };
      const isMine = msg.from === "yo";
      if (!isMine && speedCfg().factor !== 0) {
        // Primero una pausa (lee y piensa), luego "escribiendo…" el tiempo
        // que le llevaría teclear ese mensaje.
        setStatus(`${char.name} está en línea`, true);
        await wait(computeDelay(msg.delay || 900));
        showTyping(char.name);
        await wait(typingTime(msg.text));
      }

      if (isMine) {
        // small pause for readability
        if (speedCfg().factor !== 0) await wait(180);
      }

      showTyping(null);
      const ts = (state.history.length ? state.clock : state.clock) + (isMine ? 30 * 1000 : 2 * 60 * 1000);
      pushMessage({ from: msg.from, text: msg.text, ts });

      const gap = isMine ? computeDelay(300) : computeDelay(500);
      if (gap > 0) await wait(gap);
    }

    state.msgIndex = (node.messages || []).length;
    saveState();

    if (node.end) {
      state.finished = true;
      saveState();
      addSystem(`Fin: ${node.end.title}. ${node.end.text}`);
      setStatus("caso cerrado", false);
      caseBadgeEl.textContent = "";
      caseBadgeEl.classList.add("hidden");
      playing = false;
      renderComposer();
      return;
    }

    if (node.system && fromIndex !== (node.messages || []).length) {
      addSystem(node.system);
    }

    playing = false;
    caseBadgeEl.textContent = "1";
    caseBadgeEl.classList.remove("hidden");
    setStatus("esperando tu respuesta", false);
    renderComposer();
  }

  function restart() {
    clearTimers();
    playing = false;
    runId += 1;
    aiBusy = false;
    if (aiController) aiController.abort();
    state = defaultState();
    state.speed = speedSelect.value || "fast";
    saveState();
    renderHistory();
    renderClues();
    choicesEl.innerHTML = "";
    caseBadgeEl.textContent = "1";
    caseBadgeEl.classList.remove("hidden");
    casePreviewEl.textContent = "El detective Mora te ha añadido al grupo…";
    caseTimeEl.textContent = "ahora";
    setStatus("en línea", true);
    playNode(state.nodeId, 0);
  }

  function hydrate() {
    speedSelect.value = state.speed || "fast";
    chatSubtitle.textContent = story.subtitle;
    renderClues();
    renderHistory();

    if (!state.history.length) {
      casePreviewEl.textContent = "El detective Mora te ha añadido al grupo…";
      caseTimeEl.textContent = "ahora";
      caseBadgeEl.textContent = "1";
      if (!helpSeen()) {
        // Primera visita: primero la explicación, luego empieza la intro.
        openHelp(() => playNode(state.nodeId, 0));
      } else {
        playNode(state.nodeId, 0);
      }
      return;
    }

    const last = state.history[state.history.length - 1];
    if (last) {
      const char = story.characters[last.from];
      casePreviewEl.textContent = (char ? `${char.name}: ${last.text}` : last.text).slice(0, 72);
      caseTimeEl.textContent = formatTime(last.ts);
    }

    const node = story.nodes[state.nodeId];
    if (state.finished) {
      setStatus("caso cerrado", false);
      caseBadgeEl.textContent = "";
      caseBadgeEl.classList.add("hidden");
      renderComposer();
      return;
    }

    // Resume: if mid-node, continue remaining messages; if at end of node, show choices.
    const total = (node && node.messages ? node.messages.length : 0);
    if (state.msgIndex < total) {
      caseBadgeEl.textContent = "";
      caseBadgeEl.classList.add("hidden");
      playNode(state.nodeId, state.msgIndex);
    } else {
      setStatus("esperando tu respuesta", false);
      caseBadgeEl.textContent = "1";
      caseBadgeEl.classList.remove("hidden");
      renderComposer();
    }
  }


  // ---------------------------------------------------------------------
  // Modo IA: preguntas libres a los personajes (Claude, vía el Worker).
  // La web NUNCA tiene la clave de Claude: solo el enlace del Worker y,
  // si hay, la contraseña compartida.
  // ---------------------------------------------------------------------

  function loadAi() {
    let saved = {};
    try {
      saved = JSON.parse(localStorage.getItem(AI_STORAGE_KEY) || "{}") || {};
    } catch {
      saved = {};
    }
    return {
      endpoint: typeof saved.endpoint === "string" ? saved.endpoint : (CONFIG.aiEndpoint || ""),
      password: typeof saved.password === "string" ? saved.password : "",
      off: !!saved.off,
      needsPassword: !!saved.needsPassword
    };
  }

  // Enlace con la contraseña incluida (…/?clave=XXXX): se guarda y se quita
  // de la barra de direcciones, para que el jugador no tenga que escribirla.
  function takePasswordFromLink() {
    try {
      const url = new URL(window.location.href);
      const fromHash = new URLSearchParams(url.hash.replace(/^#/, ""));
      const clave = url.searchParams.get("clave") || fromHash.get("clave");
      if (!clave) return;
      ai.password = clave;
      ai.off = false;
      saveAi();
      url.searchParams.delete("clave");
      if (fromHash.has("clave")) url.hash = "";
      history.replaceState(null, "", url.toString());
    } catch {
      // ignore
    }
  }

  function saveAi() {
    try {
      localStorage.setItem(AI_STORAGE_KEY, JSON.stringify(ai));
    } catch {
      // ignore
    }
  }

  function aiEnabled() {
    return !ai.off && /^https?:\/\//.test(ai.endpoint || "");
  }

  function renderAiButton() {
    const on = aiEnabled();
    aiBtn.classList.toggle("on", on);
    aiBtnText.innerHTML = on ? 'IA<span class="ai-btn-extra"> activa</span>' : "IA";
  }

  function shortName(c) {
    return c.name.replace(/^Detective\s+/, "");
  }

  // Destinatarios posibles: "Todos" + cada personaje.
  function targets() {
    const list = [[GROUP_ID, { name: "Todos", initial: "", color: "#2f5f5a", group: true }]];
    Object.entries(story.characters).forEach(([id, c]) => {
      if (id !== "yo") list.push([id, c]);
    });
    return list;
  }

  function targetInfo(id) {
    const found = targets().find(([tid]) => tid === id);
    return found ? found[1] : null;
  }

  // Fila "Para:": un botón con la cara de cada personaje. El marcado es a
  // quien va tu mensaje.
  function populateAskTargets() {
    askChips.innerHTML = "";
    targets().forEach(([id, c]) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ask-chip";
      btn.dataset.id = id;
      btn.style.setProperty("--c", c.color);
      const av = document.createElement("span");
      av.className = "ask-chip-av";
      if (c.group) {
        av.innerHTML =
          '<svg viewBox="0 0 24 24" width="14" height="14"><path fill="currentColor" d="M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm7 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM2 19c0-3 3.1-5.5 7-5.5s7 2.5 7 5.5v1H2v-1Zm15.5 1v-1c0-1.7-.7-3.2-1.9-4.4 3.1.2 6.4 1.9 6.4 4.4v1h-4.5Z"/></svg>';
      } else {
        av.textContent = c.initial;
      }
      av.setAttribute("aria-hidden", "true");
      btn.appendChild(av);
      btn.appendChild(document.createTextNode(shortName(c)));
      btn.addEventListener("click", () => {
        setTarget(id);
        askInput.focus();
      });
      askChips.appendChild(btn);
    });
    setTarget(askTarget.value || GROUP_ID);
  }

  function setTarget(id) {
    if (!targetInfo(id)) return;
    askTarget.value = id;
    askChips.querySelectorAll(".ask-chip").forEach((b) => {
      b.setAttribute("aria-pressed", b.dataset.id === id ? "true" : "false");
    });
    updatePlaceholder();
  }

  // "@Hugo ¿dónde estabas?": si escribes la mención a mano, también vale.
  function takeMention(text) {
    const m = text.match(/^@\s*([\p{L}]+)[\s,:]*/u);
    if (!m) return text;
    const norm = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const want = norm(m[1]);
    const found = targets().find(([, c]) => norm(shortName(c)) === want);
    if (!found) return text;
    setTarget(found[0]);
    return text.slice(m[0].length).trim();
  }

  function setAskError(text) {
    askError.textContent = text || "";
    askError.hidden = !text;
  }

  // Muestra la caja para escribir solo cuando el juego espera tu mensaje.
  function updateAskRow(waitingForUser) {
    const show = aiEnabled() && waitingForUser;
    askForm.hidden = !show;
    if (!show) setAskError("");
    // Mientras contestan puedes ir escribiendo; solo se bloquea "Enviar".
    // (Desactivar la caja cerraría el teclado del móvil.)
    askSend.disabled = aiBusy;
    if (waitingForUser && !aiEnabled()) {
      composerHintEl.textContent = "Activa el modo IA (botón «IA») para jugar.";
    } else if (show && !aiBusy) {
      composerHintEl.textContent = "Escribe a quien quieras del grupo…";
    }
    updatePlaceholder();
  }

  function updatePlaceholder() {
    const c = targetInfo(askTarget.value);
    askInput.placeholder = !c
      ? "Escribe tu mensaje…"
      : c.group
        ? "Mensaje para todo el grupo…"
        : `Mensaje para ${shortName(c)}…`;
  }

  function isWaitingForUser() {
    const node = story.nodes[state.nodeId];
    return !!(
      !playing &&
      !aiBusy &&
      !state.finished &&
      node &&
      !node.end &&
      state.msgIndex >= (node.messages || []).length
    );
  }

  function transcriptForAi() {
    // Las pistas del botón 💡 son para ti, no para los personajes.
    return state.history.filter((e) => !e.hint).slice(-40).map((e) =>
      e.type === "system" ? { from: "sistema", text: e.text } : { from: e.from, text: e.text }
    );
  }

  // Cada "Reiniciar" cambia este número: si llega una respuesta de antes, se ignora.
  let runId = 0;

  async function askCharacter(event) {
    event.preventDefault();
    if (aiBusy || playing || !aiEnabled()) return;
    const question = takeMention(askInput.value.trim());
    if (!question) return;
    const targetId = askTarget.value;
    const target = targetInfo(targetId);
    if (!target) return;
    const toGroup = !!target.group;
    const myRun = runId;

    setAskError("");
    const transcript = transcriptForAi(); // el chat ANTES de tu pregunta
    const sentText = toGroup ? question : `@${target.name} ${question}`;
    pushMessage({ from: "yo", text: sentText, to: targetId, ts: state.clock + 30 * 1000 });
    askInput.value = "";

    aiBusy = true;
    updateAskRow(true);
    if (toGroup) {
      setStatus("en línea", true);
      showTyping(null, "Alguien está escribiendo");
      composerHintEl.textContent = "Esperando al grupo…";
    } else {
      setStatus(`${target.name} está en línea`, true);
      showTyping(target.name);
      composerHintEl.textContent = `Esperando a ${target.name}…`;
    }

    const sentAt = Date.now();
    aiController = new AbortController();
    const timeout = setTimeout(() => aiController && aiController.abort(), AI_TIMEOUT_MS);
    let failed = "";
    let data = null;
    try {
      const headers = { "content-type": "application/json" };
      if (ai.password) headers["x-access-password"] = ai.password;
      const res = await fetch(ai.endpoint, {
        method: "POST",
        headers,
        signal: aiController.signal,
        body: JSON.stringify({
          story: story.id,
          character: targetId,
          discovered: state.clues.map((c) => c.id),
          question,
          transcript,
          clientId,
          sessionId
        })
      });
      data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 401) {
          // El Worker tiene contraseña (ahora mismo no la tiene, pero se puede volver a poner).
          ai.needsPassword = true;
          saveAi();
          failed = ai.password ? "Contraseña incorrecta. Revísala en el botón «IA»." : "Este juego necesita contraseña. Escríbela en el botón «IA».";
          openAiDialog(failed);
        } else {
          failed = data.error || `El Worker respondió con un error (${res.status}).`;
        }
      }
    } catch (err) {
      failed =
        err && err.name === "AbortError"
          ? "No hubo respuesta a tiempo. Prueba otra vez."
          : "No se pudo conectar con el Worker. Revisa el enlace en el botón «IA».";
    } finally {
      clearTimeout(timeout);
      aiController = null;
    }
    if (myRun !== runId) return; // se reinició el caso mientras tanto

    let solved = false;
    if (!failed) {
      // Las respuestas que han llegado (una, o varias si era para todos).
      const replies = toGroup
        ? (Array.isArray(data.replies) ? data.replies : []).filter((r) => r && r.text && story.characters[r.character])
        : data.text && !data.refused
          ? [{ character: targetId, text: data.text, clues: data.clues }]
          : [];

      for (let i = 0; i < replies.length; i += 1) {
        const r = replies[i];
        const who = story.characters[r.character];
        // Parece que escriben de verdad: cuanto más largo el mensaje, más tarda.
        // La espera de la respuesta ya cuenta como tiempo escribiendo.
        let typing = typingTime(r.text);
        if (i === 0) {
          typing = Math.max(0, typing - (Date.now() - sentAt));
        } else {
          await wait(computeDelay(700));
          if (myRun !== runId) return;
        }
        setStatus(`${who.name} está en línea`, true);
        showTyping(who.name);
        if (typing > 0) await wait(typing);
        if (myRun !== runId) return;
        showTyping(null);
        pushMessage({ from: r.character, text: r.text, ts: state.clock + 60 * 1000, ai: true });
        addClues(r.clues);
      }
      if (!replies.length) {
        addSystem(toGroup ? "Nadie ha contestado. Prueba a escribir a alguien en concreto." : `${target.name} no ha contestado a eso.`);
      }
      solved = !!data.solved;
    }

    aiBusy = false;
    showTyping(null);

    if (!failed && solved && !state.finished) {
      trackEvent("solve", { result: "solved" });
    }

    if (failed) {
      // Si falla, quitamos tu mensaje del chat y lo devolvemos a la caja.
      const last = state.history[state.history.length - 1];
      if (last && last.from === "yo" && last.text === sentText) {
        state.history.pop();
        saveState();
        renderHistory();
        const prev = state.history[state.history.length - 1];
        if (prev) {
          const prevChar = story.characters[prev.from];
          casePreviewEl.textContent = (prevChar ? `${prevChar.name}: ${prev.text}` : prev.text).slice(0, 72);
          caseTimeEl.textContent = formatTime(prev.ts);
        }
      }
      if (!askInput.value.trim()) askInput.value = question;
      setAskError(failed);
    }

    if (solved) {
      // Hugo ha confesado: Mora cierra el caso.
      state.nodeId = "ending_good";
      state.msgIndex = 0;
      saveState();
      playNode("ending_good", 0);
      return;
    }

    const waiting = isWaitingForUser();
    setStatus(waiting ? "esperando tu respuesta" : "en línea", !waiting);
    updateAskRow(waiting);
  }

  function openAiDialog(message) {
    aiEndpointInput.value = ai.endpoint || "";
    // Si el enlace ya viene configurado, no hace falta enseñarlo al jugador.
    document.getElementById("aiEndpointField").hidden =
      !!CONFIG.aiEndpoint && ai.endpoint === CONFIG.aiEndpoint;
    aiPasswordInput.value = ai.password || "";
    aiDialogStatus.textContent =
      typeof message === "string"
        ? message
        : aiEnabled()
          ? "El modo IA está activo."
          : "Pega el enlace del Worker (termina en /api/chat).";
    if (typeof aiDialog.showModal === "function") aiDialog.showModal();
  }

  async function testAiConnection() {
    const endpoint = aiEndpointInput.value.trim();
    if (!/^https?:\/\//.test(endpoint)) {
      aiDialogStatus.textContent = "El enlace debe empezar por https://";
      return;
    }
    aiDialogStatus.textContent = "Probando…";
    try {
      const healthUrl = endpoint.replace(/\/api\/chat\/?$/, "") + "/health";
      const res = await fetch(healthUrl);
      const data = await res.json();
      aiDialogStatus.textContent = data && data.ok
        ? "Conexión correcta con el Worker. (La contraseña se comprueba al hacer la primera pregunta.)"
        : "El enlace responde, pero no parece el Worker de Cluedo Chat.";
    } catch {
      aiDialogStatus.textContent = "No se pudo conectar. Revisa el enlace.";
    }
  }

  // ---------------------------------------------------------------------
  // "Cómo se juega": se abre sola la primera vez y con el botón "?".
  // ---------------------------------------------------------------------
  let afterHelp = null;

  function helpSeen() {
    try {
      return localStorage.getItem(HELP_SEEN_KEY) === "1";
    } catch {
      return false;
    }
  }

  function openHelp(then) {
    afterHelp = typeof then === "function" ? then : null;
    // Solo se pide si el Worker la ha exigido alguna vez (ahora no tiene).
    const needsPassword = aiEnabled() && !!ai.needsPassword && !ai.password;
    helpPasswordField.hidden = !needsPassword;
    helpPassword.value = "";
    if (typeof helpDialog.showModal === "function") {
      helpDialog.showModal();
    } else {
      finishHelp();
    }
  }

  function finishHelp() {
    try {
      localStorage.setItem(HELP_SEEN_KEY, "1");
    } catch {
      // ignore
    }
    const pw = helpPassword.value.trim();
    if (pw) {
      ai.password = pw;
      ai.off = false;
      saveAi();
      renderAiButton();
      updateAskRow(isWaitingForUser());
    }
    const then = afterHelp;
    afterHelp = null;
    if (then) then();
  }

  helpBtn.addEventListener("click", () => openHelp());
  hintsToggle.checked = showHints;
  hintsToggle.addEventListener("change", () => {
    showHints = hintsToggle.checked;
    try {
      localStorage.setItem(HINTS_KEY, showHints ? "1" : "0");
    } catch {
      // ignore
    }
    renderHistory(); // aparecen (o se esconden) también las pistas ya descubiertas
  });
  helpDialog.addEventListener("close", finishHelp);

  populateAskTargets();
  renderAiButton();
  askForm.addEventListener("submit", askCharacter);
  // Botón 💡: pista según lo que ya has descubierto. Cada vez que la pides en
  // la misma etapa es más clara.
  function giveHint() {
    const found = new Set(state.clues.map((c) => c.id));
    const stage = (story.hints || []).find(
      (h) => !found.has(h.until) && !(h.skipIf || []).some((id) => found.has(id))
    );
    let text = "Pregunta a Mora por dónde seguir.";
    if (stage && stage.tips.length) {
      const level = state.hintLevels[stage.id] || 0;
      const tip = stage.tips[Math.min(level, stage.tips.length - 1)];
      text = typeof tip === "function" ? tip(found) : tip;
      state.hintLevels[stage.id] = level + 1;
    }
    addSystem(`💡 ${text}`, { hint: true });
  }
  hintBtn.addEventListener("click", giveHint);

  // ---------------------------------------------------------------------
  // Exportar el chat (correo, compartir, descargar o copiar), para revisar
  // la partida. Todo en el navegador: no pasa por ningún servidor.
  // ---------------------------------------------------------------------
  function exportText() {
    const pad = (n) => String(n).padStart(2, "0");
    const now = new Date();
    const date = `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
    const hintsAsked = state.history.filter((e) => e.hint).length;
    const lines = [
      `${story.title} — exportado el ${date}`,
      `Estado: ${state.finished ? "caso resuelto" : "en curso"}`,
      `Pistas descubiertas (${state.clues.length}): ${state.clues.map((c) => c.text).join(" | ") || "ninguna"}`,
      `Pistas 💡 pedidas: ${hintsAsked}`,
      "",
      "— Conversación —"
    ];
    state.history.forEach((e) => {
      const t = e.ts ? formatTime(e.ts) : "--:--";
      if (e.type === "system") {
        lines.push(`[${t}] ${e.hint ? "(pista pedida)" : "(aviso)"} ${e.text}`);
        return;
      }
      if (e.from === "yo") {
        const who = e.to === GROUP_ID ? "Tú → Todos" : "Tú";
        lines.push(`[${t}] ${who}: ${e.text}`);
        return;
      }
      const c = story.characters[e.from];
      lines.push(`[${t}] ${c ? c.name : e.from}: ${e.text}`);
    });
    return lines.join("\n");
  }

  function exportSubject() {
    return `${story.title} — chat de la partida`;
  }

  function openExport() {
    exportStatus.textContent = "";
    exportShareBtn.hidden = typeof navigator.share !== "function";
    if (typeof exportDialog.showModal === "function") exportDialog.showModal();
  }

  // Algunos programas de correo cortan los enlaces muy largos: si el chat es
  // largo, avisamos y recomendamos descargarlo y adjuntarlo.
  const MAILTO_SAFE_CHARS = 6000;

  document.getElementById("exportMail").addEventListener("click", () => {
    const text = exportText();
    const to = (CONFIG.exportEmail || "").trim();
    const body = text.length > MAILTO_SAFE_CHARS
      ? text.slice(0, MAILTO_SAFE_CHARS) + "\n\n[… chat recortado: es muy largo para el correo. Usa «Descargar (.txt)» y adjunta el archivo.]"
      : text;
    const href = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(exportSubject())}&body=${encodeURIComponent(body.replace(/\n/g, "\r\n"))}`;
    window.location.href = href;
    exportStatus.textContent = text.length > MAILTO_SAFE_CHARS
      ? "El chat es largo y en el correo va recortado. Para tenerlo entero, descárgalo y adjúntalo."
      : "Se ha abierto tu programa de correo con el chat. Si no se abre, usa «Copiar» o «Descargar».";
  });

  exportShareBtn.addEventListener("click", async () => {
    try {
      await navigator.share({ title: exportSubject(), text: exportText() });
      exportStatus.textContent = "Compartido.";
    } catch (err) {
      if (!err || err.name !== "AbortError") exportStatus.textContent = "No se pudo compartir. Prueba a descargarlo o copiarlo.";
    }
  });

  document.getElementById("exportDownload").addEventListener("click", () => {
    const blob = new Blob([exportText()], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const d = new Date();
    a.href = url;
    a.download = `${story.id}-chat-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    exportStatus.textContent = "Descargado.";
  });

  document.getElementById("exportCopy").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(exportText());
      exportStatus.textContent = "Copiado. Pégalo donde quieras.";
    } catch {
      exportStatus.textContent = "No se pudo copiar. Prueba a descargarlo.";
    }
  });

  exportBtn.addEventListener("click", openExport);

  // Tocar un mensaje de alguien = responderle a esa persona (como en WhatsApp).
  messagesEl.addEventListener("click", (e) => {
    const row = e.target.closest(".message.theirs");
    if (!row || askForm.hidden || aiBusy) return;
    if (window.getSelection && String(window.getSelection())) return; // estaba seleccionando texto
    setTarget(row.dataset.from);
    askInput.focus();
  });
  aiBtn.addEventListener("click", openAiDialog);
  aiTestBtn.addEventListener("click", testAiConnection);
  aiOffBtn.addEventListener("click", () => {
    ai.off = true;
    saveAi();
    renderAiButton();
    updateAskRow(isWaitingForUser());
    aiDialog.close();
  });
  aiDialogForm.addEventListener("submit", () => {
    ai.endpoint = aiEndpointInput.value.trim();
    ai.password = aiPasswordInput.value;
    ai.off = false;
    saveAi();
    renderAiButton();
    updateAskRow(isWaitingForUser());
  });

  speedSelect.addEventListener("change", () => {
    state.speed = speedSelect.value;
    saveState();
  });

  restartBtn.addEventListener("click", restart);

  // Sin zoom: Safari (iPhone) ignora user-scalable=no, así que bloqueamos
  // el gesto de pellizcar y el zoom con Ctrl + rueda del ratón.
  ["gesturestart", "gesturechange", "gestureend"].forEach((type) => {
    document.addEventListener(type, (e) => e.preventDefault(), { passive: false });
  });
  document.addEventListener(
    "touchmove",
    (e) => {
      if (e.touches && e.touches.length > 1) e.preventDefault();
    },
    { passive: false }
  );
  document.addEventListener(
    "wheel",
    (e) => {
      if (e.ctrlKey) e.preventDefault();
    },
    { passive: false }
  );

  hydrate();
  trackEvent("open");
})();
