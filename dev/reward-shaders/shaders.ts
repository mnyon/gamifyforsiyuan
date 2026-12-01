/**
 * Reward shader study: raw WebGL2, no library.
 *
 * The question: can a hand written fragment shader give a reward its own voice
 * for a few kilobytes, instead of the megabytes a 3D engine would cost inside a
 * resident SiYuan floating card?
 *
 * Three rules keep the answer honest:
 *  - no dependency: three vertices, one transparent canvas, the shaders below;
 *  - degraded path: without WebGL2 the caller draws a still caption, and with
 *    prefers-reduced-motion the shader renders exactly one frame;
 *  - every number that shapes an effect lives here, so the study can later be
 *    lifted into the plugin as a contract, the way CoinEffect was.
 *
 * Term used throughout: "pass" is one shader experiment, "settle" is one reward.
 */

export interface Point {
  x: number;
  y: number;
}

export interface RewardInsight {
  amount: number;
  balance: number;
  levelUp: boolean;
  focusSeconds: number;
  chain: { count: number; next: number; ratio: number };
  level: { at: number; toGo: number };
  fraction: number;
}

/** What one settlement hands to a shader. */
export interface ShaderSettle {
  /** Where the reward starts, in canvas pixels. */
  origin: Point;
  /** The counter the reward belongs to, in canvas pixels. */
  cue: Point | null;
  /** Chain depth: more chained rewards read as more energetic. */
  chain: number;
  /** 0..1 amount driven intensity. */
  intensity: number;
  /** 0..1, keeps repeated bursts from looking identical. */
  seed: number;
}

export interface ShaderPass {
  name: string;
  label: string;
  idea: string;
  reference: string;
  /** How long the effect keeps drawing, in milliseconds. */
  durationMs: number;
}

export const XP_PER_LEVEL = 100;
export const SECONDS_PER_GOLD = 6;
export const CHAIN_MILESTONES = [1, 2, 3, 5, 8, 13] as const;
export const CHAIN_IDLE_MS = 8000;

export function formatGold(amount: number): string {
  const sign = amount < 0 ? '-' : '+';
  return sign + Math.abs(amount).toFixed(2);
}

/** Ninety focus seconds read better as "1.5 分钟" than as a raw number. */
export function focusLabel(seconds: number): string {
  const minutes = seconds / 60;
  return minutes >= 1
    ? minutes.toFixed(minutes >= 10 ? 0 : 1) + ' 分钟'
    : Math.round(seconds) + ' 秒';
}

export function chainStep(count: number, milestones: readonly number[] = CHAIN_MILESTONES) {
  const hit = milestones.filter((step) => step <= count);
  const next = milestones.find((step) => step > count) ?? milestones[milestones.length - 1];
  return { count, next, ratio: hit.length / milestones.length };
}

export function rewardInsight(amount: number, count: number, balance: number): RewardInsight {
  const before = Math.max(0, balance);
  const after = before + amount;
  const xp = Math.round(after * SECONDS_PER_GOLD);
  const at = xp % XP_PER_LEVEL;
  return {
    amount,
    balance: after,
    levelUp: Math.floor(before / XP_PER_LEVEL) < Math.floor(after / XP_PER_LEVEL),
    focusSeconds: Math.round(amount * SECONDS_PER_GOLD),
    chain: chainStep(count),
    level: { at, toGo: XP_PER_LEVEL - at },
    fraction: 1 - at / XP_PER_LEVEL,
  };
}

/** Log scale, so 0.25 gold still produces a visible but quieter burst. */
export function intensityOf(amount: number): number {
  return Math.min(1, 0.36 + Math.log2(1 + Math.abs(amount)) * 0.3);
}

const VERTEX = `#version 300 es
precision highp float;
out vec2 vUv;
void main(){
  // One quad from three vertices: no buffers, no matrices.
  vec2 corner = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = corner;
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

/** Hash noise and fbm: the substrate every effect below shares. */
const NOISE = `
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p){
  float v = 0.0, a = 0.55;
  for (int i = 0; i < 4; i++){ v += a * noise(p); p *= 2.03; a *= 0.5; }
  return v;
}`;

const HEADER = `#version 300 es
// Distances are measured in a 16:9 space so a wide canvas does not stretch the
// effect: uv.x is scaled by 1.7778 before any length() call.
precision highp float;
in vec2 vUv;
uniform vec4 uOrigin;   // xy = start, zw = cue, both normalised to the canvas
uniform float uTime;    // 0..1 across the pass duration
uniform float uStrength; // amount derived intensity
uniform float uSeed;    // 0..1 variety, plus chain depth in its high bits
out vec4 outColor;
`;

const FRAGMENTS: Record<string, string> = {
  wisp: `
${NOISE}
void main(){
  // A plume with weight: domain warped smoke that rises and cools.
  vec2 uv = vUv * vec2(1.7778, 1.0);
  vec2 o = uOrigin.xy * vec2(1.7778, 1.0);
  vec2 d = uv - o;
  float r = length(d);
  float t = clamp(uTime, 0.0, 1.0);
  vec2 warp = vec2(fbm(uv * 3.1 + uSeed), fbm(uv * 3.1 + 7.3 - uSeed));
  float body = fbm((uv + warp * 0.22 - vec2(0.0, 0.16 * t)) * 4.4 + uTime * 0.22);
  float veil = smoothstep(0.62, 0.02, r) * smoothstep(0.0, 0.09, body);
  float ribs = 0.55 + 0.45 * sin(atan(d.y, d.x) * 7.0 + body * 6.0 - r * 13.0);
  vec3 warm = mix(vec3(0.95, 0.42, 0.12), vec3(1.0, 0.86, 0.52), body);
  float core = exp(-r * r * 26.0) * (1.0 - t * 0.65);
  float fade = smoothstep(0.0, 0.12, t) * (1.0 - smoothstep(0.55, 1.0, t));
  vec3 col = warm * veil * ribs * uStrength + vec3(1.0, 0.93, 0.78) * core * uStrength;
  float alpha = clamp((veil * ribs + core) * fade * uStrength, 0.0, 1.0);
  outColor = vec4(col * fade, alpha);
}`,
  lumen: `
${NOISE}
vec2 flight(float t, vec2 a, vec2 b){
  vec2 mid = mix(a, b, 0.5) + vec2(0.0, -0.22);
  return mix(mix(a, mid, t), mix(mid, b, t), t);
}
void main(){
  // Filaments travelling to the counter, stretched along their own velocity.
  vec2 uv = vUv * vec2(1.7778, 1.0);
  vec2 a = uOrigin.xy * vec2(1.7778, 1.0);
  vec2 b = uOrigin.zw * vec2(1.7778, 1.0);
  float t = clamp(uTime, 0.0, 1.0);
  vec3 col = vec3(0.0);
  float alpha = 0.0;
  for (int i = 0; i < 3; i++){
    float fi = float(i);
    float head = clamp(t * 1.55 - fi * 0.14, 0.0, 1.0);
    vec2 p = flight(head, a, b);
    vec2 q = flight(clamp(head - 0.09, 0.0, 1.0), a, b);
    vec2 dir = normalize(p - q + vec2(1e-4));
    vec2 d = uv - p;
    float along = dot(d, dir);
    float across = dot(d, vec2(-dir.y, dir.x));
    float stream = exp(-across * across * 900.0) * exp(-max(0.0, -along) * 9.0);
    float headGlow = exp(-dot(d, d) * 120.0);
    vec3 tint = mix(vec3(0.55, 0.92, 0.78), vec3(1.0, 0.86, 0.5), fi / 2.0);
    col += tint * (stream * 0.7 + headGlow);
    alpha = max(alpha, stream * 0.8 + headGlow);
  }
  float fade = smoothstep(0.0, 0.06, t) * (1.0 - smoothstep(0.45, 1.0, t));
  outColor = vec4(col * fade * uStrength, clamp(alpha * fade * uStrength, 0.0, 1.0));
}`,

  bloom: `
${NOISE}
void main(){
  // Additive star burst: one overexposed core, then razor thin glare.
  vec2 uv = vUv * vec2(1.7778, 1.0);
  vec2 o = uOrigin.xy * vec2(1.7778, 1.0);
  vec2 d = uv - o;
  float r = length(d);
  float t = clamp(uTime, 0.0, 1.0);
  float angle = atan(d.y, d.x);
  float spikes = pow(max(0.0, cos(angle * 3.0 + uSeed * 6.2832)), 24.0);
  float spokes = pow(max(0.0, cos(angle * 6.0 - uSeed * 6.2832)), 40.0) * 0.5;
  float rays = (spikes + spokes) * exp(-r * 3.4);
  float glare = exp(-abs(d.y) * 52.0) * exp(-abs(d.x) * 0.7) * 0.5
              + exp(-abs(d.x) * 52.0) * exp(-abs(d.y) * 0.7) * 0.5;
  float core = exp(-r * r * 30.0) * 2.4;
  float ring = exp(-pow((r - 0.16 * t) * 9.0, 2.0)) * (1.0 - t);
  float fade = pow(1.0 - t, 2.2);
  vec3 warm = mix(vec3(1.0, 0.72, 0.32), vec3(1.0), clamp(core * 0.4, 0.0, 1.0));
  vec3 col = (warm * (core + rays * 1.1 + ring * 0.8) + vec3(1.0, 0.9, 0.7) * glare * 0.35)
           * fade * uStrength;
  float alpha = clamp((core * 0.6 + rays + ring * 0.5 + glare * 0.35) * fade * uStrength, 0.0, 1.0);
  outColor = vec4(col, alpha);
}`,

  pool: `
${NOISE}
void main(){
  // Water rings under the counter; the grid bends where the light passes.
  vec2 uv = vUv * vec2(1.7778, 1.0);
  vec2 o = uOrigin.zw * vec2(1.7778, 1.0);
  vec2 d = uv - o;
  float r = length(d);
  float t = clamp(uTime, 0.0, 1.0);
  // Chain depth arrives in the integer part of uSeed scaled below.
  float ringCount = clamp(1.0 + floor(uSeed), 1.0, 4.0);
  float wave = 0.0;
  for (int i = 0; i < 4; i++){
    if (float(i) >= ringCount) break;
    float local = clamp((t - float(i) * 0.06) / 0.7, 0.0, 1.0);
    float radius = local * 0.62;
    wave += 0.9 * exp(-pow((r - radius) * 16.0, 2.0)) * (1.0 - local) * exp(-r * 1.4);
  }
  vec2 bent = (uv - o) * 9.0 + vec2(0.0, wave * 1.4);
  float grid = smoothstep(0.94, 1.0, max(abs(sin(bent.x * 1.5708)), abs(sin(bent.y * 1.5708))));
  float sheen = clamp(wave * 1.6, 0.0, 1.0);
  vec3 col = mix(vec3(0.42, 0.78, 0.98), vec3(1.0, 0.82, 0.45), sheen) * (grid * 0.55 + sheen);
  outColor = vec4(col, clamp((grid * 0.4 + sheen) * uStrength, 0.0, 1.0));
}`,
};

export const PASSES: readonly ShaderPass[] = [
  {
    name: 'wisp',
    label: '琥珀余烬',
    idea: '带分量的琥珀光雾从光标升起，被 domain warp 拉成丝，再随冷却卷回。',
    reference: '《哈迪斯》恩赐的暖雾、《暗黑》拾取光柱顶部的湍流',
    durationMs: 2200,
  },
  {
    name: 'lumen',
    label: '光丝收束',
    idea: '三条光丝沿抛物线流向计数器，沿运动方向拉伸，读起来是速度而不是圆点。',
    reference: '《哈迪斯》拾取血石的拖尾、卡牌合成的能量流',
    durationMs: 1900,
  },
  {
    name: 'bloom',
    label: '眩光绽放',
    idea: '加法混合的星芒与细眩光，核心过曝到纯白，闪光读完就彻底消失。',
    reference: '《女神异闻录 5》结算眩光、镜头光斑',
    durationMs: 1500,
  },
  {
    name: 'pool',
    label: '光池回响',
    idea: '波纹在计时器上方扩散并折射网格，环数等于当前连携段数。',
    reference: '《蔚蓝》水波波纹、水面反射回声',
    durationMs: 2600,
  },
];

export interface ShaderRenderer {
  readonly canvas: HTMLCanvasElement;
  /** False when a shader failed to compile; the caller must degrade to text. */
  readonly ok: boolean;
  readonly failures: readonly string[];
  /** Compiler output per failed pass, so a broken build explains itself. */
  readonly logs: ReadonlyMap<string, string>;
  size(width: number, height: number): void;
  /**
   * Draws one frame. `alpha` runs 1 -> 0 over the pass; the shader reads the
   * elapsed ratio as uTime, the caller reads nothing back.
   */
  render(pass: string, settle: ShaderSettle, alpha: number): void;
  /** Empties the overlay without tearing anything down. */
  clear(): void;
  dispose(): void;
}

// Straight alpha: the shaders write colour and coverage separately, and the
// compositor blends them over the card. Blending inside the canvas is not
// needed, because every pass is one full screen triangle.
const SURFACE = { alpha: true, premultipliedAlpha: false } as const;

/** Total GLSL bytes, so the study can state its own cost. */
export const SHADER_BYTES =
  VERTEX.length +
  PASSES.reduce((sum, pass) => sum + HEADER.length + FRAGMENTS[pass.name].length, 0);

/**
 * Compiles every program up front: compiling during the first reward would
 * stall exactly the frame that must not stutter.
 */
export function createRenderer(canvas: HTMLCanvasElement): ShaderRenderer | null {
  const gl = canvas.getContext('webgl2', {
    ...SURFACE,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: 'low-power',
  });
  if (!gl) return null;
  const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX);
  const programs = new Map<string, WebGLProgram>();
  const failures: string[] = [];
  const logs = new Map<string, string>();
  for (const pass of PASSES) {
    const outcome = compileWithLog(gl, gl.FRAGMENT_SHADER, HEADER + FRAGMENTS[pass.name]);
    const program = outcome.shader && vertex ? link(gl, vertex, outcome.shader) : null;
    if (!program) {
      failures.push(pass.name);
      logs.set(pass.name, outcome.log || 'link failed');
      continue;
    }
    programs.set(pass.name, program);
  }
  let current: WebGLProgram | null = null;
  let slots: Record<string, WebGLUniformLocation | null> = {};
  const vao = gl.createVertexArray();

  const resize = (width: number, height: number) => {
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(width * ratio));
    canvas.height = Math.max(1, Math.round(height * ratio));
    gl.viewport(0, 0, canvas.width, canvas.height);
  };

  return {
    canvas,
    ok: failures.length === 0,
    failures,
    logs,
    size: resize,
    render(name, settle, alpha) {
      const program = programs.get(name);
      if (!program) return;
      // The attribute-free triangle still needs a bound vertex array.
      gl.bindVertexArray(vao);
      if (program !== current) {
        current = program;
        slots = {};
        for (const key of ['uOrigin', 'uTime', 'uStrength', 'uSeed'])
          slots[key] = gl.getUniformLocation(program, key);
        gl.useProgram(program);
      }
      const w = canvas.clientWidth || canvas.width || 1;
      const h = canvas.clientHeight || canvas.height || 1;
      const cue = settle.cue ?? settle.origin;
      // Chain depth rides in on the seed: the pool shader reads its integer part.
      const seed = settle.seed + Math.min(3, Math.max(0, settle.chain - 1));
      gl.disable(gl.DEPTH_TEST);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform4f(
        slots.uOrigin!,
        settle.origin.x / w,
        1 - settle.origin.y / h,
        cue.x / w,
        1 - cue.y / h,
      );
      gl.uniform1f(slots.uTime!, 1 - alpha);
      gl.uniform1f(slots.uStrength!, settle.intensity);
      gl.uniform1f(slots.uSeed!, seed);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    clear() {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    },
    dispose() {
      for (const program of programs.values()) gl.deleteProgram(program);
      if (vertex) gl.deleteShader(vertex);
      programs.clear();
    },
  };
}

function compile(gl: WebGL2RenderingContext, type: number, source: string) {
  return compileWithLog(gl, type, source).shader;
}

function compileWithLog(gl: WebGL2RenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return { shader: null, log: 'createShader failed' };
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return { shader, log: '' };
  const log = gl.getShaderInfoLog(shader) || 'unknown compile error';
  gl.deleteShader(shader);
  return { shader: null, log };
}

function link(gl: WebGL2RenderingContext, vertex: WebGLShader, fragment: WebGLShader) {
  const program = gl.createProgram();
  if (!program) return null;
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program;
  console.warn('reward-shaders: ' + gl.getProgramInfoLog(program));
  gl.deleteProgram(program);
  return null;
}
