# Context Bridge

Chrome extension that extracts conversation context from any LLM chat and carries it forward — invisibly.

## What it does

1. **Extract** — scrapes visible conversation from Claude, ChatGPT, or Gemini
2. **Compress** — runs two-pass AI summarization to under 150 tokens (configurable)
3. **Bridge** — encodes context into invisible zero-width characters hidden inside `✦ Context Bridged ✦`
4. **Decode** — paste into any LLM input; extension intercepts the paste and swaps in the full context automatically

The LLM never sees the capsule text — it receives the properly formatted context prompt.

## Install

1. Clone or download this repo
2. Go to `chrome://extensions`
3. Enable **Developer mode** (top right)
4. Click **Load unpacked** → select this folder
5. Pin the extension from the toolbar

## Setup

On first open, enter an API key for your chosen provider:

| Provider | Free tier | Get key |
|---|---|---|
| Gemini | Yes | [aistudio.google.com](https://aistudio.google.com) |
| Groq | Yes | [console.groq.com](https://console.groq.com) |
| OpenRouter | Yes (some models) | [openrouter.ai/keys](https://openrouter.ai/keys) |

## Usage

### Extract & Bridge
1. Open a conversation on Claude / ChatGPT / Gemini
2. Click the extension icon
3. Click **Extract from this page**
4. Review / edit the compressed context
5. Click **⇌ Copy context capsule**

### Paste on destination
1. Open any LLM (same or different browser)
2. Click the chat input
3. Paste (`Ctrl+V` / `Cmd+V`)
4. Extension auto-decodes and fills the input with the full context prompt
5. Hit Enter — conversation continues seamlessly

## Settings

| Setting | Options |
|---|---|
| **Provider** | Gemini / Groq / OpenRouter |
| **Model** | Multiple per provider, free models labeled |
| **Extraction depth** | Min (~80 tokens) / Default (~150) / Max (~400) |
| **Focus filter** | Optional topic filter — e.g. `authentication`, `React setup` |

## Supported sites

**Source (extract from):** Claude · ChatGPT · Gemini

**Destination (paste into):** Any site with a text input — extension listens for paste events globally

## How the capsule works

Context is base64-encoded, then converted to zero-width Unicode characters (ZWJ/ZWNJ as bits, ZWSP as byte separator). These are appended invisibly after `✦ Context Bridged ✦`. The string looks like plain text but carries the full encoded payload. On paste, the content script decodes and replaces it before the LLM sees anything.

## Files

```
manifest.json     MV3 config, permissions, host rules
content.js        DOM scraping (source) + capsule paste decoder (destination)
background.js     Two-pass AI extraction via provider API
popup.html        3-state UI (setup / ready / done)
popup.js          State machine, settings, capsule encoder
styles.css        Popup styles, dark-mode compatible
card.css          Injected card styles (legacy, unused by capsule flow)
```

## Debug

In State 2 (Ready), click **Debug selectors** to see which DOM selectors matched on the current page — useful if extraction returns nothing.
