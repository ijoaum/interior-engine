const assert = require('node:assert/strict');
const test = require('node:test');

const qualityModule = import('../../site/src/rendering/effects/quality.js');
const advancedModule = import('../../site/src/rendering/effects/advanced-quality.js');

function provideStorage(context, entries = {}) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key) => (Object.hasOwn(entries, key) ? JSON.stringify(entries[key]) : null),
    },
  });
  context.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete globalThis.localStorage;
  });
}

test('standalone starts with effects off on both hardware and software renderers', async (context) => {
  const { readVisualPreferences } = await qualityModule;
  provideStorage(context);
  const url = new URLSearchParams();
  const defaults = { ciclo: true, fps: false };

  assert.deepEqual(readVisualPreferences(url, false, true), {
    initialPreset: 'desligada',
    preferences: defaults,
  });
  assert.deepEqual(readVisualPreferences(url, true, true), {
    initialPreset: 'desligada',
    preferences: defaults,
  });
  assert.deepEqual(readVisualPreferences(url, false), {
    initialPreset: 'maxima',
    preferences: defaults,
  });
  assert.deepEqual(readVisualPreferences(url, true), {
    initialPreset: 'desligada',
    preferences: defaults,
  });
});

test('standalone and editor read their own saved visual preferences', async (context) => {
  const { readVisualPreferences } = await qualityModule;
  const { advancedDefaults } = await advancedModule;
  const desktop = { predef: 'baixa', ciclo: true, fps: false, movel: true };
  const mobile = {
    predef: 'personalizada',
    ciclo: false,
    fps: true,
    movel: false,
    q: { sombra: 2, vegetacao: 1, pos: 1, vida: 0, reflexos: 0, resolucao: 0.5, auto: false },
  };
  provideStorage(context, { 'editor-visual-v1': desktop, 'bairro-visual-v1': mobile });
  const url = new URLSearchParams();

  assert.deepEqual(readVisualPreferences(url, false, true), {
    initialPreset: 'personalizada',
    preferences: { ...mobile, q: { ...advancedDefaults, ...mobile.q } },
  });
  assert.deepEqual(readVisualPreferences(url, false), {
    initialPreset: 'baixa',
    preferences: desktop,
  });
});

test('URL overrides select startup quality without replacing saved preferences', async (context) => {
  const { readVisualPreferences } = await qualityModule;
  const desktop = { predef: 'alta', ciclo: true, fps: false };
  const mobile = { predef: 'baixa', ciclo: false, fps: true };
  provideStorage(context, { 'editor-visual-v1': desktop, 'bairro-visual-v1': mobile });
  const explicit = new URLSearchParams('qualidade=MAXIMA&visual=0');
  const legacy = new URLSearchParams('qualidade=unknown&visual=2');
  const invalid = new URLSearchParams('qualidade=unknown&visual=invalid');

  assert.deepEqual(readVisualPreferences(explicit, true, true), {
    initialPreset: 'maxima',
    preferences: mobile,
  });
  assert.deepEqual(readVisualPreferences(legacy, true, true), {
    initialPreset: 'maxima',
    preferences: mobile,
  });
  assert.deepEqual(readVisualPreferences(invalid, true, true), {
    initialPreset: 'baixa',
    preferences: mobile,
  });
  assert.deepEqual(readVisualPreferences(explicit, true), {
    initialPreset: 'maxima',
    preferences: desktop,
  });
});
