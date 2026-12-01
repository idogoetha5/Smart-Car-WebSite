// @vitest-environment happy-dom

import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AccidentReportForm from './AccidentReportForm';
import { T } from './strings';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

const draftKey = 'smartcar-accident-report';
let host: HTMLDivElement;
let root: Root;

function draft(step: number, otherInvolved: boolean | null) {
  localStorage.setItem(draftKey, JSON.stringify({
    v: 1,
    draftId: 'test-draft',
    step,
    savedAt: Date.now(),
    form: { plate: '12345678', model: 'Test car', otherInvolved, injured: false, police: false },
  }));
}

async function clickButton(label: string) {
  const button = [...host.querySelectorAll('button')].find((button) => button.textContent?.trim() === label);
  expect(button).toBeDefined();
  await act(async () => button!.click());
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const storage = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe.each(['he', 'en'] as const)('third-party choice in %s', (locale) => {
  const labels = T[locale];

  it('asks before the plate, blocks continuation until selected, and restores an unclassified draft', async () => {
    draft(4, null);
    await act(async () => root.render(createElement(AccidentReportForm, { locale })));
    const question = host.querySelector('#otherInvolved')!;
    const plate = host.querySelector('#plate')!;
    expect(question.compareDocumentPosition(plate) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await clickButton(labels.start);
    expect(question.querySelector('#otherInvolved-err')?.textContent).toBe(labels.errOther);

    const noThirdParty = question.querySelector<HTMLInputElement>('label:last-child input')!;
    expect(noThirdParty.parentElement?.textContent).toContain(labels.noOnlyOurs);
    await act(async () => noThirdParty.click());
    await clickButton(labels.start);
    expect(host.querySelector('h1')?.textContent).toBe(labels.q1Title);
  });

  it.each([true, false])('only asks for third-party vehicle details when involvement is %s', async (involved) => {
    draft(5, involved);
    await act(async () => root.render(createElement(AccidentReportForm, { locale })));
    await clickButton(labels.continue);
    expect(host.querySelector('h1')?.textContent).toBe(involved ? labels.q7Title : labels.q9Title);
    expect(!!host.querySelector('#otherPlate')).toBe(involved);
    if (involved) {
      await clickButton(labels.continue);
      expect(host.querySelector('#otherPlate-err')).not.toBeNull();
    }
  });
});
