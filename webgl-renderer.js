(function () {
  const VERT_SRC = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](
  vec2(-1.0, -1.0),
  vec2( 3.0, -1.0),
  vec2(-1.0,  3.0)
);
out vec2 vUv;
void main() {
  vec2 p = POS[gl_VertexID];
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

  const VELLUM_FRAG_SRC = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uSource;
uniform sampler2D uFiber;
uniform vec2 uSheetSize;
uniform vec2 uSourceSize;
uniform int uImageFit;
uniform float uPaperTranslucency;
uniform float uInkStrength;
uniform float uColorTolerance;
uniform float uInkBleed;
uniform vec2 uFiberOffset;
layout(location = 0) out vec4 outBase;
layout(location = 1) out vec4 outInkMask;

void main() {
  vec2 uv = vec2(vUv.x, 1.0 - vUv.y);
  if (uImageFit == 0) {
    float scale = max(uSheetSize.x / uSourceSize.x, uSheetSize.y / uSourceSize.y);
    vec2 scaledSize = uSourceSize * scale;
    vec2 offset = (scaledSize - uSheetSize) * 0.5;
    vec2 pixelPos = uv * uSheetSize + offset;
    uv = pixelPos / scaledSize;
  }

  vec4 tex = texture(uSource, uv);
  vec3 rgb = tex.rgb;
  float a = tex.a;

  float luma = dot(rgb, vec3(0.299, 0.587, 0.114));
  float maxC = max(rgb.r, max(rgb.g, rgb.b));
  float minC = min(rgb.r, min(rgb.g, rgb.b));
  float chroma = maxC - minC;

  float alphaFromTone = 1.0;
  if (chroma <= uColorTolerance) {
    float invLuma = max(0.0, 1.0 - luma);
    float vellumOpacity = invLuma > 0.0 ? min(1.0, pow(invLuma, 0.85) * uInkStrength) : 0.0;
    alphaFromTone = uPaperTranslucency + (1.0 - uPaperTranslucency) * vellumOpacity;
  }

  vec4 inkOut = vec4(0.0);
  if (uInkBleed > 0.001) {
    float darkness = max(0.0, 1.0 - luma);
    float darkPow = darkness > 0.0 ? pow(darkness, 1.3) : 0.0;
    float colorInk = chroma > uColorTolerance
      ? min(1.0, (chroma - uColorTolerance) * 2.2 + darkness * 0.65)
      : 0.0;
    float inkDensity = max(darkPow, colorInk) * a;
    if (inkDensity > 0.06) {
      vec2 fUv = (gl_FragCoord.xy + uFiberOffset) / 256.0;
      float fiber = texture(uFiber, fUv).r;
      float coreSoften = 1.0 - uInkBleed * 0.07 * (1.0 - fiber) * (1.0 - inkDensity * 0.5);
      alphaFromTone *= coreSoften;
      float inkA = min(1.0, inkDensity * uInkStrength);
      inkOut = vec4(rgb * inkA, inkA);
    }
  }

  float finalA = clamp(a * alphaFromTone, 0.0, 1.0);
  outBase = vec4(rgb * finalA, finalA);
  outInkMask = inkOut;
}`;

  const BLUR_FRAG_SRC = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uDir;
uniform float uRadius;
uniform int uClampEdge;
out vec4 outColor;

vec4 sampleTex(vec2 uv) {
  if (uClampEdge == 0 && (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0)) {
    return vec4(0.0);
  }
  return texture(uTex, clamp(uv, 0.0, 1.0));
}

void main() {
  if (uRadius <= 0.05) {
    outColor = texture(uTex, vUv);
    return;
  }
  float sigma = max(0.35, uRadius * 0.5);
  float maxReach = uRadius * 1.5;
  float stepScale = max(1.0, maxReach / 28.0);
  int halfKernel = min(28, int(ceil(maxReach / stepScale)));
  float invTwoSigmaSq = 1.0 / (2.0 * sigma * sigma);

  vec4 sum = sampleTex(vUv);
  float wSum = 1.0;

  for (int i = 1; i <= 28; i++) {
    if (i > halfKernel) break;
    float d = float(i) * stepScale;
    float w = exp(-(d * d) * invTwoSigmaSq);
    vec2 off = uDir * d;
    sum += (sampleTex(vUv + off) + sampleTex(vUv - off)) * w;
    wSum += 2.0 * w;
  }

  outColor = sum / wSum;
}`;

  const BLEED_COMBINE_FRAG_SRC = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uBase;
uniform sampler2D uTight;
uniform sampler2D uSoft;
uniform sampler2D uFiber;
uniform float uTightAlpha;
uniform float uSoftAlpha;
uniform vec2 uFiberOffset1;
uniform vec2 uFiberOffset2;
out vec4 outColor;

void main() {
  vec4 base = texture(uBase, vUv);
  vec4 tight = texture(uTight, vUv) * uTightAlpha;
  vec4 soft = texture(uSoft, vUv) * uSoftAlpha;

  vec4 bleed = soft + tight * (1.0 - soft.a);
  if (bleed.a <= 0.0005) {
    outColor = base;
    return;
  }

  vec3 bleedRgb = bleed.rgb / bleed.a;
  vec2 p = gl_FragCoord.xy;
  float f1 = texture(uFiber, (p + uFiberOffset1) / 256.0).r;
  float f2 = texture(uFiber, (p * 2.0 + uFiberOffset2) / 256.0).r;
  float porosity = f1 * 0.68 + f2 * 0.32;

  float an = clamp(bleed.a, 0.0001, 1.0);
  float wicked = pow(an, 0.86) * (0.36 + porosity * 0.94);
  float edgeBreakup = (1.0 - porosity) * 0.085 * (1.0 - an);
  float sa = clamp(wicked - edgeBreakup, 0.0, 1.0);

  if (sa <= 0.0005) {
    outColor = base;
    return;
  }

  float da = clamp(base.a, 0.0, 1.0);
  vec3 dc = da > 0.0005 ? base.rgb / da : vec3(0.0);
  vec3 sc = bleedRgb;

  float outA = sa + da * (1.0 - sa);
  vec3 outPremul = sa * da * (sc * dc) + sc * sa * (1.0 - da) + dc * da * (1.0 - sa);
  outColor = vec4(outPremul, outA);
}`;

  const COMPOSITE_SHEET_FRAG_SRC = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uBed;
uniform sampler2D uSheet;
uniform vec2 uBedSize;
uniform vec2 uSheetSize;
uniform float uYShift;
uniform float uCosRot;
uniform float uSinRot;
uniform float uScale;
uniform vec3 uVeilColor;
uniform float uVeilAlpha;
uniform vec3 uWarmFill;
uniform float uColorAlpha;
uniform float uSoftAlpha;
out vec4 outColor;

float lum(vec3 c) {
  return dot(c, vec3(0.3, 0.59, 0.11));
}

vec3 clipColor(vec3 c) {
  float l = lum(c);
  float n = min(c.r, min(c.g, c.b));
  float x = max(c.r, max(c.g, c.b));
  if (n < 0.0) {
    c = l + (((c - l) * l) / max(0.0001, l - n));
  }
  if (x > 1.0) {
    c = l + (((c - l) * (1.0 - l)) / max(0.0001, x - l));
  }
  return clamp(c, 0.0, 1.0);
}

vec3 setLum(vec3 c, float l) {
  float d = l - lum(c);
  return clipColor(c + vec3(d));
}

float softLightChannel(float b, float s) {
  if (s <= 0.5) {
    return b - (1.0 - 2.0 * s) * b * (1.0 - b);
  }
  float d = (b <= 0.25) ? (((16.0 * b - 12.0) * b + 4.0) * b) : sqrt(max(0.0, b));
  return b + (2.0 * s - 1.0) * (d - b);
}

vec3 softLightBlend(vec3 b, vec3 s) {
  return vec3(
    softLightChannel(b.r, s.r),
    softLightChannel(b.g, s.g),
    softLightChannel(b.b, s.b)
  );
}

void main() {
  vec4 dst = texture(uBed, vUv);

  vec2 bedPos = vec2(vUv.x * uBedSize.x, (1.0 - vUv.y) * uBedSize.y);
  vec2 centered = bedPos - vec2(uBedSize.x * 0.5, uBedSize.y * 0.5 + uYShift);
  vec2 unrot = vec2(
    centered.x * uCosRot + centered.y * uSinRot,
    -centered.x * uSinRot + centered.y * uCosRot
  );
  vec2 localPx = unrot / max(0.0001, uScale) + uSheetSize * 0.5;

  float edgeX = min(localPx.x, uSheetSize.x - localPx.x);
  float edgeY = min(localPx.y, uSheetSize.y - localPx.y);
  float edgeDist = min(edgeX, edgeY);
  if (edgeDist <= -0.5) {
    outColor = dst;
    return;
  }

  float mask = clamp(edgeDist + 0.5, 0.0, 1.0);
  vec2 sheetUv = clamp(vec2(localPx.x / uSheetSize.x, 1.0 - localPx.y / uSheetSize.y), 0.0, 1.0);
  vec4 src = texture(uSheet, sheetUv);

  vec3 cur = dst.rgb;
  vec3 sheetRgb = src.rgb + cur * (1.0 - src.a);
  vec3 veiled = mix(sheetRgb, uVeilColor, uVeilAlpha);

  vec3 res = veiled;
  if (uColorAlpha > 0.0) {
    vec3 colBlended = setLum(uWarmFill, lum(res));
    res = mix(res, colBlended, uColorAlpha);
  }
  if (uSoftAlpha > 0.0) {
    vec3 softBlended = softLightBlend(res, uWarmFill);
    res = mix(res, softBlended, uSoftAlpha);
  }

  outColor = vec4(mix(cur, res, mask), 1.0);
}`;

  const GRAIN_PRESENT_FRAG_SRC = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uBed;
uniform sampler2D uGrain;
uniform vec2 uBedSize;
uniform float uGrainAlpha;
uniform int uGrainMode;
out vec4 outColor;

float overlayChannel(float b, float s) {
  return b < 0.5 ? (2.0 * b * s) : (1.0 - 2.0 * (1.0 - b) * (1.0 - s));
}

float softLightChannel(float b, float s) {
  if (s <= 0.5) {
    return b - (1.0 - 2.0 * s) * b * (1.0 - b);
  }
  float d = (b <= 0.25) ? (((16.0 * b - 12.0) * b + 4.0) * b) : sqrt(max(0.0, b));
  return b + (2.0 * s - 1.0) * (d - b);
}

void main() {
  vec4 base = texture(uBed, vUv);
  if (uGrainAlpha <= 0.0005) {
    outColor = vec4(base.rgb, 1.0);
    return;
  }

  vec2 gUv = gl_FragCoord.xy / 256.0;
  vec3 g = texture(uGrain, gUv).rgb;
  vec3 blended;
  if (uGrainMode == 1) {
    blended = vec3(
      softLightChannel(base.r, g.r),
      softLightChannel(base.g, g.g),
      softLightChannel(base.b, g.b)
    );
  } else {
    blended = vec3(
      overlayChannel(base.r, g.r),
      overlayChannel(base.g, g.g),
      overlayChannel(base.b, g.b)
    );
  }

  outColor = vec4(mix(base.rgb, blended, uGrainAlpha), 1.0);
}`;

  function compileShader(gl, type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error(`shader compile error: ${log}`);
    }
    return shader;
  }

  function createProgram(gl, vertSrc, fragSrc) {
    const vs = compileShader(gl, gl.VERTEX_SHADER, vertSrc);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(prog);
      gl.deleteProgram(prog);
      throw new Error(`program link error: ${log}`);
    }
    return prog;
  }

  function createTexture2D(gl, width, height, filter = gl.LINEAR, wrap = gl.CLAMP_TO_EDGE) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    if (width > 0 && height > 0) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }
    return tex;
  }

  function createFBO(gl, tex) {
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return fbo;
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

  function paperWarmthScale(paperTranslucency) {
    const t = Math.max(0, Math.min(1, paperTranslucency));
    return 0.08 + t * t * 0.92;
  }

  function effectivePaperWarmth(paperWarmthStep, paperTranslucency, stackIndex, stackTotal) {
    const depthBoost = 0.8 + (stackIndex / Math.max(1, stackTotal)) * 0.45;
    return paperWarmthStep * paperWarmthScale(paperTranslucency) * depthBoost;
  }

  function warmVeilRgb(paperWhite, depthFromTop, paperWarmthStep, paperTranslucency) {
    const warmthScale = paperWarmthScale(paperTranslucency);
    const stackBias = Math.min(1, depthFromTop * paperWarmthStep * 24 * warmthScale);
    const g = Math.min(255, Math.round(paperWhite + 4 + stackBias * 10));
    const b = Math.max(198, Math.round(paperWhite - 14 - stackBias * 38));
    return [1, g / 255, b / 255];
  }

  function sheetDimensionsForSource(source, bedW, bedH, imageFit) {
    if (imageFit === "contain") {
      const imgW = source.videoWidth || source.naturalWidth || source.width || bedW;
      const imgH = source.videoHeight || source.naturalHeight || source.height || bedH;
      const scale = Math.min(bedW / imgW, bedH / imgH);
      return {
        sheetW: Math.max(1, Math.round(imgW * scale)),
        sheetH: Math.max(1, Math.round(imgH * scale)),
      };
    }
    return { sheetW: bedW, sheetH: bedH };
  }

  function imageFitCode(imageFit) {
    if (imageFit === "contain") return 1;
    if (imageFit === "stretch") return 2;
    return 0;
  }

  class VitelaWebGLRenderer {
    constructor(canvas, getFiberFieldFn, getGrainTileFn) {
      this.canvas = canvas;
      this.getFiberField = getFiberFieldFn;
      this.getGrainTile = getGrainTileFn;

      const gl = canvas.getContext("webgl2", {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        preserveDrawingBuffer: true,
        powerPreference: "high-performance",
      });
      if (!gl) {
        throw new Error("webgl2 is not available in this browser.");
      }
      this.gl = gl;
      this.vao = gl.createVertexArray();

      this.programs = {
        vellum: this.wrapProgram(createProgram(gl, VERT_SRC, VELLUM_FRAG_SRC)),
        blur: this.wrapProgram(createProgram(gl, VERT_SRC, BLUR_FRAG_SRC)),
        bleedCombine: this.wrapProgram(createProgram(gl, VERT_SRC, BLEED_COMBINE_FRAG_SRC)),
        compositeSheet: this.wrapProgram(createProgram(gl, VERT_SRC, COMPOSITE_SHEET_FRAG_SRC)),
        grainPresent: this.wrapProgram(createProgram(gl, VERT_SRC, GRAIN_PRESENT_FRAG_SRC)),
      };

      this.sourceTextures = new WeakMap();
      this.grainTextures = new Map();
      this.fiberTex = this.buildFiberTexture();

      this.bedW = 0;
      this.bedH = 0;
      this.bedTargets = null;

      this.sheetW = 0;
      this.sheetH = 0;
      this.sheetTargets = null;
    }

    wrapProgram(program) {
      const gl = this.gl;
      const uniforms = {};
      const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < count; i += 1) {
        const info = gl.getActiveUniform(program, i);
        if (info) {
          uniforms[info.name] = gl.getUniformLocation(program, info.name);
        }
      }
      return { program, uniforms };
    }

    buildFiberTexture() {
      const gl = this.gl;
      const field = this.getFiberField();
      const size = 256;
      const rgba = new Uint8Array(size * size * 4);
      for (let i = 0; i < field.length; i += 1) {
        const v = Math.max(0, Math.min(255, Math.round(field[i] * 255)));
        const idx = i * 4;
        rgba[idx] = v;
        rgba[idx + 1] = v;
        rgba[idx + 2] = v;
        rgba[idx + 3] = 255;
      }
      const tex = createTexture2D(gl, 0, 0, gl.LINEAR, gl.REPEAT);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
      return tex;
    }

    getGrainTexture(paperWhite) {
      if (this.grainTextures.has(paperWhite)) {
        return this.grainTextures.get(paperWhite);
      }
      const gl = this.gl;
      const tile = this.getGrainTile(paperWhite);
      const tex = createTexture2D(gl, 0, 0, gl.LINEAR, gl.REPEAT);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, tile);
      this.grainTextures.set(paperWhite, tex);
      return tex;
    }

    ensureBedTargets(w, h) {
      if (this.bedW === w && this.bedH === h && this.bedTargets) return;
      const gl = this.gl;
      if (this.bedTargets) {
        for (const t of this.bedTargets) {
          gl.deleteFramebuffer(t.fbo);
          gl.deleteTexture(t.tex);
        }
      }
      const make = () => {
        const tex = createTexture2D(gl, w, h, gl.LINEAR, gl.CLAMP_TO_EDGE);
        const fbo = createFBO(gl, tex);
        return { tex, fbo };
      };
      this.bedTargets = [make(), make()];
      this.bedW = w;
      this.bedH = h;
    }

    ensureSheetTargets(w, h) {
      if (this.sheetW === w && this.sheetH === h && this.sheetTargets) return;
      const gl = this.gl;
      if (this.sheetTargets) {
        const s = this.sheetTargets;
        gl.deleteFramebuffer(s.mrtFbo);
        for (const key of ["base", "inkMask", "blurA", "blurB", "soft", "combined"]) {
          gl.deleteFramebuffer(s[key].fbo);
          gl.deleteTexture(s[key].tex);
        }
      }
      const make = () => {
        const tex = createTexture2D(gl, w, h, gl.LINEAR, gl.CLAMP_TO_EDGE);
        const fbo = createFBO(gl, tex);
        return { tex, fbo };
      };
      const base = make();
      const inkMask = make();
      const blurA = make();
      const blurB = make();
      const soft = make();
      const combined = make();

      const mrtFbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, mrtFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, base.tex, 0);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, inkMask.tex, 0);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);

      this.sheetTargets = { mrtFbo, base, inkMask, blurA, blurB, soft, combined };
      this.sheetW = w;
      this.sheetH = h;
    }

    getSourceTexture(layer, forceUpload = false) {
      const gl = this.gl;
      const source = layer.image;
      let tex = this.sourceTextures.get(layer);
      const isNew = !tex;
      if (isNew) {
        tex = createTexture2D(gl, 0, 0, gl.LINEAR, gl.CLAMP_TO_EDGE);
        this.sourceTextures.set(layer, tex);
      }
      if (isNew || forceUpload) {
        const isVideo = typeof HTMLVideoElement !== "undefined" && source instanceof HTMLVideoElement;
        if (!isVideo || source.readyState >= 2) {
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
        }
      }
      return tex;
    }

    releaseLayer(layer) {
      const tex = this.sourceTextures.get(layer);
      if (tex) {
        this.gl.deleteTexture(tex);
        this.sourceTextures.delete(layer);
      }
    }

    drawTri() {
      const gl = this.gl;
      gl.bindVertexArray(this.vao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    runSeparableBlur(srcTex, tempTarget, dstTarget, w, h, radius, clampEdge) {
      const gl = this.gl;
      const { program, uniforms } = this.programs.blur;
      gl.useProgram(program);
      gl.viewport(0, 0, w, h);
      gl.uniform1i(uniforms.uTex, 0);
      gl.uniform1f(uniforms.uRadius, radius);
      gl.uniform1i(uniforms.uClampEdge, clampEdge ? 1 : 0);

      gl.bindFramebuffer(gl.FRAMEBUFFER, tempTarget.fbo);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, srcTex);
      gl.uniform2f(uniforms.uDir, 1 / w, 0);
      this.drawTri();

      gl.bindFramebuffer(gl.FRAMEBUFFER, dstTarget.fbo);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tempTarget.tex);
      gl.uniform2f(uniforms.uDir, 0, 1 / h);
      this.drawTri();
    }

    render(layersToRender, settings, layerOverrideValue) {
      const gl = this.gl;
      const bedW = this.canvas.width;
      const bedH = this.canvas.height;
      this.ensureBedTargets(bedW, bedH);

      const {
        imageFit,
        imageScale,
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

      gl.disable(gl.BLEND);
      gl.disable(gl.DEPTH_TEST);

      let readIdx = 0;
      let writeIdx = 1;
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.bedTargets[readIdx].fbo);
      gl.viewport(0, 0, bedW, bedH);
      gl.clearColor(scannerBg.r / 255, scannerBg.g / 255, scannerBg.b / 255, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);

      const fitCode = imageFitCode(imageFit);

      for (let i = 0; i < layersToRender.length; i += 1) {
        const layer = layersToRender[i];
        const depthFromTop = layersToRender.length - 1 - i;
        const depthFromBottom = i;

        const layerImageScale = layerOverrideValue(layer, "imageScale", imageScale);
        const layerBaseBlur = layerOverrideValue(layer, "baseBlur", baseBlur);
        const layerBlurStep = layerOverrideValue(layer, "blurStep", blurStep);
        const layerVeilStep = layerOverrideValue(layer, "veilStep", veilStep);
        const layerPaperWarmthStep = layerOverrideValue(layer, "paperWarmthStep", paperWarmthStep);
        const layerPaperTranslucency = layerOverrideValue(layer, "paperTranslucency", paperTranslucency);
        const layerColorTolerance = layerOverrideValue(layer, "colorTolerance", colorTolerance);
        const layerInkStrength = layerOverrideValue(layer, "inkStrength", inkStrength);
        const layerInkBleed = Math.max(0, Math.min(1, layerOverrideValue(layer, "inkBleed", inkBleed)));

        const source = layer.image;
        const srcW = source.videoWidth || source.naturalWidth || source.width || bedW;
        const srcH = source.videoHeight || source.naturalHeight || source.height || bedH;
        const { sheetW, sheetH } = sheetDimensionsForSource(source, bedW, bedH, imageFit);
        this.ensureSheetTargets(sheetW, sheetH);
        const st = this.sheetTargets;

        const sourceTex = this.getSourceTexture(layer, Boolean(layer.needsUpload));
        if (layer.needsUpload) layer.needsUpload = false;

        const ox = layer.seed & 255;
        const oy = (layer.seed >>> 8) & 255;
        const ox2 = (layer.seed >>> 16) & 255;
        const oy2 = ((layer.seed >>> 24) ^ 0x5a) & 255;

        const vellumProg = this.programs.vellum;
        gl.useProgram(vellumProg.program);
        gl.bindFramebuffer(gl.FRAMEBUFFER, st.mrtFbo);
        gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
        gl.viewport(0, 0, sheetW, sheetH);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, sourceTex);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, this.fiberTex);
        gl.uniform1i(vellumProg.uniforms.uSource, 0);
        gl.uniform1i(vellumProg.uniforms.uFiber, 1);
        gl.uniform2f(vellumProg.uniforms.uSheetSize, sheetW, sheetH);
        gl.uniform2f(vellumProg.uniforms.uSourceSize, srcW, srcH);
        gl.uniform1i(vellumProg.uniforms.uImageFit, fitCode);
        gl.uniform1f(vellumProg.uniforms.uPaperTranslucency, layerPaperTranslucency);
        gl.uniform1f(vellumProg.uniforms.uInkStrength, layerInkStrength);
        gl.uniform1f(vellumProg.uniforms.uColorTolerance, layerColorTolerance);
        gl.uniform1f(vellumProg.uniforms.uInkBleed, layerInkBleed);
        gl.uniform2f(vellumProg.uniforms.uFiberOffset, ox, oy);
        this.drawTri();

        let currentSheetTex = st.base.tex;

        if (layerInkBleed > 0.001) {
          const resScale = Math.min(sheetW, sheetH) / 1080;
          const bleedCurve = Math.pow(layerInkBleed, 0.9);
          const tightRadius = (0.65 + bleedCurve * 2.5) * resScale;
          const softRadius = (2.0 + bleedCurve * 6.8) * resScale;

          this.runSeparableBlur(st.inkMask.tex, st.blurA, st.blurB, sheetW, sheetH, tightRadius, false);
          this.runSeparableBlur(st.inkMask.tex, st.blurA, st.soft, sheetW, sheetH, softRadius, false);

          const combineProg = this.programs.bleedCombine;
          gl.useProgram(combineProg.program);
          gl.bindFramebuffer(gl.FRAMEBUFFER, st.combined.fbo);
          gl.viewport(0, 0, sheetW, sheetH);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, st.base.tex);
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, st.blurB.tex);
          gl.activeTexture(gl.TEXTURE2);
          gl.bindTexture(gl.TEXTURE_2D, st.soft.tex);
          gl.activeTexture(gl.TEXTURE3);
          gl.bindTexture(gl.TEXTURE_2D, this.fiberTex);
          gl.uniform1i(combineProg.uniforms.uBase, 0);
          gl.uniform1i(combineProg.uniforms.uTight, 1);
          gl.uniform1i(combineProg.uniforms.uSoft, 2);
          gl.uniform1i(combineProg.uniforms.uFiber, 3);
          gl.uniform1f(combineProg.uniforms.uTightAlpha, Math.min(0.76, 0.2 + bleedCurve * 0.52));
          gl.uniform1f(combineProg.uniforms.uSoftAlpha, Math.min(0.38, 0.06 + bleedCurve * 0.28));
          gl.uniform2f(combineProg.uniforms.uFiberOffset1, ox, oy);
          gl.uniform2f(combineProg.uniforms.uFiberOffset2, ox2, oy2);
          this.drawTri();

          currentSheetTex = st.combined.tex;
        }

        const blurPx = layerBaseBlur + depthFromTop * layerBlurStep;
        if (blurPx > 0.01) {
          this.runSeparableBlur(currentSheetTex, st.blurA, st.blurB, sheetW, sheetH, blurPx, true);
          currentSheetTex = st.blurB.tex;
        }

        const yShift = depthFromBottom * stackOffsetY;
        const depthScale = 1 + depthFromBottom * stackOffsetZ;
        const rotationSign = depthFromBottom % 2 === 0 ? 1 : -1;
        const layerRotationDeg = rotationSign * stackRotation;
        const rotationRad = (layerRotationDeg * Math.PI) / 180;
        let scale = depthScale * layerImageScale;
        if (stackRotation !== 0) {
          if (imageFit === "contain") {
            scale *= 1 + stackRotationZoom;
          } else {
            const aspect = sheetW / sheetH;
            const cover = rotationCoverScale(Math.abs(layerRotationDeg), aspect);
            scale *= cover * (1 + stackRotationZoom);
          }
        }

        const veilAlpha = Math.min(0.45, 0.02 + depthFromTop * layerVeilStep);
        const veilRgb = warmVeilRgb(
          scannerBg.paperTone,
          depthFromTop,
          layerPaperWarmthStep,
          layerPaperTranslucency
        );
        const layerWarmth = effectivePaperWarmth(
          layerPaperWarmthStep,
          layerPaperTranslucency,
          i + 1,
          layersToRender.length
        );
        const warmthScaled = layerWarmth * paperWarmthScale(layerPaperTranslucency);
        const colorAlpha = layerWarmth > 0 ? Math.min(0.42, warmthScaled * 1.15) : 0;
        const softAlpha = layerWarmth > 0 ? Math.min(0.28, warmthScaled * 0.7) : 0;
        const wg = Math.min(255, scannerBg.paperTone + 10) / 255;
        const wb = Math.max(196, scannerBg.paperTone - 36) / 255;

        const compProg = this.programs.compositeSheet;
        gl.useProgram(compProg.program);
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.bedTargets[writeIdx].fbo);
        gl.viewport(0, 0, bedW, bedH);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.bedTargets[readIdx].tex);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, currentSheetTex);
        gl.uniform1i(compProg.uniforms.uBed, 0);
        gl.uniform1i(compProg.uniforms.uSheet, 1);
        gl.uniform2f(compProg.uniforms.uBedSize, bedW, bedH);
        gl.uniform2f(compProg.uniforms.uSheetSize, sheetW, sheetH);
        gl.uniform1f(compProg.uniforms.uYShift, yShift);
        gl.uniform1f(compProg.uniforms.uCosRot, Math.cos(rotationRad));
        gl.uniform1f(compProg.uniforms.uSinRot, Math.sin(rotationRad));
        gl.uniform1f(compProg.uniforms.uScale, scale);
        gl.uniform3f(compProg.uniforms.uVeilColor, veilRgb[0], veilRgb[1], veilRgb[2]);
        gl.uniform1f(compProg.uniforms.uVeilAlpha, veilAlpha);
        gl.uniform3f(compProg.uniforms.uWarmFill, 1, wg, wb);
        gl.uniform1f(compProg.uniforms.uColorAlpha, colorAlpha);
        gl.uniform1f(compProg.uniforms.uSoftAlpha, softAlpha);
        this.drawTri();

        const tmp = readIdx;
        readIdx = writeIdx;
        writeIdx = tmp;
      }

      const grainProg = this.programs.grainPresent;
      gl.useProgram(grainProg.program);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, bedW, bedH);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.bedTargets[readIdx].tex);
      gl.uniform1i(grainProg.uniforms.uBed, 0);
      gl.uniform2f(grainProg.uniforms.uBedSize, bedW, bedH);
      if (grain > 0) {
        const grainTex = this.getGrainTexture(scannerBg.paperTone);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, grainTex);
        gl.uniform1i(grainProg.uniforms.uGrain, 1);
        gl.uniform1f(grainProg.uniforms.uGrainAlpha, Math.min(0.85, grain * 2.4));
        gl.uniform1i(grainProg.uniforms.uGrainMode, scannerBg.mode === "black" ? 1 : 0);
      } else {
        gl.uniform1f(grainProg.uniforms.uGrainAlpha, 0);
      }
      this.drawTri();
    }
  }

  window.VitelaWebGLRenderer = VitelaWebGLRenderer;
})();
