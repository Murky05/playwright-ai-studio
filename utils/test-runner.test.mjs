import assert from 'node:assert/strict';
import test from 'node:test';
import { TestRunner } from './test-runner.js';

test('parse extracts an ordered mix of navigation, actions, assertions and skips', () => {
  const code = `import { test, expect } from '@playwright/test';
// login flow
test('login', async ({ page }) => {
  await page.goto('https://example.com/login');
  await page.getByLabel('Email').fill('a@b.com');
  await page.getByRole('button', { name: 'Login' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome' })).toBeVisible();
  await expect(page).toHaveURL('/dashboard');
  await expect(page).toHaveTitle('Dashboard');
  await loginPage.doThing();
});`;

  const steps = TestRunner.parse(code);
  assert.equal(steps.length, 7);

  assert.deepEqual(steps[0], { action: 'goto', url: 'https://example.com/login', label: 'Navigate to https://example.com/login' });

  assert.equal(steps[1].action, 'fill');
  assert.equal(steps[1].locator.method, 'getByLabel');
  assert.equal(steps[1].locator.value, 'Email');
  assert.equal(steps[1].value, 'a@b.com');

  assert.equal(steps[2].action, 'click');
  assert.equal(steps[2].locator.method, 'getByRole');
  assert.equal(steps[2].locator.name, 'Login');

  assert.equal(steps[3].action, 'assert');
  assert.equal(steps[3].assertion, 'toBeVisible');
  assert.equal(steps[3].negated, false);
  assert.equal(steps[3].locator.name, 'Welcome');

  assert.equal(steps[4].action, 'assertURL');
  assert.equal(steps[4].url, '/dashboard');
  assert.equal(steps[4].negated, false);

  assert.equal(steps[5].action, 'assertTitle');
  assert.equal(steps[5].title, 'Dashboard');

  assert.equal(steps[6].action, 'skip');
  assert.equal(steps[6].reason, 'page-object');
});

test('parse reads only fenced code when the input is markdown', () => {
  const md = `Here is your test:
\`\`\`typescript
await page.goto('https://in-fence.test');
\`\`\`
await page.goto('https://outside-fence.test');`;

  const steps = TestRunner.parse(md);
  assert.equal(steps.length, 1);
  assert.equal(steps[0].url, 'https://in-fence.test');
});

test('parse captures negation on both URL and locator assertions', () => {
  const steps = TestRunner.parse(`
    await expect(page.getByText('Error')).not.toBeVisible();
    await expect(page).not.toHaveURL('/login');
  `);
  assert.equal(steps.length, 2);
  assert.equal(steps[0].action, 'assert');
  assert.equal(steps[0].assertion, 'toBeVisible');
  assert.equal(steps[0].negated, true);
  assert.equal(steps[1].action, 'assertURL');
  assert.equal(steps[1].negated, true);
});

test('parse extracts the expected text for a toContainText assertion', () => {
  const steps = TestRunner.parse(`await expect(page.getByRole('alert')).toContainText('Saved');`);
  assert.equal(steps.length, 1);
  assert.equal(steps[0].assertion, 'toContainText');
  assert.equal(steps[0].expected, 'Saved');
});

test('parse ignores comments, imports and lines it cannot execute', () => {
  const steps = TestRunner.parse(`import { test } from '@playwright/test';
// just a comment
const timeout = 5000;`);
  assert.deepEqual(steps, []);
});
