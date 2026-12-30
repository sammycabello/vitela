const canvas = document.getElementById("previewCanvas");
const canvasSizeLabel = document.getElementById("canvasSizeLabel");
const canvasDropZone = document.getElementById("canvasDropZone");
const canvasEmptyHint = document.getElementById("canvasEmptyHint");
const fileInput = document.getElementById("fileInput");
const exportBtn = document.getElementById("exportBtn");
const exportVideoBtn = document.getElementById("exportVideoBtn");
const renderSequenceBtn = document.getElementById("renderSequenceBtn");
const cancelRenderBtn = document.getElementById("cancelRenderBtn");
const clearBtn = document.getElementById("clearBtn");
const renderStatus = document.getElementById("renderStatus");
const layersPanel = document.getElementById("layersPanel");
const layersPanelTitle = document.getElementById("layersPanelTitle");
const layersPanelBody = document.getElementById("layersPanelBody");
const layersPanelFooter = document.getElementById("layersPanelFooter");
const sortLayersBtn = document.getElementById("sortLayersBtn");
const reverseLayersBtn = document.getElementById("reverseLayersBtn");
const toggleLayersPanelBtn = document.getElementById("toggleLayersPanelBtn");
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
const videoTransport = document.getElementById("videoTransport");
const videoPlayPauseBtn = document.getElementById("videoPlayPauseBtn");
const videoScrubber = document.getElementById("videoScrubber");
const videoTimeLabel = document.getElementById("videoTimeLabel");
const videoTargetLabel = document.getElementById("videoTargetLabel");

const controls = {
  canvasPreset: document.getElementById("canvasPreset"),
  bedWidth: document.getElementById("bedWidth"),
  bedHeight: document.getElementById("bedHeight"),
  imageFit: document.getElementById("imageFit"),
  imageScale: document.getElementById("imageScale"),
  imageScaleNum: document.getElementById("imageScaleNum"),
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
const BED_DIM_MIN = 256;
const BED_DIM_MAX = 4096;
const VALID_IMAGE_FITS = new Set(["cover", "contain", "stretch"]);

let layers = [];
let layerIdCounter = 1;
let selectedLayerIndex = -1;
let cachedGlobalSettings = null;
let renderFrameId = 0;

const LAYER_OVERRIDE_KEYS = new Set([
  "imageScale",
  "baseBlur",
  "veilStep",
  "paperWarmthStep",
  "blurStep",
  "paperTranslucency",
  "colorTolerance",
  "inkStrength",
  "inkBleed",
]);

const stripFileExtension = (name) => name.replace(/\.[^/.]+$/, "");
const naturalFileCollator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
const parseSlideOrder = (n) => {
  const base = stripFileExtension(n);
  const match = base.match(/(\d+)(?!.*\d)/);
  return match ? Number(match[1]) : Number.MAX_SAFE_INTEGER;
};
const compareLayersByName = (a, b) =>
  (a.order - b.order) ||
  naturalFileCollator.compare(stripFileExtension(a.fileName), stripFileExtension(b.fileName)) ||
  naturalFileCollator.compare(a.fileName, b.fileName);

let glRenderer = null;

const thumbCanvas = document.createElement("canvas");
thumbCanvas.width = 72;
thumbCanvas.height = 72;
const thumbCtx = thumbCanvas.getContext("2d");

let pointerDrag = null;
let dragAutoScrollRaf = 0;
let dragAutoScrollVelocity = 0;
let isRenderingSequence = false;
let cancelExportRequested = false;
let activeRecorderStop = null;
let videoUserPaused = false;
let isScrubbingVideo = false;
let activeLiveVideoLayer = null;
let videoLoopHandle = 0;
let videoLoopUsesRvfc = false;
const MAX_VIDEO_EXPORT_SECONDS = 25;
const PRESETS_STORAGE_KEY = "vellum-presets-v1";
const DEFAULT_PRESET_NAME = "default";
const SETTINGS_DEFAULTS = {
  canvasPreset: "16:9",
  bedWidth: 1920,
  bedHeight: 1080,
  imageFit: "cover",
  imageScale: 1,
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
  if (key === "custom") return "custom";
  return CANVAS_PRESETS[key] ? key : SETTINGS_DEFAULTS.canvasPreset;
}

function clampBedDim(value, fallback) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(BED_DIM_MAX, Math.max(BED_DIM_MIN, n));
}

function resolveImageFit(value) {
  return VALID_IMAGE_FITS.has(value) ? value : SETTINGS_DEFAULTS.imageFit;
}

function applyBedDimensions(width, height) {
  const w = clampBedDim(width, SETTINGS_DEFAULTS.bedWidth);
  const h = clampBedDim(height, SETTINGS_DEFAULTS.bedHeight);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  controls.bedWidth.value = String(w);
  controls.bedHeight.value = String(h);
  updateCanvasSizeLabel();
}

function applyCanvasPresetDimensions(presetKey, customWidth, customHeight) {
  const key = resolveCanvasPreset(presetKey);
  if (key === "custom") {
    applyBedDimensions(customWidth ?? controls.bedWidth.value, customHeight ?? controls.bedHeight.value);
    return;
  }
  const spec = CANVAS_PRESETS[key];
  applyBedDimensions(spec.width, spec.height);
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
    bedWidth: clampBedDim(controls.bedWidth.value, canvas.width),
    bedHeight: clampBedDim(controls.bedHeight.value, canvas.height),
    imageFit: resolveImageFit(controls.imageFit.value),
    imageScale: Number(controls.imageScale.value),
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
    const val = effectiveControlValue(key, globals);
    if (key === "imageScale") {
      setRangeNumberPair(controls.imageScale, controls.imageScaleNum, val, (v) => v.toFixed(2));
    } else {
      controls[key].value = String(val);
    }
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
  updateVideoTransportUi();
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
  updateVideoTransportUi();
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
  const presetKey = resolveCanvasPreset(settings.canvasPreset);
  const presetSpec = CANVAS_PRESETS[presetKey] || {
    width: SETTINGS_DEFAULTS.bedWidth,
    height: SETTINGS_DEFAULTS.bedHeight,
  };
  const numericFields = {
    bedWidth: clampBedDim(settings.bedWidth ?? presetSpec.width, presetSpec.width),
    bedHeight: clampBedDim(settings.bedHeight ?? presetSpec.height, presetSpec.height),
    imageScale: clampStackValue(
      Number(settings.imageScale ?? SETTINGS_DEFAULTS.imageScale),
      Number(controls.imageScale.min),
      Number(controls.imageScale.max)
    ),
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
    canvasPreset: presetKey,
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
  applyCanvasPresetDimensions(presetKey, settings.bedWidth, settings.bedHeight);
  setRangeNumberPair(
    controls.imageScale,
    controls.imageScaleNum,
    settings.imageScale ?? SETTINGS_DEFAULTS.imageScale,
    (v) => v.toFixed(2)
  );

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

async function fileToVideo(file) {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.src = url;
  video.muted = true;
  video.loop = true;
  video.playsInline = true;
  video.preload = "auto";
  await new Promise((resolve, reject) => {
    const onLoaded = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      URL.revokeObjectURL(url);
      reject(new Error(`could not load video: ${file.name}`));
    };
    const cleanup = () => {
      video.removeEventListener("loadeddata", onLoaded);
      video.removeEventListener("error", onError);
    };
    video.addEventListener("loadeddata", onLoaded, { once: true });
    video.addEventListener("error", onError, { once: true });
    video.load();
  });
  return { video, objectUrl: url };
}

function formatTimecode(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function getTopVisibleLayer() {
  for (let i = layers.length - 1; i >= 0; i -= 1) {
    if (layers[i].visible) return layers[i];
  }
  return null;
}

function getTransportTargetLayer() {
  if (selectedLayerIndex >= 0 && layers[selectedLayerIndex]?.type === "video") {
    return layers[selectedLayerIndex];
  }
  const topVisible = getTopVisibleLayer();
  if (topVisible && topVisible.type === "video") return topVisible;
  return null;
}

function stopVideoLoop() {
  if (videoLoopHandle) {
    if (videoLoopUsesRvfc && activeLiveVideoLayer?.image?.cancelVideoFrameCallback) {
      activeLiveVideoLayer.image.cancelVideoFrameCallback(videoLoopHandle);
    } else {
      window.cancelAnimationFrame(videoLoopHandle);
    }
    videoLoopHandle = 0;
  }
  activeLiveVideoLayer = null;
}

function startVideoLoop(layer) {
  if (activeLiveVideoLayer === layer && videoLoopHandle) return;
  stopVideoLoop();
  activeLiveVideoLayer = layer;
  const video = layer.image;
  const useRvfc = typeof video.requestVideoFrameCallback === "function";
  videoLoopUsesRvfc = useRvfc;

  const tick = () => {
    if (activeLiveVideoLayer !== layer || videoUserPaused || isRenderingSequence) {
      videoLoopHandle = 0;
      return;
    }
    if (video.readyState >= 2) {
      layer.needsUpload = true;
      render();
      if (!isScrubbingVideo && getTransportTargetLayer() === layer) {
        syncVideoScrubberValues(layer);
      }
    }
    if (useRvfc) {
      videoLoopHandle = video.requestVideoFrameCallback(tick);
    } else {
      videoLoopHandle = window.requestAnimationFrame(tick);
    }
  };

  if (useRvfc) {
    videoLoopHandle = video.requestVideoFrameCallback(tick);
  } else {
    videoLoopHandle = window.requestAnimationFrame(tick);
  }
}

function syncVideoScrubberValues(layer) {
  if (!layer || layer.type !== "video") return;
  const video = layer.image;
  const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
  const current = Number.isFinite(video.currentTime) ? video.currentTime : 0;
  videoScrubber.max = String(duration || 1);
  videoScrubber.value = String(Math.min(duration || 1, current));
  videoTimeLabel.textContent = `${formatTimecode(current)} / ${formatTimecode(duration)}`;
}

function updateVideoTransportUi() {
  const topVisible = getTopVisibleLayer();
  if (exportVideoBtn) {
    exportVideoBtn.hidden = !(topVisible && topVisible.type === "video");
    exportVideoBtn.disabled = isRenderingSequence;
  }
  if (!videoTransport) return;
  const target = getTransportTargetLayer();
  if (!target) {
    videoTransport.hidden = true;
    return;
  }
  const isTopLive = target === topVisible;
  videoTransport.hidden = false;
  videoPlayPauseBtn.disabled = !isTopLive || isRenderingSequence;
  videoPlayPauseBtn.textContent = isTopLive ? (videoUserPaused ? "play" : "pause") : "frozen";
  videoTargetLabel.textContent = isTopLive ? "live" : `frame · ${target.fileName}`;
  videoTargetLabel.title = target.fileName;
  if (!isScrubbingVideo) {
    syncVideoScrubberValues(target);
  }
}

function syncVideoPlaybackState() {
  const topVisible = getTopVisibleLayer();
  const liveLayer = topVisible && topVisible.type === "video" ? topVisible : null;

  for (const layer of layers) {
    if (layer.type !== "video") continue;
    const video = layer.image;
    if (layer === liveLayer && !videoUserPaused && !isRenderingSequence) {
      if (video.paused) {
        video.play().catch(() => {});
      }
    } else {
      if (!video.paused) {
        video.pause();
        layer.needsUpload = true;
      }
    }
  }

  if (liveLayer && !videoUserPaused && !isRenderingSequence) {
    startVideoLoop(liveLayer);
  } else {
    stopVideoLoop();
  }

  updateVideoTransportUi();
}

function disposeLayerMedia(layer) {
  if (!layer) return;
  if (layer.type === "video" && layer.image) {
    layer.image.pause();
    layer.image.removeAttribute("src");
    layer.image.load();
  }
  if (layer.objectUrl) {
    URL.revokeObjectURL(layer.objectUrl);
    layer.objectUrl = null;
  }
  if (glRenderer) glRenderer.releaseLayer(layer);
}

function updateCanvasSizeLabel() {
  if (!canvasSizeLabel || !canvas) return;
  const presetKey = resolveCanvasPreset(controls.canvasPreset.value);
  const label = presetKey === "custom" ? "custom" : CANVAS_PRESETS[presetKey].label;
  const visibleCount = layers.filter((l) => l.visible).length;
  const layerSuffix = layers.length
    ? ` · ${visibleCount}/${layers.length} layer${layers.length === 1 ? "" : "s"}`
    : "";
  canvasSizeLabel.textContent = `${canvas.width}×${canvas.height} · ${label}${layerSuffix}`;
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

function drawComposite(layersToRender, settings) {
  if (!glRenderer) {
    glRenderer = new window.VitelaWebGLRenderer(canvas, getPaperFiberField, getFilmGrainTile);
  }
  glRenderer.render(layersToRender, settings, layerOverrideValue);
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
  drawComposite(visibleLayers, {
    imageFit: resolveImageFit(controls.imageFit.value),
    imageScale: globals.imageScale,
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

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.download = filename;
  a.href = url;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function wait(ms) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function seekVideoTo(video, time) {
  const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
  const target = duration > 0 ? Math.min(duration, Math.max(0, time)) : Math.max(0, time || 0);
  if (Math.abs(video.currentTime - target) < 0.005 && video.readyState >= 2) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      video.removeEventListener("seeked", finish);
      resolve();
    };
    video.addEventListener("seeked", finish, { once: true });
    window.setTimeout(finish, 1500);
    video.currentTime = target;
  });
}

function pickRecorderMimeType() {
  if (typeof MediaRecorder === "undefined") return null;
  const candidates = [
    { mimeType: "video/mp4;codecs=avc1.42E01E", ext: "mp4" },
    { mimeType: "video/mp4;codecs=h264", ext: "mp4" },
    { mimeType: "video/mp4", ext: "mp4" },
    { mimeType: "video/webm;codecs=vp9", ext: "webm" },
    { mimeType: "video/webm;codecs=vp8", ext: "webm" },
    { mimeType: "video/webm", ext: "webm" },
  ];
  for (const candidate of candidates) {
    if (MediaRecorder.isTypeSupported(candidate.mimeType)) {
      return candidate;
    }
  }
  return { mimeType: "", ext: "webm" };
}

function buildRenderSettingsSnapshot() {
  return {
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
}

function setExportBusy(busy) {
  isRenderingSequence = busy;
  if (!busy) {
    cancelExportRequested = false;
    activeRecorderStop = null;
  }
  renderSequenceBtn.disabled = busy;
  if (exportBtn) exportBtn.disabled = busy;
  if (exportVideoBtn) exportVideoBtn.disabled = busy;
  if (cancelRenderBtn) cancelRenderBtn.hidden = !busy;
  syncVideoPlaybackState();
}

async function recordStackVideo(stackSlice, settings, onProgress) {
  const format = pickRecorderMimeType();
  if (!format || typeof canvas.captureStream !== "function") {
    throw new Error("video export is not supported in this browser.");
  }

  const topLayer = stackSlice[stackSlice.length - 1];
  const video = topLayer.image;
  const rawDuration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1;
  const targetDuration = Math.min(rawDuration, MAX_VIDEO_EXPORT_SECONDS);

  video.pause();
  video.loop = false;
  await seekVideoTo(video, 0);
  topLayer.needsUpload = true;
  drawComposite(stackSlice, settings);

  const stream = canvas.captureStream(30);
  const options = { videoBitsPerSecond: 12000000 };
  if (format.mimeType) options.mimeType = format.mimeType;

  const recorder = new MediaRecorder(stream, options);
  const chunks = [];
  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) {
      chunks.push(event.data);
    }
  };

  let rafHandle = 0;
  let rvfcHandle = 0;
  let safetyTimer = 0;
  let stopped = false;

  return new Promise((resolve, reject) => {
    const cleanup = () => {
      if (rafHandle) window.cancelAnimationFrame(rafHandle);
      if (rvfcHandle && video.cancelVideoFrameCallback) {
        video.cancelVideoFrameCallback(rvfcHandle);
      }
      if (safetyTimer) window.clearTimeout(safetyTimer);
      video.removeEventListener("ended", stopRecording);
      stream.getTracks().forEach((track) => track.stop());
      if (activeRecorderStop === stopRecording) activeRecorderStop = null;
    };

    const stopRecording = () => {
      if (stopped) return;
      stopped = true;
      video.pause();
      if (recorder.state !== "inactive") {
        recorder.stop();
      }
    };

    activeRecorderStop = stopRecording;

    recorder.onerror = (event) => {
      cleanup();
      reject(event.error || new Error("media recorder error."));
    };

    recorder.onstop = () => {
      cleanup();
      if (cancelExportRequested) {
        resolve({ cancelled: true, blob: null, ext: format.ext });
        return;
      }
      const blob = new Blob(chunks, { type: format.mimeType || "video/webm" });
      resolve({ cancelled: false, blob, ext: format.ext });
    };

    const useRvfc = typeof video.requestVideoFrameCallback === "function";

    const renderTick = () => {
      if (stopped || cancelExportRequested) {
        stopRecording();
        return;
      }
      if (video.readyState >= 2) {
        topLayer.needsUpload = true;
        drawComposite(stackSlice, settings);
      }
      const current = Math.min(targetDuration, video.currentTime || 0);
      if (onProgress) onProgress(current, targetDuration);
      if (video.ended || current >= targetDuration - 0.02) {
        stopRecording();
        return;
      }
      if (useRvfc) {
        rvfcHandle = video.requestVideoFrameCallback(renderTick);
      } else {
        rafHandle = window.requestAnimationFrame(renderTick);
      }
    };

    video.addEventListener("ended", stopRecording, { once: true });
    safetyTimer = window.setTimeout(stopRecording, Math.ceil((targetDuration + 0.6) * 1000));

    recorder.start(250);
    video.play().then(() => {
      if (stopped || cancelExportRequested) {
        stopRecording();
        return;
      }
      if (useRvfc) {
        rvfcHandle = video.requestVideoFrameCallback(renderTick);
      } else {
        rafHandle = window.requestAnimationFrame(renderTick);
      }
    }).catch((err) => {
      cleanup();
      if (recorder.state !== "inactive") recorder.stop();
      reject(err);
    });
  });
}

async function exportCurrentVideo() {
  if (isRenderingSequence) return;
  const sourceLayers = layers.filter((layer) => layer.visible);
  const topLayer = sourceLayers[sourceLayers.length - 1];
  if (!topLayer || topLayer.type !== "video") return;

  const savedTime = topLayer.image.currentTime || 0;
  setExportBusy(true);
  renderStatus.textContent = "preparing video...";

  const settings = buildRenderSettingsSnapshot();
  const presetKey = resolveCanvasPreset(controls.canvasPreset.value);
  const presetSlug = presetKey === "custom" ? `${canvas.width}x${canvas.height}` : presetKey.replace(":", "x");

  try {
    const result = await recordStackVideo(sourceLayers, settings, (cur, total) => {
      renderStatus.textContent = `recording video · ${formatTimecode(cur)} / ${formatTimecode(total)}`;
    });
    if (result.cancelled) {
      renderStatus.textContent = "export cancelled.";
    } else {
      triggerBlobDownload(
        result.blob,
        `vellum-${presetSlug}-${new Date().toISOString().replace(/[:.]/g, "-")}.${result.ext}`
      );
      renderStatus.textContent = `exported video (.${result.ext}).`;
    }
  } catch (error) {
    renderStatus.textContent = "video export failed.";
    window.alert(`video export error: ${error.message}`);
  } finally {
    topLayer.image.loop = true;
    await seekVideoTo(topLayer.image, savedTime);
    topLayer.needsUpload = true;
    setExportBusy(false);
    render();
    window.setTimeout(() => {
      if (!isRenderingSequence) renderStatus.textContent = "";
    }, 3000);
  }
}

async function renderSequence() {
  if (isRenderingSequence) return;
  const sourceLayers = layers.filter((layer) => layer.visible);
  if (!sourceLayers.length) {
    window.alert("no visible layers to render.");
    return;
  }

  const savedTimes = new Map();
  for (const layer of sourceLayers) {
    if (layer.type === "video") {
      savedTimes.set(layer, layer.image.currentTime || 0);
    }
  }

  setExportBusy(true);
  renderStatus.textContent = "preparing...";

  const settings = buildRenderSettingsSnapshot();
  let exportedCount = 0;

  try {
    for (let step = 1; step <= sourceLayers.length; step += 1) {
      if (cancelExportRequested) break;
      const stackSlice = sourceLayers.slice(0, step);
      const topLayer = stackSlice[stackSlice.length - 1];
      const padded = String(step).padStart(2, "0");
      const total = String(sourceLayers.length).padStart(2, "0");

      for (let j = 0; j < stackSlice.length - 1; j += 1) {
        const lower = stackSlice[j];
        if (lower.type === "video") {
          const targetTime = savedTimes.get(lower) ?? 0;
          await seekVideoTo(lower.image, targetTime);
          lower.needsUpload = true;
        }
      }

      if (topLayer.type === "video") {
        const result = await recordStackVideo(stackSlice, settings, (cur, dur) => {
          renderStatus.textContent = `recording ${step}/${sourceLayers.length} · ${formatTimecode(cur)} / ${formatTimecode(dur)}`;
        });
        topLayer.image.loop = true;
        await seekVideoTo(topLayer.image, savedTimes.get(topLayer) ?? 0);
        topLayer.needsUpload = true;
        if (result.cancelled) break;
        triggerBlobDownload(result.blob, `vellum-seq-${padded}-of-${total}.${result.ext}`);
        exportedCount += 1;
        await wait(160);
      } else {
        renderStatus.textContent = `rendering ${step}/${sourceLayers.length}...`;
        drawComposite(stackSlice, settings);
        triggerDownload(canvas.toDataURL("image/png"), `vellum-seq-${padded}-of-${total}.png`);
        exportedCount += 1;
        await wait(120);
      }
    }
    if (cancelExportRequested) {
      renderStatus.textContent = `cancelled (${exportedCount}/${sourceLayers.length} exported).`;
    } else {
      renderStatus.textContent = `exported sequence (${exportedCount} item${exportedCount === 1 ? "" : "s"}).`;
    }
  } catch (error) {
    renderStatus.textContent = "sequence render failed.";
    window.alert(`sequence render error: ${error.message}`);
  } finally {
    for (const [layer, time] of savedTimes.entries()) {
      layer.image.loop = true;
      await seekVideoTo(layer.image, time);
      layer.needsUpload = true;
    }
    setExportBusy(false);
    updateLayersUi();
    render();
    window.setTimeout(() => {
      if (!isRenderingSequence) renderStatus.textContent = "";
    }, 3000);
  }
}

function createLayerThumbnail(source) {
  const srcW = source.videoWidth || source.naturalWidth || source.width || 0;
  const srcH = source.videoHeight || source.naturalHeight || source.height || 0;
  if (!srcW || !srcH) return "";
  const size = thumbCanvas.width;
  const scale = Math.max(size / srcW, size / srcH);
  const dw = srcW * scale;
  const dh = srcH * scale;
  const dx = (size - dw) * 0.5;
  const dy = (size - dh) * 0.5;
  thumbCtx.clearRect(0, 0, size, size);
  thumbCtx.fillStyle = "#141414";
  thumbCtx.fillRect(0, 0, size, size);
  thumbCtx.drawImage(source, dx, dy, dw, dh);
  return thumbCanvas.toDataURL("image/jpeg", 0.72);
}

function reorderLayers(fromIndex, toIndex) {
  if (fromIndex < 0 || toIndex < 0 || fromIndex >= layers.length || toIndex >= layers.length || fromIndex === toIndex) {
    return;
  }
  const selectedLayer = selectedLayerIndex >= 0 ? layers[selectedLayerIndex] : null;
  const updated = [...layers];
  const [moved] = updated.splice(fromIndex, 1);
  updated.splice(toIndex, 0, moved);
  layers = updated;
  selectedLayerIndex = selectedLayer ? layers.indexOf(selectedLayer) : -1;
}

function reorderLayerByDisplayPos(fromDisp, targetDisp, place) {
  if (fromDisp < 0 || targetDisp < 0) return false;
  const selectedLayer = selectedLayerIndex >= 0 ? layers[selectedLayerIndex] : null;
  const displayArr = [...layers].reverse();
  let insertDisp = place === "before" ? targetDisp : targetDisp + 1;
  if (fromDisp === insertDisp || fromDisp + 1 === insertDisp) return false;
  const [moved] = displayArr.splice(fromDisp, 1);
  if (fromDisp < insertDisp) insertDisp -= 1;
  displayArr.splice(insertDisp, 0, moved);
  layers = displayArr.reverse();
  selectedLayerIndex = selectedLayer ? layers.indexOf(selectedLayer) : -1;
  return true;
}

function clearDropIndicators() {
  layersList.querySelectorAll(".layer-row").forEach((row) => {
    row.classList.remove("is-dragging", "is-drop-before", "is-drop-after");
  });
  layersList.classList.remove("is-reordering");
}

function stopDragAutoScroll() {
  dragAutoScrollVelocity = 0;
  if (dragAutoScrollRaf) {
    window.cancelAnimationFrame(dragAutoScrollRaf);
    dragAutoScrollRaf = 0;
  }
}

function runDragAutoScroll() {
  if (!pointerDrag || !pointerDrag.active || dragAutoScrollVelocity === 0 || !layersPanelBody) {
    dragAutoScrollRaf = 0;
    return;
  }
  layersPanelBody.scrollTop += dragAutoScrollVelocity;
  updatePointerDropTarget(pointerDrag.lastClientY);
  dragAutoScrollRaf = window.requestAnimationFrame(runDragAutoScroll);
}

function updatePointerDropTarget(clientY) {
  if (!pointerDrag || !pointerDrag.active) return;
  const rows = Array.from(layersList.querySelectorAll(".layer-row"));
  if (!rows.length) return;

  rows.forEach((row) => row.classList.remove("is-drop-before", "is-drop-after"));

  let targetRow = rows[rows.length - 1];
  let place = "after";

  for (const row of rows) {
    const rect = row.getBoundingClientRect();
    if (clientY < rect.top + rect.height * 0.5) {
      targetRow = row;
      place = "before";
      break;
    }
    if (clientY <= rect.bottom) {
      targetRow = row;
      place = "after";
      break;
    }
  }

  targetRow.classList.add(place === "before" ? "is-drop-before" : "is-drop-after");
  pointerDrag.targetDisp = Number(targetRow.dataset.disp);
  pointerDrag.place = place;
}

function handlePointerDragMove(event) {
  if (!pointerDrag) return;
  const dy = Math.abs(event.clientY - pointerDrag.startY);
  if (!pointerDrag.active) {
    if (dy < 4) return;
    pointerDrag.active = true;
    pointerDrag.moved = true;
    pointerDrag.rowEl.classList.add("is-dragging");
    layersList.classList.add("is-reordering");
  }

  pointerDrag.lastClientY = event.clientY;
  updatePointerDropTarget(event.clientY);

  if (layersPanelBody) {
    const rect = layersPanelBody.getBoundingClientRect();
    const edge = 36;
    if (event.clientY < rect.top + edge) {
      dragAutoScrollVelocity = -Math.max(2, Math.round(((rect.top + edge - event.clientY) / edge) * 12));
    } else if (event.clientY > rect.bottom - edge) {
      dragAutoScrollVelocity = Math.max(2, Math.round(((event.clientY - (rect.bottom - edge)) / edge) * 12));
    } else {
      dragAutoScrollVelocity = 0;
    }
    if (dragAutoScrollVelocity !== 0 && !dragAutoScrollRaf) {
      dragAutoScrollRaf = window.requestAnimationFrame(runDragAutoScroll);
    } else if (dragAutoScrollVelocity === 0) {
      stopDragAutoScroll();
    }
  }
}

function finishPointerDrag(cancelled) {
  if (!pointerDrag) return;
  const drag = pointerDrag;
  pointerDrag = null;
  stopDragAutoScroll();
  window.removeEventListener("pointermove", handlePointerDragMove);
  window.removeEventListener("pointerup", handlePointerDragUp);
  window.removeEventListener("pointercancel", handlePointerDragCancel);
  clearDropIndicators();

  if (drag.active && !cancelled && drag.targetDisp >= 0) {
    if (reorderLayerByDisplayPos(drag.fromDisp, drag.targetDisp, drag.place)) {
      syncVideoPlaybackState();
      updateLayersUi();
      scheduleRender();
    }
  } else if (!drag.moved && !cancelled) {
    selectLayer(drag.layerIndex);
  }
}

function handlePointerDragUp() {
  finishPointerDrag(false);
}

function handlePointerDragCancel() {
  finishPointerDrag(true);
}

function scrollSelectedLayerIntoView() {
  if (selectedLayerIndex < 0) return;
  const row = layersList.querySelector(`.layer-row[data-index="${selectedLayerIndex}"]`);
  if (row) row.scrollIntoView({ block: "nearest" });
}

function moveSelectedLayer(delta, toExtreme = false) {
  if (selectedLayerIndex < 0 || layers.length < 2) return;
  const targetIndex = toExtreme
    ? delta > 0
      ? layers.length - 1
      : 0
    : Math.max(0, Math.min(layers.length - 1, selectedLayerIndex + delta));
  if (targetIndex === selectedLayerIndex) return;
  reorderLayers(selectedLayerIndex, targetIndex);
  syncVideoPlaybackState();
  updateLayersUi();
  scrollSelectedLayerIntoView();
  scheduleRender();
}

function removeLayer(index) {
  if (index < 0 || index >= layers.length) return;
  if (selectedLayerIndex === index) {
    deselectLayer();
  } else if (selectedLayerIndex > index) {
    selectedLayerIndex -= 1;
  }
  const [removed] = layers.splice(index, 1);
  disposeLayerMedia(removed);
  syncVideoPlaybackState();
  updateSettingsContextUi();
  updateLayersUi();
  render();
}

function updateLayersUi() {
  layersList.innerHTML = "";
  if (layersPanelTitle) {
    layersPanelTitle.textContent = layers.length ? `layers · ${layers.length}` : "layers";
  }
  if (layersPanelFooter) {
    layersPanelFooter.hidden = layers.length < 2;
  }
  if (sortLayersBtn) sortLayersBtn.disabled = layers.length < 2;
  if (reverseLayersBtn) reverseLayersBtn.disabled = layers.length < 2;

  const displayLayers = layers.map((layer, index) => ({ layer, index })).reverse();
  const topVisible = getTopVisibleLayer();

  displayLayers.forEach(({ layer, index }, dispIndex) => {
    const li = document.createElement("li");
    li.className = "layer-row";
    if (index === selectedLayerIndex) li.classList.add("is-selected");
    if (!layer.visible) li.classList.add("is-hidden-layer");
    li.dataset.index = String(index);
    li.dataset.disp = String(dispIndex);

    li.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      if (event.target.closest("button")) return;
      event.preventDefault();
      pointerDrag = {
        layerIndex: index,
        fromDisp: dispIndex,
        targetDisp: -1,
        place: "before",
        startY: event.clientY,
        lastClientY: event.clientY,
        active: false,
        moved: false,
        rowEl: li,
      };
      window.addEventListener("pointermove", handlePointerDragMove);
      window.addEventListener("pointerup", handlePointerDragUp);
      window.addEventListener("pointercancel", handlePointerDragCancel);
    });

    const thumb = document.createElement("img");
    thumb.className = "layer-thumb";
    thumb.alt = "";
    thumb.decoding = "async";
    if (layer.thumbUrl) thumb.src = layer.thumbUrl;

    const meta = document.createElement("div");
    meta.className = "layer-meta";
    const nameEl = document.createElement("div");
    nameEl.className = "layer-name";
    nameEl.textContent = layer.fileName;
    nameEl.title = layer.fileName;

    const infoEl = document.createElement("div");
    infoEl.className = "layer-info";
    const posLabel = index === layers.length - 1 ? "top" : index === 0 ? "bottom" : "middle";
    if (layer.type === "video") {
      if (layer === topVisible) {
        infoEl.textContent = `${posLabel} · video · ${videoUserPaused ? "paused" : "live"}`;
        if (!videoUserPaused) infoEl.classList.add("layer-live-dot");
      } else {
        const t = formatTimecode(layer.image.currentTime || 0);
        infoEl.textContent = `${posLabel} · frame ${t}`;
      }
    } else {
      infoEl.textContent = posLabel;
    }

    meta.append(nameEl, infoEl);

    const overrideCount = layer.overrides ? Object.keys(layer.overrides).length : 0;
    if (overrideCount) {
      const badge = document.createElement("div");
      badge.className = "layer-override-badge";
      badge.textContent = `${overrideCount} override${overrideCount === 1 ? "" : "s"}`;
      meta.append(badge);
    }

    const actions = document.createElement("div");
    actions.className = "layer-actions";

    const visBtn = document.createElement("button");
    visBtn.type = "button";
    visBtn.className = "toggle-visibility";
    visBtn.textContent = layer.visible ? "vis" : "off";
    visBtn.title = layer.visible ? "hide layer" : "show layer";
    visBtn.onclick = () => {
      layer.visible = !layer.visible;
      syncVideoPlaybackState();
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
    li.append(thumb, meta, actions);
    layersList.append(li);
  });
}

async function handleFiles(files) {
  const added = [];
  for (const file of files) {
    const isImage = file.type.startsWith("image/");
    const isVideo = file.type.startsWith("video/");
    if (!isImage && !isVideo) continue;
    try {
      const id = layerIdCounter++;
      if (isVideo) {
        const { video, objectUrl } = await fileToVideo(file);
        const layer = {
          id,
          type: "video",
          seed: hashStringSeed(file.name, id * 2654435761),
          fileName: file.name,
          order: parseSlideOrder(file.name),
          image: video,
          thumbUrl: createLayerThumbnail(video),
          objectUrl,
          needsUpload: true,
          visible: true,
          overrides: {},
        };
        video.addEventListener("seeked", () => {
          layer.needsUpload = true;
          if (!isRenderingSequence && video.readyState >= 2) {
            layer.thumbUrl = createLayerThumbnail(video);
          }
          if (!isScrubbingVideo && getTransportTargetLayer() === layer) {
            syncVideoScrubberValues(layer);
          }
          if (layer !== getTopVisibleLayer() && !isRenderingSequence) {
            updateLayersUi();
          }
          scheduleRender();
        });
        added.push(layer);
      } else {
        const image = await fileToImage(file);
        added.push({
          id,
          type: "image",
          seed: hashStringSeed(file.name, id * 2654435761),
          fileName: file.name,
          order: parseSlideOrder(file.name),
          image,
          thumbUrl: createLayerThumbnail(image),
          objectUrl: null,
          needsUpload: true,
          visible: true,
          overrides: {},
        });
      }
    } catch (error) {
      console.warn(error);
    }
  }
  if (!added.length) return;
  layers = [...layers, ...added].sort(compareLayersByName);
  syncVideoPlaybackState();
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
  applyCanvasPresetDimensions(presetKey);
  syncGlobalCacheField("canvasPreset", presetKey);
  syncGlobalCacheField("bedWidth", canvas.width);
  syncGlobalCacheField("bedHeight", canvas.height);
  scheduleRender();
});

function handleCustomBedDimChange() {
  const w = clampBedDim(controls.bedWidth.value, canvas.width);
  const h = clampBedDim(controls.bedHeight.value, canvas.height);
  const matchingPreset = Object.entries(CANVAS_PRESETS).find(
    ([, spec]) => spec.width === w && spec.height === h
  );
  const nextPreset = matchingPreset ? matchingPreset[0] : "custom";
  controls.canvasPreset.value = nextPreset;
  applyBedDimensions(w, h);
  syncGlobalCacheField("canvasPreset", nextPreset);
  syncGlobalCacheField("bedWidth", w);
  syncGlobalCacheField("bedHeight", h);
  scheduleRender();
}

controls.bedWidth.addEventListener("change", handleCustomBedDimChange);
controls.bedHeight.addEventListener("change", handleCustomBedDimChange);

controls.imageFit.addEventListener("change", () => {
  const fit = resolveImageFit(controls.imageFit.value);
  syncGlobalCacheField("imageFit", fit);
  scheduleRender();
});

function applyImageScaleValue(value, syncNumberText = true) {
  const clamped = clampStackValue(
    value,
    Number(controls.imageScale.min),
    Number(controls.imageScale.max)
  );
  controls.imageScale.value = String(clamped);
  if (syncNumberText) {
    controls.imageScaleNum.value = clamped.toFixed(2);
  }
  handleLayerAwareControlInput("imageScale", clamped);
}

controls.imageScale.addEventListener("input", () => {
  applyImageScaleValue(Number(controls.imageScale.value), true);
});
controls.imageScaleNum.addEventListener("input", () => {
  const raw = controls.imageScaleNum.value;
  if (raw === "" || raw === "." || raw === "0.") return;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return;
  applyImageScaleValue(parsed, false);
});
controls.imageScaleNum.addEventListener("change", () => {
  const parsed = Number(controls.imageScaleNum.value);
  applyImageScaleValue(Number.isFinite(parsed) ? parsed : Number(controls.imageScale.value), true);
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
    return;
  }
  if (event.altKey && selectedLayerIndex >= 0 && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
    event.preventDefault();
    moveSelectedLayer(event.key === "ArrowUp" ? 1 : -1, event.shiftKey);
    return;
  }
  if (event.code === "Space") {
    const tag = document.activeElement?.tagName;
    if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA" || tag === "BUTTON") return;
    const topVisible = getTopVisibleLayer();
    if (topVisible && topVisible.type === "video") {
      event.preventDefault();
      videoUserPaused = !videoUserPaused;
      syncVideoPlaybackState();
      updateLayersUi();
    }
  }
});

if (sortLayersBtn) {
  sortLayersBtn.onclick = () => {
    if (layers.length < 2) return;
    const selectedLayer = selectedLayerIndex >= 0 ? layers[selectedLayerIndex] : null;
    layers = [...layers].sort(compareLayersByName);
    selectedLayerIndex = selectedLayer ? layers.indexOf(selectedLayer) : -1;
    syncVideoPlaybackState();
    updateLayersUi();
    scheduleRender();
  };
}

if (reverseLayersBtn) {
  reverseLayersBtn.onclick = () => {
    if (layers.length < 2) return;
    const selectedLayer = selectedLayerIndex >= 0 ? layers[selectedLayerIndex] : null;
    layers = [...layers].reverse();
    selectedLayerIndex = selectedLayer ? layers.indexOf(selectedLayer) : -1;
    syncVideoPlaybackState();
    updateLayersUi();
    scheduleRender();
  };
}

if (toggleLayersPanelBtn && layersPanel) {
  toggleLayersPanelBtn.onclick = () => {
    const collapsed = layersPanel.classList.toggle("is-collapsed");
    toggleLayersPanelBtn.textContent = collapsed ? "›" : "‹";
  };
}

if (videoPlayPauseBtn) {
  videoPlayPauseBtn.onclick = () => {
    const topVisible = getTopVisibleLayer();
    if (!topVisible || topVisible.type !== "video") return;
    videoUserPaused = !videoUserPaused;
    syncVideoPlaybackState();
    updateLayersUi();
  };
}

if (videoScrubber) {
  videoScrubber.addEventListener("pointerdown", () => {
    isScrubbingVideo = true;
  });
  videoScrubber.addEventListener("input", () => {
    const target = getTransportTargetLayer();
    if (!target || target.type !== "video") return;
    const nextTime = Number(videoScrubber.value);
    if (!Number.isFinite(nextTime)) return;
    target.image.currentTime = nextTime;
    const duration = Number.isFinite(target.image.duration) ? target.image.duration : 0;
    videoTimeLabel.textContent = `${formatTimecode(nextTime)} / ${formatTimecode(duration)}`;
  });
  const finishScrub = () => {
    isScrubbingVideo = false;
    const target = getTransportTargetLayer();
    if (target && target.type === "video") {
      target.needsUpload = true;
      updateLayersUi();
      scheduleRender();
    }
  };
  videoScrubber.addEventListener("change", finishScrub);
  videoScrubber.addEventListener("pointerup", finishScrub);
}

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
  if (!layers.length || isRenderingSequence) return;
  const presetKey = resolveCanvasPreset(controls.canvasPreset.value);
  const presetSlug = presetKey === "custom" ? `${canvas.width}x${canvas.height}` : presetKey.replace(":", "x");
  triggerDownload(
    canvas.toDataURL("image/png"),
    `vellum-${presetSlug}-${new Date().toISOString().replace(/[:.]/g, "-")}.png`
  );
};

if (exportVideoBtn) {
  exportVideoBtn.onclick = () => {
    exportCurrentVideo();
  };
}

renderSequenceBtn.onclick = () => {
  renderSequence();
};

if (cancelRenderBtn) {
  cancelRenderBtn.onclick = () => {
    cancelExportRequested = true;
    if (activeRecorderStop) activeRecorderStop();
  };
}

clearBtn.onclick = () => {
  stopVideoLoop();
  for (const layer of layers) disposeLayerMedia(layer);
  layers = [];
  selectedLayerIndex = -1;
  cachedGlobalSettings = null;
  videoUserPaused = false;
  fileInput.value = "";
  updateSettingsContextUi();
  updateLayersUi();
  updateVideoTransportUi();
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
updateLayersUi();
updateCanvasSizeLabel();
render();
