import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Orchestrator } from '../agents/orchestrator.js';
import { ClaudeProvider } from '../providers/claude-provider.js';
import { GeminiProvider } from '../providers/gemini-provider.js';
import { MockProvider } from '../providers/mock-provider.js';
import { OpenAIProvider } from '../providers/openai-provider.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const settingsPath = join(root, 'studio-data', 'settings.json');

function maskKey(key) {
  if (!key) return '';
  if (key.length < 8) return 'saved';
  return `${key.slice(0, 3)}…${key.slice(-4)}`;
}

export class AiService {
  constructor() {
    this.settings = { provider: 'mock', apiKey: '', model: '' };
    this.orchestrator = new Orchestrator(new MockProvider());
    this.ready = this.load();
  }

  async load() {
    try {
      const raw = await readFile(settingsPath, 'utf8');
      const parsed = JSON.parse(raw);
      this.settings = {
        provider: parsed.provider || 'mock',
        apiKey: parsed.apiKey || '',
        model: parsed.model || '',
      };
    } catch {
      this.settings = { provider: 'mock', apiKey: '', model: '' };
    }
    this.apply();
  }

  apply() {
    this.orchestrator.setProvider(this.providerFor(this.settings));
  }

  providerFor(settings) {
    const config = { apiKey: settings.apiKey, model: settings.model };
    const factories = {
      mock: () => new MockProvider(),
      claude: () => new ClaudeProvider(config),
      openai: () => new OpenAIProvider(config),
      gemini: () => new GeminiProvider(config),
    };
    const factory = factories[settings.provider] || factories.mock;
    return factory();
  }

  async save({ provider, apiKey, model } = {}) {
    await this.ready;
    const allowed = ['mock', 'claude', 'openai', 'gemini'];
    const nextProvider = allowed.includes(provider) ? provider : 'mock';
    const keepKey = !apiKey && nextProvider === this.settings.provider;
    const next = {
      provider: nextProvider,
      apiKey: keepKey ? this.settings.apiKey : String(apiKey || ''),
      model: model == null ? this.settings.model : String(model || ''),
    };
    const trial = this.providerFor(next);
    if (next.provider !== 'mock' && !trial.isConfigured()) {
      throw new Error('Paste an API key for that provider before saving');
    }
    this.settings = next;
    await mkdir(dirname(settingsPath), { recursive: true });
    await writeFile(settingsPath, JSON.stringify(this.settings, null, 2), 'utf8');
    this.orchestrator.setProvider(trial);
    return this.publicSettings();
  }

  publicSettings() {
    const provider = this.orchestrator?.provider;
    return {
      provider: this.settings.provider,
      model: this.settings.model,
      configured: this.settings.provider === 'mock' || !!provider?.isConfigured(),
      keyHint: this.settings.provider === 'mock' ? '' : maskKey(this.settings.apiKey),
    };
  }

  async run(agent, input = {}, pageContext = null) {
    await this.ready;
    const language = input.language || 'typescript';
    switch (agent) {
      case 'planner':
        return { text: await this.orchestrator.dispatch('planner', { text: input.text || '', inputType: input.inputType || 'feature', pageContext }) };
      case 'generator':
        return { text: await this.orchestrator.dispatch('generator', { testPlan: input.text || '', language, framework: input.framework || 'pom', options: input.options || {} }) };
      case 'healer':
        return { text: await this.orchestrator.dispatch('healer', { brokenCode: input.text || '', errorMessage: input.error || '', context: input.context || '' }) };
      case 'chat':
        return { text: await this.orchestrator.dispatch('chat', { message: input.text || '', language }) };
      case 'framework':
        return { text: await this.orchestrator.dispatch('framework', { code: input.text || '', action: input.action || 'generate', language, options: input.options || {} }) };
      case 'pipeline': {
        const result = await this.orchestrator.runFullPipeline(input.text || '', { pageContext, language });
        return { text: `${result.plan}\n\n${result.code}`, plan: result.plan, code: result.code, log: result.log };
      }
      default:
        throw new Error('Unknown agent');
    }
  }
}
