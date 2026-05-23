// ── Scraping (source side) ────────────────────────────────────────────────────

function extractConversation() {
  const h = window.location.hostname;
  if (h.includes("claude.ai"))                                    return extractClaude();
  if (h.includes("chat.openai.com") || h.includes("chatgpt.com")) return extractChatGPT();
  if (h.includes("gemini.google.com"))                            return extractGemini();
  return null;
}

function extractClaude() {
  let turns = document.querySelectorAll('[data-testid="human-turn"], [data-testid="assistant-turn"]');
  if (turns.length) return turnsToText(turns, (el) => el.getAttribute("data-testid") === "human-turn");

  turns = document.querySelectorAll('[class*="human-turn"], [class*="assistant-turn"]');
  if (turns.length) return turnsToText(turns, (el) => getClassName(el).includes("human-turn"));

  turns = document.querySelectorAll('[data-testid*="turn"]');
  if (turns.length) return turnsToText(turns, (el) => (el.getAttribute("data-testid") || "").includes("human"));

  const main = document.querySelector('main, [role="main"]');
  if (main) { const t = main.innerText.trim(); if (t.length > 50) return t; }
  return null;
}

function extractChatGPT() {
  const turns = document.querySelectorAll('[data-message-author-role="user"], [data-message-author-role="assistant"]');
  if (!turns.length) return null;
  return turnsToText(turns, (el) => el.getAttribute("data-message-author-role") === "user");
}

function extractGemini() {
  const allTurns = [];
  document.querySelectorAll(".user-query-text, .model-response-text").forEach((el) => {
    const isUser = el.classList.contains("user-query-text");
    const text = el.innerText.trim();
    if (text) allTurns.push(`${isUser ? "Human" : "Assistant"}: ${text}`);
  });
  return allTurns.length ? allTurns.join("\n\n") : null;
}

function getClassName(el) {
  const c = el.className;
  return typeof c === "string" ? c : (c?.baseVal ?? "");
}

function turnsToText(turns, isHumanFn) {
  const lines = [];
  turns.forEach((el) => {
    const text = el.innerText.trim();
    if (text) lines.push(`${isHumanFn(el) ? "Human" : "Assistant"}: ${text}`);
  });
  return lines.length ? lines.join("\n\n") : null;
}

// ── Card injection (destination side) ────────────────────────────────────────

const CB_CARD_ID = "cb-injected-card";
const CB_CSS_ID  = "cb-card-styles";

// Selector maps for each destination's input area
const INPUT_SELECTORS = {
  "claude.ai": {
    input:     '[contenteditable="true"][data-placeholder]',
    inputFallback: 'div.ProseMirror, [contenteditable="true"]',
    sendBtn:   'button[aria-label="Send message"], button[data-testid="send-button"]',
    container: '.relative.flex.w-full, [class*="input-area"], [class*="composer"]',
  },
  "chat.openai.com": {
    input:     '#prompt-textarea, [contenteditable="true"]',
    sendBtn:   'button[data-testid="send-button"], button[aria-label="Send prompt"]',
    container: 'form, .stretch, [class*="composer"]',
  },
  "chatgpt.com": {
    input:     '#prompt-textarea, [contenteditable="true"]',
    sendBtn:   'button[data-testid="send-button"], button[aria-label="Send prompt"]',
    container: 'form, .stretch, [class*="composer"]',
  },
  "gemini.google.com": {
    input:     '.ql-editor, [contenteditable="true"]',
    sendBtn:   'button.send-button, button[aria-label="Send message"], mat-icon[data-mat-icon-name="send"]',
    container: '.input-area-container, .input-container, [class*="input"]',
  },
};

function getSiteSelectors() {
  const h = window.location.hostname;
  for (const [host, sel] of Object.entries(INPUT_SELECTORS)) {
    if (h.includes(host)) return sel;
  }
  return null;
}

function findInputEl(sel) {
  let el = document.querySelector(sel.input);
  if (!el && sel.inputFallback) el = document.querySelector(sel.inputFallback);
  return el;
}

function injectCardStyles() {
  if (document.getElementById(CB_CSS_ID)) return;
  const link = document.createElement("link");
  link.id   = CB_CSS_ID;
  link.rel  = "stylesheet";
  link.href = chrome.runtime.getURL("card.css");
  document.head.appendChild(link);
}

function buildCard(context, mode, focus) {
  const wrapper = document.createElement("div");
  wrapper.className = "cb-card-wrapper";
  wrapper.id = CB_CARD_ID;

  const preview = context.split("\n")[0].slice(0, 90) + (context.length > 90 ? "…" : "");
  let currentContext = context;

  wrapper.innerHTML = `
    <div class="cb-card">
      <span class="cb-logo-text">⇌</span>
      <span class="cb-continue-label">Continue chat from here</span>
      <div class="cb-badges">
        <span class="cb-badge">${escHtml(mode || "default")}</span>
        ${focus ? `<span class="cb-badge">${escHtml(focus)}</span>` : ""}
      </div>
      <div class="cb-preview">${escHtml(preview)}</div>
      <div class="cb-actions">
        <button class="cb-btn cb-btn-edit">✎ Edit</button>
        <button class="cb-btn cb-btn-remove">✕ Remove</button>
      </div>
    </div>
    <div class="cb-edit-panel">
      <textarea rows="5">${escHtml(context)}</textarea>
      <div class="cb-edit-footer">
        <span class="cb-edit-hint">Send normally after editing — context is already queued.</span>
        <button class="cb-btn cb-btn-cancel">Cancel</button>
        <button class="cb-btn cb-btn-save">Save</button>
      </div>
    </div>
  `;

  const editPanel = wrapper.querySelector(".cb-edit-panel");
  const editBtn   = wrapper.querySelector(".cb-btn-edit");
  const removeBtn = wrapper.querySelector(".cb-btn-remove");
  const saveBtn   = wrapper.querySelector(".cb-btn-save");
  const cancelBtn = wrapper.querySelector(".cb-btn-cancel");
  const textarea  = wrapper.querySelector("textarea");
  const previewEl = wrapper.querySelector(".cb-preview");

  editBtn.addEventListener("click", () => {
    textarea.value = currentContext;
    editPanel.classList.add("open");
    textarea.focus();
  });

  cancelBtn.addEventListener("click", () => editPanel.classList.remove("open"));

  saveBtn.addEventListener("click", () => {
    currentContext = textarea.value.trim();
    previewEl.textContent = currentContext.split("\n")[0].slice(0, 90) +
      (currentContext.length > 90 ? "…" : "");
    editPanel.classList.remove("open");
    wrapper._getContext = () => currentContext;
  });

  removeBtn.addEventListener("click", () => wrapper.remove());

  wrapper._getContext = () => currentContext;
  return wrapper;
}

function escHtml(str) {
  return str.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
}

function buildInjectPrompt(context) {
  return "Here is context from a previous conversation. Continue from exactly this state. Ask me nothing that is already answered here.\n\n" + context;
}

function injectCard(context, mode, focus) {
  document.getElementById(CB_CARD_ID)?.remove();
  injectCardStyles();

  const sel = getSiteSelectors();
  if (!sel) return { ok: false, error: "Unsupported site" };

  const inputEl = findInputEl(sel);
  if (!inputEl) return { ok: false, error: "Could not find input box. Try clicking the chat input first." };

  const card = buildCard(context, mode, focus);

  // Insert card above the input container
  const insertTarget =
    inputEl.closest("form, [class*='composer'], [class*='input-area'], .relative") ||
    inputEl.parentElement;
  (insertTarget.parentElement || inputEl.parentElement).insertBefore(card, insertTarget);

  // Prepend the full context into the input so user just hits Enter normally
  prependToInput(inputEl, buildInjectPrompt(context));

  return { ok: true };
}

function prependToInput(inputEl, text) {
  const tag = inputEl.tagName.toLowerCase();
  if (tag === "textarea" || tag === "input") {
    const setter = Object.getOwnPropertyDescriptor(
      tag === "textarea" ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype,
      "value"
    )?.set;
    setter?.call(inputEl, text);
    inputEl.dispatchEvent(new Event("input", { bubbles: true }));
  } else {
    // contenteditable (Claude, ChatGPT prompt-textarea, Gemini ql-editor)
    inputEl.focus();
    const existing = inputEl.innerText.trim();
    const combined = existing ? text + "\n\n" + existing : text;
    document.execCommand("selectAll");
    document.execCommand("insertText", false, combined);
    if (!inputEl.innerText.includes(text.slice(0, 30))) {
      inputEl.innerText = combined;
      inputEl.dispatchEvent(new InputEvent("input", { bubbles: true }));
    }
  }
}

// ── capsule  paste detector (zero-width steganography) ────────────────────────

const ZWJ  = "‍"; // 1
const ZWNJ = "‌"; // 0
const ZWS  = "​"; // byte separator
const ANCHOR = "✦ Context Bridged ✦";

function decodeZeroWidth(text) {
  // Extract only zero-width chars after the anchor
  const anchorIdx = text.indexOf(ANCHOR);
  if (anchorIdx === -1) return null;
  const hidden = text.slice(anchorIdx + ANCHOR.length);

  // Split by ZWS to get byte chunks
  const byteChunks = hidden.split(ZWS).filter(Boolean);
  if (!byteChunks.length) return null;

  let b64 = "";
  for (const chunk of byteChunks) {
    let byte = 0;
    for (const ch of chunk) {
      byte = (byte << 1) | (ch === ZWJ ? 1 : 0);
    }
    b64 += String.fromCharCode(byte);
  }

  try {
    return decodeURIComponent(escape(atob(b64)));
  } catch (_) {
    return null;
  }
}

function hascapsule (text) {
  return text.includes(ANCHOR) && (text.includes(ZWJ) || text.includes(ZWNJ));
}

function buildFullPrompt(context) {
  return "Here is context from a previous conversation. Continue from exactly this state. Ask me nothing already answered here.\n\n" + context;
}

function showToast(msg, isError) {
  const t = document.createElement("div");
  t.textContent = msg;
  t.style.cssText = [
    "position:fixed", "bottom:24px", "left:50%", "transform:translateX(-50%)",
    `background:${isError ? "#2a0a0a" : "#1a1035"}`,
    `color:${isError ? "#e07060" : "#a89cf5"}`,
    `border:1px solid ${isError ? "#8b2a1a" : "#5b4cdb"}`,
    "padding:8px 16px", "border-radius:8px", "font-size:13px",
    "font-family:system-ui,sans-serif", "z-index:2147483647",
    "box-shadow:0 4px 16px rgba(0,0,0,0.4)", "pointer-events:none",
    "white-space:nowrap",
  ].join(";");
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 3500);
}

function setInputValue(el, text) {
  const tag = el.tagName.toLowerCase();
  if (tag === "textarea") {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value")?.set;
    setter?.call(el, text);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  } else {
    el.focus();
    document.execCommand("selectAll");
    document.execCommand("insertText", false, text);
    if (!el.innerText.includes(text.slice(0, 20))) {
      el.innerText = text;
      el.dispatchEvent(new InputEvent("input", { bubbles: true }));
    }
  }
}

document.addEventListener("paste", (e) => {
  const raw = e.clipboardData?.getData("text/plain") || "";
  if (!hascapsule (raw)) return;

  const context = decodeZeroWidth(raw);
  if (!context) {
    showToast("Context Bridge: could not decode capsule .", true);
    return;
  }

  // Target: focused input or contenteditable
  const target = document.activeElement;
  if (!target) return;
  const tag = target.tagName.toLowerCase();
  const isEditable = tag === "textarea" || tag === "input" ||
    target.isContentEditable || target.getAttribute("contenteditable") === "true";
  if (!isEditable) return;

  e.preventDefault();
  setInputValue(target, buildFullPrompt(context));
  showToast("✦ Context bridged — ready to continue");
}, true);

// ── Message listener ──────────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "scrape") {
    sendResponse({ conversation: extractConversation() });
  }

  if (request.action === "injectCard") {
    const result = injectCard(request.context, request.mode, request.focus);
    sendResponse(result);
  }

  if (request.action === "debug") {
    const report = {
      hostname: window.location.hostname,
      "data-testid=human-turn":    document.querySelectorAll('[data-testid="human-turn"]').length,
      "data-testid=assistant-turn":document.querySelectorAll('[data-testid="assistant-turn"]').length,
      "[data-testid*=turn]":       document.querySelectorAll('[data-testid*="turn"]').length,
      "[class*=human-turn]":       document.querySelectorAll('[class*="human-turn"]').length,
      "[data-message-author-role]":document.querySelectorAll('[data-message-author-role]').length,
      ".user-query-text":          document.querySelectorAll(".user-query-text").length,
      ".model-response-text":      document.querySelectorAll(".model-response-text").length,
      "#prompt-textarea":          document.querySelectorAll("#prompt-textarea").length,
      "[contenteditable]":         document.querySelectorAll("[contenteditable]").length,
      bodyClassSample: Array.from(document.querySelectorAll("[class]"))
        .map((el) => getClassName(el))
        .filter((c) => c.includes("turn") || c.includes("message") || c.includes("composer"))
        .slice(0, 10),
    };
    sendResponse({ debug: report });
  }

  return true;
});
