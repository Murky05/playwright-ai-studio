import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { formatLocator, sameBest, summarize, toSpec } from './codegen.mjs';
import { playwrightLocator } from './locator.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const hookPath = join(dirname(fileURLToPath(import.meta.url)), 'page-hook.js');
const LANGUAGES = new Set(['typescript', 'javascript', 'python']);

export function normalizeUrl(input) {
  const value = String(input || '').trim();
  if (!value) throw new Error('Enter a URL');
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return value;
  if (/^(localhost|127\.|0\.0\.0\.0)/i.test(value)) return `http://${value}`;
  return `https://${value}`;
}

export class StudioSession {
  constructor() {
    this.browser = null;
    this.context = null;
    this.page = null;
    this.open = false;
    this.recording = false;
    this.headed = false;
    this.url = '';
    this.title = '';
    this.language = 'typescript';
    this.testName = 'recorded flow';
    this.actions = [];
    this.lastPick = null;
    this.lastReplay = [];
    this.lastFrame = null;
    this.shooting = false;
    this.ignoreRecords = false;
    this.error = '';
    this.run = { running: false, ok: null, log: [] };
  }

  async start({ url, headed = false } = {}) {
    const target = normalizeUrl(url);
    await this.closeBrowser();
    this.error = '';
    this.headed = !!headed;
    try {
      this.browser = await chromium.launch({ headless: !this.headed });
      this.context = await this.browser.newContext({
        viewport: { width: 1280, height: 800 },
        deviceScaleFactor: 1,
        bypassCSP: true,
      });
      await this.context.exposeBinding('__studioRecord', async (_source, data) => {
        this.onRecord(data);
      });
      await this.context.addInitScript({ path: hookPath });
      this.page = await this.context.newPage();
      this.bindPage(this.page);
      this.open = true;
      this.recording = true;
      await this.navigate(target, { record: true });
    } catch (error) {
      await this.closeBrowser();
      const missing = /Executable doesn't exist|Please run the following command/i.test(error.message || '');
      this.error = missing
        ? 'Chromium is not installed. Run: npx playwright install chromium'
        : (error.message || 'Could not open the browser');
      throw new Error(this.error);
    }
  }

  bindPage(page) {
    page.on('framenavigated', (frame) => {
      if (frame !== page.mainFrame()) return;
      this.url = frame.url();
      page.title().then((title) => { this.title = title; }).catch(() => {});
    });
    page.on('dialog', async (dialog) => {
      const payload = {
        type: 'dialog',
        dialogType: dialog.type(),
        message: dialog.message(),
        best: null,
        alternatives: [],
        text: '',
        tag: '',
      };
      await dialog.accept().catch(() => {});
      this.onRecord(payload);
    });
    page.on('crash', () => {
      this.error = 'The page crashed. Open it again.';
      this.open = false;
    });
  }

  async closeBrowser() {
    this.open = false;
    this.recording = false;
    const browser = this.browser;
    this.browser = null;
    this.context = null;
    this.page = null;
    this.lastFrame = null;
    if (browser) await browser.close().catch(() => {});
  }

  async navigate(url, { record = this.recording } = {}) {
    if (!this.page) throw new Error('Open a page first');
    const target = normalizeUrl(url);
    await this.page.goto(target, { waitUntil: 'domcontentloaded', timeout: 20_000 });
    this.url = this.page.url();
    this.title = await this.page.title().catch(() => '');
    if (record) {
      this.pushAction({ type: 'goto', url: this.url, best: null, alternatives: [], text: '', tag: '' });
    }
  }

  onRecord(data) {
    if (!data || this.ignoreRecords || !this.recording) return;
    this.pushAction(data);
  }

  rememberPick(data) {
    if (!data?.best) return;
    this.lastPick = {
      best: data.best,
      alternatives: data.alternatives?.length ? data.alternatives : [data.best],
      text: data.text || '',
      tag: data.tag || '',
    };
  }

  pushAction(data) {
    if (['fill', 'select', 'check', 'uncheck'].includes(data.type) && data.best) {
      const previous = this.actions.at(-1);
      if (previous?.type === 'click' && sameBest(previous.best, data.best)) this.actions.pop();
    }
    if (data.type === 'fill' && data.best) {
      const previous = this.actions.at(-1);
      if (previous?.type === 'fill' && sameBest(previous.best, data.best)) {
        previous.value = data.value ?? '';
        previous.summary = summarize(previous);
        this.rememberPick(data);
        this.lastReplay = [];
        return;
      }
    }
    if (data.type === 'click' && data.best?.method === 'locator' && ['html', 'body'].includes(data.best.selector)) return;

    const action = {
      type: data.type,
      url: data.url || '',
      value: data.value ?? '',
      key: data.key || '',
      text: data.text || '',
      message: data.message || '',
      dialogType: data.dialogType || '',
      best: data.best || null,
    };
    action.summary = summarize(action);
    this.actions.push(action);
    if (this.actions.length > 500) this.actions.shift();
    this.rememberPick(data);
    this.lastReplay = [];
  }

  async mute(on) {
    if (!this.page) return;
    await this.page.evaluate((flag) => { window.__studioMute = flag; }, on).catch(() => {});
  }

  async describeAt(x, y) {
    if (!this.page) throw new Error('Open a page first');
    return this.page.evaluate(({ x, y }) => {
      const hit = document.elementFromPoint(x, y);
      const target = window.__studioActionable ? window.__studioActionable(hit) : hit;
      if (!target || !window.__studioDescribe) return null;
      window.__studioHighlight?.(target);
      return window.__studioDescribe(target);
    }, { x, y });
  }

  async click(x, y) {
    if (!this.page) throw new Error('Open a page first');
    const described = await this.describeAt(x, y);
    await this.mute(true);
    try {
      await this.page.mouse.click(Number(x), Number(y));
    } finally {
      await this.mute(false);
    }
    if (described) this.rememberPick(described);
    if (this.recording && described?.best) this.pushAction({ type: 'click', ...described });
    return described;
  }

  async pick(x, y) {
    const described = await this.describeAt(x, y);
    if (!described?.best) throw new Error('No element at that point');
    this.rememberPick(described);
    return described;
  }

  async hover(x, y) {
    if (!this.page) return null;
    return this.describeAt(x, y);
  }

  async key(key) {
    if (!this.page) throw new Error('Open a page first');
    if (!key || ['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Unidentified'].includes(key)) return;
    if (key.length === 1) await this.page.keyboard.type(key);
    else await this.page.keyboard.press(key);
  }

  async wheel(x, y, dx, dy) {
    if (!this.page) throw new Error('Open a page first');
    await this.page.mouse.move(Number(x), Number(y));
    await this.page.mouse.wheel(Number(dx) || 0, Number(dy) || 0);
  }

  setRecording(on) {
    if (!this.open && on) throw new Error('Open a page before recording');
    this.recording = !!on;
  }

  setLanguage(language) {
    if (!LANGUAGES.has(language)) throw new Error('Choose TypeScript, JavaScript, or Python');
    this.language = language;
  }

  setTestName(name) {
    this.testName = String(name || 'recorded flow').slice(0, 80);
  }

  deleteAt(index) {
    const i = Number(index);
    if (i < 0 || i >= this.actions.length) return;
    this.actions.splice(i, 1);
    this.lastReplay = [];
  }

  clearActions() {
    this.actions = [];
    this.lastReplay = [];
  }

  addAssert(kind) {
    if (!this.page) throw new Error('Open a page first');
    if (kind === 'url') {
      this.pushAction({ type: 'assertURL', url: this.page.url(), best: null, alternatives: [], text: '', tag: '' });
      return;
    }
    if (!this.lastPick?.best) throw new Error('Click or pick an element first');
    if (kind === 'visible') {
      this.pushAction({ type: 'assertVisible', best: this.lastPick.best, text: this.lastPick.text, alternatives: this.lastPick.alternatives, tag: this.lastPick.tag });
      return;
    }
    if (kind === 'text') {
      const text = (this.lastPick.text || '').trim();
      if (!text) throw new Error('That element has no text to assert');
      this.pushAction({ type: 'assertText', best: this.lastPick.best, text, alternatives: this.lastPick.alternatives, tag: this.lastPick.tag });
      return;
    }
    throw new Error('Unknown assertion');
  }

  async perform(action) {
    const page = this.page;
    if (action.type === 'goto') {
      await page.goto(action.url, { waitUntil: 'domcontentloaded', timeout: 20_000 });
      return;
    }
    if (action.type === 'dialog') return;
    if (action.type === 'press') {
      if (action.best) await playwrightLocator(page, action.best).press(action.key);
      else await page.keyboard.press(action.key);
      return;
    }
    if (action.type === 'assertURL') {
      const current = page.url();
      if (current !== action.url) throw new Error(`Expected URL ${action.url} but the page is ${current}`);
      return;
    }
    const loc = playwrightLocator(page, action.best);
    if (action.type === 'click') await loc.click({ timeout: 5_000 });
    else if (action.type === 'fill') await loc.fill(action.value ?? '', { timeout: 5_000 });
    else if (action.type === 'check') await loc.check({ timeout: 5_000 });
    else if (action.type === 'uncheck') await loc.uncheck({ timeout: 5_000 });
    else if (action.type === 'select') await loc.selectOption(action.value, { timeout: 5_000 });
    else if (action.type === 'assertVisible') await loc.waitFor({ state: 'visible', timeout: 5_000 });
    else if (action.type === 'assertText') {
      const text = await loc.innerText({ timeout: 5_000 });
      if (!text.includes(action.text)) throw new Error(`Expected "${action.text}" but saw "${text.slice(0, 140)}"`);
    } else throw new Error(`Cannot replay ${action.type}`);
  }

  async replay() {
    if (!this.page) throw new Error('Open a page first');
    if (!this.actions.length) throw new Error('Record a step first');
    this.ignoreRecords = true;
    this.lastReplay = [];
    this.run = { running: true, ok: null, log: ['Replaying steps in the studio browser…'] };
    try {
      for (let i = 0; i < this.actions.length; i += 1) {
        const action = this.actions[i];
        this.run.log.push(`→ ${action.summary}`);
        try {
          await this.perform(action);
          this.lastReplay.push({ i, status: 'passed' });
        } catch (error) {
          const message = error.message || String(error);
          this.lastReplay.push({ i, status: 'failed', error: message });
          this.run.log.push(`Failed: ${message}`);
          this.run.ok = false;
          return { ok: false, log: this.run.log.slice() };
        }
      }
      this.run.ok = true;
      this.run.log.push('Replay passed.');
      return { ok: true, log: this.run.log.slice() };
    } finally {
      await new Promise((resolve) => setTimeout(resolve, 200));
      this.ignoreRecords = false;
      this.run.running = false;
      if (this.page) this.url = this.page.url();
    }
  }

  runSpec(code, language = this.language, headed = false) {
    if (this.run.running) throw new Error('A run is already in progress');
    if (language === 'python') {
      throw new Error('Python downloads as a pytest file. Use Replay for Python, or switch the script to TypeScript to run it here.');
    }
    const source = String(code || '').trim();
    if (!source) throw new Error('The script is empty');
    if (source.length > 200_000) throw new Error('The script is too large');

    const ext = language === 'javascript' ? 'js' : 'ts';
    const file = join(root, 'studio-output', `recorded.spec.${ext}`);
    this.run = { running: true, ok: null, log: ['Starting Playwright…'] };

    const finish = (async () => {
      await mkdir(join(root, 'studio-output'), { recursive: true });
      await writeFile(file, source.endsWith('\n') ? source : `${source}\n`, 'utf8');
      const spec = `studio-output/recorded.spec.${ext}`;
      const args = [join(root, 'node_modules', 'playwright', 'cli.js'), 'test', spec, '--reporter=line', '--workers=1'];
      if (headed) args.push('--headed');
      const child = spawn(process.execPath, args, {
        cwd: root,
        env: { ...process.env, FORCE_COLOR: '0' },
      });
      const append = (chunk) => {
        String(chunk).split(/\r?\n/).forEach((line) => {
          if (line) this.run.log.push(line);
        });
        if (this.run.log.length > 400) this.run.log.splice(0, this.run.log.length - 400);
      };
      child.stdout.on('data', append);
      child.stderr.on('data', append);
      const exitCode = await new Promise((resolve, reject) => {
        child.on('error', reject);
        child.on('close', resolve);
      });
      this.run.ok = exitCode === 0;
      this.run.log.push(exitCode === 0 ? 'Playwright test passed.' : `Playwright test failed (exit ${exitCode}).`);
      return { ok: exitCode === 0, exitCode, log: this.run.log.slice() };
    })();

    finish.finally(() => { this.run.running = false; });
    return finish;
  }

  async frame() {
    if (!this.page) return this.lastFrame;
    if (this.shooting) return this.lastFrame;
    this.shooting = true;
    try {
      this.lastFrame = await this.page.screenshot({ type: 'jpeg', quality: 60, timeout: 2500 });
    } catch {
      /* keep the previous frame while the page navigates */
    } finally {
      this.shooting = false;
    }
    return this.lastFrame;
  }

  code() {
    return toSpec(this.actions, { language: this.language, testName: this.testName });
  }

  pageInfo() {
    if (!this.open) return null;
    return { url: this.url, title: this.title };
  }

  state() {
    const replay = new Map(this.lastReplay.map((row) => [row.i, row]));
    return {
      open: this.open,
      recording: this.recording,
      url: this.url,
      title: this.title,
      headed: this.headed,
      language: this.language,
      testName: this.testName,
      actions: this.actions.map((action, index) => ({
        index,
        type: action.type,
        summary: action.summary,
        status: replay.get(index)?.status || '',
        detail: replay.get(index)?.error || '',
      })),
      code: this.code(),
      lastPick: this.lastPick?.best ? {
        label: formatLocator(this.lastPick.best, this.language),
        score: this.lastPick.best.score || 0,
        strategy: this.lastPick.best.strategy || '',
        text: this.lastPick.text || '',
        tag: this.lastPick.tag || '',
        alternatives: (this.lastPick.alternatives || []).map((best) => ({
          label: formatLocator(best, this.language),
          score: best.score || 0,
          strategy: best.strategy || '',
        })),
      } : null,
      run: {
        running: this.run.running,
        ok: this.run.ok,
        log: this.run.log.slice(-300),
      },
      error: this.error,
    };
  }
}
