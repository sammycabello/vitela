const canvas = document.getElementById("previewCanvas");
const canvasSizeLabel = document.getElementById("canvasSizeLabel");
const canvasDropZone = document.getElementById("canvasDropZone");
const canvasEmptyHint = document.getElementById("canvasEmptyHint");
const ctx = canvas.getContext("2d");
const fileInput = document.getElementById("fileInput");
const exportBtn = document.getElementById("exportBtn");
const renderSequenceBtn = document.getElementById("renderSequenceBtn");
const clearBtn = document.getElementById("clearBtn");
const renderStatus = document.getElementById("renderStatus");
const layersList = document.getElementById("layersList");
const presetSelect = document.getElementById("presetSelect");
const loadPresetBtn = document.getElementById("loadPresetBtn");
const savePresetBtn = document.getElementById("savePresetBtn");
const deletePresetBtn = document.getElementById("deletePresetBtn");
const exportPresetsBtn = document.getElementById("exportPresetsBtn");
const importPresetsBtn = document.getElementById("importPresetsBtn");
const importPresetsInput = document.getElementById("importPresetsInput");
const settingsContext = document.getElementById("settingsContext");
const settingsContextLabel = document.getElementById("settingsContextLabel");
const resetLayerOverridesBtn = document.getElementById("resetLayerOverridesBtn");

const controls = {
  canvasPreset: document.getElementById("canvasPreset"),
  imageFit: document.getElementById("imageFit"),
  baseBlur: document.getElementById("baseBlur"),
  veilStep: document.getElementById("veilStep"),
  paperWarmthStep: document.getElementById("paperWarmthStep"),
  blurStep: document.getElementById("blurStep"),
  paperTranslucency: document.getElementById("paperTranslucency"),
  colorTolerance: document.getElementById("colorTolerance"),
  inkStrength: document.getElementById("inkStrength"),
  inkBleed: document.getElementById("inkBleed"),
  grainAmount: document.getElementById("grainAmount"),
  scannerBgMode: document.getElementById("scannerBgMode"),
  scannerBgIntensity: document.getElementById("scannerBgIntensity"),
  stackOffsetY: document.getElementById("stackOffsetY"),
  stackOffsetZ: document.getElementById("stackOffsetZ"),
  stackRotation: document.getElementById("stackRotation"),
  stackRotationZoom: document.getElementById("stackRotationZoom"),
  stackOffsetYNum: document.getElementById("stackOffsetYNum"),
  stackOffsetZNum: document.getElementById("stackOffsetZNum"),
  stackRotationNum: document.getElementById("stackRotationNum"),
  stackRotationZoomNum: document.getElementById("stackRotationZoomNum"),
  baseBlurOut: document.getElementById("baseBlurOut"),
  veilStepOut: document.getElementById("veilStepOut"),
  paperWarmthStepOut: document.getElementById("paperWarmthStepOut"),
  blurStepOut: document.getElementById("blurStepOut"),
  paperTranslucencyOut: document.getElementById("paperTranslucencyOut"),
  colorToleranceOut: document.getElementById("colorToleranceOut"),
  inkStrengthOut: document.getElementById("inkStrengthOut"),
  inkBleedOut: document.getElementById("inkBleedOut"),
  grainAmountOut: document.getElementById("grainAmountOut"),
  scannerBgIntensityOut: document.getElementById("scannerBgIntensityOut"),
};

const CANVAS_PRESETS = {
  "16:9": { width: 1920, height: 1080, label: "16:9" },
  "9:16": { width: 1080, height: 1920, label: "9:16 · ig story" },
  "4:5": { width: 1080, height: 1350, label: "4:5 · ig portrait" },
  "1:1": { width: 1080, height: 1080, label: "1:1 · square" },
};
const VALID_IMAGE_FITS = new Set(["cover", "contain", "stretch"]);

let layers = [];
let layerIdCounter = 1;
let selectedLayerIndex = -1;
let cachedGlobalSettings = null;
let renderFrameId = 0;

const LAYER_OVERRIDE_KEYS = new Set([
  "baseBlur",
  "veilStep",
  "paperWarmthStep",
  "blurStep",
  "paperTranslucency",
  "colorTolerance",
  "inkStrength",
  "inkBleed",
]);

const parseSlideOrder = (n) =>
  n.match(/(\d+)(?!.*\d)/) ? Number(n.match(/(\d+)(?!.*\d)/)[1]) : Number.MAX_SAFE_INTEGER;

const baseWorkCanvas = document.createElement("canvas");
const baseWorkCtx = baseWorkCanvas.getContext("2d", { willReadFrequently: true });
const inkMaskCanvas = document.createElement("canvas");
const inkMaskCtx = inkMaskCanvas.getContext("2d", { willReadFrequently: true });
const bleedWorkCanvas = document.createElement("canvas");
const bleedWorkCtx = bleedWorkCanvas.getContext("2d", { willReadFrequently: true });

let dragIndex = -1;
let isRenderingSequence = false;
const PRESETS_STORAGE_KEY = "vellum-presets-v1";
const DEFAULT_PRESET_NAME = "default";
const SETTINGS_DEFAULTS = {
  canvasPreset: "16:9",
  imageFit: "cover",
  baseBlur: 0.35,
  veilStep: 0,
  paperWarmthStep: 0.049,
  blurStep: 1.5,
  paperTranslucency: 0.76,
  colorTolerance: 0.09,
  inkStrength: 1.05,
  inkBleed: 0.22,
  grainAmount: 0.075,
  scannerBgMode: "white",
  scannerBgIntensity: 0.696,
  stackOffsetY: 0.5,
  stackOffsetZ: 0.0004,
  stackRotation: 0.42,
  stackRotationZoom: 0.0055,
};

function hashStringSeed(str, fallback = 1) {
  let h = 2166136261 ^ fallback;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let paperFiberField = null;
const FIBER_SIZE = 256;
const FIBER_MASK = FIBER_SIZE - 1;

function sampleTileableGrid(grid, gridW, gridH, u, v) {
  const fx = u * gridW;
  const fy = v * gridH;
  const x0 = Math.floor(fx) % gridW;
  const y0 = Math.floor(fy) % gridH;
  const x1 = (x0 + 1) % gridW;
  const y1 = (y0 + 1) % gridH;
  const tx = fx - Math.floor(fx);
  const ty = fy - Math.floor(fy);
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const n00 = grid[y0 * gridW + x0];
  const n10 = grid[y0 * gridW + x1];
  const n01 = grid[y1 * gridW + x0];
  const n11 = grid[y1 * gridW + x1];
  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

function makeNoiseGrid(w, h, rand) {
  const g = new Float32Array(w * h);
  for (let i = 0; i < g.length; i += 1) g[i] = rand();
  return g;
}

function getPaperFiberField() {
  if (paperFiberField) return paperFiberField;
  const rand = mulberry32(0x56495445);
  const gCoarse = makeNoiseGrid(12, 12, rand);
  const gFiber = makeNoiseGrid(24, 42, rand);
  const gFine = makeNoiseGrid(72, 72, rand);

  const field = new Float32Array(FIBER_SIZE * FIBER_SIZE);
  let minV = Infinity;
  let maxV = -Infinity;

  for (let y = 0; y < FIBER_SIZE; y += 1) {
    const v = y / FIBER_SIZE;
    for (let x = 0; x < FIBER_SIZE; x += 1) {
      const u = x / FIBER_SIZE;
      const val =
        sampleTileableGrid(gCoarse, 12, 12, u, v) * 0.42 +
        sampleTileableGrid(gFiber, 24, 42, u, v) * 0.36 +
        sampleTileableGrid(gFine, 72, 72, u, v) * 0.22;
      field[y * FIBER_SIZE + x] = val;
      if (val < minV) minV = val;
      if (val > maxV) maxV = val;
    }
  }

  const span = Math.max(0.0001, maxV - minV);
  for (let i = 0; i < field.length; i += 1) {
    field[i] = (field[i] - minV) / span;
  }

  paperFiberField = field;
  return paperFiberField;
}

function isProtectedPreset(name) {
  return String(name).toLowerCase() === DEFAULT_PRESET_NAME;
}

function resolveCanvasPreset(key) {
  return CANVAS_PRESETS[key] ? key : SETTINGS_DEFAULTS.canvasPreset;
}

function resolveImageFit(value) {
  return VALID_IMAGE_FITS.has(value) ? value : SETTINGS_DEFAULTS.imageFit;
}

function applyCanvasPresetDimensions(presetKey) {
  const key = resolveCanvasPreset(presetKey);
  const spec = CANVAS_PRESETS[key];
  if (canvas.width !== spec.width || canvas.height !== spec.height) {
    canvas.width = spec.width;
    canvas.height = spec.height;
  }
  updateCanvasSizeLabel();
}

function legacyIntensityFromPaperWhite(settings) {
  if (settings.paperWhite === undefined) return SETTINGS_DEFAULTS.scannerBgIntensity;
  const level = Number(settings.paperWhite);
  if (settings.scannerBgMode === "black") {
    return Math.max(0, Math.min(1, 1 - level / 40));
  }
  return Math.max(0, Math.min(1, (level - 232) / 23));
}

function scannerBackgroundFromParts(mode, intensity) {
  const t = Math.max(0, Math.min(1, intensity));
  if (mode === "black") {
    const v = Math.round((1 - t) * 40);
    return { mode, intensity: t, r: v, g: v, b: v, paperTone: 248 };
  }
  const v = Math.round(232 + t * 23);
  return { mode, intensity: t, r: v, g: v, b: v, paperTone: v };
}

function formatScannerBedLabel(scannerBg) {
  if (scannerBg.mode === "black") {
    return `rgb ${scannerBg.r}`;
  }
  return String(scannerBg.r);
}

function currentSettings() {
  return {
    canvasPreset: resolveCanvasPreset(controls.canvasPreset.value),
    imageFit: resolveImageFit(controls.imageFit.value),
    baseBlur: Number(controls.baseBlur.value),
    veilStep: Number(controls.veilStep.value),
    paperWarmthStep: Number(controls.paperWarmthStep.value),
    blurStep: Number(controls.blurStep.value),
    paperTranslucency: Number(controls.paperTranslucency.value),
    colorTolerance: Number(controls.colorTolerance.value),
    inkStrength: Number(controls.inkStrength.value),
    inkBleed: Number(controls.inkBleed.value),
    grainAmount: Number(controls.grainAmount.value),
    scannerBgMode: controls.scannerBgMode.value,
    scannerBgIntensity: Number(controls.scannerBgIntensity.value),
    stackOffsetY: Number(controls.stackOffsetY.value),
    stackOffsetZ: Number(controls.stackOffsetZ.value),
    stackRotation: Number(controls.stackRotation.value),
    stackRotationZoom: Number(controls.stackRotationZoom.value),
  };
}

function globalSettingsSnapshot() {
  if (selectedLayerIndex >= 0 && cachedGlobalSettings) return { ...cachedGlobalSettings };
  return currentSettings();
}

function layerOverrideValue(layer, key, globalValue) {
  const override = layer.overrides?.[key];
  return override === undefined ? globalValue : Number(override);
}

function layerHasOverrides(layer) {
  return Boolean(layer.overrides && Object.keys(layer.overrides).length);
}

function setLayerOverrideValue(layer, key, value) {
  if (!layer.overrides) layer.overrides = {};
  layer.overrides[key] = value;
}

function clearLayerOverrides(layer) {
  delete layer.overrides;
}

function effectiveControlValue(key, globals) {
  if (selectedLayerIndex < 0 || !LAYER_OVERRIDE_KEYS.has(key)) {
    return globals[key];
  }
  return layerOverrideValue(layers[selectedLayerIndex], key, globals[key]);
}

function syncSettingsRowIndicators() {
  const isLayerSelected = selectedLayerIndex >= 0;
  const activeLayer = isLayerSelected ? layers[selectedLayerIndex] : null;
  document.querySelectorAll(".gui-row[data-setting]").forEach((row) => {
    const key = row.dataset.setting;
    const isPerLayer = LAYER_OVERRIDE_KEYS.has(key);
    const hasOverride = Boolean(
      isLayerSelected && isPerLayer && activeLayer?.overrides && activeLayer.overrides[key] !== undefined
    );
    row.classList.toggle("is-overridden", hasOverride);
    row.classList.toggle("is-global-only", isLayerSelected && !isPerLayer);
  });
}

function syncControlsToSelection() {
  const globals = globalSettingsSnapshot();
  for (const key of LAYER_OVERRIDE_KEYS) {
    controls[key].value = String(effectiveControlValue(key, globals));
  }
  updateSettingsContextUi();
}

function updateSettingsContextUi() {
  if (!settingsContext || !settingsContextLabel || !resetLayerOverridesBtn) return;
  if (selectedLayerIndex < 0) {
    settingsContext.classList.remove("is-layer");
    settingsContextLabel.textContent = "global";
    resetLayerOverridesBtn.hidden = true;
    syncSettingsRowIndicators();
    return;
  }
  const layer = layers[selectedLayerIndex];
  settingsContext.classList.add("is-layer");
  settingsContextLabel.textContent = layer?.fileName ?? "layer";
  resetLayerOverridesBtn.hidden = !layerHasOverrides(layer);
  syncSettingsRowIndicators();
}

function selectLayer(index) {
  if (index < 0 || index >= layers.length) return;
  if (selectedLayerIndex === index) {
    deselectLayer();
    return;
  }
  if (selectedLayerIndex < 0) {
    cachedGlobalSettings = globalSettingsSnapshot();
  }
  selectedLayerIndex = index;
  syncControlsToSelection();
  updateLayersUi();
  scheduleRender();
}

function deselectLayer() {
  if (selectedLayerIndex < 0) return;
  if (cachedGlobalSettings) {
    applySettings(cachedGlobalSettings, { renderPreview: false });
  }
  selectedLayerIndex = -1;
  cachedGlobalSettings = null;
  updateSettingsContextUi();
  updateLayersUi();
  scheduleRender();
}

function syncGlobalCacheField(key, value) {
  if (cachedGlobalSettings) {
    cachedGlobalSettings[key] = value;
  }
}

function handleLayerAwareControlInput(key, value) {
  if (selectedLayerIndex >= 0 && LAYER_OVERRIDE_KEYS.has(key)) {
    setLayerOverrideValue(layers[selectedLayerIndex], key, value);
    controls[key].value = String(value);
    updateSettingsContextUi();
    updateLayersUi();
    scheduleRender();
    return;
  }
  controls[key].value = String(value);
  syncGlobalCacheField(key, value);
  scheduleRender();
}

function clampStackValue(value, min, max) {
  return Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
}

function setRangeNumberPair(rangeEl, numberEl, value, format) {
  const clamped = clampStackValue(value, Number(rangeEl.min), Number(rangeEl.max));
  rangeEl.value = String(clamped);
  numberEl.value = format(clamped);
}

function bindRangeNumber(key, rangeEl, numberEl, format) {
  const apply = (value) => {
    setRangeNumberPair(rangeEl, numberEl, value, format);
    syncGlobalCacheField(key, Number(rangeEl.value));
    scheduleRender();
  };

  rangeEl.addEventListener("input", () => apply(Number(rangeEl.value)));
  numberEl.addEventListener("input", () => {
    const raw = numberEl.value;
    if (raw === "" || raw === "-" || raw === "." || raw === "-.") return;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return;
    apply(parsed);
  });
  numberEl.addEventListener("change", () => {
    const parsed = Number(numberEl.value);
    apply(Number.isFinite(parsed) ? parsed : Number(rangeEl.value));
  });
}

function loadStoredPresets() {
  try {
    const raw = localStorage.getItem(PRESETS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    if (parsed && typeof parsed === "object") return parsed;
  } catch (error) {
    console.warn("could not load presets", error);
  }
  return { [DEFAULT_PRESET_NAME]: { ...SETTINGS_DEFAULTS } };
}

function saveStoredPresets(presets) {
  localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(presets));
}

function sanitizeSettings(settings) {
  if (!settings || typeof settings !== "object") return null;
  const numericFields = {
    baseBlur: Number(settings.baseBlur),
    veilStep: Number(settings.veilStep),
    paperWarmthStep: Number(settings.paperWarmthStep ?? SETTINGS_DEFAULTS.paperWarmthStep),
    blurStep: Number(settings.blurStep),
    paperTranslucency: Number(settings.paperTranslucency),
    colorTolerance: Number(settings.colorTolerance ?? SETTINGS_DEFAULTS.colorTolerance),
    inkStrength: Number(settings.inkStrength),
    inkBleed: Number(settings.inkBleed ?? SETTINGS_DEFAULTS.inkBleed),
    grainAmount: Number(settings.grainAmount),
    scannerBgIntensity: Number(
      settings.scannerBgIntensity ?? legacyIntensityFromPaperWhite(settings)
    ),
    stackOffsetY: Number(settings.stackOffsetY ?? SETTINGS_DEFAULTS.stackOffsetY),
    stackOffsetZ: Number(settings.stackOffsetZ ?? SETTINGS_DEFAULTS.stackOffsetZ),
    stackRotation: Number(settings.stackRotation ?? SETTINGS_DEFAULTS.stackRotation),
    stackRotationZoom: Number(settings.stackRotationZoom ?? SETTINGS_DEFAULTS.stackRotationZoom),
  };
  if (Object.values(numericFields).some((value) => Number.isNaN(value))) return null;
  return {
    canvasPreset: resolveCanvasPreset(settings.canvasPreset),
    imageFit: resolveImageFit(settings.imageFit),
    scannerBgMode: settings.scannerBgMode === "black" ? "black" : "white",
    ...numericFields,
  };
}

function refreshPresetSelect(preferredName = "") {
  const presets = loadStoredPresets();
  const names = Object.keys(presets).sort((a, b) => a.localeCompare(b, "en"));
  presetSelect.innerHTML = "";
  for (const name of names) {
    const option = document.createElement("option");
    option.value = name;
    option.textContent = name;
    presetSelect.append(option);
  }
  if (preferredName && names.includes(preferredName)) {
    presetSelect.value = preferredName;
  } else if (names.length) {
    presetSelect.value = names[0];
  }
}

function applySettings(settings, options = {}) {
  const { renderPreview = true } = options;
  const presetKey = resolveCanvasPreset(settings.canvasPreset);
  controls.canvasPreset.value = presetKey;
  controls.imageFit.value = resolveImageFit(settings.imageFit);
  applyCanvasPresetDimensions(presetKey);

  controls.baseBlur.value = String(settings.baseBlur ?? SETTINGS_DEFAULTS.baseBlur);
  controls.veilStep.value = String(settings.veilStep ?? SETTINGS_DEFAULTS.veilStep);
  controls.paperWarmthStep.value = String(settings.paperWarmthStep ?? SETTINGS_DEFAULTS.paperWarmthStep);
  controls.blurStep.value = String(settings.blurStep ?? SETTINGS_DEFAULTS.blurStep);
  controls.paperTranslucency.value = String(settings.paperTranslucency ?? SETTINGS_DEFAULTS.paperTranslucency);
  controls.colorTolerance.value = String(settings.colorTolerance ?? SETTINGS_DEFAULTS.colorTolerance);
  controls.inkStrength.value = String(settings.inkStrength ?? SETTINGS_DEFAULTS.inkStrength);
  controls.inkBleed.value = String(settings.inkBleed ?? SETTINGS_DEFAULTS.inkBleed);
  controls.grainAmount.value = String(settings.grainAmount ?? SETTINGS_DEFAULTS.grainAmount);
  controls.scannerBgMode.value = settings.scannerBgMode === "black" ? "black" : "white";
  controls.scannerBgIntensity.value = String(
    settings.scannerBgIntensity ?? legacyIntensityFromPaperWhite(settings)
  );
  setRangeNumberPair(
    controls.stackOffsetY,
    controls.stackOffsetYNum,
    settings.stackOffsetY ?? SETTINGS_DEFAULTS.stackOffsetY,
    (v) => v.toFixed(1)
  );
  setRangeNumberPair(
    controls.stackOffsetZ,
    controls.stackOffsetZNum,
    settings.stackOffsetZ ?? SETTINGS_DEFAULTS.stackOffsetZ,
    (v) => v.toFixed(4)
  );
  setRangeNumberPair(
    controls.stackRotation,
    controls.stackRotationNum,
    settings.stackRotation ?? SETTINGS_DEFAULTS.stackRotation,
    (v) => v.toFixed(2)
  );
  setRangeNumberPair(
    controls.stackRotationZoom,
    controls.stackRotationZoomNum,
    settings.stackRotationZoom ?? SETTINGS_DEFAULTS.stackRotationZoom,
    (v) => v.toFixed(4)
  );
  if (renderPreview) render();
}

function exportPresetsToJson() {
  const presets = loadStoredPresets();
  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    presets,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `vellum-presets-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function importPresetsFromJson(text) {
  const parsed = JSON.parse(text);
  const source = parsed?.presets && typeof parsed.presets === "object" ? parsed.presets : parsed;
  if (!source || typeof source !== "object") throw new Error("invalid presets json.");

  const current = loadStoredPresets();
  const merged = { ...current };
  let importedCount = 0;

  for (const [name, settings] of Object.entries(source)) {
    const cleanName = String(name).trim();
    if (!cleanName) continue;
    const sanitized = sanitizeSettings(settings);
    if (!sanitized) continue;
    merged[cleanName] = sanitized;
    importedCount += 1;
  }

  if (importedCount === 0) throw new Error("no valid presets in json.");
  saveStoredPresets(merged);
  refreshPresetSelect(DEFAULT_PRESET_NAME);
  return importedCount;
}

async function fileToImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function drawFittedImage(targetCtx, image, targetW, targetH, imageFit) {
  const imgW = image.naturalWidth || image.width || targetW;
  const imgH = image.naturalHeight || image.height || targetH;

  if (imageFit === "stretch") {
    targetCtx.drawImage(image, 0, 0, targetW, targetH);
    return;
  }

  if (imageFit === "contain") {
    targetCtx.fillStyle = "#ffffff";
    targetCtx.fillRect(0, 0, targetW, targetH);
    const scale = Math.min(targetW / imgW, targetH / imgH);
    const dw = imgW * scale;
    const dh = imgH * scale;
    const dx = (targetW - dw) * 0.5;
    const dy = (targetH - dh) * 0.5;
    targetCtx.drawImage(image, dx, dy, dw, dh);
    return;
  }

  const scale = Math.max(targetW / imgW, targetH / imgH);
  const dw = imgW * scale;
  const dh = imgH * scale;
  const dx = (targetW - dw) * 0.5;
  const dy = (targetH - dh) * 0.5;
  targetCtx.drawImage(image, dx, dy, dw, dh);
}

function updateCanvasSizeLabel() {
  if (!canvasSizeLabel || !canvas) return;
  const presetKey = resolveCanvasPreset(controls.canvasPreset.value);
  const spec = CANVAS_PRESETS[presetKey];
  const visibleCount = layers.filter((l) => l.visible).length;
  const layerSuffix = layers.length
    ? ` · ${visibleCount}/${layers.length} layer${layers.length === 1 ? "" : "s"}`
    : "";
  canvasSizeLabel.textContent = `${canvas.width}×${canvas.height} · ${spec.label}${layerSuffix}`;
}

function updateEmptyHint(scannerBg) {
  if (!canvasEmptyHint) return;
  canvasEmptyHint.hidden = layers.length > 0;
  canvasEmptyHint.classList.toggle("is-dark-bed", scannerBg.mode === "black");
}

const filmGrainCache = new Map();

function buildFilmGrainTile(tileSize, paperWhite) {
  const rand = mulberry32(0x67726169 ^ paperWhite);
  const noise = new Float32Array(tileSize * tileSize);
  for (let i = 0; i < noise.length; i += 1) {
    noise[i] = rand();
  }

  const tile = document.createElement("canvas");
  tile.width = tileSize;
  tile.height = tileSize;
  const tileCtx = tile.getContext("2d");
  const img = tileCtx.createImageData(tileSize, tileSize);
  const px = img.data;
  const warmShift = (paperWhite - 248) * 0.12;

  for (let y = 0; y < tileSize; y += 1) {
    for (let x = 0; x < tileSize; x += 1) {
      let sum = 0;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const nx = (x + dx + tileSize) % tileSize;
          const ny = (y + dy + tileSize) % tileSize;
          sum += noise[ny * tileSize + nx];
        }
      }
      const v = sum / 9;
      const gray = Math.round(128 + (v - 0.5) * 124);
      const i = (y * tileSize + x) * 4;
      px[i] = Math.min(255, Math.max(0, gray + 4 + warmShift));
      px[i + 1] = Math.min(255, Math.max(0, gray + 1 + warmShift * 0.6));
      px[i + 2] = Math.min(255, Math.max(0, gray - 4 + warmShift * 0.2));
      px[i + 3] = 255;
    }
  }

  tileCtx.putImageData(img, 0, 0);
  return tile;
}

function getFilmGrainTile(paperWhite) {
  const tileSize = 256;
  const key = `${tileSize}-${paperWhite}`;
  if (!filmGrainCache.has(key)) {
    filmGrainCache.set(key, buildFilmGrainTile(tileSize, paperWhite));
  }
  return filmGrainCache.get(key);
}

function drawGrain(targetCtx, targetCanvas, amount, scannerBg) {
  if (amount <= 0) return;
  const tile = getFilmGrainTile(scannerBg.paperTone);
  const { width, height } = targetCanvas;

  targetCtx.save();
  targetCtx.globalCompositeOperation = scannerBg.mode === "black" ? "soft-light" : "overlay";
  targetCtx.globalAlpha = Math.min(0.85, amount * 2.4);
  targetCtx.fillStyle = targetCtx.createPattern(tile, "repeat");
  targetCtx.fillRect(0, 0, width, height);
  targetCtx.restore();
}

function pixelChroma(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  return Math.max(rn, gn, bn) - Math.min(rn, gn, bn);
}

function neutralVellumOpacity(luma, inkStrength) {
  return Math.min(1, Math.pow(1 - luma, 0.85) * inkStrength);
}

function buildVellumLayer(
  layer,
  drawW,
  drawH,
  paperTranslucency,
  inkStrength,
  colorTolerance,
  inkBleed,
  imageFit
) {
  const w = Math.max(1, Math.round(drawW));
  const h = Math.max(1, Math.round(drawH));
  const bleed = Math.max(0, Math.min(1, inkBleed));
  const cacheKey = `${w}x${h}|${paperTranslucency.toFixed(3)}|${inkStrength.toFixed(3)}|${colorTolerance.toFixed(3)}|${bleed.toFixed(3)}|${imageFit}|${layer.seed}`;

  if (layer._cache && layer._cache.key === cacheKey) {
    return layer._cache.canvas;
  }

  if (baseWorkCanvas.width !== w || baseWorkCanvas.height !== h) {
    baseWorkCanvas.width = w;
    baseWorkCanvas.height = h;
  }
  baseWorkCtx.clearRect(0, 0, w, h);
  drawFittedImage(baseWorkCtx, layer.image, w, h, imageFit);

  const imgData = baseWorkCtx.getImageData(0, 0, w, h);
  const px = imgData.data;

  const hasBleed = bleed > 0.001;
  let inkData = null;
  let inkPx = null;
  const fiberField = hasBleed ? getPaperFiberField() : null;
  const ox = layer.seed & FIBER_MASK;
  const oy = (layer.seed >>> 8) & FIBER_MASK;
  const ox2 = (layer.seed >>> 16) & FIBER_MASK;
  const oy2 = ((layer.seed >>> 24) ^ 0x5a) & FIBER_MASK;

  if (hasBleed) {
    if (inkMaskCanvas.width !== w || inkMaskCanvas.height !== h) {
      inkMaskCanvas.width = w;
      inkMaskCanvas.height = h;
    }
    inkData = inkMaskCtx.createImageData(w, h);
    inkPx = inkData.data;
  }

  for (let y = 0; y < h; y += 1) {
    const fiberRow = hasBleed ? ((y + oy) & FIBER_MASK) * FIBER_SIZE : 0;
    const rowOffset = y * w * 4;
    for (let x = 0; x < w; x += 1) {
      const i = rowOffset + x * 4;
      const r = px[i];
      const g = px[i + 1];
      const b = px[i + 2];
      const a = px[i + 3] / 255;
      const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      const chroma = pixelChroma(r, g, b);

      let alphaFromTone = 1;
      if (chroma <= colorTolerance) {
        const vellumOpacity = neutralVellumOpacity(luma, inkStrength);
        alphaFromTone = paperTranslucency + (1 - paperTranslucency) * vellumOpacity;
      }

      if (hasBleed) {
        const darkness = Math.max(0, 1 - luma);
        const colorInk =
          chroma > colorTolerance
            ? Math.min(1, (chroma - colorTolerance) * 2.2 + darkness * 0.65)
            : 0;
        const inkDensity = Math.max(Math.pow(darkness, 1.3), colorInk) * a;

        if (inkDensity > 0.06) {
          const fiber = fiberField[fiberRow + ((x + ox) & FIBER_MASK)];
          const coreSoften = 1 - bleed * 0.07 * (1 - fiber) * (1 - inkDensity * 0.5);
          alphaFromTone *= coreSoften;

          inkPx[i] = r;
          inkPx[i + 1] = g;
          inkPx[i + 2] = b;
          inkPx[i + 3] = Math.min(255, Math.round(255 * Math.min(1, inkDensity * inkStrength)));
        }
      }

      px[i + 3] = Math.round(255 * a * alphaFromTone);
    }
  }

  baseWorkCtx.putImageData(imgData, 0, 0);

  let outCanvas = layer._cache?.canvas;
  if (!outCanvas) {
    outCanvas = document.createElement("canvas");
  }
  if (outCanvas.width !== w || outCanvas.height !== h) {
    outCanvas.width = w;
    outCanvas.height = h;
  }
  const outCtx = outCanvas.getContext("2d");
  outCtx.clearRect(0, 0, w, h);
  outCtx.drawImage(baseWorkCanvas, 0, 0);

  if (hasBleed) {
    inkMaskCtx.putImageData(inkData, 0, 0);

    if (bleedWorkCanvas.width !== w || bleedWorkCanvas.height !== h) {
      bleedWorkCanvas.width = w;
      bleedWorkCanvas.height = h;
    }
    bleedWorkCtx.clearRect(0, 0, w, h);

    const resScale = Math.min(w, h) / 1080;
    const bleedCurve = Math.pow(bleed, 0.9);
    const tightRadius = (0.65 + bleedCurve * 2.5) * resScale;
    const softRadius = (2.0 + bleedCurve * 6.8) * resScale;

    bleedWorkCtx.save();
    bleedWorkCtx.filter = `blur(${tightRadius.toFixed(2)}px)`;
    bleedWorkCtx.globalAlpha = Math.min(0.76, 0.2 + bleedCurve * 0.52);
    bleedWorkCtx.drawImage(inkMaskCanvas, 0, 0);

    bleedWorkCtx.filter = `blur(${softRadius.toFixed(2)}px)`;
    bleedWorkCtx.globalAlpha = Math.min(0.38, 0.06 + bleedCurve * 0.28);
    bleedWorkCtx.drawImage(inkMaskCanvas, 0, 0);
    bleedWorkCtx.restore();

    const bleedData = bleedWorkCtx.getImageData(0, 0, w, h);
    const bpx = bleedData.data;

    for (let y = 0; y < h; y += 1) {
      const fRow1 = ((y + oy) & FIBER_MASK) * FIBER_SIZE;
      const fRow2 = (((y << 1) + oy2) & FIBER_MASK) * FIBER_SIZE;
      const rowOffset = y * w * 4;
      for (let x = 0; x < w; x += 1) {
        const ai = rowOffset + x * 4 + 3;
        const rawA = bpx[ai];
        if (rawA === 0) continue;

        const an = rawA / 255;
        const f1 = fiberField[fRow1 + ((x + ox) & FIBER_MASK)];
        const f2 = fiberField[fRow2 + (((x << 1) + ox2) & FIBER_MASK)];
        const porosity = f1 * 0.68 + f2 * 0.32;

        const wicked = Math.pow(an, 0.86) * (0.36 + porosity * 0.94);
        const edgeBreakup = (1 - porosity) * 0.085 * (1 - an);
        const finalA = Math.max(0, Math.min(1, wicked - edgeBreakup));
        bpx[ai] = Math.round(finalA * 255);
      }
    }

    bleedWorkCtx.putImageData(bleedData, 0, 0);

    outCtx.save();
    outCtx.globalCompositeOperation = "multiply";
    outCtx.drawImage(bleedWorkCanvas, 0, 0);
    outCtx.restore();
  }

  layer._cache = { key: cacheKey, canvas: outCanvas };
  return outCanvas;
}

function rotationCoverScale(degrees, aspect) {
  if (degrees === 0) return 1;
  const rad = (Math.abs(degrees) * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const w = aspect;
  const h = 1;
  return Math.max((w * c + h * s) / w, (w * s + h * c) / h);
}

function applyStackTransform(
  targetCtx,
  x,
  y,
  drawW,
  drawH,
  depthFromBottom,
  stackOffsetY,
  stackOffsetZ,
  stackRotation,
  stackRotationZoom
) {
  const yShift = depthFromBottom * stackOffsetY;
  const depthScale = 1 + depthFromBottom * stackOffsetZ;
  const rotationSign = depthFromBottom % 2 === 0 ? 1 : -1;
  const layerRotationDeg = rotationSign * stackRotation;
  const rotationRad = (layerRotationDeg * Math.PI) / 180;
  let scale = depthScale;
  if (stackRotation !== 0) {
    const aspect = drawW / drawH;
    const cover = rotationCoverScale(Math.abs(layerRotationDeg), aspect);
    scale *= cover * (1 + stackRotationZoom);
  }
  targetCtx.translate(x + drawW * 0.5, y + drawH * 0.5 + yShift);
  targetCtx.rotate(rotationRad);
  targetCtx.scale(scale, scale);
  targetCtx.translate(-drawW * 0.5, -drawH * 0.5);
}

function paperWarmthScale(paperTranslucency) {
  const t = Math.max(0, Math.min(1, paperTranslucency));
  return 0.08 + t * t * 0.92;
}

function effectivePaperWarmth(paperWarmthStep, paperTranslucency, stackIndex, stackTotal) {
  const depthBoost = 0.8 + (stackIndex / Math.max(1, stackTotal)) * 0.45;
  return paperWarmthStep * paperWarmthScale(paperTranslucency) * depthBoost;
}

function warmVeilColor(paperWhite, depthFromTop, paperWarmthStep, paperTranslucency) {
  const warmthScale = paperWarmthScale(paperTranslucency);
  const stackBias = Math.min(1, depthFromTop * paperWarmthStep * 24 * warmthScale);
  const g = Math.min(255, Math.round(paperWhite + 4 + stackBias * 10));
  const b = Math.max(198, Math.round(paperWhite - 14 - stackBias * 38));
  return `rgb(255, ${g}, ${b})`;
}

function applyPaperWarmthAccumulation(targetCtx, targetCanvas, warmthAlpha, paperWhite, paperTranslucency) {
  if (warmthAlpha <= 0) return;
  const scaled = warmthAlpha * paperWarmthScale(paperTranslucency);
  const colorAlpha = Math.min(0.42, scaled * 1.15);
  const softAlpha = Math.min(0.28, scaled * 0.7);
  if (colorAlpha <= 0 && softAlpha <= 0) return;

  const wg = Math.min(255, paperWhite + 10);
  const wb = Math.max(196, paperWhite - 36);
  const warmFill = `rgb(255, ${wg}, ${wb})`;

  if (colorAlpha > 0) {
    targetCtx.save();
    targetCtx.globalCompositeOperation = "color";
    targetCtx.globalAlpha = colorAlpha;
    targetCtx.fillStyle = warmFill;
    targetCtx.fillRect(0, 0, targetCanvas.width, targetCanvas.height);
    targetCtx.restore();
  }

  if (softAlpha > 0) {
    targetCtx.save();
    targetCtx.globalCompositeOperation = "soft-light";
    targetCtx.globalAlpha = softAlpha;
    targetCtx.fillStyle = warmFill;
    targetCtx.fillRect(0, 0, targetCanvas.width, targetCanvas.height);
    targetCtx.restore();
  }
}

function drawComposite(targetCtx, targetCanvas, layersToRender, settings) {
  const {
    imageFit,
    baseBlur,
    scannerBg,
    grain,
    blurStep,
    veilStep,
    paperWarmthStep,
    paperTranslucency,
    colorTolerance,
    inkStrength,
    inkBleed,
    stackOffsetY,
    stackOffsetZ,
    stackRotation,
    stackRotationZoom,
  } = settings;

  targetCtx.clearRect(0, 0, targetCanvas.width, targetCanvas.height);
  targetCtx.fillStyle = `rgb(${scannerBg.r}, ${scannerBg.g}, ${scannerBg.b})`;
  targetCtx.fillRect(0, 0, targetCanvas.width, targetCanvas.height);

  const drawW = targetCanvas.width;
  const drawH = targetCanvas.height;

  for (let i = 0; i < layersToRender.length; i += 1) {
    const layer = layersToRender[i];
    const depthFromTop = layersToRender.length - 1 - i;
    const layerBaseBlur = layerOverrideValue(layer, "baseBlur", baseBlur);
    const layerBlurStep = layerOverrideValue(layer, "blurStep", blurStep);
    const layerVeilStep = layerOverrideValue(layer, "veilStep", veilStep);
    const layerPaperWarmthStep = layerOverrideValue(layer, "paperWarmthStep", paperWarmthStep);
    const layerPaperTranslucency = layerOverrideValue(layer, "paperTranslucency", paperTranslucency);
    const layerColorTolerance = layerOverrideValue(layer, "colorTolerance", colorTolerance);
    const layerInkStrength = layerOverrideValue(layer, "inkStrength", inkStrength);
    const layerInkBleed = layerOverrideValue(layer, "inkBleed", inkBleed);

    const blurPx = layerBaseBlur + depthFromTop * layerBlurStep;
    const veilAlpha = Math.min(0.45, 0.02 + depthFromTop * layerVeilStep);
    const vellumLayer = buildVellumLayer(
      layer,
      drawW,
      drawH,
      layerPaperTranslucency,
      layerInkStrength,
      layerColorTolerance,
      layerInkBleed,
      imageFit
    );

    const depthFromBottom = i;
    targetCtx.save();
    applyStackTransform(
      targetCtx,
      0,
      0,
      drawW,
      drawH,
      depthFromBottom,
      stackOffsetY,
      stackOffsetZ,
      stackRotation,
      stackRotationZoom
    );
    targetCtx.filter = blurPx > 0.01 ? `blur(${blurPx.toFixed(2)}px)` : "none";
    targetCtx.drawImage(vellumLayer, 0, 0, drawW, drawH);
    targetCtx.filter = "none";
    targetCtx.globalAlpha = veilAlpha;
    targetCtx.fillStyle = warmVeilColor(
      scannerBg.paperTone,
      depthFromTop,
      layerPaperWarmthStep,
      layerPaperTranslucency
    );
    targetCtx.fillRect(0, 0, drawW, drawH);
    targetCtx.restore();

    const layerWarmth = effectivePaperWarmth(
      layerPaperWarmthStep,
      layerPaperTranslucency,
      i + 1,
      layersToRender.length
    );
    applyPaperWarmthAccumulation(
      targetCtx,
      targetCanvas,
      layerWarmth,
      scannerBg.paperTone,
      layerPaperTranslucency
    );
  }

  drawGrain(targetCtx, targetCanvas, grain, scannerBg);
}

function scheduleRender() {
  if (renderFrameId) return;
  renderFrameId = window.requestAnimationFrame(() => {
    renderFrameId = 0;
    render();
  });
}

function render() {
  const globals = globalSettingsSnapshot();
  const baseBlur = effectiveControlValue("baseBlur", globals);
  const scannerBg = scannerBackgroundFromParts(
    controls.scannerBgMode.value,
    Number(controls.scannerBgIntensity.value)
  );
  const grain = Number(controls.grainAmount.value);
  const blurStep = effectiveControlValue("blurStep", globals);
  const veilStep = effectiveControlValue("veilStep", globals);
  const paperWarmthStep = effectiveControlValue("paperWarmthStep", globals);
  const paperTranslucency = effectiveControlValue("paperTranslucency", globals);
  const colorTolerance = effectiveControlValue("colorTolerance", globals);
  const inkStrength = effectiveControlValue("inkStrength", globals);
  const inkBleed = effectiveControlValue("inkBleed", globals);
  const stackOffsetY = Number(controls.stackOffsetY.value);
  const stackOffsetZ = Number(controls.stackOffsetZ.value);
  const stackRotation = Number(controls.stackRotation.value);
  const stackRotationZoom = Number(controls.stackRotationZoom.value);

  controls.baseBlurOut.textContent = baseBlur.toFixed(2);
  controls.scannerBgIntensityOut.textContent = formatScannerBedLabel(scannerBg);
  controls.grainAmountOut.textContent = grain.toFixed(3);
  controls.veilStepOut.textContent = veilStep.toFixed(3);
  controls.paperWarmthStepOut.textContent = paperWarmthStep.toFixed(3);
  controls.blurStepOut.textContent = blurStep.toFixed(1);
  controls.paperTranslucencyOut.textContent = paperTranslucency.toFixed(2);
  controls.colorToleranceOut.textContent = colorTolerance.toFixed(2);
  controls.inkStrengthOut.textContent = inkStrength.toFixed(2);
  controls.inkBleedOut.textContent = inkBleed.toFixed(2);

  updateEmptyHint(scannerBg);
  updateCanvasSizeLabel();

  const visibleLayers = layers.filter((layer) => layer.visible);
  drawComposite(ctx, canvas, visibleLayers, {
    imageFit: resolveImageFit(controls.imageFit.value),
    baseBlur: globals.baseBlur,
    scannerBg,
    grain,
    blurStep: globals.blurStep,
    veilStep: globals.veilStep,
    paperWarmthStep: globals.paperWarmthStep,
    paperTranslucency: globals.paperTranslucency,
    colorTolerance: globals.colorTolerance,
    inkStrength: globals.inkStrength,
    inkBleed: globals.inkBleed,
    stackOffsetY,
    stackOffsetZ,
    stackRotation,
    stackRotationZoom,
  });
}

function triggerDownload(dataUrl, filename) {
  const a = document.createElement("a");
  a.download = filename;
  a.href = dataUrl;
  a.click();
}

function wait(ms) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

async function renderSequence() {
  if (isRenderingSequence) return;
  const sourceLayers = layers.filter((layer) => layer.visible);
  if (!sourceLayers.length) {
    window.alert("no visible layers to render.");
    return;
  }

  isRenderingSequence = true;
  renderSequenceBtn.disabled = true;
  renderStatus.textContent = "preparing...";

  const settings = {
    ...globalSettingsSnapshot(),
    imageFit: resolveImageFit(controls.imageFit.value),
    scannerBg: scannerBackgroundFromParts(
      controls.scannerBgMode.value,
      Number(controls.scannerBgIntensity.value)
    ),
    grain: Number(controls.grainAmount.value),
    stackOffsetY: Number(controls.stackOffsetY.value),
    stackOffsetZ: Number(controls.stackOffsetZ.value),
    stackRotation: Number(controls.stackRotation.value),
    stackRotationZoom: Number(controls.stackRotationZoom.value),
  };

  const offscreen = document.createElement("canvas");
  offscreen.width = canvas.width;
  offscreen.height = canvas.height;
  const offCtx = offscreen.getContext("2d");

  try {
    for (let step = 1; step <= sourceLayers.length; step += 1) {
      renderStatus.textContent = `rendering ${step}/${sourceLayers.length}...`;
      const stackSlice = sourceLayers.slice(0, step);
      drawComposite(offCtx, offscreen, stackSlice, settings);
      const padded = String(step).padStart(2, "0");
      const total = String(sourceLayers.length).padStart(2, "0");
      triggerDownload(offscreen.toDataURL("image/png"), `vellum-seq-${padded}-of-${total}.png`);
      await wait(120);
    }
    renderStatus.textContent = `exported sequence (${sourceLayers.length} images).`;
  } catch (error) {
    renderStatus.textContent = "sequence render failed.";
    window.alert(`sequence render error: ${error.message}`);
  } finally {
    isRenderingSequence = false;
    renderSequenceBtn.disabled = false;
    window.setTimeout(() => {
      if (!isRenderingSequence) renderStatus.textContent = "";
    }, 3000);
  }
}

function reorderLayers(fromIndex, toIndex) {
  if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) return;
  const updated = [...layers];
  const [moved] = updated.splice(fromIndex, 1);
  updated.splice(toIndex, 0, moved);
  layers = updated;
  if (selectedLayerIndex === fromIndex) {
    selectedLayerIndex = toIndex;
  } else if (fromIndex < selectedLayerIndex && toIndex >= selectedLayerIndex) {
    selectedLayerIndex -= 1;
  } else if (fromIndex > selectedLayerIndex && toIndex <= selectedLayerIndex) {
    selectedLayerIndex += 1;
  }
}

function removeLayer(index) {
  if (index < 0 || index >= layers.length) return;
  if (selectedLayerIndex === index) {
    deselectLayer();
  } else if (selectedLayerIndex > index) {
    selectedLayerIndex -= 1;
  }
  layers.splice(index, 1);
  updateSettingsContextUi();
  updateLayersUi();
  render();
}

function updateLayersUi() {
  layersList.innerHTML = "";
  const displayLayers = layers.map((layer, index) => ({ layer, index })).reverse();
  displayLayers.forEach(({ layer, index }) => {
    const li = document.createElement("li");
    li.className = "layer-row";
    if (index === selectedLayerIndex) li.classList.add("is-selected");
    li.draggable = true;
    li.dataset.index = String(index);

    li.addEventListener("dragstart", (event) => {
      dragIndex = index;
      li.classList.add("is-dragging");
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", String(index));
    });
    li.addEventListener("dragover", (event) => {
      event.preventDefault();
      li.classList.add("is-drop-target");
      event.dataTransfer.dropEffect = "move";
    });
    li.addEventListener("dragleave", () => {
      li.classList.remove("is-drop-target");
    });
    li.addEventListener("drop", (event) => {
      event.preventDefault();
      li.classList.remove("is-drop-target");
      const dropIndex = Number(li.dataset.index);
      reorderLayers(dragIndex, dropIndex);
      dragIndex = -1;
      updateLayersUi();
      scheduleRender();
    });
    li.addEventListener("dragend", () => {
      dragIndex = -1;
      document.querySelectorAll(".layer-row").forEach((row) => {
        row.classList.remove("is-dragging", "is-drop-target");
      });
    });

    const meta = document.createElement("div");
    meta.className = "layer-meta";
    const nameEl = document.createElement("div");
    nameEl.className = "layer-name";
    nameEl.textContent = layer.fileName;
    nameEl.title = layer.fileName;

    const infoEl = document.createElement("div");
    infoEl.className = "layer-info";
    infoEl.textContent = index === layers.length - 1 ? "top" : index === 0 ? "bottom" : "middle";

    meta.append(nameEl, infoEl);

    const overrideCount = layer.overrides ? Object.keys(layer.overrides).length : 0;
    if (overrideCount) {
      const badge = document.createElement("div");
      badge.className = "layer-override-badge";
      badge.textContent = `${overrideCount} override${overrideCount === 1 ? "" : "s"}`;
      meta.append(badge);
    }

    meta.addEventListener("click", () => {
      selectLayer(index);
    });

    const actions = document.createElement("div");
    actions.className = "layer-actions";

    const visBtn = document.createElement("button");
    visBtn.type = "button";
    visBtn.className = "toggle-visibility";
    visBtn.textContent = layer.visible ? "visible" : "hidden";
    visBtn.onclick = () => {
      layer.visible = !layer.visible;
      updateLayersUi();
      scheduleRender();
    };

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "remove-layer";
    removeBtn.setAttribute("aria-label", `remove ${layer.fileName}`);
    removeBtn.title = "remove layer";
    removeBtn.textContent = "×";
    removeBtn.onclick = () => {
      removeLayer(index);
    };

    actions.append(visBtn, removeBtn);
    li.append(meta, actions);
    layersList.append(li);
  });
}

async function handleFiles(files) {
  const added = [];
  for (const file of files) {
    if (!file.type.startsWith("image/")) continue;
    const image = await fileToImage(file);
    const id = layerIdCounter++;
    added.push({
      id,
      seed: hashStringSeed(file.name, id * 2654435761),
      fileName: file.name,
      order: parseSlideOrder(file.name),
      image,
      visible: true,
      overrides: {},
      _cache: null,
    });
  }
  if (!added.length) return;
  layers = [...layers, ...added].sort(
    (a, b) => a.order - b.order || a.fileName.localeCompare(b.fileName, "en")
  );
  updateLayersUi();
  render();
}

fileInput.addEventListener("change", (e) => {
  const files = Array.from(e.target.files || []);
  if (files.length) handleFiles(files);
  fileInput.value = "";
});

if (canvasDropZone) {
  let dragDepth = 0;
  canvasDropZone.addEventListener("dragenter", (event) => {
    if (!event.dataTransfer?.types?.includes("Files")) return;
    event.preventDefault();
    dragDepth += 1;
    canvasDropZone.classList.add("is-drag-over");
  });
  canvasDropZone.addEventListener("dragover", (event) => {
    if (!event.dataTransfer?.types?.includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  });
  canvasDropZone.addEventListener("dragleave", () => {
    if (dragDepth > 0) dragDepth -= 1;
    if (dragDepth === 0) canvasDropZone.classList.remove("is-drag-over");
  });
  canvasDropZone.addEventListener("drop", (event) => {
    if (!event.dataTransfer?.files?.length) return;
    event.preventDefault();
    dragDepth = 0;
    canvasDropZone.classList.remove("is-drag-over");
    handleFiles(Array.from(event.dataTransfer.files));
  });
}

controls.canvasPreset.addEventListener("change", () => {
  const presetKey = resolveCanvasPreset(controls.canvasPreset.value);
  syncGlobalCacheField("canvasPreset", presetKey);
  applyCanvasPresetDimensions(presetKey);
  scheduleRender();
});

controls.imageFit.addEventListener("change", () => {
  const fit = resolveImageFit(controls.imageFit.value);
  syncGlobalCacheField("imageFit", fit);
  scheduleRender();
});

[
  "baseBlur",
  "veilStep",
  "paperWarmthStep",
  "blurStep",
  "paperTranslucency",
  "colorTolerance",
  "inkStrength",
  "inkBleed",
  "grainAmount",
  "scannerBgIntensity",
].forEach((k) => {
  controls[k].addEventListener("input", () => {
    handleLayerAwareControlInput(k, Number(controls[k].value));
  });
});

controls.scannerBgMode.addEventListener("change", () => {
  syncGlobalCacheField("scannerBgMode", controls.scannerBgMode.value);
  scheduleRender();
});

if (resetLayerOverridesBtn) {
  resetLayerOverridesBtn.onclick = () => {
    if (selectedLayerIndex < 0) return;
    clearLayerOverrides(layers[selectedLayerIndex]);
    syncControlsToSelection();
    updateLayersUi();
    scheduleRender();
  };
}

if (settingsContextLabel) {
  settingsContextLabel.addEventListener("click", () => {
    if (selectedLayerIndex >= 0) deselectLayer();
  });
}

window.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && selectedLayerIndex >= 0) {
    deselectLayer();
  }
});

bindRangeNumber("stackOffsetY", controls.stackOffsetY, controls.stackOffsetYNum, (v) => v.toFixed(1));
bindRangeNumber("stackOffsetZ", controls.stackOffsetZ, controls.stackOffsetZNum, (v) => v.toFixed(4));
bindRangeNumber("stackRotation", controls.stackRotation, controls.stackRotationNum, (v) => v.toFixed(2));
bindRangeNumber(
  "stackRotationZoom",
  controls.stackRotationZoom,
  controls.stackRotationZoomNum,
  (v) => v.toFixed(4)
);

exportBtn.onclick = () => {
  if (!layers.length) return;
  const presetSlug = resolveCanvasPreset(controls.canvasPreset.value).replace(":", "x");
  triggerDownload(
    canvas.toDataURL("image/png"),
    `vellum-${presetSlug}-${new Date().toISOString().replace(/[:.]/g, "-")}.png`
  );
};

renderSequenceBtn.onclick = () => {
  renderSequence();
};

clearBtn.onclick = () => {
  layers = [];
  selectedLayerIndex = -1;
  cachedGlobalSettings = null;
  fileInput.value = "";
  updateSettingsContextUi();
  updateLayersUi();
  render();
};

savePresetBtn.onclick = () => {
  const name = window.prompt("preset name:", presetSelect.value || "");
  if (!name) return;
  const trimmed = name.trim();
  if (!trimmed) return;
  const presets = loadStoredPresets();
  presets[trimmed] = globalSettingsSnapshot();
  saveStoredPresets(presets);
  refreshPresetSelect(trimmed);
};

loadPresetBtn.onclick = () => {
  const selected = presetSelect.value;
  if (!selected) return;
  const presets = loadStoredPresets();
  if (!presets[selected]) return;
  deselectLayer();
  applySettings(presets[selected]);
};

deletePresetBtn.onclick = () => {
  const selected = presetSelect.value;
  if (!selected) return;
  if (isProtectedPreset(selected)) {
    window.alert("cannot delete default preset.");
    return;
  }
  const presets = loadStoredPresets();
  delete presets[selected];
  saveStoredPresets(presets);
  refreshPresetSelect(DEFAULT_PRESET_NAME);
};

exportPresetsBtn.onclick = () => {
  exportPresetsToJson();
};

importPresetsBtn.onclick = () => {
  importPresetsInput.click();
};

importPresetsInput.onchange = async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const count = importPresetsFromJson(text);
    window.alert(`imported ${count} presets.`);
  } catch (error) {
    window.alert(`import failed: ${error.message}`);
  } finally {
    importPresetsInput.value = "";
  }
};

if (!localStorage.getItem(PRESETS_STORAGE_KEY)) {
  saveStoredPresets({ [DEFAULT_PRESET_NAME]: { ...SETTINGS_DEFAULTS } });
  applySettings(SETTINGS_DEFAULTS);
} else {
  const presets = loadStoredPresets();
  if (presets[DEFAULT_PRESET_NAME]) {
    applySettings({ ...SETTINGS_DEFAULTS, ...presets[DEFAULT_PRESET_NAME] });
  } else {
    applySettings(SETTINGS_DEFAULTS);
  }
}
refreshPresetSelect(DEFAULT_PRESET_NAME);
updateSettingsContextUi();
updateCanvasSizeLabel();
render();
