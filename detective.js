// Modo "Solo con Mora": conversación entre tú y el detective. Mora solo hace
// lo que le ordenas, y cada cosa (conducir, interrogar, examinar) lleva su
// tiempo. La hora del caso avanza con lo que hace Mora; la espera real
// depende del "Ritmo".
//
// Cómo encaja con el Worker (worker/src/detective.js):
//  - Cuando escribes, el Worker contesta lo que dice Mora y, si le has dado
//    una orden, los "pasos" que va a hacer: cuántos minutos dura cada uno y
//    qué contará al terminar (por ejemplo, lo que le ha dicho Lucía).
//  - La web guarda esos pasos y los enseña cuando pasa el tiempo, aunque
//    cierres la página y vuelvas luego.
(() => {
  const story = window.DETECTIVE_STORY;
  if (!story) return;
  const CONFIG = window.CLUEDO_CONFIG || {};

  const STORAGE_KEY = "cluedo-chat-detective-v1";
  const HELP_SEEN_KEY = "cluedo-chat-detective-help-seen";
  const HINTS_KEY = "cluedo-chat-hints"; // el mismo interruptor que en el chat de grupo
  const AI_STORAGE_KEY = "cluedo-chat-ai"; // enlace del Worker y contraseña (si la hubiera)
  const AI_TIMEOUT_MS = 45000;
  const CLIENT_ID_KEY = "cluedo-chat-client-id";
  const SESSION_ID_KEY = "cluedo-chat-session-detective";

  function randomId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return "r" + Math.random().toString(36).slice(2) + Date.now().toString(36);
  }
  function getClientId() {
    try { let id = localStorage.getItem(CLIENT_ID_KEY); if (!id) { id = randomId(); localStorage.setItem(CLIENT_ID_KEY, id); } return id; } catch { return randomId(); }
  }
  function getSessionId() {
    try { let id = sessionStorage.getItem(SESSION_ID_KEY); if (!id) { id = randomId(); sessionStorage.setItem(SESSION_ID_KEY, id); } return id; } catch { return randomId(); }
  }
  const clientId = getClientId();
  const sessionId = getSessionId();

  function trackEvent(kind, meta) {
    const endpoint = (typeof ai !== "undefined" && ai && ai.endpoint) || CONFIG.aiEndpoint || "";
    if (!endpoint || !/^https?:\/\//.test(endpoint)) return;
    const payload = JSON.stringify({
      story: story.id, kind, mode: "detective", clientId, sessionId,
      clues: (typeof state !== "undefined" && state && state.clues) ? state.clues.length : 0,
      ...(meta || {})
    });
    try {
      const headers = { "content-type": "application/json" };
      if (typeof ai !== "undefined" && ai && ai.password) headers["x-access-password"] = ai.password;
      fetch(endpoint.replace(/\/api\/chat\/?$/, "/api/event"), {
        method: "POST", headers, body: payload, keepalive: true
      }).catch(() => {});
    } catch {}
  }
  // Ritmo: milisegundos reales que dura un minuto del caso.
  const PACES = { real: 60000, normal: 6000, fast: 1000, instant: 0 };
  // Lo que tarda Mora en escribir un mensaje (no depende del ritmo).
  const TYPING = { perChar: 32, min: 900, max: 5000, pause: 700 };

  const $ = (id) => document.getElementById(id);
  const messagesEl = $("messages");
  const chatBody = $("chatBody");
  const typingEl = $("typing");
  const typingNameEl = $("typingName");
  const subtitleEl = $("chatSubtitle");
  const askForm = $("askForm");
  const askInput = $("askInput");
  const askSend = $("askSend");
  const askError = $("askError");
  const hintBtn = $("hintBtn");
  const choicesEl = $("choices");
  const composerHint = $("composerHint");
  const cluesEl = $("clues");
  const paceSelect = $("paceSelect");
  const helpDialog = $("helpDialog");
  const hintsToggle = $("hintsToggle");
  const casePreview = $("casePreview");
  const caseTime = $("caseTime");
  const ccTime = $("ccTime");
  const ccLeft = $("ccLeft");
  const ccWhere = $("ccWhere");
  const ccStatus = $("ccStatus");
  const ccBar = $("ccBar");
  const ccBarFill = $("ccBarFill");
  const ccPlaces = $("ccPlaces");
  const ccPlacesBtn = $("ccPlacesBtn");
  const placesPanel = $("placesPanel");
  const caseClock = $("caseClock");

  let state = loadState();
  let showHints = readFlag(HINTS_KEY);
  let aiBusy = false; // esperando la respuesta de Mora
  let talking = false; // Mora está "escribiendo" mensajes del guion o de un paso
  let runId = 0; // cambia al reiniciar: lo que llegue de antes se ignora
  let timers = [];
  let unread = 0;
  const baseTitle = document.title;
  const ai = loadAi();

  // ---------------------------------------------------------------------
  // Estado
  // ---------------------------------------------------------------------
  function defaultState() {
    return {
      history: [],
      clues: [],
      hintLevels: {},
      interviews: {},
      introIndex: 0,
      introDone: false,
      clock: story.start.clock, // minutos desde medianoche (hora del caso)
      location: story.start.location,
      busy: null, // { steps, index, stepStartGame, stepStartReal }
      pace: "normal",
      finished: null, // "solved" | "timeout"
      endingIndex: 0,
      endingDone: false,
      rewinds: 0 // veces que has vuelto atrás
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const s = { ...defaultState(), ...JSON.parse(raw) };
      if (!Array.isArray(s.history)) return defaultState();
      if (!story.places[s.location]) s.location = story.start.location;
      if (!PACES.hasOwnProperty(s.pace)) s.pace = "normal";
      return s;
    } catch {
      return defaultState();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // modo privado o sin espacio: se juega igual, pero no se guarda
    }
  }

  function readFlag(key) {
    try {
      return localStorage.getItem(key) === "1";
    } catch {
      return false;
    }
  }

  function loadAi() {
    let saved = {};
    try {
      saved = JSON.parse(localStorage.getItem(AI_STORAGE_KEY) || "{}") || {};
    } catch {
      saved = {};
    }
    const out = {
      endpoint: typeof saved.endpoint === "string" && saved.endpoint ? saved.endpoint : CONFIG.aiEndpoint || "",
      password: typeof saved.password === "string" ? saved.password : ""
    };
    // Enlace con la contraseña incluida (…?clave=XXXX), igual que en el chat de grupo.
    try {
      const url = new URL(window.location.href);
      const clave = url.searchParams.get("clave");
      if (clave) {
        out.password = clave;
        localStorage.setItem(AI_STORAGE_KEY, JSON.stringify({ ...saved, password: clave, off: false }));
        url.searchParams.delete("clave");
        history.replaceState(null, "", url.toString());
      }
    } catch {
      // ignore
    }
    return out;
  }

  // El Worker es el mismo que el del chat de grupo, en otra dirección.
  function detectiveEndpoint() {
    return (ai.endpoint || "").replace(/\/api\/chat\/?$/, "") + "/api/detective";
  }

  // ---------------------------------------------------------------------
  // Tiempo del caso
  // ---------------------------------------------------------------------
  const msPerMin = () => PACES[state.pace] ?? PACES.normal;

  function hhmm(min) {
    const m = ((Math.floor(min) % 1440) + 1440) % 1440;
    return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  }

  function duration(min) {
    const m = Math.max(0, Math.ceil(min));
    const h = Math.floor(m / 60);
    const r = m % 60;
    if (!h) return `${r} min`;
    return r ? `${h} h ${r} min` : `${h} h`;
  }

  function currentStep() {
    const b = state.busy;
    return b && b.steps[b.index] ? b.steps[b.index] : null;
  }

  function stepEndGame() {
    return state.busy.stepStartGame + currentStep().minutes;
  }

  function stepEndReal() {
    return state.busy.stepStartReal + currentStep().minutes * msPerMin();
  }

  // Hora del caso ahora mismo. Si Mora está haciendo algo, avanza sola.
  function gameNow() {
    const step = currentStep();
    if (!step) return state.clock;
    const ms = msPerMin();
    const elapsed = ms ? (Date.now() - state.busy.stepStartReal) / ms : step.minutes;
    return state.busy.stepStartGame + Math.min(step.minutes, Math.max(0, elapsed));
  }

  // Lo que le queda por hacer a Mora, con la hora a la que acaba cada cosa.
  function busyForWorker() {
    const b = state.busy;
    if (!b) return [];
    let end = b.stepStartGame;
    return b.steps.slice(b.index).map((s) => {
      end += s.minutes;
      return { kind: s.kind, place: s.place, person: s.person, exam: s.exam, end: Math.round(end) };
    });
  }

  function stepLabel(s) {
    if (s.kind === "ir") return `Conduciendo a ${story.places[s.place]?.name || s.place}`;
    if (s.kind === "preguntar") return `Hablando con ${story.people[s.person] || s.person}`;
    if (s.kind === "examinar") return `Examinando ${story.exams[s.exam] || s.exam}`;
    return "Ocupado";
  }

  const lowerFirst = (t) => t.charAt(0).toLowerCase() + t.slice(1);

  function travel(from, to) {
    if (from === to) return 0;
    return story.travel[`${from}|${to}`] ?? story.travel[`${to}|${from}`] ?? 60;
  }

  // Dónde estará Mora cuando acabe lo que está haciendo.
  function finalLocation() {
    const b = state.busy;
    if (!b) return state.location;
    return b.steps.slice(b.index).reduce((loc, s) => (s.kind === "ir" ? s.place : loc), state.location);
  }

  // ---------------------------------------------------------------------
  // Pintar
  // ---------------------------------------------------------------------
  function renderClock() {
    const now = gameNow();
    ccTime.textContent = hhmm(now);
    const left = story.deadline - now;
    if (state.finished === "solved") ccLeft.textContent = "Caso resuelto";
    else if (left <= 0) ccLeft.textContent = "Sin tiempo";
    else ccLeft.innerHTML = `Quedan ${duration(left)}<span class="cc-dl"> (hasta las ${hhmm(story.deadline)})</span>`;
    caseClock.classList.toggle("urgent", !state.finished && left > 0 && left <= 120);
    const step = currentStep();
    if (step && !state.finished) {
      const end = stepEndGame();
      const rest = state.busy.steps.slice(state.busy.index + 1);
      ccWhere.textContent = step.kind === "ir" ? "En la carretera" : story.places[state.location]?.name || "";
      ccStatus.textContent = stepLabel(step);
      ccBar.hidden = false;
      const pct = step.minutes ? Math.min(100, ((now - state.busy.stepStartGame) / step.minutes) * 100) : 100;
      ccBarFill.style.width = `${pct}%`;
    } else {
      ccWhere.textContent = story.places[state.location]?.name || "";
      ccStatus.textContent = state.finished ? "Caso cerrado" : state.introDone ? "Mora espera tus órdenes" : "Mora te está escribiendo";
      ccBar.hidden = true;
    }
    if (caseTime) caseTime.textContent = hhmm(now);
  }

  function renderPlaces() {
    const from = finalLocation();
    const busy = !!currentStep();
    const items = Object.entries(story.places).map(([id, p]) => {
      const here = id === from;
      const mins = travel(from, id);
      const when = here ? (busy ? "Mora irá aquí" : "Mora está aquí") : `${duration(mins)} en coche`;
      return `<li class="place${here ? " here" : ""}"><span class="place-name">${p.name}</span><span class="place-who">${p.who}</span><span class="place-time">${when}</span></li>`;
    });
    placesPanel.innerHTML = items.join("");
    ccPlaces.innerHTML = items.join("");
  }

  function renderClues() {
    cluesEl.innerHTML = "";
    if (!state.clues.length) {
      cluesEl.innerHTML = '<li class="clue-empty">Aún no has recogido pistas.</li>';
      return;
    }
    state.clues.forEach((c) => {
      const li = document.createElement("li");
      li.className = "clue" + (c.key ? " key" : "");
      li.textContent = c.text;
      cluesEl.appendChild(li);
    });
  }

  function renderMessage(entry, index) {
    if (entry.clue && !showHints) return;
    if (entry.type === "system") {
      const sys = document.createElement("div");
      sys.className = entry.hint ? "system-event hint" : "system-event";
      sys.textContent = entry.text;
      messagesEl.appendChild(sys);
      return;
    }
    const mine = entry.from === "yo";
    const prev = messagesEl.lastElementChild;
    const continued = !!(prev && prev.classList.contains("message") && prev.dataset.from === entry.from);
    const row = document.createElement("div");
    row.className = `message ${mine ? "mine" : "theirs"}${continued ? " cont" : ""}`;
    row.dataset.from = entry.from;
    row.dataset.index = index;
    if (!mine) {
      const av = document.createElement("div");
      av.className = "msg-avatar";
      av.style.background = story.mora.color;
      av.textContent = story.mora.initial;
      av.setAttribute("aria-hidden", "true");
      row.appendChild(av);
    }
    const bubble = document.createElement("div");
    bubble.className = "bubble";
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
    time.textContent = hhmm(entry.ts);
    bubble.appendChild(time);
    row.appendChild(bubble);
    if (mine && entry.snap) {
      // Tocando tu mensaje aparece este botón: vuelve la partida a ese momento.
      const back = document.createElement("button");
      back.type = "button";
      back.className = "rewind-btn";
      back.textContent = "↩ Volver aquí";
      back.title = "Volver a antes de este mensaje";
      row.appendChild(back);
      row.classList.add("can-rewind");
    }
    messagesEl.appendChild(row);
  }

  function renderHistory() {
    messagesEl.innerHTML = "";
    state.history.forEach((entry, i) => renderMessage(entry, i));
    scrollToBottom(false);
  }

  function pushMessage(entry) {
    state.history.push(entry);
    saveState();
    renderMessage(entry, state.history.length - 1);
    if (entry.clue && !showHints) return;
    if (entry.text) casePreview.textContent = (entry.from === "mora" ? `Mora: ${entry.text}` : entry.text).slice(0, 72);
    if (entry.from === "mora" && document.hidden) {
      unread += 1;
      document.title = `(${unread}) Mora te ha escrito`;
    }
    scrollToBottom(true);
  }

  function addSystem(text, extra) {
    pushMessage({ type: "system", text, ts: gameNow(), ...(extra || {}) });
  }

  function addClues(list) {
    (list || []).forEach((c) => {
      if (!c || !c.id || state.clues.some((x) => x.id === c.id)) return;
      state.clues.push({ id: c.id, text: c.text, key: !!c.key });
      addSystem(`${c.key ? "Pista clave" : "Nueva pista"}: ${c.text}`, { clue: true });
    });
    renderClues();
    saveState();
  }

  // Si estás viendo el final del chat, se queda pegado al final.
  let stickToBottom = true;
  chatBody.addEventListener("scroll", () => {
    stickToBottom = chatBody.scrollHeight - chatBody.clientHeight - chatBody.scrollTop < 60;
  }, { passive: true });
  if (typeof ResizeObserver === "function") {
    new ResizeObserver(() => {
      if (stickToBottom) chatBody.scrollTop = chatBody.scrollHeight;
    }).observe(chatBody);
  }
  function scrollToBottom(smooth) {
    stickToBottom = true;
    requestAnimationFrame(() => chatBody.scrollTo({ top: chatBody.scrollHeight, behavior: smooth ? "smooth" : "auto" }));
  }

  function showTyping(on) {
    typingNameEl.textContent = on ? "Mora está escribiendo" : "";
    typingEl.classList.toggle("visible", on);
    subtitleEl.textContent = on ? "escribiendo…" : "en línea";
    if (on) scrollToBottom(true);
  }

  function wait(ms) {
    return new Promise((resolve) => {
      const t = setTimeout(resolve, ms);
      timers.push(t);
    });
  }

  function typingTime(text) {
    if (state.pace === "instant") return 0;
    return Math.min(TYPING.max, Math.max(TYPING.min, String(text || "").length * TYPING.perChar));
  }

  // Mora escribe una lista de mensajes (como si tecleara cada uno).
  async function moraWrites(texts, ts, { quick = false, onEach } = {}) {
    const myRun = runId;
    for (let i = 0; i < texts.length; i += 1) {
      if (!quick && state.pace !== "instant") {
        await wait(i === 0 ? 300 : TYPING.pause);
        if (myRun !== runId) return false;
        showTyping(true);
        await wait(typingTime(texts[i]));
        if (myRun !== runId) return false;
      }
      showTyping(false);
      pushMessage({ from: "mora", text: texts[i], ts: typeof ts === "function" ? ts() : ts });
      if (onEach) onEach(i);
    }
    return true;
  }

  // ---------------------------------------------------------------------
  // Caja de escribir
  // ---------------------------------------------------------------------
  function setAskError(text) {
    askError.textContent = text || "";
    askError.hidden = !text;
  }

  function renderComposer() {
    choicesEl.innerHTML = "";
    if (state.finished && state.endingDone) {
      askForm.hidden = true;
      composerHint.textContent = "Caso cerrado. Puedes reiniciarlo y probar otra ruta.";
      [["Reiniciar caso", restart], ["Exportar el chat", openExport]].forEach(([label, fn]) => {
        const b = document.createElement("button");
        b.className = "choice-btn";
        b.type = "button";
        b.textContent = label;
        b.addEventListener("click", fn);
        choicesEl.appendChild(b);
      });
      return;
    }
    const canWrite = state.introDone && !state.finished;
    askForm.hidden = !canWrite;
    askSend.disabled = aiBusy;
    if (!canWrite) {
      setAskError("");
      composerHint.textContent = state.finished ? "Mora está cerrando el caso…" : "Mora te está escribiendo…";
    }
    askInput.placeholder = currentStep() ? "Escribe a Mora…" : "Escribe a Mora qué hacer…";
  }

  function transcriptForAi() {
    return state.history
      .filter((e) => !e.hint && !e.clue)
      .slice(-40)
      .map((e) => (e.type === "system" ? { from: "sistema", text: e.text } : { from: e.from, text: e.text }));
  }

  async function sendToMora(event) {
    event.preventDefault();
    if (aiBusy || !state.introDone || state.finished) return;
    const text = askInput.value.trim();
    if (!text) return;
    if (!/^https?:\/\//.test(ai.endpoint || "")) {
      setAskError("Falta el enlace del Worker (config.js).");
      return;
    }
    const myRun = runId;
    setAskError("");
    const transcript = transcriptForAi();
    const snap = snapshot(); // cómo estaba todo justo antes de este mensaje
    if (!currentStep()) state.clock = Math.min(state.clock + 1, story.deadline); // escribir lleva un minuto
    pushMessage({ from: "yo", text, ts: gameNow(), snap });
    askInput.value = "";
    aiBusy = true;
    renderComposer();
    const sentAt = Date.now();
    const typingTimer = setTimeout(() => myRun === runId && aiBusy && showTyping(true), 600);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);
    let data = null;
    let failed = "";
    try {
      const headers = { "content-type": "application/json" };
      if (ai.password) headers["x-access-password"] = ai.password;
      const res = await fetch(detectiveEndpoint(), {
        method: "POST",
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          story: story.id,
          message: text,
          clock: Math.floor(gameNow()),
          location: state.location,
          busy: busyForWorker(),
          discovered: state.clues.map((c) => c.id),
          transcript,
          interviews: state.interviews,
          clientId,
          sessionId
        })
      });
      data = await res.json().catch(() => ({}));
      if (!res.ok) {
        failed = res.status === 401
          ? "Este juego necesita contraseña. Ábrelo con el enlace que la incluye."
          : data.error || `El Worker respondió con un error (${res.status}).`;
      }
    } catch (err) {
      failed = err && err.name === "AbortError" ? "Mora no ha contestado a tiempo. Prueba otra vez." : "No se pudo conectar con el Worker. Revisa tu conexión.";
    } finally {
      clearTimeout(timeout);
      clearTimeout(typingTimer);
    }
    if (myRun !== runId) return;

    if (failed) {
      aiBusy = false;
      showTyping(false);
      const last = state.history[state.history.length - 1];
      if (last && last.from === "yo" && last.text === text) {
        state.history.pop();
        saveState();
        renderHistory();
      }
      if (!askInput.value.trim()) askInput.value = text;
      setAskError(failed);
      renderComposer();
      return;
    }

    // Parece que escribe de verdad; la espera de la respuesta ya cuenta.
    if (state.pace !== "instant") {
      showTyping(true);
      const rest = typingTime(data.text) - (Date.now() - sentAt);
      if (rest > 0) await wait(rest);
      if (myRun !== runId) return;
    }
    showTyping(false);
    pushMessage({ from: "mora", text: data.text || "Entendido.", ts: gameNow() });

    const steps = (Array.isArray(data.steps) ? data.steps : []).filter((s) => s && s.minutes >= 0 && Array.isArray(s.deliver));
    if (steps.length && !currentStep()) {
      state.busy = { steps, index: 0, stepStartGame: state.clock, stepStartReal: Date.now() };
    }
    saveState();
    aiBusy = false;
    renderComposer();
    renderPlaces();
    renderClock();
    tick();
  }

  // ---------------------------------------------------------------------
  // El reloj: cada medio segundo mira si Mora ha terminado algo
  // ---------------------------------------------------------------------
  async function tick() {
    renderClock();
    if (talking || aiBusy || !state.introDone) return;
    if (state.finished) {
      if (!state.endingDone) playEnding();
      return;
    }
    const step = currentStep();
    if (step) {
      // Si se acaba el tiempo a mitad de algo, se acaba el caso.
      if (stepEndGame() > story.deadline && gameNow() >= story.deadline) {
        startEnding("timeout");
        return;
      }
      if (Date.now() >= stepEndReal()) await completeStep();
      return;
    }
    if (state.clock >= story.deadline) startEnding("timeout");
  }

  async function completeStep() {
    const step = currentStep();
    if (!step) return;
    const myRun = runId;
    talking = true;
    const endGame = stepEndGame();
    const endReal = stepEndReal();
    // Si volviste a la página mucho después, los mensajes salen sin animación.
    const quick = Date.now() - endReal > 5000;
    const ok = await moraWrites(step.deliver, endGame, { quick });
    if (!ok || myRun !== runId) return;
    if (step.location && story.places[step.location]) state.location = step.location;
    if (step.interview && step.interview.person) {
      const list = state.interviews[step.interview.person] || [];
      list.push({ q: step.interview.q, a: step.interview.a });
      state.interviews[step.interview.person] = list.slice(-12);
    }
    addClues(step.clues);
    const b = state.busy;
    if (b.index + 1 < b.steps.length) {
      // El siguiente paso empieza justo cuando acabó este.
      state.busy = { ...b, index: b.index + 1, stepStartGame: endGame, stepStartReal: endReal };
    } else {
      state.busy = null;
      state.clock = endGame;
    }
    saveState();
    talking = false;
    renderPlaces();
    renderComposer();
    if (state.clues.some((c) => c.id === "confesion")) {
      startEnding("solved");
      return;
    }
    tick();
  }

  // ---------------------------------------------------------------------
  // Presentación y finales
  // ---------------------------------------------------------------------
  async function playIntro() {
    const myRun = runId;
    talking = true;
    renderComposer();
    const rest = story.intro.slice(state.introIndex);
    const ok = await moraWrites(rest, () => state.clock, {
      onEach: () => {
        state.introIndex += 1;
        saveState();
      }
    });
    if (!ok || myRun !== runId) return;
    addSystem(story.introSystem);
    state.introDone = true;
    saveState();
    talking = false;
    renderComposer();
    renderClock();
  }

  function startEnding(kind) {
    if (state.finished) return;
    if (kind === "timeout") {
      state.clock = story.deadline;
    } else {
      state.clock = Math.floor(gameNow());
    }
    state.busy = null;
    state.finished = kind;
    state.endingIndex = 0;
    state.endingDone = false;
    saveState();
    trackEvent("solve", { result: kind });
    renderPlaces();
    playEnding();
  }

  async function playEnding() {
    if (talking) return;
    const myRun = runId;
    const end = story.endings[state.finished];
    talking = true;
    renderComposer();
    const ok = await moraWrites(end.messages.slice(state.endingIndex), state.clock, {
      onEach: () => {
        state.endingIndex += 1;
        saveState();
      }
    });
    if (!ok || myRun !== runId) return;
    addSystem(`Fin: ${end.title}. ${end.text}`);
    state.endingDone = true;
    saveState();
    talking = false;
    renderComposer();
    renderClock();
  }

  // ---------------------------------------------------------------------
  // Volver atrás: cada mensaje tuyo guarda cómo estaba la partida justo
  // antes (hora, lugar, pistas, lo que hacía Mora...). Al volver a él se
  // borra lo que pasó después y tu mensaje vuelve a la caja para cambiarlo.
  // ---------------------------------------------------------------------
  function snapshot() {
    const b = state.busy;
    return JSON.parse(JSON.stringify({
      clock: state.clock,
      location: state.location,
      clues: state.clues,
      interviews: state.interviews,
      hintLevels: state.hintLevels,
      // Si Mora estaba a mitad de algo, guardamos cuánto llevaba (en minutos del caso).
      busy: b ? { steps: b.steps, index: b.index, stepStartGame: b.stepStartGame, elapsed: gameNow() - b.stepStartGame } : null
    }));
  }

  function rewindTo(index) {
    const entry = state.history[index];
    if (!entry || !entry.snap) return;
    if (!window.confirm("¿Volver a antes de este mensaje? Se borrará lo que pasó después y podrás escribirlo de otra forma.")) return;
    timers.forEach(clearTimeout);
    timers = [];
    runId += 1; // lo que estuviera en camino (respuestas, mensajes) se ignora
    aiBusy = false;
    talking = false;
    const s = entry.snap;
    state.history = state.history.slice(0, index);
    state.clock = s.clock;
    state.location = s.location;
    state.clues = s.clues || [];
    state.interviews = s.interviews || {};
    state.hintLevels = s.hintLevels || {};
    state.busy = s.busy
      ? { steps: s.busy.steps, index: s.busy.index, stepStartGame: s.busy.stepStartGame, stepStartReal: Date.now() - s.busy.elapsed * msPerMin() }
      : null;
    state.finished = null;
    state.endingIndex = 0;
    state.endingDone = false;
    state.rewinds = (state.rewinds || 0) + 1;
    saveState();
    showTyping(false);
    setAskError("");
    renderHistory();
    renderClues();
    renderPlaces();
    renderClock();
    renderComposer();
    const last = state.history[state.history.length - 1];
    casePreview.textContent = last && last.text ? (last.from === "mora" ? `Mora: ${last.text}` : last.text).slice(0, 72) : "Mora espera tus órdenes…";
    askInput.value = entry.text;
    askInput.focus();
  }

  messagesEl.addEventListener("click", (e) => {
    const back = e.target.closest(".rewind-btn");
    if (back) {
      rewindTo(Number(back.closest(".message").dataset.index));
      return;
    }
    const row = e.target.closest(".message.can-rewind");
    if (window.getSelection && String(window.getSelection())) return; // estaba seleccionando texto
    messagesEl.querySelectorAll(".message.show-rewind").forEach((r) => r !== row && r.classList.remove("show-rewind"));
    if (row) row.classList.toggle("show-rewind");
  });

  function restart() {
    timers.forEach(clearTimeout);
    timers = [];
    runId += 1;
    aiBusy = false;
    talking = false;
    const pace = state.pace;
    state = defaultState();
    state.pace = pace;
    saveState();
    showTyping(false);
    setAskError("");
    renderHistory();
    renderClues();
    renderPlaces();
    renderClock();
    casePreview.textContent = "Mora espera tus órdenes…";
    playIntro();
  }

  // ---------------------------------------------------------------------
  // Pistas 💡, ayuda, ritmo, exportar
  // ---------------------------------------------------------------------
  function giveHint() {
    const found = new Set(state.clues.map((c) => c.id));
    const stage = (story.hints || []).find((h) => !found.has(h.until) && !(h.skipIf || []).some((id) => found.has(id)));
    let text = "Pregúntale a Mora qué opina y decide tú el siguiente paso.";
    if (stage) {
      const level = state.hintLevels[stage.id] || 0;
      const tip = stage.tips[Math.min(level, stage.tips.length - 1)];
      text = typeof tip === "function" ? tip(found) : tip;
      state.hintLevels[stage.id] = level + 1;
    }
    addSystem(`💡 ${text}`, { hint: true });
  }

  function openHelp() {
    if (typeof helpDialog.showModal === "function") helpDialog.showModal();
  }

  helpDialog.addEventListener("close", () => {
    try {
      localStorage.setItem(HELP_SEEN_KEY, "1");
    } catch {
      // ignore
    }
    if (!state.introDone && !talking) playIntro();
  });

  hintsToggle.checked = showHints;
  hintsToggle.addEventListener("change", () => {
    showHints = hintsToggle.checked;
    try {
      localStorage.setItem(HINTS_KEY, showHints ? "1" : "0");
    } catch {
      // ignore
    }
    renderHistory();
  });

  // Cambiar el ritmo a mitad de un viaje: lo que ya llevas se respeta.
  paceSelect.addEventListener("change", () => {
    const now = gameNow();
    state.pace = paceSelect.value;
    if (currentStep()) {
      state.busy.stepStartReal = Date.now() - (now - state.busy.stepStartGame) * msPerMin();
    }
    saveState();
    tick();
  });

  ccPlacesBtn.addEventListener("click", () => {
    const open = ccPlaces.hidden;
    ccPlaces.hidden = !open;
    ccPlacesBtn.setAttribute("aria-expanded", open ? "true" : "false");
  });

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      unread = 0;
      document.title = baseTitle;
      tick();
    }
  });

  const exportDialog = $("exportDialog");
  const exportStatus = $("exportStatus");
  const exportShareBtn = $("exportShare");
  const MAILTO_SAFE_CHARS = 6000;

  function exportText() {
    const pad = (n) => String(n).padStart(2, "0");
    const d = new Date();
    const lines = [
      `${story.title} — exportado el ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`,
      `Estado: ${state.finished === "solved" ? "caso resuelto" : state.finished === "timeout" ? "caso archivado (sin tiempo)" : "en curso"}`,
      `Hora del caso: ${hhmm(gameNow())} · Mora en: ${story.places[state.location]?.name || "?"}${currentStep() ? ` (${lowerFirst(stepLabel(currentStep()))})` : ""}`,
      `Pistas descubiertas (${state.clues.length}): ${state.clues.map((c) => c.text).join(" | ") || "ninguna"}`,
      `Pistas 💡 pedidas: ${state.history.filter((e) => e.hint).length}`,
      `Veces que has vuelto atrás: ${state.rewinds || 0}`,
      "",
      "— Conversación —"
    ];
    state.history.forEach((e) => {
      const t = hhmm(e.ts);
      if (e.type === "system") lines.push(`[${t}] ${e.hint ? "(pista pedida)" : "(aviso)"} ${e.text}`);
      else lines.push(`[${t}] ${e.from === "yo" ? "Tú" : "Mora"}: ${e.text}`);
    });
    return lines.join("\n");
  }

  function openExport() {
    exportStatus.textContent = "";
    exportShareBtn.hidden = typeof navigator.share !== "function";
    if (typeof exportDialog.showModal === "function") exportDialog.showModal();
  }

  $("exportMail").addEventListener("click", () => {
    const text = exportText();
    const body = text.length > MAILTO_SAFE_CHARS
      ? text.slice(0, MAILTO_SAFE_CHARS) + "\n\n[… chat recortado: es muy largo para el correo. Usa «Descargar (.txt)» y adjunta el archivo.]"
      : text;
    const to = (CONFIG.exportEmail || "").trim();
    window.location.href = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(`${story.title} — chat de la partida`)}&body=${encodeURIComponent(body.replace(/\n/g, "\r\n"))}`;
    exportStatus.textContent = text.length > MAILTO_SAFE_CHARS
      ? "El chat es largo y en el correo va recortado. Para tenerlo entero, descárgalo y adjúntalo."
      : "Se ha abierto tu programa de correo con el chat. Si no se abre, usa «Copiar» o «Descargar».";
  });
  exportShareBtn.addEventListener("click", async () => {
    try {
      await navigator.share({ title: story.title, text: exportText() });
      exportStatus.textContent = "Compartido.";
    } catch (err) {
      if (!err || err.name !== "AbortError") exportStatus.textContent = "No se pudo compartir. Prueba a descargarlo o copiarlo.";
    }
  });
  $("exportDownload").addEventListener("click", () => {
    const url = URL.createObjectURL(new Blob([exportText()], { type: "text/plain;charset=utf-8" }));
    const a = document.createElement("a");
    const d = new Date();
    a.href = url;
    a.download = `el-faro-mora-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    exportStatus.textContent = "Descargado.";
  });
  $("exportCopy").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(exportText());
      exportStatus.textContent = "Copiado. Pégalo donde quieras.";
    } catch {
      exportStatus.textContent = "No se pudo copiar. Prueba a descargarlo.";
    }
  });

  $("exportBtn").addEventListener("click", openExport);
  $("helpBtn").addEventListener("click", openHelp);
  $("restartBtn").addEventListener("click", restart);
  hintBtn.addEventListener("click", giveHint);
  askForm.addEventListener("submit", sendToMora);

  // Sin zoom (igual que en el chat de grupo).
  ["gesturestart", "gesturechange", "gestureend"].forEach((type) => {
    document.addEventListener(type, (e) => e.preventDefault(), { passive: false });
  });
  document.addEventListener("touchmove", (e) => {
    if (e.touches && e.touches.length > 1) e.preventDefault();
  }, { passive: false });
  document.addEventListener("wheel", (e) => {
    if (e.ctrlKey) e.preventDefault();
  }, { passive: false });

  // ---------------------------------------------------------------------
  // Arranque
  // ---------------------------------------------------------------------
  paceSelect.value = state.pace;
  renderHistory();
  renderClues();
  renderPlaces();
  renderClock();
  renderComposer();
  const last = state.history[state.history.length - 1];
  if (last && last.text) casePreview.textContent = (last.from === "mora" ? `Mora: ${last.text}` : last.text).slice(0, 72);

  if (!state.introDone) {
    if (!readFlag(HELP_SEEN_KEY)) openHelp(); // al cerrar la ayuda empieza la presentación
    else playIntro();
  }
  trackEvent("open");
  setInterval(tick, 500);
})();
