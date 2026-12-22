// Hand-crafted WebGL2 GLSL shaders for CARAPACE Engine.

const COMMON_LIGHT_PARAMS = `
  uniform vec3 uCamPos;
  uniform float uTime;
  uniform float uVision;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uNeonA;
  uniform vec3 uNeonB;
  uniform vec3 uAmbient;
  uniform vec3 uFogColor;
  uniform vec3 uNestPos;
  uniform float uThreatActive;
  uniform float uThreatX;
  uniform vec4 uRipples[6]; // x, z, startTime, kind(0=chirp/cyan, 1=threat/coral, 2=crumb/gold)
`;

export const SURFACE_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 2) in vec2 aUv;

uniform mat4 uProjView;
uniform mat4 uModel;
uniform mat3 uNormalMat;

out vec3 vWorldPos;
out vec3 vWorldNorm;
out vec2 vUv;

void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  vWorldPos = wp.xyz;
  vWorldNorm = normalize(uNormalMat * aNorm);
  vUv = aUv;
  gl_Position = uProjView * wp;
}
`;

export const SURFACE_FS = `#version 300 es
precision highp float;
in vec3 vWorldPos;
in vec3 vWorldNorm;
in vec2 vUv;
out vec4 fragColor;

${COMMON_LIGHT_PARAMS}

uniform vec3 uColor;
uniform vec3 uColorB;
uniform vec3 uEmissive;
uniform float uMetallic;
uniform float uRoughness;
uniform float uOpacity;
uniform float uMode; // 0=solid/wood, 1=floor tile, 2=wall tile, 3=iridescent shell, 4=honey puddle, 5=window glass, 6=glow glyph, 7=bottle cap, 8=emissive node
uniform float uHuePrimary;
uniform float uHueShift;
uniform float uGlow;
uniform float uPattern; // optional decorative seed

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

vec3 hsv2rgb(vec3 c) {
  vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
  vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
  return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
}

vec3 spectral(float t, float hueBase, float hueShift) {
  float h = fract(mix(hueBase, hueShift, smoothstep(0.0, 1.0, t)) + sin(t * 6.28318) * 0.08);
  return hsv2rgb(vec3(h, 0.84, 0.92));
}

void main() {
  vec3 N = normalize(vWorldNorm);
  vec3 V = normalize(uCamPos - vWorldPos);
  float NdotV = max(dot(N, V), 0.0);

  // Special mode 5: Towering rain-streaked gothic window sky
  if (uMode > 4.5 && uMode < 5.5) {
    vec2 uv = vUv;
    vec3 skyBot = mix(uNeonA * 0.85 + vec3(0.18, 0.12, 0.12), vec3(0.12, 0.16, 0.35), uVision * 0.65);
    vec3 skyMid = mix(uSunColor * 0.95, uNeonB * 0.65, 0.35 + 0.3 * sin(uTime * 0.1));
    vec3 skyTop = mix(vec3(0.18, 0.34, 0.52), vec3(0.09, 0.13, 0.28), uVision * 0.6);
    vec3 col = mix(skyBot, skyMid, smoothstep(0.0, 0.52, uv.y));
    col = mix(col, skyTop, smoothstep(0.45, 1.0, uv.y));

    // Abstract luminous neon bokeh outside window
    float b1 = exp(-length((uv - vec2(0.24, 0.32)) * vec2(4.2, 2.8)) * 2.5);
    float b2 = exp(-length((uv - vec2(0.76, 0.42)) * vec2(3.8, 3.0)) * 2.5);
    float b3 = exp(-length((uv - vec2(0.50, 0.68)) * vec2(3.0, 3.2)) * 2.2);
    col += uNeonA * b1 * 0.85 + uNeonB * b2 * 0.92 + uSunColor * b3 * 0.55;

    // Animated rain droplets sliding down window panes
    vec2 rUv = vec2(uv.x * 26.0, uv.y * 8.0 + uTime * 1.45);
    vec2 cell = floor(rUv);
    vec2 f = fract(rUv) - 0.5;
    float rnd = hash21(cell);
    float streak = smoothstep(0.08, 0.0, abs(f.x - (rnd - 0.5) * 0.4)) *
                   smoothstep(0.48, -0.45, f.y) * step(0.62, rnd);
    col += vec3(0.95, 0.97, 1.0) * streak * 0.55;

    // Soft glass frame sheen
    float sheen = smoothstep(0.0, 0.4, uv.y) * 0.15;
    col += vec3(sheen);
    fragColor = vec4(col * 1.15, uOpacity);
    return;
  }

  // Special mode 6: Luminous scent glyph on floor/wall
  if (uMode > 5.5 && uMode < 6.5) {
    vec2 c = vUv * 2.0 - 1.0;
    float r = length(c);
    float angle = atan(c.y, c.x);
    float petals = 0.5 + 0.5 * cos(angle * (3.0 + floor(uPattern)) + uTime * 1.4);
    float ring = smoothstep(0.78, 0.56, r) - smoothstep(0.52, 0.38, r);
    float core = smoothstep(0.28, 0.0, r) * (0.65 + 0.35 * sin(uTime * 3.0 + uPattern));
    float alpha = clamp((ring * (0.55 + 0.45 * petals) + core) * (0.65 + 0.45 * uVision), 0.0, 1.0);
    if (alpha < 0.04) discard;
    fragColor = vec4(uColor * (1.25 + uVision * 0.8), alpha * uOpacity);
    return;
  }

  // Special mode 8: Emissive crumb/lantern/treasure crystal
  if (uMode > 7.5 && uMode < 8.5) {
    float fres = pow(1.0 - NdotV, 2.2);
    vec3 L = normalize(uSunDir);
    float spec = pow(max(dot(reflect(-L, N), V), 0.0), 28.0);
    float pulse = 0.85 + 0.25 * sin(uTime * 3.2 + uPattern * 4.0);
    vec3 col = uColor * (0.75 + 0.45 * max(dot(N, L), 0.0)) + uEmissive * (0.85 * pulse + uVision * 0.55);
    col += vec3(1.0, 0.96, 0.88) * spec * 0.9 + uColor * fres * 0.65;
    fragColor = vec4(col, uOpacity);
    return;
  }

  vec3 albedo = uColor;
  float rough = uRoughness;
  float metal = uMetallic;
  vec3 emiss = uEmissive;

  // Floor ceramic emerald + terracotta cathedral tiles (mode 1)
  if (uMode > 0.5 && uMode < 1.5) {
    vec2 tileUv = vWorldPos.xz * 1.15;
    vec2 tileId = floor(tileUv);
    vec2 tf = fract(tileUv);
    float grout = 1.0 - (smoothstep(0.0, 0.045, tf.x) * smoothstep(1.0, 0.955, tf.x) *
                         smoothstep(0.0, 0.045, tf.y) * smoothstep(1.0, 0.955, tf.y));
    float rnd = hash21(tileId);
    vec3 tileCol = mix(uColor, uColorB, smoothstep(0.15, 0.85, rnd));
    // Occasional painterly terracotta/warm accent tiles
    float warmMask = step(0.73, hash21(tileId + 9.2));
    tileCol = mix(tileCol, uEmissive, warmMask * 0.82);

    // Subtle organic glaze variation + rain sheen
    float glaze = noise(vWorldPos.xz * 2.8) * 0.14;
    float edgeBevel = smoothstep(0.03, 0.16, min(min(tf.x, 1.0 - tf.x), min(tf.y, 1.0 - tf.y)));
    albedo = mix(tileCol * (0.9 + glaze + 0.12 * edgeBevel), tileCol * 0.24, grout);
    rough = mix(0.18 + 0.18 * noise(vWorldPos.xz * 1.7 + 3.1), 0.85, grout);
    metal = mix(0.14, 0.0, grout);
    emiss = vec3(0.0);

    // Faint glowing bioluminescent grout veins in Antennae Vision!
    if (uVision > 0.01) {
      float vein = grout * uVision * (0.5 + 0.5 * sin(vWorldPos.x * 1.5 + vWorldPos.z * 1.2 - uTime * 2.2));
      emiss += uNeonB * vein * 0.55;
    }

    // Concentric wet floor ripples (chirps, raindrops, shadow footsteps)
    for (int i = 0; i < 6; i++) {
      vec4 rp = uRipples[i];
      if (rp.z <= 0.0) continue;
      float age = uTime - rp.z;
      if (age < 0.0 || age > 3.2) continue;
      float dist = length(vWorldPos.xz - rp.xy);
      float rad = age * (rp.w > 0.5 && rp.w < 1.5 ? 2.6 : 1.9);
      float wave = exp(-abs(dist - rad) * 9.0) * (1.0 - age / 3.2);
      float wave2 = exp(-abs(dist - rad + 0.34) * 11.0) * (1.0 - age / 3.2) * 0.55;
      vec3 rCol = rp.w > 1.5 ? vec3(1.0, 0.82, 0.35) : (rp.w > 0.5 ? vec3(1.0, 0.36, 0.52) : uNeonB);
      emiss += rCol * (wave + wave2) * (0.7 + 0.7 * uVision);
    }
  }
  // Wall tile backsplash (mode 2)
  else if (uMode > 1.5 && uMode < 2.5) {
    vec2 wUv = vec2((vWorldPos.x + vWorldPos.z) * 1.65, vWorldPos.y * 2.3);
    vec2 row = floor(wUv);
    wUv.x += mod(row.y, 2.0) * 0.5;
    vec2 tid = floor(wUv);
    vec2 tf = fract(wUv);
    float grout = 1.0 - (smoothstep(0.0, 0.055, tf.x) * smoothstep(1.0, 0.945, tf.x) *
                         smoothstep(0.0, 0.075, tf.y) * smoothstep(1.0, 0.925, tf.y));
    float rnd = hash21(tid);
    vec3 wCol = mix(uColor, uColorB, rnd * 0.85);
    float warmStripe = smoothstep(0.45, 0.5, sin(vWorldPos.y * 3.1));
    wCol = mix(wCol, uColorB * 1.15, warmStripe * 0.14);
    albedo = mix(wCol, wCol * 0.28, grout);
    rough = mix(0.24, 0.88, grout);
    metal = 0.08;
    emiss = uNeonB * grout * uVision * 0.28;
  }
  // Iridescent stained-glass carapace shader (mode 3) — THE STAR!
  else if (uMode > 2.5 && uMode < 3.5) {
    float thinFilm = 1.0 - NdotV;
    float shift = thinFilm * 1.25 + 0.22 * sin(vWorldPos.x * 7.0 + vWorldPos.z * 7.0 + uTime * 0.8);
    vec3 irid = spectral(clamp(shift, 0.0, 1.0), uHuePrimary, uHueShift);
    vec3 coreCol = hsv2rgb(vec3(uHuePrimary, 0.68, 0.42));
    // Subtle iridescent geometric rib lines along wing length
    float rib = 0.5 + 0.5 * sin(vUv.x * 16.0);
    albedo = mix(coreCol, irid, 0.58 + 0.34 * thinFilm);
    albedo *= 0.88 + 0.16 * rib;
    rough = 0.11;
    metal = 0.62;
    emiss = irid * (uGlow * 0.22 + thinFilm * 0.38 * uGlow + uVision * 0.42);
  }
  // Mirror Honey Puddle (mode 4) — glossy liquid gold reflecting neon & rain sky!
  else if (uMode > 3.5 && uMode < 4.5) {
    float rad = length(vUv - 0.5) * 2.0;
    float w1 = sin(vWorldPos.x * 12.0 + uTime * 2.5) * cos(vWorldPos.z * 9.5 - uTime * 2.0) * 0.08;
    float w2 = sin(vWorldPos.x * 24.0 - uTime * 3.1) * 0.03;
    N = normalize(vec3(w1 + w2, 1.0, w1 * 0.85 - w2));
    float fres = pow(1.0 - max(dot(N, V), 0.0), 2.1);
    vec3 skyMirror = mix(uNeonA, uNeonB, smoothstep(-0.8, 1.8, vWorldPos.x + sin(uTime * 0.4) * 0.4));
    vec3 goldCore = mix(uColor * 0.55, uColorB * 1.15, smoothstep(0.95, 0.15, rad));
    float specHi = pow(max(dot(reflect(-normalize(uSunDir), N), V), 0.0), 42.0);
    albedo = mix(goldCore, skyMirror, fres * 0.65 + 0.18);
    rough = 0.04;
    metal = 0.55;
    emiss = goldCore * 0.36 + skyMirror * fres * 0.52 + uSunColor * specHi * 1.4;
  }
  // Bottle cap scalloped sheen (mode 7)
  else if (uMode > 6.5 && uMode < 7.5) {
    float angle = atan(vUv.y - 0.5, vUv.x - 0.5);
    float rad = length(vUv - 0.5);
    float stripe = step(0.0, sin(angle * 10.0)) * step(0.28, rad);
    albedo = mix(uColor, uColorB, stripe * 0.85);
    rough = 0.26;
    metal = 0.58;
  }
  // General wood / brass / moss / ceramic subtle world-grain variation
  else {
    float g = noise(vWorldPos.xz * 4.5 + vWorldPos.y * 6.0);
    albedo = mix(uColor, uColorB, g * 0.38);
  }

  // Lighting: Directional Sun + Dual Neon Rim Lights + Warm Nest Lantern
  vec3 Lsun = normalize(uSunDir);
  float diffSun = max(dot(N, Lsun), 0.0);
  vec3 Hsun = normalize(Lsun + V);
  float specPow = mix(96.0, 8.0, rough * rough);
  float specSun = pow(max(dot(N, Hsun), 0.0), specPow) * (0.25 + 0.85 * metal + (1.0 - rough) * 0.65);

  // Left pink/coral neon light & right cyan neon light (Stray cathedral atmosphere!)
  vec3 neonPosA = vec3(-3.8, 2.2, -3.5);
  vec3 toA = neonPosA - vWorldPos;
  float distA = length(toA);
  vec3 LA = toA / max(distA, 0.001);
  float attA = 1.0 / (1.0 + distA * distA * 0.085);
  float diffA = max(dot(N, LA), 0.0);
  float specA = pow(max(dot(N, normalize(LA + V)), 0.0), specPow * 0.7) * (1.0 - rough * 0.75);

  vec3 neonPosB = vec3(3.6, 2.1, -3.2);
  vec3 toB = neonPosB - vWorldPos;
  float distB = length(toB);
  vec3 LB = toB / max(distB, 0.001);
  float attB = 1.0 / (1.0 + distB * distB * 0.09);
  float diffB = max(dot(N, LB), 0.0);
  float specB = pow(max(dot(N, normalize(LB + V)), 0.0), specPow * 0.7) * (1.0 - rough * 0.75);

  // Warm lantern glow pulsing inside the bottle-cap nest!
  vec3 nestLightPos = uNestPos + vec3(0.0, 0.34, 0.25);
  vec3 toN = nestLightPos - vWorldPos;
  float distN = length(toN);
  vec3 LN = toN / max(distN, 0.001);
  float flicker = 0.92 + 0.08 * sin(uTime * 5.1) + 0.04 * cos(uTime * 8.3);
  float attN = (1.65 * flicker) / (1.0 + distN * distN * 0.55);
  float diffN = max(dot(N, LN), 0.0);
  vec3 nestCol = vec3(1.0, 0.72, 0.30);

  // Soft sunlit diagonal pool painted right onto the center floor
  float beam = exp(-pow((vWorldPos.x - 0.1 + (vWorldPos.z + 1.2) * 0.28) * 0.62, 2.0)) *
               smoothstep(4.2, -3.8, vWorldPos.z) * (1.0 - uVision * 0.85);
  float floorMask = step(0.85, N.y) * step(vWorldPos.y, 0.15);

  vec3 col = albedo * (uAmbient + uSunColor * diffSun * 0.82 * (1.0 - uVision * 0.68));
  col += albedo * (uNeonA * diffA * attA * 0.78 + uNeonB * diffB * attB * 0.82);
  col += albedo * nestCol * diffN * attN;
  col += uSunColor * specSun * (0.65 - uVision * 0.45);
  col += (uNeonA * specA * attA + uNeonB * specB * attB) * 0.85;
  col += uSunColor * albedo * beam * floorMask * 0.52;
  col += emiss;

  // Dramatic playful Shadow Threat sweep (broom/cat shadow bar crossing floor!)
  if (uThreatActive > 0.01) {
    float band = exp(-pow((vWorldPos.x - uThreatX) * 1.15, 2.0));
    float lowMask = smoothstep(1.6, 0.1, vWorldPos.y);
    col = mix(col, col * 0.28 + vec3(0.45, 0.08, 0.2) * uVision * 0.9, band * lowMask * uThreatActive);
    float edgeGlow = exp(-pow((abs(vWorldPos.x - uThreatX) - 0.75) * 6.0, 2.0));
    col += vec3(1.0, 0.32, 0.46) * edgeGlow * lowMask * uThreatActive * (0.35 + 0.65 * uVision);
  }

  // Rim light for crisp jewel-like silhouette readability
  float rim = pow(1.0 - NdotV, 3.2);
  col += mix(uNeonB, uSunColor, 0.35) * rim * (0.14 + 0.3 * uVision);

  // Subtle Antennae Vision indigo dream tint
  vec3 visionTint = mix(vec3(1.0), vec3(0.58, 0.64, 1.0), uVision * 0.45);
  if (uMode < 2.5 || uMode > 3.5) {
    col *= visionTint;
  }

  // Atmospheric perspective fog
  float fogDist = length(uCamPos - vWorldPos);
  float fogAmt = smoothstep(7.5, 21.0, fogDist);
  vec3 fogTarget = mix(uFogColor, vec3(0.06, 0.08, 0.22), uVision * 0.7);
  col = mix(col, fogTarget, fogAmt * 0.62);

  // Soft tone-mapping curve so highlights stay luminous & painterly
  col = max(col, vec3(0.0));
  col = col / (col + vec3(0.95));
  col = pow(col, vec3(0.92));

  fragColor = vec4(col, uOpacity);
}
`;

export const RIBBON_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec2 aUv;

uniform mat4 uProjView;
out vec2 vUv;

void main() {
  vUv = aUv;
  gl_Position = uProjView * vec4(aPos, 1.0);
}
`;

export const RIBBON_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform float uTime;
uniform float uVision;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform float uOpacity;

void main() {
  float edge = sin(vUv.y * 3.14159265);
  float endFade = smoothstep(0.0, 0.10, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
  float flow = 0.62 + 0.38 * sin(vUv.x * 14.0 - uTime * 2.9 + vUv.y * 3.14);
  float strand = 0.65 + 0.35 * sin(vUv.y * 12.0 + vUv.x * 6.0 - uTime * 1.8);
  vec3 col = mix(uColorA, uColorB, vUv.x);
  col = mix(col, vec3(1.0, 0.9, 0.68), pow(edge, 4.0) * 0.42);
  float alpha = pow(edge, 1.35) * endFade * flow * strand * uOpacity * (0.68 + 0.75 * uVision);
  fragColor = vec4(col * (1.35 + 0.65 * uVision), clamp(alpha, 0.0, 1.0));
}
`;

export const SHAFT_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec2 aUv;

uniform mat4 uProjView;
uniform mat4 uModel;
out vec2 vUv;

void main() {
  vUv = aUv;
  gl_Position = uProjView * uModel * vec4(aPos, 1.0);
}
`;

export const SHAFT_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform vec3 uColor;
uniform float uOpacity;
uniform float uTime;

void main() {
  float across = sin(vUv.x * 3.14159265);
  float down = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.1, vUv.y);
  float shimmer = 0.88 + 0.12 * sin(vUv.x * 10.0 + uTime * 0.8);
  float a = across * across * down * shimmer * uOpacity;
  fragColor = vec4(uColor * 1.15, clamp(a, 0.0, 1.0));
}
`;

export const PARTICLE_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aColor;
layout(location = 2) in float aSize;
layout(location = 3) in float aAlpha;

uniform mat4 uProjView;
uniform float uPixelRatio;

out vec3 vColor;
out float vAlpha;

void main() {
  vColor = aColor;
  vAlpha = aAlpha;
  vec4 clip = uProjView * vec4(aPos, 1.0);
  gl_Position = clip;
  float dist = max(clip.w, 0.6);
  gl_PointSize = clamp((aSize * uPixelRatio * 220.0) / dist, 1.5, 44.0);
}
`;

export const PARTICLE_FS = `#version 300 es
precision highp float;
in vec3 vColor;
in float vAlpha;
out vec4 fragColor;

void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c) * 2.0;
  if (d > 1.0) discard;
  float soft = pow(1.0 - d, 2.2);
  fragColor = vec4(vColor * 1.3, soft * vAlpha);
}
`;
