// Shared device-tilt input for parallax on touch devices. One `deviceorientation`
// listener fans out to every subscriber. Readings are relative to a slowly
// drifting "rest" pose, so holding the phone at any angle feels neutral.
// After img-auto-parallax (MIT, Anthony Fu), src/gyro.ts.

type TiltListener = (x: number, y: number) => void

type OrientationCtor = typeof DeviceOrientationEvent & {
  requestPermission?: () => Promise<'granted' | 'denied'>
}

/** Degrees of tilt away from rest that map to the full -1..1 range. */
const RANGE_DEGREES = 18
/** How fast the rest pose follows the device, per reading. */
const REST_FOLLOW = 0.02

const listeners = new Set<TiltListener>()
let listening = false
let permission: 'unknown' | 'granted' | 'denied' = 'unknown'
let rest: [number, number] | undefined

function orientationCtor(): OrientationCtor | undefined {
  return globalThis.DeviceOrientationEvent as OrientationCtor | undefined
}

/** Touch devices without a hovering pointer that expose orientation events. */
export function prefersDeviceTilt(): boolean {
  return (
    globalThis.window !== undefined &&
    'DeviceOrientationEvent' in globalThis &&
    globalThis.matchMedia?.('(hover: none) and (pointer: coarse)').matches === true
  )
}

/** iOS only delivers orientation events after a permission prompt raised from a user gesture. */
export function needsTiltPermission(): boolean {
  return permission === 'unknown' && typeof orientationCtor()?.requestPermission === 'function'
}

/** Ask for tilt access. Must run inside a tap or click handler, or iOS rejects it. */
export async function requestTiltPermission(): Promise<boolean> {
  const ctor = orientationCtor()
  if (typeof ctor?.requestPermission !== 'function') {
    return true
  }
  try {
    permission = (await ctor.requestPermission()) === 'granted' ? 'granted' : 'denied'
  } catch {
    permission = 'denied'
  }
  if (permission === 'granted') {
    ensureListening()
  }
  return permission === 'granted'
}

function screenAngle(): number {
  const angle = screen.orientation?.angle ?? 0
  return ((angle % 360) + 360) % 360
}

function onOrientation(event: DeviceOrientationEvent): void {
  if (event.beta === null || event.gamma === null) {
    return
  }
  // Real readings mean access is allowed (Chrome exposes `requestPermission`
  // too, but never gates the events behind it).
  if (permission === 'unknown') {
    permission = 'granted'
  }
  // Map device axes to screen axes for the current rotation.
  let x = event.gamma
  let y = event.beta
  const angle = screenAngle()
  if (angle === 90) {
    ;[x, y] = [y, -x]
  } else if (angle === 270) {
    ;[x, y] = [-y, x]
  } else if (angle === 180) {
    ;[x, y] = [-x, -y]
  }

  rest ??= [x, y]
  rest[0] += (x - rest[0]) * REST_FOLLOW
  rest[1] += (y - rest[1]) * REST_FOLLOW
  const nx = Math.max(-1, Math.min(1, (x - rest[0]) / RANGE_DEGREES))
  const ny = Math.max(-1, Math.min(1, (y - rest[1]) / RANGE_DEGREES))
  for (const listener of listeners) {
    listener(nx, ny)
  }
}

function ensureListening(): void {
  if (listening || listeners.size === 0 || permission === 'denied') {
    return
  }
  // Listen even before any prompt: where no permission is needed readings just
  // arrive; on iOS nothing comes until `requestTiltPermission()` succeeds.
  listening = true
  globalThis.addEventListener('deviceorientation', onOrientation)
}

function stopListening(): void {
  if (!listening) {
    return
  }
  listening = false
  rest = undefined
  globalThis.removeEventListener('deviceorientation', onOrientation)
}

/** Subscribe to tilt as x/y in -1..1 (screen axes). Returns the unsubscribe function. */
export function subscribeDeviceTilt(listener: TiltListener): () => void {
  listeners.add(listener)
  ensureListening()
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) {
      stopListening()
    }
  }
}
