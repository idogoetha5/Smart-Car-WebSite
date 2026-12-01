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


  it('shows the required third-party fields and the only opt-out below them', async () => {
    draft(5, null);
    await act(async () => root.render(createElement(AccidentReportForm, { locale })));
    await clickButton(labels.continue);
    expect(host.querySelector('h1')?.textContent).toBe(labels.q7Title);
    const owner = host.querySelector('#ownerName')!;
    const optOut = host.querySelector<HTMLInputElement>('#no-third-party')!;
    expect(owner.compareDocumentPosition(optOut) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(optOut.parentElement?.textContent).toContain(labels.noOnlyOurs);
    expect(optOut.checked).toBe(false);
    expect(host.querySelector('input[name="accident-third-party"]')).toBeNull();
    await clickButton(labels.continue);
    expect(host.querySelector('#otherPlate-err')).not.toBeNull();
    expect(host.querySelector('#ownerName-err')).not.toBeNull();

    await act(async () => optOut.click());
    expect(host.querySelector('#otherPlate')).toBeNull();
    await clickButton(labels.continue);
    expect(host.querySelector('h1')?.textContent).toBe(labels.q9Title);
    await clickButton(labels.back);
    expect(host.querySelector<HTMLInputElement>('#no-third-party')?.checked).toBe(true);
  });

  it('resumes previously saved third-party owner details on the combined screen', async () => {
    draft(8, true);
    await act(async () => root.render(createElement(AccidentReportForm, { locale })));
    expect(host.querySelector('h1')?.textContent).toBe(labels.q7Title);
    expect(host.querySelector('#ownerName')).not.toBeNull();
  });
});
