# Playwright AI Studio

Local Playwright Studio for QA engineers: open a page, record a flow, get a runnable Playwright test, then replay or run it for real.

Built as a Node studio (record → script → run) plus an optional Chrome side-panel with AI agents for planning, generation, and healing tests.

## Features

- **Record** clicks, typing, selects, and dialogs into ranked Playwright locators (`getByRole`, label, test id, …)
- **Inspect** any element for locator options with scores
- **Assert** visible / text / URL from the picker
- **Replay** steps in the studio browser
- **Run** the generated TypeScript or JavaScript as a real `@playwright/test` suite
- **Export** TypeScript, JavaScript, or Python
- **AI agents** (mock or Claude / OpenAI / Gemini): Planner, Generator, Healer, Chat, Framework, Orchestrator
- **Chrome extension** (MV3 side panel) for the same agent workflow on an open tab

## Quick start

```bash
npm install
npm start
```

Opens **http://127.0.0.1:4173**. Use **Open demo todo** for a sample page, or paste your app URL.

```bash
npm run check   # unit tests + record/replay/run smoke
```

### Chrome extension (optional)

1. Open `chrome://extensions`
2. Enable **Developer mode**
3. **Load unpacked** → this folder
4. Open the side panel from the toolbar

## LinkedIn / portfolio one-liner

> Playwright AI Studio — a local IDE that records browser flows into Playwright tests, with locator inspection, live replay, real test runs, and AI agents for planning and healing.

## Stack

Node.js · Playwright · vanilla web UI · Chrome MV3 extension · optional LLM providers

## License

MIT
