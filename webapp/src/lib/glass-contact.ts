"use client"

import type { KeyboardEvent, PointerEvent } from "react"

import { motionFactor } from "@/lib/glass-motion"
import { clamp, during, Samples, Spring } from "@/lib/motion-spring"
import { limits } from "@/lib/motion-tokens"

// Leave capture and activation to Radix. Observe only the initiating pointer,
// including releases in a portal or outside the original control.
function contact(node: HTMLElement, thumb: boolean) {
  const size = new Spring(0, "press", paint, node)
  const x = new Spring(50, "light", paint, node)
  const y = new Spring(50, "light", paint, node)
  const angle = new Spring(0, "light", paint, node)
  const style = node.style
  let held = false
  let enabled = false
  let vertical = false
  function paint() {
    const s = size.value
    if (!node.isConnected || (!held && !size.moving)) {
      for (const prop of ["--mn-scale", "--glow-x", "--glow-y", "--glow-a", "--mn-angle"])
        style.removeProperty(prop)
      node.removeAttribute("data-meniscus-contact")
      for (const channel of [size, x, y, angle]) channel.snap(channel.target)
      return
    }
    const a = 1 + (limits.thumbW - 1) * s
    const b = 1 + (limits.thumbH - 1) * s
    style.setProperty(
      "--mn-scale",
      !enabled ? "1" : thumb ? (vertical ? b + " " + a : a + " " + b) : String(1 + (limits.press - 1) * s)
    )
    style.setProperty("--glow-x", x.value + "%")
    style.setProperty("--glow-y", y.value + "%")
    style.setProperty("--glow-a", String(clamp(s)))
    style.setProperty("--mn-angle", angle.value + "rad")
  }
  function press(down: boolean) {
    if (held === down) return
    held = down
    if (down) {
      enabled = motionFactor(node) > 0
      vertical = node.dataset.orientation === "vertical"
      node.setAttribute("data-meniscus-contact", "")
    }
    const start = !size.moving
    size.to(+down, thumb ? "thumb" : down ? "press" : "release")
    if (down && start) size.step(limits.firstStep)
    paint()
  }
  function point(px: number, py: number, vx: number, vy: number) {
    x.to(100 * clamp(px), "light")
    y.to(100 * clamp(py), "light")
    if (vx || vy) {
      const delta = Math.atan2(vy, vx) - angle.value
      angle.to(angle.value + Math.atan2(Math.sin(delta), Math.cos(delta)), "light")
    }
  }
  return { press, point, stop: () => {} }
}
const contacts = new WeakMap<HTMLElement, ReturnType<typeof contact>>()
function begin(node: HTMLElement, thumb = false) {
  let state = contacts.get(node)
  if (!state) {
    state = contact(node, thumb)
    contacts.set(node, state)
  }
  state.stop()
  const controller = new AbortController()
  const { signal } = controller
  state.stop = () => {
    controller.abort()
    state.press(false)
  }
  node.ownerDocument.defaultView?.addEventListener("blur", state.stop, { signal })
  state.press(true)
  return { state, signal }
}

function pointer(e: PointerEvent<HTMLElement>) {
  const root = e.currentTarget
  if (
    e.defaultPrevented ||
    !e.isPrimary ||
    e.button !== 0 ||
    root.matches(":disabled,[data-disabled],[aria-disabled=true]")
  )
    return
  const target = e.target as Element
  const nested = target.closest("a,button,input,textarea,select,[role=button],[role=menuitem]")
  if (nested && nested !== root && root.contains(nested)) return
  const slider = root.dataset.slot === "slider"
  let node = root
  if (slider) {
    const vertical = root.dataset.orientation === "vertical"
    const distance = (el: HTMLElement) => {
      const r = el.getBoundingClientRect()
      return Math.abs(vertical ? e.clientY - r.top - r.height / 2 : e.clientX - r.left - r.width / 2)
    }
    const closest = Array.from(root.querySelectorAll<HTMLElement>("[role=slider]")).sort(
      (a, b) => distance(a) - distance(b)
    )[0]
    if (!closest) return
    node = closest
  }
  const doc = node.ownerDocument
  const rect = node.getBoundingClientRect()
  if (!rect.width || !rect.height) return
  const { state, signal } = begin(node, slider)
  const samples = new Samples()
  const id = e.pointerId
  const menu = root.dataset.slot === "context-menu-trigger" && e.pointerType !== "mouse"
  let held = false
  const startX = e.clientX,
    startY = e.clientY
  let stopHold: (() => void) | undefined
  if (menu) {
    const time = performance.now()
    const cancel = during(now => {
      if (!root.isConnected) return false
      if (now - time < limits.hold * 1000) return true
      held = true
      root.dispatchEvent(
        new MouseEvent("contextmenu", {
          bubbles: true,
          cancelable: true,
          clientX: startX,
          clientY: startY,
          button: 2
        })
      )
      return false
    })
    stopHold = () => {
      cancel()
    }
    signal.addEventListener("abort", stopHold)
  }
  function move(ev: globalThis.PointerEvent) {
    if (ev.pointerId !== id) return
    if (!node.isConnected) {
      state.stop()
      return
    }
    if (Math.hypot(ev.clientX - startX, ev.clientY - startY) > limits.slop) stopHold?.()
    const px = (ev.clientX - rect.left) / rect.width,
      py = (ev.clientY - rect.top) / rect.height
    const inside = px >= 0 && px <= 1 && py >= 0 && py <= 1
    state.press(slider || inside)
    samples.add(ev)
    if (slider || inside) state.point(slider ? 0.5 : px, slider ? 0.5 : py, ...samples.velocity())
    if (held) menuItem(ev)?.focus({ preventScroll: true })
  }
  function menuItem(ev: globalThis.PointerEvent) {
    return doc
      .elementFromPoint(ev.clientX, ev.clientY)
      ?.closest<HTMLElement>('[data-slot^="context-menu-"][role^="menuitem"]:not([data-disabled])')
  }
  function end(ev: globalThis.PointerEvent) {
    if (ev.pointerId !== id) return
    state.stop()
    if (held && ev.type === "pointerup") menuItem(ev)?.click()
  }
  move(e.nativeEvent)
  doc.addEventListener("pointermove", move, { capture: true, signal })
  doc.addEventListener("pointerup", end, { capture: true, signal })
  doc.addEventListener("pointercancel", end, { capture: true, signal })
  root.addEventListener("lostpointercapture", end, { signal })
}
function keyboard(e: KeyboardEvent<HTMLElement>) {
  if (
    e.repeat ||
    !["Enter", " "].includes(e.key) ||
    e.currentTarget.matches(":disabled,[data-disabled],[aria-disabled=true]")
  )
    return
  const { state, signal } = begin(e.currentTarget)
  e.currentTarget.addEventListener("blur", state.stop, { signal })
  e.currentTarget.ownerDocument.addEventListener(
    "keyup",
    event => {
      if (event.key === e.key) state.stop()
    },
    { signal, capture: true }
  )
}
export const glassContact = { onPointerDownCapture: pointer, onKeyDownCapture: keyboard }
export const sliderContact = { onPointerDownCapture: pointer }
