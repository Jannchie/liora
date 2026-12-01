<script setup lang="ts">
import type {
  Mesh,
  OrthographicCamera,
  Scene,
  ShaderMaterial,
  Texture,
  Vector2,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three'
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { needsTiltPermission, prefersDeviceTilt, requestTiltPermission, subscribeDeviceTilt } from '~/utils/device-tilt'

/**
 * Depth parallax over a photo: each pixel is displaced by its nearness from the
 * depth map as the pointer moves over the photo, or as a phone tilts. At rest
 * the canvas is pixel-for-pixel the plain image, so it can sit on top of an
 * <img> and take over without a visible switch.
 *
 * Pixels the photo never showed — background uncovered as a nearer surface
 * slides away — come from a "background plate": the photo with every
 * potential occluder removed and the gap filled by push-pull from the
 * background around it. The plate is built once per image, so the fill is
 * steady from frame to frame.
 *
 * After img-auto-parallax (MIT, Anthony Fu): parallax.wgsl, fill-background.wgsl.
 */
const props = withDefaults(
  defineProps<{
    imageUrl: string
    depthUrl: string
    /** Maximum displacement as a fraction of the image height. */
    strength?: number
    /** Nearness of the plane that stays still: 0 = background, 1 = foreground. */
    focus?: number
    /** Easing time constant in ms; frame-rate independent. */
    smoothing?: number
    /** `sway` drifts gently while nobody steers; off by default so a still photo stays still. */
    idle?: 'none' | 'sway'
    /** Depth-of-field blur (0–1). Focus pulls to the depth under the pointer. */
    defocus?: number
    /** Bring the whole photo back into focus while nobody steers. */
    refocus?: boolean
    /** When false, let go of the pointer even if it is still over the photo. */
    active?: boolean
  }>(),
  {
    strength: 0.03,
    focus: 0.5,
    smoothing: 300,
    idle: 'none',
    defocus: 0.4,
    refocus: true,
    active: true,
  },
)

const emit = defineEmits<{
  (event: 'ready'): void
  /** Back at rest with nobody steering: the canvas now matches the plain photo. */
  (event: 'settled'): void
}>()

const rootRef = ref<HTMLDivElement | null>(null)
const ready = ref(false)

interface UniformValue<T> {
  value: T
}
interface ParallaxUniforms extends Record<string, UniformValue<unknown>> {
  uImage: UniformValue<Texture | null>
  uDepth: UniformValue<Texture | null>
  uPlate: UniformValue<Texture | null>
  uPointer: UniformValue<Vector2>
  uDepthSize: UniformValue<Vector2>
  uFitScale: UniformValue<Vector2>
  uFitOffset: UniformValue<Vector2>
  uStrength: UniformValue<number>
  uFocus: UniformValue<number>
  uAspect: UniformValue<number>
  uSteps: UniformValue<number>
  uBlur: UniformValue<number>
  uDofFocus: UniformValue<number>
  uColourHeight: UniformValue<number>
  uColourLod: UniformValue<number>
}

const vertexShader = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`

/* ---------------- depth for the march ---------------- */

/**
 * Flatten fine ripples in the depth map while keeping occlusion steps. The
 * photo-guided refinement copies fine texture (mesh, fabric, foliage) into the
 * depth; marched as is, that ripple warps the texture at its own frequency and
 * reads as moiré. Where the 5x5 neighbourhood spans a real step, keep it.
 */
const flattenShader = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uSource;
uniform vec2 uTexel;
void main() {
  float centre = texture2D(uSource, vUv).r;
  float lo = centre;
  float hi = centre;
  float sum = 0.0;
  for (int dy = -2; dy <= 2; dy++) {
    for (int dx = -2; dx <= 2; dx++) {
      float n = texture2D(uSource, vUv + vec2(float(dx), float(dy)) * uTexel).r;
      lo = min(lo, n);
      hi = max(hi, n);
      sum += n;
    }
  }
  float step = smoothstep(0.08, 0.16, hi - lo);
  gl_FragColor = vec4(mix(sum / 25.0, centre, step), 0.0, 0.0, 1.0);
}
`

/* ---------------- background plate (push-pull fill) ---------------- */

/** One axis of a separable min filter over nearness: the farthest depth within reach. */
const minFilterShader = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uSource;
uniform vec2 uStep;
uniform float uRadius;
void main() {
  float m = texture2D(uSource, vUv).r;
  for (int i = 1; i <= 64; i++) {
    if (float(i) > uRadius) {
      break;
    }
    m = min(m, min(texture2D(uSource, vUv + uStep * float(i)).r, texture2D(uSource, vUv - uStep * float(i)).r));
  }
  gl_FragColor = vec4(m, 0.0, 0.0, 1.0);
}
`

/**
 * Level 0 of the fill pyramid. Alpha is how much real background a texel holds:
 * anything clearly nearer than the farthest depth within parallax reach may be
 * covering something, so it is cut out (alpha 0) and filled from around.
 */
const seedShader = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uImage;
uniform sampler2D uDepth;
uniform sampler2D uMin;
void main() {
  float n = texture2D(uDepth, vUv).r;
  float far = texture2D(uMin, vUv).r;
  float weight = 1.0 - smoothstep(0.05, 0.1, n - far);
  gl_FragColor = vec4(texture2D(uImage, vUv).rgb, weight);
}
`

/** Push: level k to k+1, a weighted 2x2 average. Any real background below makes the texel count. */
const pushShader = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uChild;
uniform vec2 uChildTexel;
void main() {
  vec3 sum = vec3(0.0);
  float weight = 0.0;
  for (int dy = 0; dy < 2; dy++) {
    for (int dx = 0; dx < 2; dx++) {
      vec4 c = texture2D(uChild, vUv + (vec2(float(dx), float(dy)) - 0.5) * uChildTexel);
      sum += c.rgb * c.a;
      weight += c.a;
    }
  }
  gl_FragColor = weight > 0.0 ? vec4(sum / weight, min(1.0, weight)) : vec4(0.0);
}
`

/** Pull: holes at level k take the (already filled) coarser level's colour, bilinearly. */
const pullShader = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uFine;
uniform sampler2D uCoarse;
void main() {
  vec4 fine = texture2D(uFine, vUv);
  vec3 coarse = texture2D(uCoarse, vUv).rgb;
  gl_FragColor = vec4(mix(coarse, fine.rgb, fine.a), 1.0);
}
`

/* ---------------- parallax ---------------- */

const fragmentShader = `
precision highp float;
varying vec2 vUv;

uniform sampler2D uImage;
uniform sampler2D uDepth;
uniform sampler2D uPlate;  // background plate, depth-map resolution
uniform vec2 uPointer;     // -1..1, y up
uniform vec2 uDepthSize;   // depth map size in px
uniform vec2 uFitScale;    // image uv = canvas uv * scale + offset (object-fit: contain)
uniform vec2 uFitOffset;
uniform float uStrength;   // max shift, fraction of image height
uniform float uFocus;      // nearness that stays still
uniform float uAspect;     // image width / height
uniform float uSteps;      // march layers; fixed per strength so samples do not jump as the pointer moves
uniform float uBlur;       // depth-of-field amount, 0..1
uniform float uDofFocus;   // nearness in focus (eased on the CPU)
uniform float uColourHeight;
uniform float uColourLod;  // mip level for one image texel per screen pixel

const int MAX_STEPS = 96;
/** Blur radius at uBlur = 1 and the farthest defocus, in image heights. */
const float MAX_BLUR = 0.014;
const int BLUR_TAPS = 16;
const float GOLDEN_ANGLE = 2.39996323;

float nearnessAt(vec2 uv) {
  return texture2D(uDepth, clamp(uv, 0.0, 1.0)).r;
}

// A fixed mip level: derivatives jump wherever the march skips across an edge,
// and a fine pattern sampled at a jumping level shimmers.
vec3 colourAt(vec2 uv) {
  return texture2DLodEXT(uImage, clamp(uv, 0.0, 1.0), uColourLod).rgb;
}

vec3 plateAt(vec2 uv) {
  return texture2D(uPlate, clamp(uv, 0.0, 1.0)).rgb;
}

// Depth of field: a golden-angle disk gather whose radius grows with the
// distance from the focus depth. Taps that are both nearer and more in focus
// than the centre are skipped, so a sharp foreground does not bleed into a
// blurred background as a halo.
vec3 shade(vec2 s) {
  vec3 centre = colourAt(s);
  if (uBlur <= 0.0) {
    return centre;
  }
  float n = nearnessAt(s);
  float radius = uBlur * MAX_BLUR * smoothstep(0.04, 0.55, abs(n - uDofFocus));
  if (radius * uColourHeight < 0.5) {
    return centre;
  }
  vec3 sum = centre;
  float weight = 1.0;
  for (int i = 0; i < BLUR_TAPS; i++) {
    float k = float(i) + 0.5;
    float r = radius * sqrt(k / float(BLUR_TAPS));
    float a = k * GOLDEN_ANGLE;
    vec2 tap = s + vec2(cos(a) / uAspect, sin(a)) * r;
    float tapN = nearnessAt(tap);
    float w = tapN > n + 0.08 && abs(tapN - uDofFocus) < abs(n - uDofFocus) ? 0.0 : 1.0;
    sum += colourAt(tap) * w;
    weight += w;
  }
  return sum / weight;
}

void main() {
  vec2 uv = vUv * uFitScale + uFitOffset;
  if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) {
    gl_FragColor = vec4(0.0);
    return;
  }
  // Offset in image heights, so x and y move equally on screen.
  vec2 o = -uPointer * uStrength * vec2(1.0 / uAspect, 1.0);

  // Zoom in just enough that shifted edges never reveal outside the image,
  // scaled by the pointer so the resting frame matches the plain <img>.
  float pull = max(abs(uPointer.x), abs(uPointer.y));
  float reach = uStrength * max(uFocus, 1.0 - uFocus) * pull;
  float zoom = 1.0 - 2.0 * max(reach / uAspect, reach);
  vec2 u = vec2(0.5) + (uv - vec2(0.5)) * zoom;

  if (length(o * uDepthSize) < 0.01) {
    gl_FragColor = vec4(shade(u), 1.0);
    return;
  }

  // A surface point s with nearness n appears at u = s + o * (n - focus). March
  // layers from near to far and take the first s whose surface reaches the
  // layer, so near content correctly covers what is behind it.
  vec2 prevS = u - o * (1.0 - uFocus);
  float prevN = nearnessAt(prevS);
  float prevDiff = prevN - 1.0;
  if (prevDiff >= 0.0) {
    gl_FragColor = vec4(shade(prevS), 1.0);
    return;
  }
  vec2 s = prevS;
  for (int i = 1; i <= MAX_STEPS; i++) {
    if (float(i) > uSteps) {
      break;
    }
    float h = 1.0 - float(i) / uSteps;
    s = u - o * (h - uFocus);
    float n = nearnessAt(s);
    float diff = n - h;
    if (diff >= 0.0) {
      // Interpolate between the last miss and this hit for a smooth surface.
      float t = prevDiff / (prevDiff - diff);
      vec3 surface = shade(mix(prevS, s, t));
      // Stepping from far onto a much nearer surface means this pixel was
      // hidden behind that surface in the photo. Take the plate at the spot
      // where the far surface would be seen here. Blended, not switched, so
      // edge pixels do not flicker between the two as the pointer moves.
      float hole = smoothstep(0.06, 0.14, n - prevN);
      if (hole > 0.0) {
        vec3 behind = plateAt(u - o * (prevN - uFocus));
        surface = mix(surface, behind, hole);
      }
      gl_FragColor = vec4(surface, 1.0);
      return;
    }
    prevS = s;
    prevN = n;
    prevDiff = diff;
  }
  gl_FragColor = vec4(shade(s), 1.0);
}
`

type ThreeModule = typeof import('three')

let three: ThreeModule | null = null
let renderer: WebGLRenderer | null = null
let scene: Scene | null = null
let camera: OrthographicCamera | null = null
let mesh: Mesh | null = null
let material: ShaderMaterial | null = null
let uniforms: ParallaxUniforms | null = null
let imageTexture: Texture | null = null
let depthTexture: Texture | null = null
let plateTarget: WebGLRenderTarget | null = null
/** The depth map with fine ripples flattened: what the march and the plate read. */
let marchDepth: WebGLRenderTarget | null = null
let resizeObserver: ResizeObserver | null = null
let intersectionObserver: IntersectionObserver | null = null
let unsubscribeTilt: (() => void) | null = null
let loadToken = 0
let disposed = false

/* ---------------- motion ---------------- */

/** Time constant of the depth-of-field focus pull, in seconds. */
const FOCUS_PULL = 0.18
/** Time constant for depth of field fading in and out, in ms. */
const BLUR_FADE = 250
/** Long side of the CPU copy of the depth map that the focus pull reads. */
const FOCUS_GRID = 256

const target: [number, number] = [0, 0]
const pointer: [number, number] = [0, 0]
/** Seconds into the sway cycle this instance starts at, so photos drift out of step. */
const swayPhase = Math.random() * 77
/** Someone is steering: the pointer is over the photo, or the phone tilts. */
let engaged = false
/** Where the pointer is over the photo (0..1, y down); null when not over it. */
let focusUv: [number, number] | null = null
/** 0..1: how much the focus follows the pointer instead of resting at `focus` (eased). */
let follow = 0
/** 0..1: how much of `defocus` is applied (eased); `refocus` fades it out at rest. */
let blur = 1
/** Eased nearness in focus; null snaps to the goal on the next frame. */
let focusState: number | null = null
/** Keep drawing until then so the focus pull can settle after the pointer stops. */
let settleUntil = 0
let nearnessGrid: { data: Uint8ClampedArray; width: number; height: number } | null = null
let frame: number | null = null
let lastTick: number | null = null
let visible = true
let dirty = true

function easeFactor(dt: number, tauMs: number): number {
  return tauMs <= 0 ? 1 : 1 - Math.exp(-dt / (tauMs / 1000))
}

function requestFrame(): void {
  if (frame !== null || !visible || disposed || document.hidden) {
    return
  }
  frame = requestAnimationFrame(tick)
}

function stopFrames(): void {
  if (frame !== null) {
    cancelAnimationFrame(frame)
  }
  frame = null
  lastTick = null
}

/** Keep a small CPU copy of the depth map: the focus pull samples it every frame. */
function readNearnessGrid(image: CanvasImageSource & { width: number; height: number }): void {
  nearnessGrid = null
  const scale = Math.min(1, FOCUS_GRID / Math.max(1, image.width, image.height))
  const width = Math.max(1, Math.round(image.width * scale))
  const height = Math.max(1, Math.round(image.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) {
    return
  }
  try {
    context.drawImage(image, 0, 0, width, height)
    nearnessGrid = { data: context.getImageData(0, 0, width, height).data, width, height }
  } catch {
    // A tainted canvas: depth of field keeps its focus at `focus`.
  }
}

function nearnessAt(u: number, v: number): number | null {
  const grid = nearnessGrid
  if (!grid) {
    return null
  }
  const x = Math.min(grid.width - 1, Math.max(0, Math.floor(u * grid.width)))
  const y = Math.min(grid.height - 1, Math.max(0, Math.floor(v * grid.height)))
  return grid.data[(y * grid.width + x) * 4]! / 255
}

/** Average nearness around a point over the photo (0..1, y down): the centre and a ring of 8. */
function nearnessAround(u: number, v: number): number | null {
  const centre = nearnessAt(u, v)
  if (centre === null) {
    return null
  }
  let sum = centre * 2
  let weight = 2
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4
    sum += nearnessAt(u + Math.cos(angle) * 0.02, v + Math.sin(angle) * 0.02) ?? centre
    weight += 1
  }
  return sum / weight
}

/** Ease the depth-of-field focus toward the depth under the pointer (or the sway). */
function pullFocus(dt: number): void {
  if (!uniforms) {
    return
  }
  const box = focusUv ?? [pointer[0] * 0.5 + 0.5, pointer[1] * 0.5 + 0.5]
  // The pointer is over the canvas box; the depth map is in image space.
  const scale = uniforms.uFitScale.value
  const offset = uniforms.uFitOffset.value
  const under = nearnessAround(box[0] * scale.x + offset.x, box[1] * scale.y + offset.y) ?? props.focus
  const goal = props.focus + (under - props.focus) * follow
  focusState = focusState === null ? goal : focusState + (goal - focusState) * (1 - Math.exp(-dt / FOCUS_PULL))
  uniforms.uDofFocus.value = focusState
}

function tick(now: number): void {
  frame = null
  if (!renderer || !scene || !camera || !uniforms || !imageTexture || !depthTexture || !plateTarget) {
    lastTick = null
    return
  }
  const swaying = props.idle === 'sway' && !engaged && visible
  if (swaying) {
    const t = now / 1000 + swayPhase
    target[0] = Math.sin((t * Math.PI * 2) / 7) * 0.6
    target[1] = Math.sin((t * Math.PI * 2) / 11) * 0.35
  }
  const dt = lastTick === null ? 1 / 60 : Math.min(0.1, (now - lastTick) / 1000)
  const ease = easeFactor(dt, props.smoothing)
  let moving = false

  const followGoal = engaged || swaying ? 1 : 0
  const blurGoal = engaged || !props.refocus ? 1 : 0
  if (Math.abs(followGoal - follow) > 1e-3) {
    follow += (followGoal - follow) * easeFactor(dt, BLUR_FADE)
    moving = true
  } else {
    follow = followGoal
  }
  if (Math.abs(blurGoal - blur) > 1e-3) {
    blur += (blurGoal - blur) * easeFactor(dt, BLUR_FADE)
    moving = true
  } else {
    blur = blurGoal
  }
  for (const axis of [0, 1] as const) {
    const delta = target[axis] - pointer[axis]
    if (Math.abs(delta) > 1e-4) {
      pointer[axis] += delta * ease
      moving = true
    } else {
      pointer[axis] = target[axis]
    }
  }
  if (moving && props.defocus > 0) {
    settleUntil = now + 800
  }
  if (!moving && !dirty && !swaying && now > settleUntil) {
    lastTick = null
    if (!engaged) {
      emit('settled')
    }
    return
  }
  dirty = false
  if (props.defocus > 0) {
    pullFocus(dt)
  }
  uniforms.uBlur.value = props.defocus * blur
  // Screen y grows downwards; uv y grows upwards.
  uniforms.uPointer.value.set(pointer[0], -pointer[1])
  renderer.setRenderTarget(null)
  renderer.render(scene, camera)
  if (!ready.value) {
    ready.value = true
    emit('ready')
  }
  lastTick = now
  requestFrame()
}

function steer(x: number, y: number): void {
  engaged = true
  target[0] = Math.max(-1, Math.min(1, x))
  target[1] = Math.max(-1, Math.min(1, y))
  requestFrame()
}

function release(): void {
  engaged = false
  focusUv = null
  target[0] = 0
  target[1] = 0
  requestFrame()
}

/* ---------------- input ---------------- */

// The pointer only steers while it is over the photo itself.
function onPointerMove(event: PointerEvent): void {
  if (event.pointerType === 'touch') {
    return
  }
  const root = rootRef.value
  if (!root || !props.active) {
    return
  }
  const rect = root.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) {
    return
  }
  const u = (event.clientX - rect.left) / rect.width
  const v = (event.clientY - rect.top) / rect.height
  if (u < 0 || u > 1 || v < 0 || v > 1) {
    if (engaged) {
      release()
    }
    return
  }
  steer(u * 2 - 1, v * 2 - 1)
  focusUv = [u, v]
}

function onPointerOut(event: PointerEvent): void {
  // `relatedTarget` is null when the pointer leaves the window.
  if (!event.relatedTarget && engaged) {
    release()
  }
}

function onBlur(): void {
  if (engaged) {
    release()
  }
}

/* iOS asks for motion access only from a user gesture; any tap will do. */
function onFirstTap(): void {
  globalThis.removeEventListener('click', onFirstTap, true)
  if (needsTiltPermission()) {
    void requestTiltPermission()
  }
}

function onVisibilityChange(): void {
  if (document.hidden) {
    stopFrames()
  } else {
    dirty = true
    requestFrame()
  }
}

function attachInput(): void {
  if (prefersDeviceTilt()) {
    unsubscribeTilt = subscribeDeviceTilt((x, y) => steer(x, y))
    if (needsTiltPermission()) {
      globalThis.addEventListener('click', onFirstTap, true)
    }
    return
  }
  globalThis.addEventListener('pointermove', onPointerMove, { passive: true })
  document.addEventListener('pointerout', onPointerOut)
  globalThis.addEventListener('blur', onBlur)
}

function detachInput(): void {
  unsubscribeTilt?.()
  unsubscribeTilt = null
  globalThis.removeEventListener('click', onFirstTap, true)
  globalThis.removeEventListener('pointermove', onPointerMove)
  document.removeEventListener('pointerout', onPointerOut)
  globalThis.removeEventListener('blur', onBlur)
}

/* ---------------- sizing ---------------- */

function updateFit(): void {
  const root = rootRef.value
  if (!renderer || !uniforms || !root || !imageTexture) {
    return
  }
  const { width, height } = root.getBoundingClientRect()
  if (width <= 0 || height <= 0) {
    return
  }
  renderer.setSize(width, height, false)
  const image = imageTexture.image as { width: number; height: number }
  const imageAspect = image.width / Math.max(1, image.height)
  const boxAspect = width / height
  uniforms.uAspect.value = imageAspect
  // object-fit: contain, in uv space: the letterboxed side maps past 0..1.
  if (imageAspect > boxAspect) {
    const scale = imageAspect / boxAspect
    uniforms.uFitScale.value.set(1, scale)
    uniforms.uFitOffset.value.set(0, (1 - scale) / 2)
  } else {
    const scale = boxAspect / imageAspect
    uniforms.uFitScale.value.set(scale, 1)
    uniforms.uFitOffset.value.set((1 - scale) / 2, 0)
  }
  // Image texels per device pixel: the canvas height spans uFitScale.y of the image.
  const devicePixels = height * renderer.getPixelRatio()
  const texelsPerPixel = (image.height * uniforms.uFitScale.value.y) / Math.max(1, devicePixels)
  uniforms.uColourLod.value = Math.max(0, Math.log2(texelsPerPixel))
  dirty = true
  requestFrame()
}

/** Largest shift at full deflection, in depth-map texels (diagonal). */
function maxShiftTexels(): number {
  const height = uniforms?.uDepthSize.value.y ?? 1
  return props.strength * height * Math.SQRT2
}

function updateSteps(): void {
  if (uniforms) {
    // Two layers per texel of the largest shift: as fine as the depth map.
    uniforms.uSteps.value = Math.min(96, Math.max(8, Math.ceil(maxShiftTexels() * 2)))
  }
}

/* ---------------- background plate ---------------- */

function runPass(
  threeModule: ThreeModule,
  fragment: string,
  passUniforms: Record<string, UniformValue<unknown>>,
  output: WebGLRenderTarget,
): void {
  if (!renderer || !camera) {
    return
  }
  const passMaterial = new threeModule.ShaderMaterial({
    uniforms: passUniforms,
    vertexShader,
    fragmentShader: fragment,
    blending: threeModule.NoBlending,
    depthTest: false,
    depthWrite: false,
  })
  const passMesh = new threeModule.Mesh(new threeModule.PlaneGeometry(2, 2), passMaterial)
  passMesh.frustumCulled = false
  const passScene = new threeModule.Scene()
  passScene.add(passMesh)
  renderer.setRenderTarget(output)
  renderer.render(passScene, camera)
  renderer.setRenderTarget(null)
  passMaterial.dispose()
  passMesh.geometry.dispose()
}

function createTarget(threeModule: ThreeModule, width: number, height: number, linear: boolean): WebGLRenderTarget {
  const filter = linear ? threeModule.LinearFilter : threeModule.NearestFilter
  const renderTarget = new threeModule.WebGLRenderTarget(width, height, {
    minFilter: filter,
    magFilter: filter,
    format: threeModule.RGBAFormat,
    type: threeModule.UnsignedByteType,
    depthBuffer: false,
    stencilBuffer: false,
    generateMipmaps: false,
  })
  renderTarget.texture.colorSpace = threeModule.NoColorSpace
  return renderTarget
}

/**
 * Build the background plate at depth-map resolution: cut out everything that
 * could occlude something within parallax reach, then fill the cut-outs from
 * the surrounding background with a push-pull pyramid (coarse levels carry
 * colour across large holes, fine levels keep detail near their edges).
 */
function buildPlate(threeModule: ThreeModule, image: Texture, depth: Texture): WebGLRenderTarget {
  const depthImage = depth.image as { width: number; height: number }
  const width = depthImage.width
  const height = depthImage.height
  const transient: WebGLRenderTarget[] = []
  const radius = Math.min(64, Math.ceil(maxShiftTexels()) + 2)

  const minH = createTarget(threeModule, width, height, false)
  const minV = createTarget(threeModule, width, height, false)
  transient.push(minH, minV)
  runPass(
    threeModule,
    minFilterShader,
    {
      uSource: { value: depth },
      uStep: { value: new threeModule.Vector2(1 / width, 0) },
      uRadius: { value: radius },
    },
    minH,
  )
  runPass(
    threeModule,
    minFilterShader,
    {
      uSource: { value: minH.texture },
      uStep: { value: new threeModule.Vector2(0, 1 / height) },
      uRadius: { value: radius },
    },
    minV,
  )

  // Push: seed level 0, then halve until 1x1.
  const pushed: WebGLRenderTarget[] = [createTarget(threeModule, width, height, false)]
  runPass(
    threeModule,
    seedShader,
    { uImage: { value: image }, uDepth: { value: depth }, uMin: { value: minV.texture } },
    pushed[0]!,
  )
  while (pushed.at(-1)!.width > 1 || pushed.at(-1)!.height > 1) {
    const child = pushed.at(-1)!
    const parent = createTarget(
      threeModule,
      Math.max(1, Math.ceil(child.width / 2)),
      Math.max(1, Math.ceil(child.height / 2)),
      false,
    )
    runPass(
      threeModule,
      pushShader,
      {
        uChild: { value: child.texture },
        uChildTexel: { value: new threeModule.Vector2(1 / child.width, 1 / child.height) },
      },
      parent,
    )
    pushed.push(parent)
  }
  transient.push(...pushed)

  // Pull: from the top down, every level ends up opaque.
  let coarse = pushed.at(-1)!
  for (let level = pushed.length - 2; level >= 0; level--) {
    const fine = pushed[level]!
    const filled = createTarget(threeModule, fine.width, fine.height, true)
    runPass(threeModule, pullShader, { uFine: { value: fine.texture }, uCoarse: { value: coarse.texture } }, filled)
    if (level > 0) {
      transient.push(filled)
    }
    coarse = filled
  }

  for (const renderTarget of transient) {
    renderTarget.dispose()
  }
  return coarse
}

function rebuildPlate(): void {
  const threeModule = three
  if (!threeModule || !uniforms || !imageTexture || !depthTexture) {
    return
  }
  updateSteps()
  const next = buildPlate(threeModule, imageTexture, marchDepth?.texture ?? depthTexture)
  plateTarget?.dispose()
  plateTarget = next
  uniforms.uPlate.value = next.texture
  dirty = true
  requestFrame()
}

/* ---------------- textures ---------------- */

function loadTexture(threeModule: ThreeModule, url: string, mipmaps: boolean): Promise<Texture> {
  return new Promise((resolve, reject) => {
    const loader = new threeModule.TextureLoader()
    loader.setCrossOrigin('anonymous')
    loader.load(
      url,
      texture => {
        // Gamma-space passthrough, like DepthMapViewer: no decode, no encode.
        texture.colorSpace = threeModule.NoColorSpace
        texture.generateMipmaps = mipmaps
        texture.minFilter = mipmaps ? threeModule.LinearMipmapLinearFilter : threeModule.LinearFilter
        texture.magFilter = threeModule.LinearFilter
        texture.wrapS = threeModule.ClampToEdgeWrapping
        texture.wrapT = threeModule.ClampToEdgeWrapping
        resolve(texture)
      },
      undefined,
      () => reject(new Error(`Failed to load ${url}`)),
    )
  })
}

async function loadTextures(): Promise<void> {
  const threeModule = three
  if (!threeModule || !uniforms) {
    return
  }
  const token = ++loadToken
  try {
    // The photo is usually far larger than the canvas: mipmaps keep the
    // minified texture from shimmering as it moves.
    const [image, depth] = await Promise.all([
      loadTexture(threeModule, props.imageUrl, true),
      loadTexture(threeModule, props.depthUrl, false),
    ])
    if (token !== loadToken || disposed) {
      image.dispose()
      depth.dispose()
      return
    }
    imageTexture?.dispose()
    depthTexture?.dispose()
    imageTexture = image
    depthTexture = depth
    uniforms.uImage.value = image
    const colourImage = image.image as { height: number }
    uniforms.uColourHeight.value = colourImage.height
    const depthImage = depth.image as CanvasImageSource & { width: number; height: number }
    uniforms.uDepthSize.value.set(depthImage.width, depthImage.height)
    readNearnessGrid(depthImage)
    focusState = null
    marchDepth?.dispose()
    marchDepth = createTarget(threeModule, depthImage.width, depthImage.height, true)
    runPass(
      threeModule,
      flattenShader,
      {
        uSource: { value: depth },
        uTexel: { value: new threeModule.Vector2(1 / depthImage.width, 1 / depthImage.height) },
      },
      marchDepth,
    )
    uniforms.uDepth.value = marchDepth.texture
    rebuildPlate()
    updateFit()
  } catch {
    // The plain image underneath stays visible.
  }
}

/* ---------------- lifecycle ---------------- */

function init(): boolean {
  const threeModule = three
  const root = rootRef.value
  if (!threeModule || !root) {
    return false
  }
  try {
    renderer = new threeModule.WebGLRenderer({ alpha: true, antialias: false, premultipliedAlpha: false })
  } catch {
    return false
  }
  renderer.outputColorSpace = threeModule.LinearSRGBColorSpace
  renderer.toneMapping = threeModule.NoToneMapping
  renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio, 2))
  renderer.setClearColor(0x00_00_00, 0)
  const canvas = renderer.domElement
  canvas.style.display = 'block'
  canvas.style.width = '100%'
  canvas.style.height = '100%'
  root.append(canvas)

  camera = new threeModule.OrthographicCamera(-1, 1, 1, -1, 0.1, 10)
  camera.position.z = 1
  uniforms = {
    uImage: { value: null },
    uDepth: { value: null },
    uPlate: { value: null },
    uPointer: { value: new threeModule.Vector2(0, 0) },
    uDepthSize: { value: new threeModule.Vector2(1, 1) },
    uFitScale: { value: new threeModule.Vector2(1, 1) },
    uFitOffset: { value: new threeModule.Vector2(0, 0) },
    uStrength: { value: props.strength },
    uFocus: { value: props.focus },
    uAspect: { value: 1 },
    uSteps: { value: 8 },
    uBlur: { value: 0 },
    uDofFocus: { value: props.focus },
    uColourHeight: { value: 1 },
    uColourLod: { value: 0 },
  }
  material = new threeModule.ShaderMaterial({ uniforms, vertexShader, fragmentShader, transparent: true })
  mesh = new threeModule.Mesh(new threeModule.PlaneGeometry(2, 2), material)
  mesh.frustumCulled = false
  scene = new threeModule.Scene()
  scene.add(mesh)

  resizeObserver = new ResizeObserver(() => updateFit())
  resizeObserver.observe(root)
  intersectionObserver = new IntersectionObserver(entries => {
    visible = entries.some(entry => entry.isIntersecting)
    if (visible) {
      dirty = true
      requestFrame()
    } else {
      stopFrames()
    }
  })
  intersectionObserver.observe(root)
  document.addEventListener('visibilitychange', onVisibilityChange)
  attachInput()
  return true
}

onMounted(async () => {
  if (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    return
  }
  three = await import('three')
  if (disposed || !init()) {
    return
  }
  void loadTextures()
})

onBeforeUnmount(() => {
  disposed = true
  stopFrames()
  detachInput()
  document.removeEventListener('visibilitychange', onVisibilityChange)
  resizeObserver?.disconnect()
  intersectionObserver?.disconnect()
  imageTexture?.dispose()
  depthTexture?.dispose()
  plateTarget?.dispose()
  marchDepth?.dispose()
  material?.dispose()
  mesh?.geometry.dispose()
  renderer?.dispose()
  // Browsers cap live WebGL contexts; paging through photos must not leak one each.
  renderer?.forceContextLoss()
  renderer?.domElement.remove()
  renderer = null
})

watch(
  () => [props.imageUrl, props.depthUrl],
  () => {
    void loadTextures()
  },
)

watch(
  () => props.strength,
  () => {
    if (uniforms) {
      uniforms.uStrength.value = props.strength
      // The cut-out reach and march resolution both follow the strength.
      rebuildPlate()
    }
  },
)

watch(
  () => props.focus,
  () => {
    if (uniforms) {
      uniforms.uFocus.value = props.focus
      dirty = true
      requestFrame()
    }
  },
)

watch(
  () => props.active,
  active => {
    if (!active && engaged) {
      release()
    }
  },
)

watch(
  () => [props.defocus, props.refocus, props.idle],
  () => {
    dirty = true
    requestFrame()
  },
)
</script>

<template>
  <div
    ref="rootRef"
    class="pointer-events-none select-none transition-opacity duration-200"
    :class="ready ? 'opacity-100' : 'opacity-0'"
    aria-hidden="true"
  />
</template>
