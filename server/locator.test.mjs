import assert from 'node:assert/strict';
import test from 'node:test';
import { playwrightLocator } from './locator.mjs';

function fakePage() {
  const calls = [];
  const record = (method) => (...args) => {
    calls.push({ method, args });
    return { method, args };
  };
  return {
    calls,
    getByRole: record('getByRole'),
    getByLabel: record('getByLabel'),
    getByPlaceholder: record('getByPlaceholder'),
    getByText: record('getByText'),
    getByTestId: record('getByTestId'),
    locator: record('locator'),
  };
}

test('getByRole forwards the name option only when present', () => {
  const withName = fakePage();
  playwrightLocator(withName, { method: 'getByRole', role: 'button', name: 'Save' });
  assert.deepEqual(withName.calls, [{ method: 'getByRole', args: ['button', { name: 'Save' }] }]);

  const withoutName = fakePage();
  playwrightLocator(withoutName, { method: 'getByRole', role: 'list', name: '' });
  assert.deepEqual(withoutName.calls, [{ method: 'getByRole', args: ['list'] }]);
});

test('each locator method maps to its page call with the right argument', () => {
  const cases = [
    [{ method: 'getByLabel', name: 'Email' }, { method: 'getByLabel', args: ['Email'] }],
    [{ method: 'getByPlaceholder', name: 'Search' }, { method: 'getByPlaceholder', args: ['Search'] }],
    [{ method: 'getByText', name: 'Welcome' }, { method: 'getByText', args: ['Welcome'] }],
    [{ method: 'getByTestId', testId: 'cart' }, { method: 'getByTestId', args: ['cart'] }],
    [{ method: 'locator', selector: '.row:first-child' }, { method: 'locator', args: ['.row:first-child'] }],
  ];
  for (const [best, expected] of cases) {
    const page = fakePage();
    playwrightLocator(page, best);
    assert.deepEqual(page.calls, [expected]);
  }
});

test('a missing locator throws a clear error', () => {
  assert.throws(() => playwrightLocator(fakePage(), null), /no locator/);
});

test('an unknown method throws instead of silently returning the page', () => {
  assert.throws(
    () => playwrightLocator(fakePage(), { method: 'getByVibes' }),
    /Unknown locator getByVibes/,
  );
});
