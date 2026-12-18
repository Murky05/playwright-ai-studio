import assert from 'node:assert/strict';
import test from 'node:test';
import { LocatorUtils } from './locator-utils.js';

function elem({ attrs = {}, id = '', textContent = '', tagName = 'DIV' } = {}) {
  return {
    id,
    textContent,
    tagName,
    getAttribute(name) {
      return Object.prototype.hasOwnProperty.call(attrs, name) ? attrs[name] : null;
    },
  };
}

test('scoreLocator ranks strategies by stability', () => {
  assert.equal(LocatorUtils.scoreLocator("locator('[data-testid=\"x\"]')"), 100);
  assert.equal(LocatorUtils.scoreLocator("getByRole('button')"), 90);
  assert.equal(LocatorUtils.scoreLocator("getByLabel('Email')"), 85);
  assert.equal(LocatorUtils.scoreLocator("getByPlaceholder('Search')"), 70);
  assert.equal(LocatorUtils.scoreLocator("getByText('Save')"), 60);
  assert.equal(LocatorUtils.scoreLocator('#submit'), 55);
  assert.equal(LocatorUtils.scoreLocator("locator('[id=\"go\"]')"), 50);
  assert.equal(LocatorUtils.scoreLocator("locator('[name=\"go\"]')"), 45);
});

test('scoreLocator penalizes positional and deeply nested selectors', () => {
  assert.equal(LocatorUtils.scoreLocator('#list:nth-child(2)'), 25);
  assert.equal(LocatorUtils.scoreLocator("getByRole('row') nth=3"), 60);
  assert.equal(LocatorUtils.scoreLocator('div > div > div > span'), 0);
});

test('scoreLocator never returns a negative score', () => {
  assert.equal(LocatorUtils.scoreLocator('span:nth-child(1)'), 0);
  assert.equal(LocatorUtils.scoreLocator('.untracked-class'), 0);
});

test('generateLocators returns candidates sorted by descending score', () => {
  const el = elem({
    attrs: { 'data-testid': 'submit-btn', 'aria-label': 'Submit form', role: 'button', name: 'submit' },
    id: 'go',
    textContent: 'Submit',
    tagName: 'BUTTON',
  });
  const locators = LocatorUtils.generateLocators(el);
  const scores = locators.map((l) => l.score);
  assert.deepEqual(scores, [...scores].sort((a, b) => b - a));
  assert.equal(locators[0].strategy, 'data-testid');
  assert.equal(locators[0].score, 100);

  const role = locators.find((l) => l.strategy === 'role');
  assert.equal(role.locator, "getByRole('button', { name: 'Submit' })");
});

test('generateLocators omits the role name when there is no text', () => {
  const el = elem({ attrs: { role: 'navigation' }, tagName: 'NAV' });
  const role = LocatorUtils.generateLocators(el).find((l) => l.strategy === 'role');
  assert.equal(role.locator, "getByRole('navigation')");
});

test('generateLocators only offers a text locator for text-bearing elements', () => {
  const button = LocatorUtils.generateLocators(elem({ textContent: 'Click me', tagName: 'BUTTON' }));
  assert.ok(button.some((l) => l.strategy === 'text'));

  const div = LocatorUtils.generateLocators(elem({ textContent: 'Click me', tagName: 'DIV' }));
  assert.equal(div.length, 0);
});

test('bestLocator picks the top candidate, or a tag fallback when none exist', () => {
  const best = LocatorUtils.bestLocator(elem({
    attrs: { 'data-testid': 'cart' },
    id: 'cart-node',
    tagName: 'BUTTON',
    textContent: 'Cart',
  }));
  assert.equal(best.strategy, 'data-testid');

  const fallback = LocatorUtils.bestLocator(elem({ tagName: 'SECTION' }));
  assert.deepEqual(fallback, { strategy: 'tag', locator: "locator('section')", score: 0 });
});
