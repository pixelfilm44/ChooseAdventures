let storyData = null;
let state = {
  inventory: [],
  health: 5,
  turn: 0,
  maxTurns: 15,
  flags: {},
  history: []
};

const TYPEWRITER_SPEED = 18;
let typewriterRunning = false;
let typewriterResolve = null;
let timerInterval = null;
let timerTimeout = null;

async function init() {
  const resp = await fetch("story.json");
  storyData = await resp.json();
  document.getElementById("game-title").textContent = storyData.title;
  document.title = storyData.title;
  resetState();
  loadScene(storyData.startNode);
}

function resetState() {
  state = {
    inventory: [],
    health: 5,
    turn: 0,
    maxTurns: 15,
    flags: {},
    history: []
  };
}

function clearTimer() {
  if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
  if (timerTimeout) { clearTimeout(timerTimeout); timerTimeout = null; }
  const el = document.getElementById("timer-bar");
  el.classList.remove("visible");
  el.classList.remove("critical");
}

function startTimer(seconds, onExpire) {
  const el = document.getElementById("timer-bar");
  const fill = document.getElementById("timer-fill");
  const text = document.getElementById("timer-text");
  const start = Date.now();
  const duration = seconds * 1000;

  el.classList.add("visible");
  el.classList.remove("critical");

  timerInterval = setInterval(() => {
    const elapsed = Date.now() - start;
    const remaining = Math.max(0, duration - elapsed);
    const pct = (remaining / duration) * 100;
    const secs = Math.ceil(remaining / 1000);

    fill.style.width = pct + "%";
    text.textContent = `TIME: ${secs}s`;

    if (pct <= 30) el.classList.add("critical");
  }, 100);

  timerTimeout = setTimeout(() => {
    clearTimer();
    onExpire();
  }, duration);
}

function renderHud() {
  const hud = document.getElementById("hud");
  const healthClass = state.health <= 2 ? "danger" : state.health <= 3 ? "warning" : "";
  const invText = state.inventory.length > 0 ? state.inventory.join(", ") : "empty";

  hud.innerHTML =
    `<span class="hud-item"><span class="hud-label">HP: </span><span class="hud-value ${healthClass}">${"█".repeat(state.health)}${"░".repeat(Math.max(0, 5 - state.health))} ${state.health}/5</span></span>` +
    `<span class="hud-item"><span class="hud-label">TURN: </span><span class="hud-value">${state.turn}/${state.maxTurns}</span></span>` +
    `<span class="hud-item"><span class="hud-label">INV: </span><span class="hud-value">${invText}</span></span>`;
}

function applyStateChanges(changes) {
  const messages = [];
  if (!changes) return messages;

  if (changes.inventory_add) {
    for (const item of changes.inventory_add) {
      if (!state.inventory.includes(item)) {
        state.inventory.push(item);
        messages.push(`+ Acquired: ${item.toUpperCase()}`);
      }
    }
  }
  if (changes.inventory_remove) {
    for (const item of changes.inventory_remove) {
      const idx = state.inventory.indexOf(item);
      if (idx !== -1) {
        state.inventory.splice(idx, 1);
        messages.push(`- Removed: ${item.toUpperCase()}`);
      }
    }
  }
  if (changes.health !== undefined) {
    const old = state.health;
    state.health = Math.max(0, Math.min(5, state.health + changes.health));
    if (state.health < old) messages.push(`! Health: -${old - state.health}`);
    if (state.health > old) messages.push(`+ Health: +${state.health - old}`);
  }
  if (changes.flags_set) {
    for (const flag of changes.flags_set) {
      state.flags[flag] = true;
    }
  }
  if (changes.flags_unset) {
    for (const flag of changes.flags_unset) {
      delete state.flags[flag];
    }
  }
  return messages;
}

function filterChoices(choices) {
  return choices.filter(c => {
    if (c.requires && !state.inventory.includes(c.requires) && !state.flags[c.requires]) {
      return false;
    }
    if (c.hideIf && (state.inventory.includes(c.hideIf) || state.flags[c.hideIf])) {
      return false;
    }
    return true;
  });
}

function skipTypewriter() {
  if (typewriterRunning && typewriterResolve) {
    typewriterRunning = false;
    typewriterResolve();
    typewriterResolve = null;
  }
}

function typewriterText(element, text) {
  return new Promise(resolve => {
    typewriterRunning = true;
    typewriterResolve = resolve;
    element.textContent = "";
    let i = 0;

    function tick() {
      if (!typewriterRunning) {
        element.textContent = text;
        resolve();
        return;
      }
      if (i < text.length) {
        element.textContent += text[i];
        i++;
        setTimeout(tick, TYPEWRITER_SPEED);
      } else {
        typewriterRunning = false;
        typewriterResolve = null;
        resolve();
      }
    }
    tick();
  });
}

async function loadScene(nodeId) {
  skipTypewriter();
  clearTimer();

  const node = storyData.nodes[nodeId];
  if (!node) {
    console.error("Missing node:", nodeId);
    return;
  }

  if (nodeId === "title_screen") {
    resetState();
  }

  state.turn++;
  state.history.push(nodeId);

  const stateMessages = applyStateChanges(node.stateChanges);
  renderHud();

  const asciiEl = document.getElementById("ascii-art");
  const narrativeEl = document.getElementById("narrative");
  const stateEl = document.getElementById("state-changes");
  const choicesEl = document.getElementById("choices");
  const skipHint = document.getElementById("skip-hint");

  asciiEl.textContent = node.ascii || "";
  narrativeEl.innerHTML = "";
  stateEl.innerHTML = "";
  choicesEl.innerHTML = "";
  skipHint.classList.remove("visible");

  const lines = node.text.split("\n");
  for (const line of lines) {
    const p = document.createElement("div");
    p.className = "line";
    narrativeEl.appendChild(p);

    if (lines.indexOf(line) === 0) {
      setTimeout(() => skipHint.classList.add("visible"), 1000);
    }

    await typewriterText(p, line);

    if (!typewriterRunning && lines.indexOf(line) < lines.length - 1) {
      continue;
    }
  }

  skipHint.classList.remove("visible");

  if (stateMessages.length > 0) {
    const divider = document.createElement("div");
    divider.className = "scene-divider";
    divider.textContent = "-".repeat(45);
    stateEl.appendChild(divider);

    for (const msg of stateMessages) {
      const el = document.createElement("div");
      el.className = "state-change";
      el.textContent = `  ${msg}`;
      stateEl.appendChild(el);
    }

    const divider2 = document.createElement("div");
    divider2.className = "scene-divider";
    divider2.textContent = "-".repeat(45);
    stateEl.appendChild(divider2);
  }

  const available = filterChoices(node.choices || []);
  const divider = document.createElement("div");
  divider.className = "scene-divider";
  divider.textContent = "-".repeat(45);
  choicesEl.appendChild(divider);

  available.forEach((choice, i) => {
    const btn = document.createElement("button");
    btn.className = "choice-btn";
    btn.textContent = `[${i + 1}] ${choice.text}`;
    btn.addEventListener("click", () => {
      clearTimer();
      choicesEl.querySelectorAll(".choice-btn").forEach(b => b.disabled = true);
      window.scrollTo({ top: 0, behavior: "smooth" });
      setTimeout(() => loadScene(choice.next), 300);
    });
    choicesEl.appendChild(btn);
  });

  if (node.timer) {
    const timeoutIndex = node.timerDefault !== undefined ? node.timerDefault : available.length - 1;
    startTimer(node.timer, () => {
      const btns = choicesEl.querySelectorAll(".choice-btn:not([disabled])");
      if (btns[timeoutIndex]) {
        btns[timeoutIndex].classList.add("timer-forced");
        setTimeout(() => btns[timeoutIndex].click(), 600);
      }
    });
  }

  window.scrollTo({ top: 0, behavior: "smooth" });
}

document.addEventListener("click", (e) => {
  if (!e.target.classList.contains("choice-btn")) {
    skipTypewriter();
  }
});

document.addEventListener("keydown", (e) => {
  if (typewriterRunning) {
    skipTypewriter();
    return;
  }

  const num = parseInt(e.key);
  if (num >= 1 && num <= 4) {
    const btns = document.querySelectorAll(".choice-btn:not([disabled])");
    if (btns[num - 1]) {
      btns[num - 1].click();
    }
  }
});

init();
