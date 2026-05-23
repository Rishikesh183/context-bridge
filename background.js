const PROVIDERS = {
  gemini: {
    name: "Gemini",
    models: [
      { id: "gemini-2.0-flash", label: "Gemini 2.0 Flash (free)" },
      { id: "gemini-1.5-flash", label: "Gemini 1.5 Flash (free)" },
      { id: "gemini-1.5-pro",   label: "Gemini 1.5 Pro" },
    ],
    async call(apiKey, model, prompt) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { maxOutputTokens: 1500 },
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        if (res.status === 400 || res.status === 403) throw new Error("INVALID_KEY");
        throw new Error(err?.error?.message || `Gemini error ${res.status}`);
      }
      const data = await res.json();
      return data.candidates[0].content.parts[0].text;
    },
  },

  groq: {
    name: "Groq",
    models: [
      { id: "llama-3.3-70b-versatile", label: "Llama 3.3 70B (free)" },
      { id: "llama-3.1-8b-instant",    label: "Llama 3.1 8B Instant (free)" },
      { id: "mixtral-8x7b-32768",      label: "Mixtral 8x7B (free)" },
      { id: "gemma2-9b-it",            label: "Gemma 2 9B (free)" },
    ],
    async call(apiKey, model, prompt) {
      const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content: prompt }],
          max_tokens: 1500,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        if (res.status === 401) throw new Error("INVALID_KEY");
        throw new Error(err?.error?.message || `Groq error ${res.status}`);
      }
      const data = await res.json();
      return data.choices[0].message.content;
    },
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
    async call(apiKey, model, prompt) {
      const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${apiKey}`,
          "HTTP-Referer": "chrome-extension://context-bridge",
          "X-Title": "Context Bridge",
        },
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content: prompt }],
          max_tokens: 1500,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        if (res.status === 401) throw new Error("INVALID_KEY");
        throw new Error(err?.error?.message || `OpenRouter error ${res.status}`);
      }
      const data = await res.json();
      return data.choices[0].message.content;
    },
  },
};

// Per-mode extraction configs
const MODE_CONFIG = {
  min: {
    tokenTarget: 80,
    pass1: (focus) => `You are extracting conversation context to hand off to another AI.
${focus ? `FOCUS ONLY ON: ${focus}. Ignore everything else.` : ""}
Extract ONLY the 3-5 most critical facts needed to continue this conversation:
- The single main goal
- The most recent decision or state
- Any hard blockers or constraints
Be ruthless. If it is not needed to continue the work, drop it.
CONVERSATION:`,
    pass2: (focus) => `Compress to under 80 tokens. Keep only what is essential to continue the work.
${focus ? `Topic filter: ${focus} only.` : ""}
Rules: labeled plain text, LABEL: value format, no JSON, no markdown, no bullets.
CONTEXT:`,
  },

  default: {
    tokenTarget: 150,
    pass1: (focus) => `You are extracting conversation context to hand off to another AI.
${focus ? `FOCUS ONLY ON: ${focus}. Summarize only exchanges relevant to this topic.` : ""}
Extract only meaningful, actionable information:
GOAL: What is the user ultimately trying to build or solve?
DECISIONS: What was decided and why? Include rejected options with reasons.
CURRENT STATE: Where exactly did the conversation stop?
UNRESOLVED: What open questions or tasks remain?
USER CONTEXT: Tech stack, constraints, skill signals — only if explicitly stated.
Drop greetings, meta-chat, repeated clarifications, and anything not needed to continue the work.
CONVERSATION:`,
    pass2: (focus) => `Compress to under 150 tokens. Keep every decision AND its reason. Keep current state exact.
${focus ? `Topic filter: ${focus} only.` : ""}
Merge similar points. Remove filler. Output labeled plain text only: LABEL: value. No JSON, no markdown, no bullets.
CONTEXT:`,
  },

  max: {
    tokenTarget: 400,
    pass1: (focus) => `You are extracting conversation context to hand off to another AI.
${focus ? `PRIMARY FOCUS: ${focus}. Still capture supporting context from other parts.` : ""}
Extract comprehensively:
GOAL: Full description of what the user is building or solving.
DECISIONS: Every decision made, with full reasoning and rejected alternatives.
CURRENT STATE: Exact stopping point — what was last done, what is partially done.
UNRESOLVED: All open questions, pending tasks, unknowns.
USER CONTEXT: Tech stack, versions, skill level, constraints, preferences — everything mentioned.
HISTORY: Key progression — how did the approach evolve?
Drop only pure small talk and exact repeated content.
CONVERSATION:`,
    pass2: (focus) => `Compress to under 400 tokens while keeping all meaningful detail.
${focus ? `Topic filter: prioritize ${focus}.` : ""}
Keep all decisions with reasons. Keep full current state. Keep all unresolved items.
Output labeled plain text only: LABEL: value. No JSON, no markdown, no bullets.
CONTEXT:`,
  },
};

async function getSettings() {
  return new Promise((resolve) => {
    chrome.storage.local.get(["provider", "model", "apiKey", "extractMode", "focus"], resolve);
  });
}

async function extractContext(conversation) {
  const { provider: providerId, model, apiKey, extractMode, focus } = await getSettings();
  if (!apiKey) throw new Error("No API key set.");
  if (!providerId || !model) throw new Error("No provider/model selected.");

  const provider = PROVIDERS[providerId];
  if (!provider) throw new Error(`Unknown provider: ${providerId}`);

  const mode = MODE_CONFIG[extractMode] || MODE_CONFIG.default;
  const focusTrim = (focus || "").trim();

  const pass1Prompt = mode.pass1(focusTrim) + "\n" + conversation;
  const pass1Output = await provider.call(apiKey, model, pass1Prompt);

  const pass2Prompt = mode.pass2(focusTrim) + "\n" + pass1Output;
  const pass2Output = await provider.call(apiKey, model, pass2Prompt);

  return pass2Output;
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "extract") {
    extractContext(request.conversation)
      .then((result) => sendResponse({ success: true, result }))
      .catch((err) => sendResponse({ success: false, error: err.message }));
    return true;
  }
});
