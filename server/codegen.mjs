export function sameBest(a, b) {
  if (!a || !b) return false;
  return a.method === b.method
    && a.role === b.role
    && a.name === b.name
    && a.testId === b.testId
    && a.selector === b.selector;
}

function str(value) {
  return JSON.stringify(String(value ?? ''));
}

export function jsLocator(best) {
  if (!best) return null;
  switch (best.method) {
    case 'getByRole':
      return best.name
        ? `getByRole(${str(best.role)}, { name: ${str(best.name)} })`
        : `getByRole(${str(best.role)})`;
    case 'getByLabel':
      return `getByLabel(${str(best.name)})`;
    case 'getByPlaceholder':
      return `getByPlaceholder(${str(best.name)})`;
    case 'getByText':
      return `getByText(${str(best.name)})`;
    case 'getByTestId':
      return `getByTestId(${str(best.testId)})`;
    case 'locator':
      return `locator(${str(best.selector)})`;
    default:
      return null;
  }
}

export function pyLocator(best) {
  if (!best) return null;
  switch (best.method) {
    case 'getByRole':
      return best.name
        ? `get_by_role(${str(best.role)}, name=${str(best.name)})`
        : `get_by_role(${str(best.role)})`;
    case 'getByLabel':
      return `get_by_label(${str(best.name)})`;
    case 'getByPlaceholder':
      return `get_by_placeholder(${str(best.name)})`;
    case 'getByText':
      return `get_by_text(${str(best.name)})`;
    case 'getByTestId':
      return `get_by_test_id(${str(best.testId)})`;
    case 'locator':
      return `locator(${str(best.selector)})`;
    default:
      return null;
  }
}

export function formatLocator(best, language = 'typescript') {
  const body = language === 'python' ? pyLocator(best) : jsLocator(best);
  return body ? `page.${body}` : 'page';
}

export function locatorLabel(best) {
  if (!best) return 'page';
  if (best.method === 'getByRole') return `${best.role}${best.name ? ` "${best.name}"` : ''}`;
  if (best.method === 'getByTestId') return `testid "${best.testId}"`;
  if (best.method === 'locator') return best.selector;
  return `${best.strategy || best.method} "${best.name || ''}"`;
}

function shortUrl(url) {
  try {
    const parsed = new URL(url);
    return `${parsed.host}${parsed.pathname}`;
  } catch {
    return url;
  }
}

export function summarize(action) {
  const target = locatorLabel(action.best);
  switch (action.type) {
    case 'goto':
      return `Open ${shortUrl(action.url)}`;
    case 'click':
      return `Click ${target}`;
    case 'fill':
      return `Fill ${target} with "${action.value}"`;
    case 'press':
      return `Press ${action.key}${action.best ? ` on ${target}` : ''}`;
    case 'check':
      return `Check ${target}`;
    case 'uncheck':
      return `Uncheck ${target}`;
    case 'select':
      return `Select "${action.value}" in ${target}`;
    case 'assertVisible':
      return `Expect ${target} to be visible`;
    case 'assertText':
      return `Expect ${target} to contain "${action.text}"`;
    case 'assertURL':
      return `Expect URL ${shortUrl(action.url)}`;
    case 'dialog':
      return `Accept ${action.dialogType || 'dialog'}`;
    default:
      return action.type;
  }
}

function renderStep(action, language) {
  const python = language === 'python';
  const loc = python ? pyLocator(action.best) : jsLocator(action.best);
  const lead = python ? '' : 'await ';
  const end = python ? '' : ';';

  switch (action.type) {
    case 'goto':
      return `${lead}page.goto(${str(action.url)})${end}`;
    case 'click':
      return loc ? `${lead}page.${loc}.click()${end}` : null;
    case 'fill':
      return loc ? `${lead}page.${loc}.fill(${str(action.value)})${end}` : null;
    case 'press':
      if (loc) return `${lead}page.${loc}.press(${str(action.key)})${end}`;
      return `${lead}page.keyboard.press(${str(action.key)})${end}`;
    case 'check':
      return loc ? `${lead}page.${loc}.check()${end}` : null;
    case 'uncheck':
      return loc ? `${lead}page.${loc}.uncheck()${end}` : null;
    case 'select':
      return loc ? `${lead}page.${loc}.${python ? 'select_option' : 'selectOption'}(${str(action.value)})${end}` : null;
    case 'assertVisible':
      return loc
        ? (python ? `expect(page.${loc}).to_be_visible()` : `await expect(page.${loc}).toBeVisible();`)
        : null;
    case 'assertText':
      return loc
        ? (python
          ? `expect(page.${loc}).to_contain_text(${str(action.text)})`
          : `await expect(page.${loc}).toContainText(${str(action.text)});`)
        : null;
    case 'assertURL':
      return python
        ? `expect(page).to_have_url(${str(action.url)})`
        : `await expect(page).toHaveURL(${str(action.url)});`;
    case 'dialog': {
      const message = String(action.message || '').replace(/\s+/g, ' ').slice(0, 140);
      return python ? `# accepted ${action.dialogType || 'dialog'}: ${message}` : `// accepted ${action.dialogType || 'dialog'}: ${message}`;
    }
    default:
      return null;
  }
}

function slug(name) {
  const value = String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  const safe = value || 'recorded_flow';
  return /^[0-9]/.test(safe) ? `t_${safe}` : safe;
}

export function toSpec(actions, { language = 'typescript', testName = 'recorded flow' } = {}) {
  const lines = (actions || []).map((action) => renderStep(action, language)).filter(Boolean);
  const pad = language === 'python' ? '    ' : '  ';
  const body = lines.length
    ? lines.map((line) => pad + line).join('\n')
    : `${pad}${language === 'python' ? '# ' : '// '}Record a flow in Playwright Studio and the steps will appear here.`;
  const title = str(testName || 'recorded flow');

  if (language === 'python') {
    return `from playwright.sync_api import Page, expect

def test_${slug(testName)}(page: Page) -> None:
${body}
`;
  }

  return `import { test, expect } from '@playwright/test';

test(${title}, async ({ page }) => {
${body}
});
`;
}
