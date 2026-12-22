// Raw 1985 ILM "Stained-Glass Knight" (Young Sherlock Holmes) GLSL Shaders for CARAPACE Engine.
// Features screen-space flat facet normals (dFdx/dFdy), hammered black lead cames via Voronoi cells,
// antique mouth-blown bubble distortion, harsh pinpoint Phong specular glints, backlit rose window,
// jewel floor caustics, and deep crushed obsidian church lighting.

export const GLASS_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 2) in vec2 aUv;

uniform mat4 uProjView;
uniform mat4 uModel;
uniform mat3 uNormalMat;

out vec3 vWorldPos;
out vec3 vLocalPos;
out vec3 vSmoothNorm;
out vec2 vUv;

void main() {
  vLocalPos = aPos;
  vec4 wp = uModel * vec4(aPos, 1.0);
  vWorldPos = wp.xyz;
  vSmoothNorm = normalize(uNormalMat * aNorm);
  vUv = aUv;
  gl_Position = uProjView * wp;
}
`;

export const GLASS_FS = `#version 300 es
precision highp float;
in vec3 vWorldPos;
in vec3 vLocalPos;
in vec3 vSmoothNorm;
in vec2 vUv;
out vec4 fragColor;

uniform vec3 uCamPos;
uniform float uTime;
uniform float uMode; // 0=stone floor, 1=stone wall/pillar, 2=STAINED GLASS (lead+Voronoi), 3=rose window, 4=wax candle/oak, 5=flame, 6=solid glass shard, 7=brass/lead metal
uniform vec3 uColor;
uniform vec3 uColorB;
uniform float uSeed;
uniform float uOpacity;
uniform float uBacklight;
uniform float uFilmRaw; // 0..1 film contrast intensity
uniform vec3 uCandles[8]; // flickering wax candle light positions

// Deterministic 2D & 3D hashes for raw cut-glass Voronoi mosaic
vec2 hash22(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return fract(sin(p) * 43758.5453123);
}

float hash21(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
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

// Voronoi returning (edgeDist = f2 - f1, cellId, cellCenterX, cellCenterY)
vec4 voronoi(vec2 p) {
  vec2 n = floor(p);
  vec2 f = fract(p);
  float d1 = 8.0;
  float d2 = 8.0;
  vec2 bestId = vec2(0.0);
  vec2 bestR = vec2(0.0);

  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = hash22(n + g);
      vec2 r = g + (0.12 + 0.76 * o) - f;
      float d = dot(r, r);
      if (d < d1) {
        d2 = d1;
        d1 = d;
        bestId = n + g;
        bestR = r;
      } else if (d < d2) {
        d2 = d;
      }
    }
  }
  return vec4(sqrt(d2) - sqrt(d1), hash21(bestId), bestR.x, bestR.y);
}

// Exact 1985 Young Sherlock Holmes medieval cathedral glass palette!
vec3 cathedralGlass(float id) {
  float k = fract(id * 1.6180339);
  if (k < 0.21) return vec3(0.86, 0.07, 0.14); // Blood ruby
  if (k < 0.42) return vec3(0.08, 0.26, 0.86); // Cobalt sapphire
  if (k < 0.60) return vec3(0.95, 0.60, 0.06); // Antique amber gold
  if (k < 0.76) return vec3(0.06, 0.56, 0.26); // Cathedral emerald
  if (k < 0.89) return vec3(0.46, 0.10, 0.74); // Royal amethyst
  return vec3(0.88, 0.83, 0.66);               // Warm bone alabaster
}

void main() {
  // Razor-sharp uncut 1985 flat polygon normal!
  vec3 flatN = normalize(cross(dFdx(vWorldPos), dFdy(vWorldPos)));
  if (length(flatN) < 0.01) flatN = normalize(vSmoothNorm);
  if (!gl_FrontFacing) flatN = -flatN;
  vec3 V = normalize(uCamPos - vWorldPos);
  if (dot(flatN, V) < 0.0) flatN = -flatN;

  // Backlit Rose Window (towering stained-glass masterpiece with missing shattered black holes!)
  if (uMode > 2.5 && uMode < 3.5) {
    vec2 c = vUv * 2.0 - 1.0;
    float r = length(c);
    if (r > 1.0) discard;
    float ang = atan(c.y, c.x);

    // Thick medieval stone/lead outer ring & 12 gothic spokes
    float spoke = abs(sin(ang * 6.0));
    float rings = min(abs(r - 0.34), min(abs(r - 0.68), abs(r - 0.94)));
    float leadMask = 1.0 - smoothstep(0.025, 0.045, min(rings, spoke * r * 0.62));

    vec4 cell = voronoi(c * 5.8 + 3.1);
    float paneLead = 1.0 - smoothstep(0.04, 0.09, cell.x);
    vec3 col = cathedralGlass(cell.y);

    // Jagged shattered holes where the Stained-Glass Cockroach burst free!
    float hole1 = step(length(c - vec2(0.0, -0.45)), 0.24 + 0.06 * sin(ang * 9.0));
    float hole2 = step(length(c - vec2(0.28, -0.18)), 0.14 + 0.04 * cos(ang * 13.0));
    float hole3 = step(length(c - vec2(-0.34, -0.30)), 0.12);
    float shattered = clamp(hole1 + hole2 + hole3, 0.0, 1.0);

    // Backlit antique hand-blown ripple texture
    float ripple = 0.78 + 0.28 * noise(c * 14.0 + uSeed);
    vec3 glassLit = col * ripple * (1.28 + 0.35 * (1.0 - r));
    vec3 frameCol = vec3(0.02, 0.02, 0.03);
    vec3 finalCol = mix(glassLit, frameCol, clamp(leadMask + paneLead, 0.0, 1.0));
    if (shattered > 0.5 && leadMask < 0.5) {
      finalCol = vec3(0.015, 0.022, 0.045); // dark night sky visible through broken glass hole!
    }
    fragColor = vec4(finalCol, 1.0);
    return;
  }

  // Flickering candle flame
  if (uMode > 4.5 && uMode < 5.5) {
    float f = 0.85 + 0.3 * sin(uTime * 19.0 + uSeed * 7.0);
    vec3 col = mix(vec3(1.0, 0.42, 0.05), vec3(1.0, 0.94, 0.62), vUv.y) * 1.65 * f;
    fragColor = vec4(col, 1.0);
    return;
  }

  vec3 N = flatN;
  vec3 albedo = uColor;
  float specPow = 24.0;
  float specStr = 0.25;
  vec3 emiss = vec3(0.0);
  float isLead = 0.0;

  // Mode 0: Wet cold cathedral stone flagstones + stained-glass floor caustics!
  if (uMode < 0.5) {
    vec2 gUv = vWorldPos.xz * 0.72;
    vec2 tid = floor(gUv);
    vec2 tf = fract(gUv);
    float mortar = 1.0 - (smoothstep(0.0, 0.05, tf.x) * smoothstep(1.0, 0.95, tf.x) *
                          smoothstep(0.0, 0.05, tf.y) * smoothstep(1.0, 0.95, tf.y));
    float stoneGrain = noise(vWorldPos.xz * 3.8) * 0.5 + noise(vWorldPos.xz * 12.0) * 0.5;
    float tileTone = hash21(tid) * 0.36;
    albedo = mix(vec3(0.09, 0.085, 0.105), vec3(0.18, 0.165, 0.175), stoneGrain * 0.7 + tileTone);
    albedo = mix(albedo, vec3(0.025, 0.022, 0.03), mortar);
    specPow = 42.0;
    specStr = mix(0.45, 0.05, mortar);

    // Harsh jewel-colored stained-glass caustics slammed onto wet nave flagstones from the rose window!
    vec2 proj = vec2(vWorldPos.x * 0.22, (vWorldPos.z + 5.5) * 0.14);
    float beamEnv = smoothstep(1.25, 0.25, abs(vWorldPos.x)) * smoothstep(-10.8, -5.5, vWorldPos.z) * smoothstep(5.8, -0.5, vWorldPos.z);
    if (beamEnv > 0.02) {
      vec4 c = voronoi(proj * 8.5 + vec2(0.4, 1.2));
      float cLead = smoothstep(0.05, 0.14, c.x);
      vec3 caustic = cathedralGlass(c.y);
      emiss += caustic * cLead * beamEnv * 0.36;
    }
  }
  // Mode 1: Dark gothic limestone walls & pillars
  else if (uMode > 0.5 && uMode < 1.5) {
    vec2 wUv = vec2((vWorldPos.x + vWorldPos.z) * 0.65, vWorldPos.y * 1.15);
    vec2 row = floor(wUv);
    wUv.x += mod(row.y, 2.0) * 0.5;
    vec2 tf = fract(wUv);
    float mortar = 1.0 - (smoothstep(0.0, 0.06, tf.x) * smoothstep(1.0, 0.94, tf.x) *
                          smoothstep(0.0, 0.07, tf.y) * smoothstep(1.0, 0.93, tf.y));
    float gr = noise(wUv * 5.0 + uSeed);
    albedo = mix(vec3(0.075, 0.072, 0.09), vec3(0.15, 0.135, 0.14), gr * 0.8 + hash21(floor(wUv)) * 0.2);
    albedo = mix(albedo, vec3(0.02, 0.02, 0.025), mortar);
    specPow = 18.0;
    specStr = 0.18;
  }
  // Mode 2: RAW 1985 STAINED-GLASS MOSAIC (THE HERO — Cockroach, Glass Panes, Cubes, Dominoes, Altar Seal!)
  else if (uMode > 1.5 && uMode < 2.5) {
    // Use local-space projection so the mosaic stays glued to moving, tumbling glass bodies!
    vec2 proj = (abs(N.y) > 0.65 ? vLocalPos.xz : (abs(N.x) > 0.65 ? vLocalPos.zy : vLocalPos.xy)) * 4.8 + uSeed * 3.17;
    vec4 cell = voronoi(proj);
    float leadWidth = 0.095;
    isLead = 1.0 - smoothstep(leadWidth * 0.55, leadWidth * 1.15, cell.x);

    vec3 glassCol = cathedralGlass(cell.y + uSeed * 0.17);
    // Antique mouth-blown glass bubbles & wavy thickness distortion
    float bubble = noise(proj * 7.5 + cell.y * 11.0);
    glassCol *= 0.82 + 0.34 * bubble;

    // Slight facet-normal tilt per glass shard so each pane catches its own blinding 1985 CGI glint!
    vec3 shardJitter = normalize(vec3(
      sin(cell.y * 41.2) * 0.26,
      cos(cell.y * 27.8) * 0.22,
      sin(cell.y * 63.1) * 0.26
    ));
    N = normalize(flatN + shardJitter * (1.0 - isLead));

    // Raised hammered black lead solder frame between every shard!
    vec3 leadCol = vec3(0.032, 0.032, 0.038);
    albedo = mix(glassCol, leadCol, isLead);
    specPow = mix(92.0, 26.0, isLead);
    specStr = mix(1.45, 0.42, isLead);

    // Internal backlit cathedral transmission — glows like glass held straight against moonlight!
    float fres = pow(1.0 - max(dot(N, V), 0.0), 1.85);
    emiss += glassCol * (1.0 - isLead) * (uBacklight * 0.62 + fres * 0.58);
  }
  // Mode 4: Aged dark church oak pews / seesaw / wax
  else if (uMode > 3.5 && uMode < 4.5) {
    float grain = noise(vec2(vWorldPos.x * 2.5, vWorldPos.z * 9.0) + uSeed);
    albedo = mix(uColor, uColorB, grain * 0.65);
    specPow = 18.0;
    specStr = 0.22;
  }
  // Mode 6: Loose shattered glass shards spinning through the air!
  else if (uMode > 5.5 && uMode < 6.5) {
    albedo = uColor;
    specPow = 110.0;
    specStr = 1.65;
    emiss = uColor * 0.72;
  }
  // Mode 7: Hammered brass / lead censer orbs & iron bands
  else {
    float roughVar = noise(vLocalPos.xy * 11.0 + uSeed);
    albedo = mix(uColor, uColorB, roughVar * 0.45);
    specPow = 78.0;
    specStr = 1.3;
    emiss = uColor * 0.14;
  }

  // Lighting: Harsh cool moonlight slamming through the rear Rose Window + warm flickering taper candles!
  vec3 Lmoon = normalize(vec3(0.18, 0.52, -0.83));
  float diffM = max(dot(N, Lmoon), 0.0);
  float specM = pow(max(dot(reflect(-Lmoon, N), V), 0.0), specPow) * specStr;

  // Front dramatic cold fill key so the cockroach's glass shards sparkle toward the camera!
  vec3 Lkey = normalize(vec3(-0.35, 0.68, 0.65));
  float diffK = max(dot(N, Lkey), 0.0);
  float specK = pow(max(dot(reflect(-Lkey, N), V), 0.0), specPow) * specStr * 0.9;

  vec3 col = albedo * (vec3(0.055, 0.06, 0.095) + vec3(0.45, 0.56, 0.92) * diffM * 0.92 + vec3(0.55, 0.6, 0.78) * diffK * 0.65);
  col += vec3(0.95, 0.97, 1.0) * (specM + specK);

  // Dynamic flickering church candles
  for (int i = 0; i < 8; i++) {
    vec3 cp = uCandles[i];
    vec3 toC = cp - vWorldPos;
    float d = length(toC);
    vec3 LC = toC / max(d, 0.001);
    float flicker = 0.88 + 0.16 * sin(uTime * 11.0 + float(i) * 3.7) + 0.08 * cos(uTime * 17.0 + float(i));
    float att = (1.55 * flicker) / (1.0 + d * d * 0.42);
    float diffC = max(dot(N, LC), 0.0);
    float specC = pow(max(dot(reflect(-LC, N), V), 0.0), specPow * 0.8) * specStr * 0.65;
    vec3 cCol = vec3(1.0, 0.56, 0.18);
    col += albedo * cCol * diffC * att + cCol * specC * att * 0.55;
  }

  col += emiss;

  // Razor-sharp moonlight rim for iconic 1985 optical-composite cutout pop
  float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  if (uMode > 1.5 && uMode < 2.5) {
    col += vec3(0.82, 0.9, 1.0) * rim * (0.45 - isLead * 0.25);
  }

  // Deep crushed obsidian nave fog (NO milky teal wash!)
  float dist = length(uCamPos - vWorldPos);
  float fogAmt = smoothstep(8.5, 25.0, dist);
  col = mix(col, vec3(0.02, 0.018, 0.032), fogAmt * 0.72);

  // Raw 1985 film contrast curve & crisp highlights
  col = max(col, vec3(0.0));
  col = col / (col + vec3(0.78));
  col = pow(col, vec3(mix(0.95, 1.08, uFilmRaw)));

  fragColor = vec4(col, uOpacity);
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
void main() {
  float side = sin(vUv.x * 3.14159265);
  float len = smoothstep(0.0, 0.16, vUv.y) * smoothstep(1.0, 0.06, vUv.y);
  fragColor = vec4(uColor, side * side * len * uOpacity);
}
`;

export const SPARK_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in float aAlpha;
uniform mat4 uProjView;
uniform float uPixelRatio;
out float vAlpha;
void main() {
  vAlpha = aAlpha;
  vec4 clip = uProjView * vec4(aPos, 1.0);
  gl_Position = clip;
  gl_PointSize = clamp((18.0 * uPixelRatio) / max(clip.w, 0.5), 1.5, 16.0);
}
`;

export const SPARK_FS = `#version 300 es
precision highp float;
in float vAlpha;
out vec4 fragColor;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0) discard;
  fragColor = vec4(1.0, 0.9, 0.65, pow(1.0 - d, 2.0) * vAlpha);
}
`;
