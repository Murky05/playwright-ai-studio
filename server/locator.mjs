export function playwrightLocator(page, best) {
  if (!best) throw new Error('This step has no locator');
  switch (best.method) {
    case 'getByRole':
      return best.name ? page.getByRole(best.role, { name: best.name }) : page.getByRole(best.role);
    case 'getByLabel':
      return page.getByLabel(best.name);
    case 'getByPlaceholder':
      return page.getByPlaceholder(best.name);
    case 'getByText':
      return page.getByText(best.name);
    case 'getByTestId':
      return page.getByTestId(best.testId);
    case 'locator':
      return page.locator(best.selector);
    default:
      throw new Error(`Unknown locator ${best.method}`);
  }
}
