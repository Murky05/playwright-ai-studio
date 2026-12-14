import assert from 'node:assert/strict';
import test from 'node:test';
import { toSpec, summarize, sameBest } from './codegen.mjs';

const role = { method: 'getByRole', strategy: 'role', score: 93, role: 'button', name: 'Add "item"', testId: '', selector: '' };
const label = { method: 'getByLabel', strategy: 'label', score: 90, role: '', name: 'Todo', testId: '', selector: '' };

test('typescript spec quotes names and fill values', () => {
  const code = toSpec([
    { type: 'goto', url: 'https://example.com/app' },
    { type: 'fill', best: label, value: 'Buy "milk"' },
    { type: 'click', best: role },
    { type: 'assertVisible', best: role },
    { type: 'assertText', best: label, text: 'Buy "milk"' },
  ], { language: 'typescript', testName: 'adds a todo' });

  assert.match(code, /import \{ test, expect \} from '@playwright\/test'/);
  assert.match(code, /test\("adds a todo"/);
  assert.match(code, /page\.goto\("https:\/\/example\.com\/app"\)/);
  assert.match(code, /getByLabel\("Todo"\)\.fill\("Buy \\"milk\\""\)/);
  assert.match(code, /getByRole\("button", \{ name: "Add \\"item\\"" \}\)\.click\(\)/);
  assert.match(code, /toBeVisible\(\)/);
  assert.match(code, /toContainText\("Buy \\"milk\\""\)/);
});

test('python spec uses snake_case locators', () => {
  const code = toSpec([
    { type: 'goto', url: 'https://example.com' },
    { type: 'select', best: label, value: 'High' },
    { type: 'check', best: role },
  ], { language: 'python', testName: 'Priority check' });

  assert.match(code, /def test_priority_check\(page: Page\)/);
  assert.match(code, /page\.get_by_label\("Todo"\)\.select_option\("High"\)/);
  assert.match(code, /page\.get_by_role\("button", name="Add \\"item\\""\)\.check\(\)/);
  assert.doesNotMatch(code, /await /);
});

test('empty recording still produces a runnable file', () => {
  const code = toSpec([], { language: 'javascript', testName: 'recorded flow' });
  assert.match(code, /test\("recorded flow"/);
  assert.match(code, /Record a flow/);
});

test('summaries and locator equality', () => {
  assert.equal(summarize({ type: 'click', best: role }), 'Click button "Add "item""');
  assert.equal(sameBest(role, { ...role }), true);
  assert.equal(sameBest(role, label), false);
});
