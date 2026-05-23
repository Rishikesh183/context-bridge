const $ = (id) => document.getElementById(id);

const states = { setup: $("state-setup"), ready: $("state-ready"), done: $("state-done") };
const loading = $("loading");

const KEY_HINTS = {
  gemini:     "Get free key at aistudio.google.com",
  groq:       "Get free key at console.groq.com",
  openrouter: "Get key at openrouter.ai/keys",
};

const PROVIDERS = {
  gemini: {
    name: "Gemini",
    models: [
      { id: "gemini-2.0-flash", label: "Gemini 2.0 Flash (free)" },
      { id: "gemini-1.5-flash", label: "Gemini 1.5 Flash (free)" },
      { id: "gemini-1.5-pro",   label: "Gemini 1.5 Pro" },
    ],
  },
  groq: {
    name: "Groq",
    models: [
      { id: "llama-3.3-70b-versatile", label: "Llama 3.3 70B (free)" },
      { id: "llama-3.1-8b-instant",    label: "Llama 3.1 8B Instant (free)" },
      { id: "mixtral-8x7b-32768",      label: "Mixtral 8x7B (free)" },
      { id: "gemma2-9b-it",            label: "Gemma 2 9B (free)" },
    ],
  },
  openrouter: {
    name: "OpenRouter",
    models: [
      { id: "meta-llama/llama-3.3-70b-instruct:free", label: "Llama 3.3 70B (free)" },
      { id: "google/gemma-3-27b-it:free",              label: "Gemma 3 27B (free)" },
      { id: "mistralai/mistral-7b-instruct:free",      label: "Mistral 7B (free)" },
      { id: "deepseek/deepseek-r1:free",               label: "DeepSeek R1 (free)" },
      { id: "anthropic/claude-3-haiku",                label: "Claude 3 Haiku" },
      { id: "openai/gpt-4o-mini",                      label: "GPT-4o Mini" },
    ],
  },
};

const MODE_LABELS = ["min", "default", "max"];
const MODE_TIPS = [
  "~80 tokens. Only the essential goal, last state, and hard blockers.",
  "~150 tokens. Key decisions with reasons, current state, open tasks.",
  "~400 tokens. Full history, all decisions, every constraint mentioned.",
];
const MODE_DISPLAY = ["Min — less tokens", "Default", "Max — more tokens"];

let selectedProvider = "gemini";

// ── Helpers ───────────────────────────────────────────────────────────────────

function showState(name) {
  Object.values(states).forEach((el) => el.classList.add("hidden"));
  loading.classList.add("hidden");
  if (name === "loading") loading.classList.remove("hidden");
  else states[name].classList.remove("hidden");
}

function showError(id, msg) {
  const el = $(id);
  el.textContent = msg;
  el.classList.remove("hidden");
}

function clearError(id) {
  $(id).textContent = "";
  $(id).classList.add("hidden");
}

function estimateTokens(text) {
  return Math.round(text.trim().split(/\s+/).filter(Boolean).length * 1.3);
}

function detectSite(url) {
  const s = typeof url === "string" ? url : (url?.href || String(url || ""));
  if (!s) return "Unknown";
  if (s.includes("claude.ai")) return "Claude";
  if (s.includes("chat.openai.com") || s.includes("chatgpt.com")) return "ChatGPT";
  if (s.includes("gemini.google.com")) return "Gemini";
  return "Unknown";
}

function setSiteBadge(url) {
  const site = detectSite(url);
  const badge = $("site-badge");
  badge.textContent = site === "Unknown" ? "Unknown site" : site;
  badge.className = "site-badge site-" + site.toLowerCase();
}

function setModelBadge(provider, modelId) {
  const badge = $("model-badge");
  const p = PROVIDERS[provider];
  if (!p) { badge.textContent = ""; return; }
  const m = p.models.find((x) => x.id === modelId);
  badge.textContent = m ? `${p.name} · ${m.label}` : modelId;
}

function setReadyMeta(mode, focus) {
  const modeBadge = $("ready-mode-badge");
  const focusBadge = $("ready-focus-badge");
  const idx = MODE_LABELS.indexOf(mode);
  modeBadge.textContent = MODE_DISPLAY[idx >= 0 ? idx : 1];

  if (focus && focus.trim()) {
    focusBadge.textContent = `Focus: ${focus.trim()}`;
    focusBadge.classList.remove("hidden");
  } else {
    focusBadge.classList.add("hidden");
  }
}

async function getCurrentTab() {
  return new Promise((resolve) => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => resolve(tabs[0]));
  });
}

async function injectAndScrape(tabId) {
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ["content.js"] });
  } catch (_) {}
  return new Promise((resolve) => {
    chrome.tabs.sendMessage(tabId, { action: "scrape" }, (response) => {
      resolve(chrome.runtime.lastError ? null : response?.conversation || null);
    });
  });
}

function buildInjectPrompt(context) {
  return (
    "Here is context from a previous conversation. Continue from exactly this state. " +
    "Ask me nothing that is already answered here.\n\n" + context
  );
}

// ── Slider ────────────────────────────────────────────────────────────────────

function updateSlider(val) {
  const pct = (val / 2) * 100;
  $("slider-fill").style.width = pct + "%";
  $("slider-tip").textContent = MODE_TIPS[val];
}

$("mode-slider").addEventListener("input", (e) => updateSlider(Number(e.target.value)));

// Hover on labels snaps tip text
document.querySelectorAll(".slider-label").forEach((lbl) => {
  lbl.addEventListener("mouseenter", () => {
    $("slider-tip").textContent = lbl.dataset.tip;
  });
  lbl.addEventListener("mouseleave", () => {
    updateSlider(Number($("mode-slider").value));
  });
});

// ── Provider tabs / models ────────────────────────────────────────────────────

function populateModels(providerId) {
  const sel = $("model-select");
  sel.innerHTML = "";
  (PROVIDERS[providerId]?.models || []).forEach((m) => {
    const opt = document.createElement("option");
    opt.value = m.id;
    opt.textContent = m.label;
    sel.appendChild(opt);
  });
}

function selectProviderTab(providerId) {
  selectedProvider = providerId;
  document.querySelectorAll(".seg-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.provider === providerId);
  });
  $("key-hint").textContent = KEY_HINTS[providerId] || "";
  populateModels(providerId);
}

document.querySelectorAll(".seg-btn").forEach((btn) => {
  btn.addEventListener("click", () => selectProviderTab(btn.dataset.provider));
});

// ── Init ──────────────────────────────────────────────────────────────────────

async function init() {
  const { provider, model, apiKey, extractMode, focus } = await new Promise((resolve) => {
    chrome.storage.local.get(["provider", "model", "apiKey", "extractMode", "focus"], resolve);
  });

  if (!apiKey || !provider || !model) {
    selectProviderTab(provider || "gemini");
    if (model) $("model-select").value = model;
    const modeIdx = MODE_LABELS.indexOf(extractMode);
    const sliderVal = modeIdx >= 0 ? modeIdx : 1;
    $("mode-slider").value = sliderVal;
    updateSlider(sliderVal);
    $("focus-input").value = focus || "";
    showState("setup");
    return;
  }

  const tab = await getCurrentTab();
  setSiteBadge(tab?.url || "");
  setModelBadge(provider, model);
  setReadyMeta(extractMode || "default", focus || "");
  showState("ready");
}

// ── State 1: Setup ────────────────────────────────────────────────────────────

$("save-key-btn").addEventListener("click", async () => {
  clearError("setup-error");
  const key = $("api-key-input").value.trim();
  const model = $("model-select").value;
  const sliderVal = Number($("mode-slider").value);
  const extractMode = MODE_LABELS[sliderVal];
  const focus = $("focus-input").value.trim();

  if (key.length < 10) { showError("setup-error", "Key looks too short."); return; }
  if (!model) { showError("setup-error", "Select a model."); return; }

  await new Promise((resolve) => {
    chrome.storage.local.set(
      { apiKey: key, provider: selectedProvider, model, extractMode, focus },
      resolve
    );
  });

  const tab = await getCurrentTab();
  setSiteBadge(tab?.url || "");
  setModelBadge(selectedProvider, model);
  setReadyMeta(extractMode, focus);
  showState("ready");
});

$("api-key-input").addEventListener("keydown", (e) => {
  if (e.key === "Enter") $("save-key-btn").click();
});

// ── Settings button ───────────────────────────────────────────────────────────

async function openSettings() {
  const { provider, model, apiKey, extractMode, focus } = await new Promise((resolve) => {
    chrome.storage.local.get(["provider", "model", "apiKey", "extractMode", "focus"], resolve);
  });
  selectProviderTab(provider || "gemini");
  if (model) $("model-select").value = model;
  $("api-key-input").value = apiKey || "";
  const modeIdx = MODE_LABELS.indexOf(extractMode);
  const sliderVal = modeIdx >= 0 ? modeIdx : 1;
  $("mode-slider").value = sliderVal;
  updateSlider(sliderVal);
  $("focus-input").value = focus || "";
  clearError("setup-error");
  showState("setup");
}

$("settings-btn-ready").addEventListener("click", openSettings);
$("settings-btn-done").addEventListener("click", openSettings);

// ── State 2: Ready ────────────────────────────────────────────────────────────

$("extract-btn").addEventListener("click", async () => {
  clearError("ready-error");
  const tab = await getCurrentTab();
  if (!tab?.id) { showError("ready-error", "Cannot access this tab."); return; }

  $("loading-text").textContent = "Reading conversation...";
  showState("loading");

  const conversation = await injectAndScrape(tab.id);
  if (!conversation) {
    showState("ready");
    showError("ready-error", "Could not read this page. Try scrolling to load all messages first.");
    return;
  }

  const { provider, extractMode } = await new Promise((r) =>
    chrome.storage.local.get(["provider", "extractMode"], r)
  );
  const provName = PROVIDERS[provider]?.name || provider || "AI";
  const modeName = MODE_LABELS.indexOf(extractMode) >= 0 ? extractMode : "default";
  $("loading-text").textContent = `Compressing with ${provName} (${modeName})...`;

  chrome.runtime.sendMessage({ action: "extract", conversation }, (response) => {
    if (!response || !response.success) {
      const msg = response?.error || "Unknown error.";
      showState("ready");
      showError("ready-error",
        msg === "INVALID_KEY" ? "Invalid API key. Open settings to update." : msg
      );
      return;
    }
    const output = response.result;
    $("context-output").value = output;
    $("token-count").textContent = estimateTokens(output);
    $("copy-success").classList.add("hidden");
    clearError("done-error");
    showState("done");
  });
});

$("debug-btn").addEventListener("click", async () => {
  const tab = await getCurrentTab();
  if (!tab?.id) return;
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] });
  } catch (_) {}
  chrome.tabs.sendMessage(tab.id, { action: "debug" }, (response) => {
    const out = $("debug-output");
    out.textContent = JSON.stringify(
      response?.debug || { error: chrome.runtime.lastError?.message }, null, 2
    );
    out.classList.remove("hidden");
  });
});

// ── State 3: Done ─────────────────────────────────────────────────────────────

// Zero-width steganography
// ZWJ (U+200D) = 1 bit, ZWNJ (U+200C) = 0 bit, ZWS (U+200B) = byte separator
const ZWJ  = "‍"; // 1
const ZWNJ = "‌"; // 0
const ZWS  = "​"; // separator

function encodeZeroWidth(text) {
  const b64 = btoa(unescape(encodeURIComponent(text)));
  return Array.from(b64).map((ch) => {
    const byte = ch.charCodeAt(0);
    let bits = "";
    for (let i = 7; i >= 0; i--) {
      bits += (byte >> i) & 1 ? ZWJ : ZWNJ;
    }
    return bits;
  }).join(ZWS);
}

function buildcapsule (context) {
  return "✦ Context Bridged ✦" + encodeZeroWidth(context);
}

$("capsule -btn").addEventListener("click", async () => {
  clearError("done-error");
  const context = $("context-output").value.trim();
  if (!context) { showError("done-error", "Nothing to copy."); return; }

  try {
    await navigator.clipboard.writeText(buildcapsule (context));
    const s = $("copy-success");
    s.textContent = "capsule  copied! Paste into any LLM — looks like text, carries full context.";
    s.classList.remove("hidden");
  } catch (err) {
    showError("done-error", "Copy failed: " + err.message);
  }
});

$("context-output").addEventListener("input", () => {
  $("token-count").textContent = estimateTokens($("context-output").value);
  $("copy-success").classList.add("hidden");
});

$("copy-btn").addEventListener("click", async () => {
  clearError("done-error");
  const context = $("context-output").value.trim();
  if (!context) { showError("done-error", "Nothing to copy."); return; }
  try {
    await navigator.clipboard.writeText(buildInjectPrompt(context));
    const s = $("copy-success");
    s.textContent = "Copied as plain text. Paste into any LLM.";
    s.classList.remove("hidden");
  } catch (err) {
    showError("done-error", "Copy failed: " + err.message);
  }
});

$("reextract-btn").addEventListener("click", async () => {
  const tab = await getCurrentTab();
  setSiteBadge(tab?.url || "");
  clearError("done-error");
  $("copy-success").classList.add("hidden");
  showState("ready");
});

// ── Boot ──────────────────────────────────────────────────────────────────────
init();
