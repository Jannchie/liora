<script setup lang="ts">
import type { Mesh, OrthographicCamera, Scene, ShaderMaterial, Texture, Vector2, WebGLRenderer } from 'three'
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { needsTiltPermission, prefersDeviceTilt, requestTiltPermission, subscribeDeviceTilt } from '~/utils/device-tilt'

/**
 * Depth parallax over a photo: each pixel is displaced by its nearness from the
 * depth map as the pointer moves over the photo, or as a phone tilts. At rest
 * the canvas is pixel-for-pixel the plain image, so it can sit on top of an
 * <img> and take over without a visible switch.
 *
 * The shader is a port of img-auto-parallax's parallax.wgsl (MIT, Anthony Fu).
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
  }>(),
  {
    strength: 0.03,
    focus: 0.5,
    smoothing: 150,
  },
)

const emit = defineEmits<{
  (event: 'ready'): void
}>()

const rootRef = ref<HTMLDivElement | null>(null)
const ready = ref(false)

interface UniformValue<T> {
  value: T
}
interface ParallaxUniforms extends Record<string, UniformValue<unknown>> {
  uImage: UniformValue<Texture | null>
  uDepth: UniformValue<Texture | null>
  uPointer: UniformValue<Vector2>
  uDepthSize: UniformValue<Vector2>
  uFitScale: UniformValue<Vector2>
  uFitOffset: UniformValue<Vector2>
  uStrength: UniformValue<number>
  uFocus: UniformValue<number>
  uAspect: UniformValue<number>
}

const vertexShader = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`

const fragmentShader = `
precision highp float;
varying vec2 vUv;

uniform sampler2D uImage;
uniform sampler2D uDepth;
uniform vec2 uPointer;    // -1..1, y up
uniform vec2 uDepthSize;  // depth map size in px
uniform vec2 uFitScale;   // image uv = canvas uv * scale + offset (object-fit: contain)
uniform vec2 uFitOffset;
uniform float uStrength;  // max shift, fraction of image height
uniform float uFocus;     // nearness that stays still
uniform float uAspect;    // image width / height

const int MAX_STEPS = 64;
const int HOLE_TAPS = 4;
/* Nearness jump between two march steps that marks an occlusion edge. */
const float DISOCCLUSION_JUMP = 0.12;

float nearnessAt(vec2 uv) {
  return texture2D(uDepth, clamp(uv, 0.0, 1.0)).r;
}

vec3 colourAt(vec2 uv) {
  return texture2D(uImage, clamp(uv, 0.0, 1.0)).rgb;
}

/* Revealed background: average a short run of background-depth samples across
   the direction of motion, so the gap reads as a soft continuation of what is
   behind instead of one edge pixel smeared into lines. */
vec3 holeColour(vec2 s, float background, vec2 o) {
  vec2 dir = normalize(o * uDepthSize + vec2(1e-6, 0.0));
  vec2 across = vec2(-dir.y, dir.x) / uDepthSize;
  vec2 along = dir / uDepthSize;
  vec3 sum = vec3(0.0);
  float weight = 0.0;
  for (int k = -HOLE_TAPS; k <= HOLE_TAPS; k++) {
    for (int j = 0; j < 3; j++) {
      vec2 p = s + across * float(k) * 2.0 - along * float(j) * 3.0;
      if (nearnessAt(p) <= background + 0.08) {
        float w = 1.0 / (1.0 + abs(float(k)) * 0.35);
        sum += colourAt(p) * w;
        weight += w;
      }
    }
  }
  return weight > 0.0 ? sum / weight : colourAt(s);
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

  float shiftPx = length(o * uDepthSize);
  if (shiftPx < 0.01) {
    gl_FragColor = vec4(colourAt(u), 1.0);
    return;
  }

  // A surface point s with nearness n appears at u = s + o * (n - focus). March
  // layers from near to far and take the first s whose surface reaches the
  // layer, so near content correctly covers what is behind it.
  int steps = int(clamp(ceil(shiftPx * 2.0), 4.0, float(MAX_STEPS)));
  vec2 prevS = u - o * (1.0 - uFocus);
  float prevN = nearnessAt(prevS);
  float prevDiff = prevN - 1.0;
  vec2 s = prevS;
  if (prevDiff >= 0.0) {
    gl_FragColor = vec4(colourAt(s), 1.0);
    return;
  }
  for (int i = 1; i <= MAX_STEPS; i++) {
    if (i > steps) {
      break;
    }
    float h = 1.0 - float(i) / float(steps);
    s = u - o * (h - uFocus);
    float n = nearnessAt(s);
    float diff = n - h;
    if (diff >= 0.0) {
      // Stepping from far onto a much nearer surface: this pixel was hidden
      // behind that surface in the photo, so there is no real colour for it.
      if (n - prevN > DISOCCLUSION_JUMP) {
        vec2 away = (prevS - s) * uDepthSize;
        vec2 behind = prevS + away / max(length(away), 1e-4) * 2.0 / uDepthSize;
        gl_FragColor = vec4(holeColour(behind, prevN, o), 1.0);
        return;
      }
      // Interpolate between the last miss and this hit for a smooth surface.
      float t = prevDiff / (prevDiff - diff);
      gl_FragColor = vec4(colourAt(mix(prevS, s, t)), 1.0);
      return;
    }
    prevS = s;
    prevN = n;
    prevDiff = diff;
  }
  gl_FragColor = vec4(colourAt(s), 1.0);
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
let resizeObserver: ResizeObserver | null = null
let intersectionObserver: IntersectionObserver | null = null
let unsubscribeTilt: (() => void) | null = null
let loadToken = 0
let disposed = false

const target: [number, number] = [0, 0]
const pointer: [number, number] = [0, 0]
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

function tick(now: number): void {
  frame = null
  if (!renderer || !scene || !camera || !uniforms || !imageTexture || !depthTexture) {
    lastTick = null
    return
  }
  const dt = lastTick === null ? 1 / 60 : Math.min(0.1, (now - lastTick) / 1000)
  const ease = easeFactor(dt, props.smoothing)
  let moving = false
  for (const axis of [0, 1] as const) {
    const delta = target[axis] - pointer[axis]
    if (Math.abs(delta) > 1e-4) {
      pointer[axis] += delta * ease
      moving = true
    } else {
      pointer[axis] = target[axis]
    }
  }
  if (!moving && !dirty) {
    lastTick = null
    return
  }
  dirty = false
  // Screen y grows downwards; uv y grows upwards.
  uniforms.uPointer.value.set(pointer[0], -pointer[1])
  renderer.render(scene, camera)
  if (!ready.value) {
    ready.value = true
    emit('ready')
  }
  lastTick = now
  requestFrame()
}

function steer(x: number, y: number): void {
  target[0] = Math.max(-1, Math.min(1, x))
  target[1] = Math.max(-1, Math.min(1, y))
  requestFrame()
}

/* ---------------- input ---------------- */

function onPointerMove(event: PointerEvent): void {
  if (event.pointerType === 'touch') {
    return
  }
  const root = rootRef.value
  if (!root) {
    return
  }
  const rect = root.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) {
    return
  }
  const inside =
    event.clientX >= rect.left &&
    event.clientX <= rect.right &&
    event.clientY >= rect.top &&
    event.clientY <= rect.bottom
  if (!inside) {
    steer(0, 0)
    return
  }
  steer(((event.clientX - rect.left) / rect.width) * 2 - 1, ((event.clientY - rect.top) / rect.height) * 2 - 1)
}

function onPointerOut(event: PointerEvent): void {
  // `relatedTarget` is null when the pointer leaves the window.
  if (!event.relatedTarget) {
    steer(0, 0)
  }
}

function onBlur(): void {
  steer(0, 0)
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
    uniforms.uDepth.value = depth
    const depthImage = depth.image as { width: number; height: number }
    uniforms.uDepthSize.value.set(depthImage.width, depthImage.height)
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
    uPointer: { value: new threeModule.Vector2(0, 0) },
    uDepthSize: { value: new threeModule.Vector2(1, 1) },
    uFitScale: { value: new threeModule.Vector2(1, 1) },
    uFitOffset: { value: new threeModule.Vector2(0, 0) },
    uStrength: { value: props.strength },
    uFocus: { value: props.focus },
    uAspect: { value: 1 },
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
  () => [props.strength, props.focus],
  () => {
    if (uniforms) {
      uniforms.uStrength.value = props.strength
      uniforms.uFocus.value = props.focus
      dirty = true
      requestFrame()
    }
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
