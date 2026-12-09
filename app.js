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

  const STORAGE_KEY = "cluedo-chat-v1";
  const SPEEDS = {
    real: { factor: 1, minDelay: 900, typingMs: 1400 },
    fast: { factor: 0.15, minDelay: 350, typingMs: 700 },
    instant: { factor: 0, minDelay: 0, typingMs: 0 }
  };

  let state = loadState();
  let timers = [];
  let playing = false;

  function defaultState() {
    return {
      nodeId: story.start,
      msgIndex: 0,
      history: [],
      clues: [],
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
      return { ...defaultState(), ...parsed };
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
    const behavior = smooth ? "smooth" : "auto";
    requestAnimationFrame(() => {
      chatBody.scrollTo({ top: chatBody.scrollHeight, behavior });
    });
  }

  function setStatus(text, live) {
    statusTextEl.textContent = text;
    statusWrap.classList.toggle("live", !!live);
  }

  function showTyping(name) {
    typingNameEl.textContent = name ? `${name} está escribiendo` : "";
    typingEl.classList.toggle("visible", !!name);
    if (name) scrollToBottom(true);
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
      li.className = "clue";
      li.textContent = clue;
      cluesEl.appendChild(li);
    });
  }

  function renderMessage(entry) {
    const char = story.characters[entry.from] || { name: entry.from, color: "#888", initial: "?" };
    const mine = entry.from === "yo";

    if (entry.type === "system") {
      const sys = document.createElement("div");
      sys.className = "system-event";
      sys.textContent = entry.text;
      messagesEl.appendChild(sys);
      return;
    }

    const row = document.createElement("div");
    row.className = `message ${mine ? "mine" : "theirs"}`;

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

    if (!mine) {
      const name = document.createElement("span");
      name.className = "msg-name";
      name.style.color = char.color;
      name.textContent = char.name;
      bubble.appendChild(name);
    }

    const text = document.createElement("p");
    text.className = "msg-text";
    text.textContent = entry.text;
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

  function addClue(clue) {
    if (!clue) return;
    if (state.clues.includes(clue)) return;
    state.clues.push(clue);
    renderClues();
  }

  function pushMessage(entry) {
    state.history.push(entry);
    state.clock = entry.ts;
    saveState();
    renderMessage(entry);
    const char = story.characters[entry.from];
    if (entry.text) {
      casePreviewEl.textContent = `${char ? char.name : ""}: ${entry.text}`.slice(0, 72);
    }
    caseTimeEl.textContent = formatTime(entry.ts);
    scrollToBottom(true);
  }

  function addSystem(text) {
    const entry = { type: "system", text, ts: state.clock + 1000 };
    pushMessage(entry);
  }

  function setChoicesVisible(visible) {
    if (!visible) {
      choicesEl.innerHTML = "";
      composerHintEl.textContent = "Espera un momento…";
      return;
    }
  }

  function renderChoices(node) {
    choicesEl.innerHTML = "";
    if (!node || !node.choices || !node.choices.length) {
      if (state.finished) {
        composerHintEl.textContent = "Caso cerrado. Puedes reiniciarlo para probar otro ritmo.";
        const btn = document.createElement("button");
        btn.className = "choice-btn";
        btn.type = "button";
        btn.textContent = "Reiniciar caso";
        btn.addEventListener("click", restart);
        choicesEl.appendChild(btn);
      }
      return;
    }

    composerHintEl.textContent = "Elige una respuesta para continuar…";
    node.choices.forEach((choice, index) => {
      const btn = document.createElement("button");
      btn.className = "choice-btn" + (index > 1 ? " secondary" : "");
      btn.type = "button";
      btn.textContent = choice.text;
      btn.addEventListener("click", () => handleChoice(choice));
      choicesEl.appendChild(btn);
    });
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
    setChoicesVisible(false);

    const startIndex = fromIndex || 0;
    for (let i = startIndex; i < (node.messages || []).length; i += 1) {
      state.nodeId = nodeId;
      state.msgIndex = i;
      saveState();

      const msg = node.messages[i];
      const char = story.characters[msg.from] || { name: msg.from };
      const isMine = msg.from === "yo";
      const delay = isMine ? 0 : computeDelay(msg.delay || 900);
      const typingMs = isMine ? 0 : (speedCfg().typingMs || 0);

      if (!isMine && delay > 0) {
        setStatus(`${char.name} está en línea`, true);
        if (typingMs > 0) showTyping(char.name);
        await wait(Math.min(delay, typingMs));
        if (typingMs > delay) {
          // keep typing indicator already shown
        } else if (typingMs > 0) {
          await wait(delay - Math.min(delay, typingMs));
        }
      } else if (!isMine && speedCfg().factor === 0) {
        // instant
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
      renderChoices(node);
      return;
    }

    playing = false;
    caseBadgeEl.textContent = "1";
    caseBadgeEl.classList.remove("hidden");
    setStatus("esperando tu respuesta", false);
    renderChoices(node);
  }

  function handleChoice(choice) {
    if (playing) return;
    const node = story.nodes[state.nodeId];
    if (!node) return;

    // record the user's chosen message as a visible message
    const choiceText = choice.text;
    const ts = state.clock + 45 * 1000;
    pushMessage({ from: "yo", text: choiceText, ts });
    addClue(choice.clue);

    choicesEl.innerHTML = "";
    composerHintEl.textContent = "Espera un momento…";
    caseBadgeEl.textContent = "";
    caseBadgeEl.classList.add("hidden");

    state.nodeId = choice.next;
    state.msgIndex = 0;
    saveState();

    clearTimers();
    playNode(state.nodeId, 0);
  }

  function restart() {
    clearTimers();
    playing = false;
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
      playNode(state.nodeId, 0);
      return;
    }

    const last = state.history[state.history.length - 1];
    if (last) {
      const char = story.characters[last.from];
      casePreviewEl.textContent = `${char ? char.name : ""}: ${last.text}`.slice(0, 72);
      caseTimeEl.textContent = formatTime(last.ts);
    }

    const node = story.nodes[state.nodeId];
    if (state.finished) {
      setStatus("caso cerrado", false);
      caseBadgeEl.textContent = "";
      caseBadgeEl.classList.add("hidden");
      renderChoices({ choices: [] });
      addIfMissingEnd(node);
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
      renderChoices(node);
    }
  }

  function addIfMissingEnd(node) {
    // no-op; ending system message is already in history
    return node;
  }

  speedSelect.addEventListener("change", () => {
    state.speed = speedSelect.value;
    saveState();
  });

  restartBtn.addEventListener("click", restart);

  hydrate();
})();
