const assert = require('node:assert/strict');
const test = require('node:test');

const qualityModule = import('../../site/src/rendering/effects/quality.js');
const advancedModule = import('../../site/src/rendering/effects/advanced-quality.js');

const legacyLevels = {
  cityReflection: 1,
  waterMirror: 1,
  wetMirror: 1,
  shadowDistance: 1,
  contact: 1,
  gtao: 1,
  sunRays: 1,
  corners: 1,
  clouds: 1,
  daylight: 1,
  wind: 1,
  viewDistance: 1,
  relief: 1,
  sharpness: 1,
  aa: 2,
  colors: 1,
  enhancement: 1,
  localContrast: 0,
  outlines: 0,
  stainedGlass: 0,
  colorMatrix: 0,
};

function advancedLevels(quality) {
  return Object.fromEntries(Object.keys(legacyLevels).map((key) => [key, quality[key]]));
}

test('visual presets preserve the calibrated advanced defaults', async () => {
  const { advancedDefaults } = await advancedModule;
  const { presets } = await qualityModule;

  assert.deepEqual(advancedDefaults, legacyLevels);
  assert.deepEqual(Object.keys(presets).sort(), ['alta', 'baixa', 'desligada', 'maxima', 'media']);
  for (const [name, quality] of Object.entries(presets)) {
    assert.deepEqual(advancedLevels(quality), legacyLevels, name);
  }
});

test('partial quality updates accept only numeric advanced levels and preserve their base', async () => {
  const { presets, validateQuality } = await qualityModule;
  const base = Object.freeze({ ...presets.alta, contact: 2, clouds: 0 });

  for (const level of [0, 1, 2]) {
    const partial = Object.fromEntries(Object.keys(legacyLevels).map((key) => [key, level]));
    assert.deepEqual(validateQuality(partial, base), { ...base, ...partial });
  }

  const partial = {
    waterMirror: 0,
    gtao: 2,
    contact: '0',
    clouds: 3,
    outlines: -1,
    aa: 1.5,
    sharpness: null,
    daylight: NaN,
    wind: true,
    unknown: 2,
  };
  assert.deepEqual(validateQuality(partial, base), { ...base, waterMirror: 0, gtao: 2 });
  assert.deepEqual(validateQuality(null, base), base);
});

test('stored custom quality restores advanced choices and supplies defaults for old or invalid levels', async (context) => {
  const { presets, readVisualPreferences, validateQuality } = await qualityModule;
  const entries = new Map();
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key) => entries.get(key) ?? null,
      setItem: (key, value) => entries.set(key, value),
    },
  });
  context.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete globalThis.localStorage;
  });

  const url = new URLSearchParams();
  const max = presets.maxima;
  const custom = {
    predef: 'personalizada',
    ciclo: false,
    fps: true,
    movel: false,
    q: validateQuality({ waterMirror: 0, gtao: 2, outlines: 1, aa: 0, resolucao: 0.75 }, max),
  };
  const desktopKey = 'editor-visual-v1';
  const mobileKey = 'bairro-visual-v1';
  localStorage.setItem(desktopKey, JSON.stringify({ predef: 'baixa' }));
  localStorage.setItem(mobileKey, JSON.stringify(custom));
  assert.deepEqual(readVisualPreferences(url, false, true), {
    initialPreset: 'personalizada',
    preferences: custom,
  });
  assert.equal(readVisualPreferences(url, false).initialPreset, 'baixa');

  localStorage.setItem(
    mobileKey,
    JSON.stringify({
      predef: 'personalizada',
      q: { pos: 1, waterMirror: '2', aa: 3, colorMatrix: null, localContrast: 2 },
    }),
  );
  const restored = readVisualPreferences(url, false, true);
  assert.equal(restored.initialPreset, 'personalizada');
  assert.deepEqual(restored.preferences.q, { ...max, pos: 1, reflexos: 1, localContrast: 2 });

  localStorage.setItem(mobileKey, '{');
  assert.deepEqual(readVisualPreferences(url, false, true), {
    initialPreset: 'desligada',
    preferences: { ciclo: true, fps: false },
  });
});
