const $ = (id) => document.getElementById(id);

const urlInput = $('url');
const openBtn = $('open');
const headed = $('headed');
const recordBtn = $('record');
const pickBtn = $('pick');
const closeBtn = $('close');
const banner = $('banner');
const hint = $('hint');
const steps = $('steps');
const pickCard = $('pick-card');
const pickMeta = $('pick-meta');
const pickBest = $('pick-best');
const alts = $('alts');
const stage = $('stage');
const frame = $('frame');
const empty = $('empty');
const language = $('language');
const testName = $('test-name');
const editor = $('script');
const resetBtn = $('reset');
const replayBtn = $('replay');
const runBtn = $('run');
const runHeaded = $('run-headed');
const runlog = $('runlog');
const providerBadge = $('provider');
const agentSelect = $('agent');
const fwAction = $('fw-action');
const aiInput = $('ai-input');
const aiError = $('ai-error');
const aiOutput = $('ai-output');
const useScript = $('use-script');
const settingsProvider = $('settings-provider');
const settingsNote = $('settings-note');
const toastEl = $('toast');

let latest = { open: false, actions: [], run: { log: [] } };
let dirty = false;
let ticking = false;
let tickQueued = false;
let frameUrl = '';
let hoverAt = 0;
let inflight = 0;
let lastAi = '';
let toastTimer = 0;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function toast(message) {
  toastEl.hidden = false;
  toastEl.textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.hidden = true; }, 2200);
}

async function command(body) {
  inflight += 1;
  try {
    const res = await fetch('/api/command', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Request failed');
    return data;
  } finally {
    inflight -= 1;
  }
}

async function run(body) {
  try {
    await command(body);
    await tick();
  } catch (error) {
    toast(error.message);
  }
}

function pointFrom(event) {
  if (frame.hidden || !frame.naturalWidth || !frame.naturalHeight) return null;
  const rect = frame.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  const x = (event.clientX - rect.left) * (frame.naturalWidth / rect.width);
  const y = (event.clientY - rect.top) * (frame.naturalHeight / rect.height);
  if (x < 0 || y < 0 || x > frame.naturalWidth || y > frame.naturalHeight) return null;
  return { x: Math.round(x), y: Math.round(y) };
}

function showPane(name) {
  $('pane-script').hidden = name !== 'script';
  $('pane-agents').hidden = name !== 'agents';
  document.querySelectorAll('[data-pane]').forEach((button) => {
    button.classList.toggle('is-on', button.dataset.pane === name);
  });
}

function renderSteps(actions) {
  steps.replaceChildren();
  if (!actions?.length) {
    steps.append(el('p', 'muted', 'No steps yet.'));
    return;
  }
  actions.forEach((action) => {
    const row = el('div', `step${action.status ? ` ${action.status}` : ''}`);
    row.append(el('span', 'n', String(action.index + 1)));
    const body = el('div', 'step-body');
    body.append(el('div', 'step-sum', action.summary));
    if (action.detail) body.append(el('div', 'step-detail', action.detail));
    row.append(body);
    const remove = el('button', 'icon', '×');
    remove.type = 'button';
    remove.title = 'Remove step';
    remove.addEventListener('click', () => run({ cmd: 'delete', index: action.index }));
    row.append(remove);
    steps.append(row);
  });
}

function renderPick(pick) {
  pickCard.hidden = !pick;
  if (!pick) return;
  pickBest.textContent = pick.label;
  pickMeta.textContent = `${pick.strategy || 'locator'} · ${pick.score || 0}`;
  alts.replaceChildren();
  (pick.alternatives || []).forEach((alt) => {
    const button = el('button', 'alt', `${alt.score}  ${alt.label}`);
    button.type = 'button';
    button.title = 'Copy locator';
    button.addEventListener('click', () => copyText(alt.label));
    alts.append(button);
  });
}

function render(state) {
  latest = state;
  banner.hidden = !state.error;
  banner.textContent = state.error || '';
  hint.textContent = !state.open
    ? 'Open a URL or the demo app. Recording starts with the page.'
    : (state.recording
      ? 'Recording. Click the page or type while it is focused. Steps land in the script.'
      : 'The page is open. Record is off, so clicks will not be added.');

  recordBtn.textContent = state.recording ? 'Recording' : 'Record';
  recordBtn.classList.toggle('is-on', !!state.recording);
  recordBtn.setAttribute('aria-pressed', String(!!state.recording));
  openBtn.textContent = state.open ? 'Go' : 'Open';
  closeBtn.hidden = !state.open;
  headed.disabled = !!state.open;

  if (state.open && document.activeElement !== urlInput) urlInput.value = state.url || '';
  if (document.activeElement !== language) language.value = state.language || 'typescript';
  if (document.activeElement !== testName) testName.value = state.testName || 'recorded flow';
  if (!dirty && editor.value !== state.code) editor.value = state.code || '';

  renderSteps(state.actions);
  renderPick(state.lastPick);

  const log = (state.run?.log || []).join('\n');
  const stick = runlog.scrollTop + runlog.clientHeight >= runlog.scrollHeight - 32;
  if (runlog.textContent !== log) {
    runlog.textContent = log;
    if (stick || state.run?.running) runlog.scrollTop = runlog.scrollHeight;
  }

  replayBtn.disabled = !state.open || !state.actions?.length || !!state.run?.running;
  runBtn.disabled = state.language === 'python' || !!state.run?.running || !editor.value.trim();
  runBtn.title = state.language === 'python'
    ? 'Python is downloaded and replayed here. Switch to TypeScript to run a Playwright test.'
    : 'Run this script in a new Playwright browser';

  const settings = state.settings || {};
  providerBadge.textContent = settings.provider || 'mock';
  if (document.activeElement !== settingsProvider) settingsProvider.value = settings.provider || 'mock';
  settingsNote.textContent = settings.provider === 'mock'
    ? 'Mock mode is local and returns a sample answer.'
    : (settings.configured ? `Key saved (${settings.keyHint || 'on this machine'}).` : 'No key saved for this provider.');

  empty.hidden = !!state.open;
  if (!state.open) frame.hidden = true;
}

async function pull() {
  const state = await fetch('/api/state').then((res) => res.json());
  render(state);
  if (!state.open) {
    if (frameUrl) URL.revokeObjectURL(frameUrl);
    frameUrl = '';
    frame.removeAttribute('src');
    return;
  }
  const res = await fetch('/api/frame');
  if (res.status !== 200) return;
  const blob = await res.blob();
  const next = URL.createObjectURL(blob);
  frame.src = next;
  frame.hidden = false;
  empty.hidden = true;
  if (frameUrl) URL.revokeObjectURL(frameUrl);
  frameUrl = next;
}

async function tick() {
  if (ticking) {
    tickQueued = true;
    return;
  }
  ticking = true;
  try {
    do {
      tickQueued = false;
      await pull();
    } while (tickQueued);
  } catch {
    /* the server may be restarting */
  } finally {
    ticking = false;
  }
}

function copyText(text) {
  navigator.clipboard.writeText(text).then(() => toast('Copied')).catch(() => toast('Could not copy'));
}

function download(filename, text) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function extractCode(text) {
  const fences = [...String(text || '').matchAll(/```(?:typescript|javascript|ts|js)?\n([\s\S]*?)```/g)];
  if (!fences.length) return String(text || '').trim();
  const preferred = fences.find((fence) => /@playwright\/test|playwright/.test(fence[1]));
  let code = (preferred || fences[0])[1].trim();
  if (!/@playwright\/test|require\(/.test(code) && /\btest\(/.test(code)) {
    code = `import { test, expect } from '@playwright/test';\n\n${code}`;
  }
  return code;
}

function syncAgentFields() {
  const agent = agentSelect.value;
  fwAction.hidden = agent !== 'framework';
  aiError.hidden = agent !== 'healer';
  const prompts = {
    planner: 'Describe the feature, user story, or acceptance criteria.',
    generator: 'Paste a test plan or describe the scenarios to generate.',
    healer: 'Paste the failing Playwright test.',
    chat: 'Ask about Playwright, locators, fixtures, or CI.',
    framework: 'Describe the framework you want, or paste code to analyze.',
    pipeline: 'Describe the feature. Studio will draft a plan, then a test.',
  };
  aiInput.placeholder = prompts[agent] || '';
}

$('nav-form').addEventListener('submit', (event) => {
  event.preventDefault();
  toast(latest.open ? 'Loading page…' : 'Opening browser…');
  run(latest.open
    ? { cmd: 'navigate', url: urlInput.value }
    : { cmd: 'start', url: urlInput.value, headed: headed.checked });
});

$('demo').addEventListener('click', () => {
  const url = `${location.origin}/sandbox.html`;
  urlInput.value = url;
  toast('Opening the demo…');
  run(latest.open ? { cmd: 'navigate', url } : { cmd: 'start', url, headed: headed.checked });
});

closeBtn.addEventListener('click', () => run({ cmd: 'stop' }));
recordBtn.addEventListener('click', () => run({ cmd: 'record', on: !latest.recording }));
pickBtn.addEventListener('click', () => {
  const on = pickBtn.getAttribute('aria-pressed') !== 'true';
  pickBtn.setAttribute('aria-pressed', String(on));
  pickBtn.classList.toggle('is-on', on);
  if (on) toast('Click an element to inspect it');
});

$('clear').addEventListener('click', () => { dirty = false; run({ cmd: 'clear' }); });
$('assert-visible').addEventListener('click', () => run({ cmd: 'assert', kind: 'visible' }));
$('assert-text').addEventListener('click', () => run({ cmd: 'assert', kind: 'text' }));
$('assert-url').addEventListener('click', () => run({ cmd: 'assert', kind: 'url' }));

language.addEventListener('change', () => { dirty = false; run({ cmd: 'language', language: language.value }); });
testName.addEventListener('change', () => run({ cmd: 'testName', testName: testName.value }));

editor.addEventListener('input', () => {
  dirty = true;
  resetBtn.hidden = false;
  runBtn.disabled = language.value === 'python' || !editor.value.trim();
});
resetBtn.addEventListener('click', () => {
  dirty = false;
  resetBtn.hidden = true;
  editor.value = latest.code || '';
});
$('copy').addEventListener('click', () => copyText(editor.value));
$('download').addEventListener('click', () => {
  const ext = { typescript: 'ts', javascript: 'js', python: 'py' }[language.value] || 'ts';
  const name = language.value === 'python' ? 'test_recorded.py' : `recorded.spec.${ext}`;
  download(name, editor.value);
});

replayBtn.addEventListener('click', () => { toast('Replaying…'); run({ cmd: 'replay' }); });
runBtn.addEventListener('click', () => {
  toast('Running Playwright…');
  run({ cmd: 'run', code: editor.value, language: language.value, headed: runHeaded.checked });
});

frame.addEventListener('click', (event) => {
  const point = pointFrom(event);
  if (!point) return;
  stage.focus();
  const picking = pickBtn.getAttribute('aria-pressed') === 'true';
  run(picking ? { cmd: 'pick', ...point } : { cmd: 'click', ...point });
  if (picking) {
    pickBtn.setAttribute('aria-pressed', 'false');
    pickBtn.classList.remove('is-on');
  }
});

stage.addEventListener('mousemove', (event) => {
  if (!latest.open || inflight || frame.hidden) return;
  const now = Date.now();
  if (now - hoverAt < 140) return;
  const point = pointFrom(event);
  if (!point) return;
  hoverAt = now;
  command({ cmd: 'hover', ...point }).catch(() => {});
});

stage.addEventListener('wheel', (event) => {
  if (frame.hidden) return;
  const point = pointFrom(event);
  if (!point) return;
  event.preventDefault();
  command({ cmd: 'wheel', ...point, dx: event.deltaX, dy: event.deltaY }).then(() => tick()).catch((error) => toast(error.message));
}, { passive: false });

stage.addEventListener('keydown', (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  if (['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'].includes(event.key)) return;
  event.preventDefault();
  run({ cmd: 'key', key: event.key });
});

document.querySelectorAll('[data-pane]').forEach((button) => {
  button.addEventListener('click', () => showPane(button.dataset.pane));
});

agentSelect.addEventListener('change', syncAgentFields);
syncAgentFields();

$('ai-run').addEventListener('click', async () => {
  const text = aiInput.value.trim();
  if (!text) { toast('Write something first'); return; }
  aiOutput.textContent = 'Working…';
  useScript.hidden = true;
  try {
    const result = await command({
      cmd: 'ai',
      agent: agentSelect.value,
      input: {
        text,
        error: aiError.value,
        action: fwAction.value,
        language: language.value,
      },
    });
    lastAi = result.code || result.text || '';
    aiOutput.textContent = result.text || result.code || '';
    useScript.hidden = !lastAi;
  } catch (error) {
    aiOutput.textContent = error.message;
    toast(error.message);
  }
});

useScript.addEventListener('click', () => {
  editor.value = extractCode(lastAi);
  dirty = true;
  resetBtn.hidden = false;
  showPane('script');
  toast('Script replaced. Run executes this text. Replay still uses the steps.');
});

pickBest.addEventListener('click', () => {
  if (latest.lastPick?.label) copyText(latest.lastPick.label);
});

$('settings').addEventListener('submit', async (event) => {
  event.preventDefault();
  try {
    await command({
      cmd: 'settings',
      provider: settingsProvider.value,
      apiKey: $('settings-key').value,
      model: $('settings-model').value,
    });
    $('settings-key').value = '';
    toast('Settings saved');
    await tick();
  } catch (error) {
    toast(error.message);
  }
});

setInterval(tick, 450);
tick();
