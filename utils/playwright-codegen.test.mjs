import assert from 'node:assert/strict';
import test from 'node:test';
import { PlaywrightCodegen } from './playwright-codegen.js';

test('actionToCode prefers an explicit locator over a raw selector', () => {
  assert.equal(
    PlaywrightCodegen.actionToCode({ type: 'click', locator: "getByRole('button')" }),
    "await page.getByRole('button').click();",
  );
  assert.equal(
    PlaywrightCodegen.actionToCode({ type: 'click', selector: '.submit' }),
    "await page.locator('.submit').click();",
  );
});

test('actionToCode handles fill with and without a value', () => {
  assert.equal(
    PlaywrightCodegen.actionToCode({ type: 'fill', selector: '#email', value: 'a@b.com' }),
    "await page.locator('#email').fill('a@b.com');",
  );
  assert.equal(
    PlaywrightCodegen.actionToCode({ type: 'fill', selector: '#email' }),
    "await page.locator('#email').fill('');",
  );
});

test('actionToCode renders keyboard, navigation and assertion actions', () => {
  assert.equal(PlaywrightCodegen.actionToCode({ type: 'navigate', url: 'https://x.test' }), "await page.goto('https://x.test');");
  assert.equal(PlaywrightCodegen.actionToCode({ type: 'press', key: 'Enter' }), "await page.keyboard.press('Enter');");
  assert.equal(PlaywrightCodegen.actionToCode({ type: 'type', text: 'hi' }), "await page.keyboard.type('hi');");
  assert.equal(
    PlaywrightCodegen.actionToCode({ type: 'assertText', selector: '#msg', value: 'Saved' }),
    "await expect(page.locator('#msg')).toContainText('Saved');",
  );
  assert.equal(PlaywrightCodegen.actionToCode({ type: 'assertUrl', url: '/done' }), "await expect(page).toHaveURL('/done');");
});

test('actionToCode toggles screenshot fullPage and wait modes', () => {
  assert.equal(
    PlaywrightCodegen.actionToCode({ type: 'screenshot' }),
    "await page.screenshot({ path: 'screenshot.png' });",
  );
  assert.equal(
    PlaywrightCodegen.actionToCode({ type: 'screenshot', fullPage: true }),
    "await page.screenshot({ path: 'screenshot.png', fullPage: true });",
  );
  assert.equal(
    PlaywrightCodegen.actionToCode({ type: 'wait', selector: '#spinner' }),
    "await page.waitForSelector('#spinner');",
  );
  assert.equal(
    PlaywrightCodegen.actionToCode({ type: 'wait' }),
    "await page.waitForLoadState('networkidle');",
  );
});

test('actionToCode reports unknown action types instead of throwing', () => {
  assert.equal(PlaywrightCodegen.actionToCode({ type: 'teleport' }), '// Unknown action: teleport');
});

test('normalizeActions keeps only the final value of consecutive fills on one field', () => {
  const normalized = PlaywrightCodegen.normalizeActions([
    { type: 'fill', selector: '#q', value: 'h' },
    { type: 'fill', selector: '#q', value: 'he' },
    { type: 'fill', selector: '#q', value: 'hello' },
  ]);
  assert.deepEqual(normalized, [{ type: 'fill', selector: '#q', value: 'hello' }]);
});

test('normalizeActions preserves fills on different fields and non-consecutive fills', () => {
  const normalized = PlaywrightCodegen.normalizeActions([
    { type: 'fill', selector: '#a', value: 'x' },
    { type: 'fill', selector: '#b', value: 'y' },
    { type: 'click', selector: '#go' },
    { type: 'fill', selector: '#a', value: 'z' },
  ]);
  assert.deepEqual(normalized, [
    { type: 'fill', selector: '#a', value: 'x' },
    { type: 'fill', selector: '#b', value: 'y' },
    { type: 'click', selector: '#go' },
    { type: 'fill', selector: '#a', value: 'z' },
  ]);
});

test('actionsToTest emits a TS import header and a normalized body', () => {
  const code = PlaywrightCodegen.actionsToTest(
    [
      { type: 'fill', selector: '#q', value: 'a' },
      { type: 'fill', selector: '#q', value: 'ab' },
      { type: 'click', selector: '#go' },
    ],
    'search works',
    'typescript',
  );
  assert.match(code, /^import \{ test, expect \} from '@playwright\/test';/);
  assert.match(code, /test\('search works', async \(\{ page \}\) => \{/);
  assert.match(code, /fill\('ab'\)/);
  assert.doesNotMatch(code, /fill\('a'\)/);
  assert.equal((code.match(/\.fill\(/g) || []).length, 1);
});

test('actionsToTest emits a CommonJS require header for javascript', () => {
  const code = PlaywrightCodegen.actionsToTest([], 'noop', 'javascript');
  assert.match(code, /^const \{ test, expect \} = require\('@playwright\/test'\);/);
});

test('generatePOMClass builds a typed class and a plain JS class', () => {
  const locators = [{ name: 'loginButton', locator: "getByRole('button', { name: 'Login' })" }];
  const ts = PlaywrightCodegen.generatePOMClass('Sign In', locators, 'typescript');
  assert.match(ts, /export class SignInPage \{/);
  assert.match(ts, /readonly loginButton: Locator;/);
  assert.match(ts, /this\.loginButton = page\.getByRole\('button', \{ name: 'Login' \}\);/);

  const js = PlaywrightCodegen.generatePOMClass('Sign In', locators, 'javascript');
  assert.match(js, /class SignInPage \{/);
  assert.doesNotMatch(js, /readonly/);
});
