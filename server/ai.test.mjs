import assert from 'node:assert/strict';
import test from 'node:test';
import { AiService } from './ai.mjs';

async function service() {
  const svc = new AiService();
  await svc.ready;
  return svc;
}

test('providerFor maps each known provider name to its implementation', async () => {
  const svc = await service();
  assert.equal(svc.providerFor({ provider: 'mock' }).getName(), 'mock');
  assert.equal(svc.providerFor({ provider: 'claude', apiKey: 'sk-ant-x', model: '' }).getName(), 'claude');
  assert.equal(svc.providerFor({ provider: 'openai', apiKey: 'sk-x', model: '' }).getName(), 'openai');
  assert.equal(svc.providerFor({ provider: 'gemini', apiKey: 'x', model: '' }).getName(), 'gemini');
});

test('providerFor falls back to the mock provider for an unknown name', async () => {
  const svc = await service();
  assert.equal(svc.providerFor({ provider: 'totally-unknown' }).getName(), 'mock');
  assert.equal(svc.providerFor({}).getName(), 'mock');
});

test('publicSettings masks the stored API key instead of exposing it', async () => {
  const svc = await service();
  svc.settings = { provider: 'claude', apiKey: 'sk-ant-supersecret9999', model: 'claude-x' };
  svc.apply();

  const pub = svc.publicSettings();
  assert.equal(pub.provider, 'claude');
  assert.equal(pub.model, 'claude-x');
  assert.equal(pub.configured, true);
  assert.equal(pub.keyHint, 'sk-…9999');
  assert.ok(!pub.keyHint.includes('supersecret'));
});

test('publicSettings reports a mock setup as configured with no key hint', async () => {
  const svc = await service();
  svc.settings = { provider: 'mock', apiKey: '', model: '' };
  svc.apply();

  const pub = svc.publicSettings();
  assert.equal(pub.configured, true);
  assert.equal(pub.keyHint, '');
});

test('publicSettings marks a real provider with an invalid key as not configured', async () => {
  const svc = await service();
  svc.settings = { provider: 'openai', apiKey: 'nope', model: '' };
  svc.apply();

  const pub = svc.publicSettings();
  assert.equal(pub.configured, false);
  // Keys shorter than 8 chars are blanket-masked so nothing leaks.
  assert.equal(pub.keyHint, 'saved');
});

test('save refuses to persist a real provider without a valid key', async () => {
  const svc = await service();
  const before = svc.settings;
  await assert.rejects(
    () => svc.save({ provider: 'claude', apiKey: 'bad-key', model: '' }),
    /Paste an API key/,
  );
  // The rejection happens before any state or file is written.
  assert.equal(svc.settings, before);
});
