import assert from 'node:assert/strict';
import { StudioSession } from './session.mjs';

const sandbox = new URL('../public/sandbox.html', import.meta.url).href;
const session = new StudioSession();

async function waitFor(fn, label) {
  const start = Date.now();
  while (Date.now() - start < 4000) {
    if (fn()) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`${label}\n${JSON.stringify(session.actions, null, 2)}`);
}

try {
  await session.start({ url: sandbox, headed: false });
  assert.equal(session.actions[0]?.type, 'goto');

  await session.page.getByLabel('Todo').fill('Buy milk');
  await waitFor(() => session.actions.some((action) => action.type === 'fill' && action.value === 'Buy milk'), 'fill was not recorded');

  const button = await session.page.getByRole('button', { name: 'Add' }).boundingBox();
  assert.ok(button, 'Add button has no box');
  await session.click(button.x + button.width / 2, button.y + button.height / 2);
  await waitFor(() => session.actions.some((action) => action.type === 'click'), 'click was not recorded');

  const items = await session.page.locator('#list li').allTextContents();
  assert.ok(items.some((item) => item.includes('Buy milk')), `todo was not added: ${items.join(' | ')}`);

  const heading = await session.page.getByRole('heading', { name: 'Studio Todo' }).boundingBox();
  assert.ok(heading, 'heading has no box');
  await session.pick(heading.x + 10, heading.y + 10);
  session.addAssert('text');

  const code = session.code();
  assert.match(code, /Buy milk/);
  assert.match(code, /toContainText\("Studio Todo"\)/);
  assert.match(code, /getByRole|getByLabel|getByPlaceholder/);

  const replay = await session.replay();
  if (!replay.ok) throw new Error(replay.log.join('\n'));
  const after = await session.page.locator('#list li').allTextContents();
  assert.ok(after.some((item) => item.includes('Buy milk')), 'replay did not add the todo');

  const run = await session.runSpec(session.code(), 'typescript', false);
  if (!run.ok) throw new Error(run.log.join('\n'));
  console.log('self-check passed');
} finally {
  await session.closeBrowser();
}
