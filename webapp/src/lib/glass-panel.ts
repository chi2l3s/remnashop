import { motionFactor } from "@/lib/glass-motion"
import { clamp, nearest, project, rubber, Samples, Spring } from "@/lib/motion-spring"
import { limits } from "@/lib/motion-tokens"

const panels = new Map([
  ["accordion-content", "fold"],
  ["collapsible-content", "fold"],
  ["trace-collapsible-content", "fold"],
  ["appearance-panel", "menu"],
  ["dialog-content", "alert"],
  ["command-dialog", "alert"],
  ["alert-dialog-content", "alert"],
  ["sheet-content", "sheet"],
  ["context-menu-content", "menu"],
  ["context-menu-sub-content", "menu"],
  ["menubar-content", "menu"],
  ["menubar-sub-content", "menu"],
  ["popover-content", "menu"],
  ["select-content", "menu"],
  ["tooltip-content", "menu"],
  ["hover-card-content", "menu"],
  ["combobox-content", "menu"],
  ["navigation-menu-viewport", "menu"]
])

// Radix composes refs again on updates. Retain the same channels across a
// synchronous detach/reattach so opening a child does not restart its parent.
const mounted = new WeakMap<HTMLElement, { uses: number; dispose: () => void }>()
export function bindGlassPanel(node: HTMLElement) {
  const kind = panels.get(node.dataset.slot || "")
  if (!kind) return
  const instance = mounted.get(node) ?? { uses: 0, dispose: attach(node, kind) }
  mounted.set(node, instance)
  instance.uses++
  return () => {
    instance.uses--
    queueMicrotask(() => {
      if (!instance.uses && mounted.get(node) === instance) {
        instance.dispose()
        mounted.delete(node)
      }
    })
  }
}

function attach(node: HTMLElement, kind: string) {
  const fold = kind === "fold"
  const sheet = kind === "sheet"
  const controller = new AbortController()
  const { signal } = controller
  const position = new Spring(
    fold ? 0 : sheet ? 1 : kind === "alert" ? limits.alert : limits.menu,
    "toggle",
    paint,
    node
  )
  const opacity = new Spring(0, "fade", paint, node)
  const dim = new Spring(0, "fade", paint, node)
  const style = node.style
  const sibling = fold ? null : node.previousElementSibling
  const shade =
    sibling instanceof HTMLElement && sibling.dataset.slot?.endsWith("-overlay") ? sibling : null
  let open: boolean | undefined
  let reduced = false
  let thrown: number | undefined
  node.dataset.mnPanel = kind
  if (shade) shade.dataset.mnPanel = "shade"
  function paint() {
    const moving = position.moving || opacity.moving
    const vertical = node.dataset.side === "bottom" || node.dataset.side === "top"
    const sign = node.dataset.side === "top" || node.dataset.side === "left" ? -1 : 1
    const distance = sign * 100 * position.value + "%"
    if (fold) style.scale = reduced ? "1" : "1 " + Math.max(0.001, position.value)
    else if (sheet) style.translate = reduced ? "none" : vertical ? "0 " + distance : distance + " 0"
    else style.scale = reduced ? "1" : String(position.value)
    style.opacity = String(sheet && !reduced ? 1 : clamp(opacity.value))
    style.willChange = moving ? (sheet ? "translate, opacity" : "scale, opacity") : ""
    if (shade) shade.style.opacity = String(clamp(dim.value * (sheet && !reduced ? 1 - position.value : 1)))
    if (!open && !moving && !dim.moving) {
      // A paused presence marker only keeps the portal mounted. End it
      // when the physical channels actually settle, including interrupted exits.
      for (const el of [node, shade]) {
        if (el?.dataset.state === "closed" && getComputedStyle(el).animationName === "meniscus-retain") {
          el.dispatchEvent(
            new AnimationEvent("animationend", { animationName: "meniscus-retain", bubbles: true })
          )
        }
      }
    }
  }
  function update() {
    const next =
      node.dataset.state !== "closed" &&
      !node.hasAttribute("data-closed") &&
      !node.hasAttribute("data-ending-style")
    if (open === next) return
    open = next
    reduced = motionFactor(node) === 0
    const target = fold ? +open : sheet ? +!open : open ? 1 : limits.exit
    if (!open && thrown != null) position.release(thrown, target)
    else
      position.to(
        target,
        !open
          ? "dismiss"
          : fold
            ? "toggle"
            : sheet
              ? "present-sheet"
              : kind === "alert"
                ? "present-alert"
                : "present-menu"
      )
    thrown = undefined
    opacity.to(+open, open ? "shade" : "fade")
    dim.to(+open, "fade")
    if (node.hidden || node.closest('[data-meniscus-motion="off"]')) {
      for (const spring of [position, opacity, dim]) spring.snap(spring.target)
    }
    paint()
  }
  const observer = new MutationObserver(update)
  observer.observe(node, { attributeFilter: ["data-state", "data-closed", "data-ending-style"] })
  update()
  const handle = sheet ? node.querySelector<HTMLButtonElement>("[data-mn-handle]") : null
  if (handle) {
    let drag:
      | {
          id: number
          start: number
          initial: number
          stop: number
          size: number
          sign: number
          samples: Samples
        }
      | undefined
    handle.addEventListener(
      "pointerdown",
      e => {
        if (!open || !e.isPrimary || e.button !== 0) return
        handle.setPointerCapture(e.pointerId)
        drag = {
          id: e.pointerId,
          start: e.clientY,
          initial: position.value,
          stop: position.target,
          size: Math.max(1, node.offsetHeight),
          sign: node.dataset.side === "top" ? -1 : 1,
          samples: new Samples()
        }
        drag.samples.add(e)
      },
      { signal }
    )
    handle.addEventListener(
      "pointermove",
      e => {
        if (!open || !drag || drag.id !== e.pointerId) return
        drag.samples.add(e)
        const y = drag.initial + (drag.sign * (e.clientY - drag.start)) / drag.size
        if (Math.abs(e.clientY - drag.start) <= limits.slop && position.moving) return
        position.snap(y < 0 ? rubber(y, 1) : clamp(y))
        paint()
      },
      { signal }
    )
    function end(e: PointerEvent) {
      if (!drag || drag.id !== e.pointerId) return
      const d = drag
      drag = undefined
      if (!open) return
      d.samples.add(e)
      const cancel = e.type !== "pointerup"
      const velocity = cancel ? 0 : (d.samples.velocity()[1] * d.sign) / d.size
      const stop = cancel ? d.stop : nearest(limits.sheetStops, project(position.value, velocity))
      if (stop === 1) {
        thrown = velocity
        node.querySelector<HTMLButtonElement>("[data-mn-dismiss]")?.click()
        position.release(velocity, d.stop)
      } else position.release(velocity, stop)
    }
    handle.addEventListener("pointerup", end, { signal })
    handle.addEventListener("pointercancel", end, { signal })
    handle.addEventListener("lostpointercapture", end, { signal })
    handle.addEventListener(
      "keydown",
      e => {
        if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
          e.preventDefault()
          position.to(
            e.key === "ArrowUp"
              ? 0
              : e.key === "ArrowDown"
                ? limits.sheetStops[1]
                : position.target === 0
                  ? limits.sheetStops[1]
                  : 0,
            "settle"
          )
        }
      },
      { signal }
    )
  }
  return () => {
    observer.disconnect()
    controller.abort()
    for (const spring of [position, opacity, dim]) spring.snap(spring.target)
    delete node.dataset.mnPanel
    if (shade) delete shade.dataset.mnPanel
    style.removeProperty(sheet ? "translate" : "scale")
    style.removeProperty("opacity")
    style.removeProperty("will-change")
    shade?.style.removeProperty("opacity")
  }
}
