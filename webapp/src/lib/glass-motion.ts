import { useLayoutEffect, useRef } from "react"

import { during, Spring } from "@/lib/motion-spring"
import { type Curve, limits, type MotionToken } from "@/lib/motion-tokens"

export const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(value, max))
export const mix = (a: number, b: number, amount: number) => a + (b - a) * amount
export function smoothstep(start: number, end: number, value: number) {
  const t = clamp((value - start) / (end - start))
  return t * t * (3 - 2 * t)
}

// Older shadcn copies of Switch and Tabs pass stiffness and damping.
export function spring(value: number, config: MotionToken | number = "toggle", damping?: number) {
  const token: Curve =
    typeof config === "number"
      ? {
          duration: (2 * Math.PI) / Math.sqrt(config),
          bounce: 1 - (damping ?? 2 * Math.sqrt(config)) / (2 * Math.sqrt(config))
        }
      : config
  return Object.assign(new Spring(value, token), { token })
}
type Channel = ReturnType<typeof spring>

export function follow(s: Spring, value: number, velocity = 0) {
  s.snap(value)
  s.velocity = velocity
}

export function motionFactor(element: HTMLElement) {
  const root = element.closest<HTMLElement>("[data-meniscus-motion]")
  const preference = root?.dataset.meniscusMotion
  if (
    preference === "reduce" ||
    preference === "off" ||
    (preference !== "full" && matchMedia("(prefers-reduced-motion: reduce)").matches)
  )
    return 0
  const factor = parseFloat(getComputedStyle(element).getPropertyValue("--meniscus-motion"))
  return Number.isFinite(factor) ? clamp(factor, 0, 2) : 1
}

export function useGlassFrames(
  element: React.RefObject<HTMLElement | null>,
  springs: Channel[],
  paint: () => void
) {
  const frame = useRef<(() => void) | null>(null)
  const previous = useRef(0)
  const intensity = useRef(1)
  const stopWatching = useRef<(() => void) | null>(null)
  const render = useRef(paint)
  const values = useRef(springs)
  useLayoutEffect(() => {
    render.current = paint
    values.current = springs
  })
  useLayoutEffect(
    () => () => {
      frame.current?.()
      frame.current = null
      stopWatching.current?.()
      stopWatching.current = null
    },
    []
  )
  function draw(now: number): boolean {
    const node = element.current
    if (!node) {
      stopWatching.current?.()
      stopWatching.current = null
      frame.current = null
      return false
    }
    const elapsed = Math.max(0, Math.min(limits.frame, (now - previous.current) / 1000))
    previous.current = now
    const factor = intensity.current
    let moving = false
    for (const s of values.current) {
      if (factor === 0) follow(s, s.target)
      else moving = s.step(elapsed / Math.max(0.25, factor)) || moving
    }
    render.current()
    if (!moving) {
      frame.current = null
      stopWatching.current?.()
      stopWatching.current = null
    }
    return moving
  }
  return function invalidate() {
    if (frame.current) return
    const node = element.current
    if (!node) return
    const refresh = () => {
      intensity.current = motionFactor(node)
    }
    refresh()
    const media = matchMedia("(prefers-reduced-motion: reduce)")
    const observer = new MutationObserver(refresh)
    const options = { attributeFilter: ["data-meniscus-motion", "style", "class"] }
    const root = node.ownerDocument.documentElement
    const preference = node.closest("[data-meniscus-motion]")
    observer.observe(root, options)
    if (preference && preference !== root && preference !== node) observer.observe(preference, options)
    media.addEventListener("change", refresh)
    stopWatching.current = () => {
      observer.disconnect()
      media.removeEventListener("change", refresh)
    }
    previous.current = performance.now()
    for (const s of values.current) {
      s.element = node
      s.configure(s.token)
    }
    frame.current = during(draw)
  }
}
