import assert from 'node:assert/strict';
import test, { afterEach } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { THEME_BOOTSTRAP, useTheme } from '../../src/features/farm-simulation/lib/useTheme.ts';

const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');

function withWindowStorage(storage: { getItem: (key: string) => string | null }) {
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage: storage },
  });
}

function renderInitialTheme(): string {
  function Probe() {
    const { theme } = useTheme();
    return createElement('span', { 'data-theme-value': theme }, theme);
  }
  const html = renderToStaticMarkup(createElement(Probe));
  const match = html.match(/data-theme-value="([^"]+)"/);
  assert.ok(match, `expected rendered theme probe in ${html}`);
  return match[1];
}

function runBootstrap(storage: { getItem: (key: string) => string | null }): string {
  const doc = { documentElement: { dataset: { theme: '' } } };
  const fn = new Function('localStorage', 'document', THEME_BOOTSTRAP);
  fn(storage, doc);
  return doc.documentElement.dataset.theme;
}

afterEach(() => {
  if (originalWindow) {
    Object.defineProperty(globalThis, 'window', originalWindow);
  } else {
    Reflect.deleteProperty(globalThis, 'window');
  }
});

test('useTheme: readStoredTheme defaults to light when storage is empty, invalid, or throws', () => {
  for (const raw of [null, '', 'system', 'auto']) {
    const storage = { getItem: () => raw };
    withWindowStorage(storage);
    assert.equal(renderInitialTheme(), 'light');
    assert.equal(runBootstrap(storage), 'light');
  }

  const throwing = {
    getItem: () => {
      throw new Error('storage disabled');
    },
  };
  withWindowStorage(throwing);
  assert.equal(renderInitialTheme(), 'light');
  assert.equal(runBootstrap(throwing), 'light');
});

test('useTheme: readStoredTheme honors stored dark and light preferences', () => {
  for (const expected of ['dark', 'light'] as const) {
    const storage = { getItem: (key: string) => (key === 'agriquill.theme' ? expected : null) };
    withWindowStorage(storage);
    assert.equal(renderInitialTheme(), expected);
    assert.equal(runBootstrap(storage), expected);
  }
});
