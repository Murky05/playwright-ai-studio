import assert from 'node:assert/strict';
import test from 'node:test';
import { MockProvider } from './mock-provider.js';

const provider = new MockProvider();

// _route receives the already-lowercased prompt/system that complete() computes.
const route = (prompt = '', system = '') => provider._route(prompt.toLowerCase(), system.toLowerCase());

const MARKERS = {
  planner: 'Test Strategy & Test Plan',
  generatorTs: "test.describe('Login Tests'",
  generatorPom: 'pages/LoginPage.ts',
  healer: 'Test Healer Analysis Report',
  inspector: 'Element Inspector Results',
  framework: 'Framework Analysis Report',
  session: 'Browser Session Captured',
  chat: 'how to test file upload',
};

test('mock provider reports itself configured so it never gates the UI', () => {
  assert.equal(provider.isConfigured(), true);
  assert.equal(provider.name, 'mock');
});

test('the declared agent role in the system prompt wins over prompt keywords', () => {
  // A generator run whose plan text mentions "test plan" must still generate code,
  // not route back to the planner — this is the misrouting guard the code warns about.
  const out = route('here is the test plan to implement', '"generator" test agent');
  assert.ok(out.includes(MARKERS.generatorTs));
  assert.ok(!out.includes(MARKERS.planner));

  assert.ok(route('ignore me', '"planner" test agent').includes(MARKERS.planner));
  assert.ok(route('ignore me', '"healer" test agent').includes(MARKERS.healer));
});

test('a generator role adds the page object class only when asked for a POM', () => {
  const plain = route('generate the spec', '"generator" test agent');
  assert.ok(plain.includes(MARKERS.generatorTs));
  assert.ok(!plain.includes(MARKERS.generatorPom));

  const pom = route('generate a page object model', '"generator" test agent');
  assert.ok(pom.includes(MARKERS.generatorPom));
  assert.ok(pom.includes(MARKERS.generatorTs));
});

test('the chat agent is pinned by its playwrightbot system prompt, not by keywords', () => {
  // The chat system prompt mentions "framework"; without the guard it would misroute.
  const out = route('how do i improve my framework quality', 'you are playwrightbot, a helpful assistant');
  assert.ok(out.includes(MARKERS.chat));
  assert.ok(!out.includes(MARKERS.framework));
});

test('prompt-keyword fallback routing covers each agent when no role is declared', () => {
  assert.ok(route('draft a test strategy').includes(MARKERS.planner));
  assert.ok(route('generate playwright code').includes(MARKERS.generatorTs));
  assert.ok(route('my test is broken, please fix it').includes(MARKERS.healer));
  assert.ok(route('what is the best locator for this element').includes(MARKERS.inspector));
  assert.ok(route('analyze my framework quality').includes(MARKERS.framework));
  assert.ok(route('summarize the recorded session capture').includes(MARKERS.session));
});

test('keyword generator routing still honors the page-object request', () => {
  const out = route('generate playwright code as a page object');
  assert.ok(out.includes(MARKERS.generatorPom));
  assert.ok(out.includes(MARKERS.generatorTs));
});

test('an unrecognized request falls through to the chat response', () => {
  assert.ok(route('good morning').includes(MARKERS.chat));
});

test('complete() prepends the mock-mode warning and routes on the resolved text', async () => {
  const out = await provider.complete({ system: '"planner" test agent', prompt: 'anything' });
  assert.match(out, /MOCK MODE/);
  assert.ok(out.includes(MARKERS.planner));
});
