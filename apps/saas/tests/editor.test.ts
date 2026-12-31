import { it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import Desk from '../src/app/creator/page';
import Proof, { blankRecord, isDirty } from '../src/app/creator/Proof';
import { recordSchema } from '../../../packages/cloud/src/creator/model';
const { state } = vi.hoisted(() => ({ state: vi.fn() }));
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useState: state,
  useEffect: vi.fn(),
}));
vi.mock('@content-lab/ui', () => ({ toast: {} }));
state.mockImplementation((value) => [value, vi.fn()]);
it('offers both options after revocation', () => {
  state.mockReturnValueOnce([
    {
      configured: true,
      channel: { status: 'reconnect_required' },
      records: [],
      recordPairs: [],
      reports: [],
    },
    vi.fn(),
  ]);
  const html = renderToStaticMarkup(createElement(Desk));
  expect(html.includes('Reconnect')).toBe(true);
  expect(html.includes('Disconnect')).toBe(true);
});
it('marks an idea as unsaved and accepts the normalized saved record', () => {
  const draft = { record: blankRecord(' trial '), revision: 0 };
  const saved = { record: recordSchema.parse(draft.record), revision: 1 };
  const render = (d: typeof draft) =>
    renderToStaticMarkup(
      createElement(Proof, {
        records: [saved],
        draft: d,
        pairs: [],
        busy: false,
        change: vi.fn(),
        submit: vi.fn(),
      }),
    );
  expect(render(draft).includes('Unsaved edits')).toBe(true);
  expect(render(saved).includes('Unsaved edits')).toBe(false);
});
it('ignores server key ordering after save', () => {
  const record = blankRecord('Trial');
  expect(
    isDirty({ record, revision: 1 }, [
      { record: recordSchema.parse(record), revision: 1 },
    ]),
  ).toBe(false);
});
