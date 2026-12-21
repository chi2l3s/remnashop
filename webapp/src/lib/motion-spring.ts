import { limits, parameters } from "@/lib/motion-tokens"
import type { Curve } from "@/lib/motion-tokens"

const active = new Set<Spring>(),
  tasks = new Set<(now: number) => boolean>()
let frame = 0
function schedule() {
  if (!frame) frame = requestAnimationFrame(tick)
}
export function during(fn: (now: number) => boolean) {
  tasks.add(fn)
  schedule()
  return () => tasks.delete(fn)
}
function tick(now: number) {
  frame = 0
  for (const fn of tasks) if (!fn(now)) tasks.delete(fn)
  const paints = new Set<(now: number) => void>()
  for (const s of active) {
    const dt = Math.max(0, now - s.time) / 1000
    s.time = Math.max(s.time, now)
    if (!s.step(Math.min(dt, limits.frame))) active.delete(s)
    if (s.paint) paints.add(s.paint)
  }
  for (const paint of paints) paint(now)
  if (active.size || tasks.size) schedule()
}

export class Spring {
  value!: number
  velocity!: number
  target!: number
  duration!: number
  bounce!: number
  omega!: number
  damping!: number
  immediate = false
  time = 0
  origin?: { time: number; value: number }
  currentToken?: Curve
  element?: Element
  paint?: (now: number) => void
  constructor(value = 0, token: Curve = "toggle", paint?: (now: number) => void, element?: Element) {
    this.element = element
    this.paint = paint
    this.snap(value)
    this.configure(token)
  }
  configure(token: Curve) {
    Object.assign(this, parameters(token, this.element))
    // Channels driven manually by useGlassFrames already apply the site speed.
    if (this.paint && this.element) {
      const speed = parseFloat(getComputedStyle(this.element).getPropertyValue("--meniscus-motion"))
      this.immediate = speed === 0 || !!this.element.closest('[data-meniscus-motion="off"]')
      if (Number.isFinite(speed) && speed > 0) this.duration *= clamp(speed, 0.25, 2)
    }
    this.omega = (2 * Math.PI) / this.duration
    this.damping = this.omega * (1 - this.bounce)
  }
  to(target: number, token: Curve = "toggle") {
    if (this.paint && (target !== this.target || !active.has(this))) {
      this.origin = { time: performance.now(), value: this.value }
    }
    this.target = target
    if (this.currentToken !== token || !active.has(this)) this.configure(token)
    this.currentToken = token
    if (this.paint && !active.has(this) && (this.value !== target || this.velocity)) {
      this.time = performance.now()
      active.add(this)
      schedule()
    }
    return this
  }
  release(velocity: number, target: number, token: Curve = "settle") {
    this.velocity = velocity
    return this.to(target, token)
  }
  snap(value: number) {
    active.delete(this)
    this.value = this.target = value
    this.velocity = 0
    return this
  }
  get moving() {
    return active.has(this)
  }
  step(dt: number) {
    if (this.immediate) {
      this.snap(this.target)
      return false
    }
    const x = this.value - this.target,
      v = this.velocity
    const a = this.damping,
      k = this.omega ** 2,
      delta = k - a * a
    let c, s
    if (Math.abs(delta) < 1e-8) {
      c = Math.exp(-a * dt)
      s = dt * c
    } else if (delta > 0) {
      const w = Math.sqrt(delta),
        decay = Math.exp(-a * dt)
      c = decay * Math.cos(w * dt)
      s = (decay * Math.sin(w * dt)) / w
    } else {
      const w = Math.sqrt(-delta),
        slow = Math.exp((-a + w) * dt),
        fast = Math.exp((-a - w) * dt)
      c = (slow + fast) / 2
      s = (slow - fast) / (2 * w)
    }
    this.value = this.target + x * c + (v + a * x) * s
    this.velocity = v * c - (a * v + k * x) * s
    if (Math.abs(this.value - this.target) < limits.position && Math.abs(this.velocity) < limits.velocity) {
      this.snap(this.target)
      return false
    }
    return true
  }
}

export const clamp = (v: number, min = 0, max = 1) => Math.min(max, Math.max(min, v))
export const rubber = (x: number, d: number) =>
  (1 - 1 / ((Math.abs(x) * limits.elasticity) / d + 1)) * d * Math.sign(x)
export const project = (x: number, v: number) => x + v * limits.projection
export const nearest = (values: number[], x: number) =>
  values.reduce((a, b) => (Math.abs(a - x) < Math.abs(b - x) ? a : b))

export class Samples {
  points: [number, number, number][] = Array(limits.capacity)
  index = 0
  size = 0
  add(e: Pick<PointerEvent, "clientX" | "clientY" | "timeStamp">) {
    this.points[this.index] = [e.clientX, e.clientY, e.timeStamp]
    this.index = (this.index + 1) % limits.capacity
    this.size = Math.min(this.size + 1, limits.capacity)
  }
  velocity(): [number, number] {
    if (!this.size) return [0, 0]
    const at = (i: number) => this.points[(this.index + limits.capacity - 1 - i) % limits.capacity]
    const end = at(0)
    let first = end
    for (let i = 1; i < this.size; i++) {
      const point = at(i)
      if (end[2] - point[2] > limits.sampleMs) break
      first = point
    }
    const dt = (end[2] - first[2]) / 1000
    return dt ? [(end[0] - first[0]) / dt, (end[1] - first[1]) / dt] : [0, 0]
  }
}
