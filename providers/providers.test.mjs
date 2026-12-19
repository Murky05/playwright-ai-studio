import assert from 'node:assert/strict';
import test from 'node:test';
import { AIProvider } from './base-provider.js';
import { ClaudeProvider } from './claude-provider.js';
import { OpenAIProvider } from './openai-provider.js';
import { GeminiProvider } from './gemini-provider.js';

test('base provider exposes the apiKey/model it was built with and a default name', () => {
  const p = new AIProvider({ apiKey: 'abc', model: 'x' });
  assert.equal(p.getName(), 'base');
  assert.equal(p.apiKey, 'abc');
  assert.equal(p.model, 'x');

  const empty = new AIProvider();
  assert.equal(empty.apiKey, '');
  assert.equal(empty.model, '');
});

test('base provider.complete() refuses to run unimplemented', async () => {
  await assert.rejects(() => new AIProvider().complete({ prompt: 'hi' }), /must implement complete/);
});

test('providers fall back to a sensible default model but honor an override', () => {
  assert.equal(new ClaudeProvider().model, 'claude-sonnet-4-6');
  assert.equal(new ClaudeProvider({ model: 'claude-opus' }).model, 'claude-opus');
  assert.equal(new OpenAIProvider().model, 'gpt-4o');
  assert.equal(new OpenAIProvider({ model: 'gpt-4.1' }).model, 'gpt-4.1');
  assert.equal(new GeminiProvider().model, 'gemini-1.5-pro');
  assert.equal(new GeminiProvider({ model: 'gemini-2.0' }).model, 'gemini-2.0');
});

test('claude recognizes only anthropic-prefixed keys as configured', () => {
  assert.equal(new ClaudeProvider({ apiKey: 'sk-ant-abc123' }).isConfigured(), true);
  assert.equal(new ClaudeProvider({ apiKey: 'sk-abc123' }).isConfigured(), false);
  assert.equal(new ClaudeProvider({ apiKey: '' }).isConfigured(), false);
  assert.equal(new ClaudeProvider().isConfigured(), false);
});

test('openai accepts any sk- prefixed key, including anthropic-style keys', () => {
  assert.equal(new OpenAIProvider({ apiKey: 'sk-proj-abc' }).isConfigured(), true);
  // Documents that the openai check is prefix-only, so an anthropic key also passes.
  assert.equal(new OpenAIProvider({ apiKey: 'sk-ant-abc' }).isConfigured(), true);
  assert.equal(new OpenAIProvider({ apiKey: 'pk-abc' }).isConfigured(), false);
  assert.equal(new OpenAIProvider().isConfigured(), false);
});

test('gemini treats any key longer than 20 chars as configured', () => {
  assert.equal(new GeminiProvider({ apiKey: 'a'.repeat(21) }).isConfigured(), true);
  assert.equal(new GeminiProvider({ apiKey: 'a'.repeat(20) }).isConfigured(), false);
  assert.equal(new GeminiProvider({ apiKey: 'short' }).isConfigured(), false);
  assert.equal(new GeminiProvider().isConfigured(), false);
});

test('gemini embeds the model and key in the request URL', () => {
  const p = new GeminiProvider({ apiKey: 'secret-key', model: 'gemini-1.5-flash' });
  assert.equal(
    p.apiUrl,
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=secret-key',
  );
});

test('every real provider refuses to call its API when the key is missing', async () => {
  await assert.rejects(() => new ClaudeProvider().complete({ prompt: 'x' }), /Claude API key not configured/);
  await assert.rejects(() => new OpenAIProvider().complete({ prompt: 'x' }), /OpenAI API key not configured/);
  await assert.rejects(() => new GeminiProvider().complete({ prompt: 'x' }), /Gemini API key not configured/);
});
