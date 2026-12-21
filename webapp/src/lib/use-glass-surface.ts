import { Spring, clamp } from "@/lib/motion-spring"
import { bindGlassPanel } from "@/lib/glass-panel"
import { useCallback } from "react"
import { createGlassRefraction, type GlassProfile } from "@/lib/glass-refraction"

export function keepInsideViewport(node: HTMLElement, stackOnCollision = false) {
  const wrapper = node.closest<HTMLElement>("[data-radix-popper-content-wrapper]")
  const view = node.ownerDocument.defaultView
  if (!wrapper || !view) return

  const update = () => {
    const panel = wrapper.getBoundingClientRect()
    const viewport = view.visualViewport
    const start = (viewport?.offsetLeft ?? 0) + 8
    const end = viewport
      ? Math.min(viewport.offsetLeft + viewport.width, node.ownerDocument.documentElement.clientWidth) - 8
      : node.ownerDocument.documentElement.clientWidth - 8
    let x = Math.max(start - panel.left, Math.min(0, end - panel.right))
    let y = 0
    let maxHeight = ""
    const triggerId = node.getAttribute("aria-labelledby")
    const trigger = stackOnCollision && triggerId ? node.ownerDocument.getElementById(triggerId) : null
    const parent = trigger?.closest('[role="menu"]')?.getBoundingClientRect()
    if (parent && x) {
      const top = (viewport?.offsetTop ?? 0) + 8
      const bottom = top - 16 + (viewport?.height ?? node.ownerDocument.documentElement.clientHeight)
      const roomBelow = bottom - parent.bottom
      const roomAbove = parent.top - top
      const below = panel.height <= roomBelow || roomBelow >= roomAbove
      const room = below ? roomBelow : roomAbove
      const left = Math.max(start, Math.min(parent.left, end - panel.width))
      maxHeight = `${Math.max(52, room)}px`
      x = left - panel.left
      y = below
        ? parent.bottom - panel.top
        : parent.top - Math.min(panel.height, Math.max(52, room)) - panel.top
      node.dataset.meniscusPlacement = below ? "bottom" : "top"
    } else delete node.dataset.meniscusPlacement
    node.style.setProperty("--meniscus-submenu-shift", `${Math.round(x)}px`)
    node.style.setProperty("--meniscus-submenu-shift-y", `${Math.round(y)}px`)
    node.style.setProperty("--meniscus-submenu-max-height", maxHeight)
  }

  const position = new MutationObserver(update)
  position.observe(wrapper, { attributes: true, attributeFilter: ["style"] })
  const size = new ResizeObserver(update)
  size.observe(wrapper)
  view.addEventListener("resize", update)
  view.visualViewport?.addEventListener("resize", update)
  view.visualViewport?.addEventListener("scroll", update)
  update()
  return () => {
    position.disconnect()
    size.disconnect()
    view.removeEventListener("resize", update)
    view.visualViewport?.removeEventListener("resize", update)
    view.visualViewport?.removeEventListener("scroll", update)
    node.style.removeProperty("--meniscus-submenu-shift")
    node.style.removeProperty("--meniscus-submenu-shift-y")
    node.style.removeProperty("--meniscus-submenu-max-height")
    delete node.dataset.meniscusPlacement
  }
}

function bindSelection(node: HTMLElement) {
  const marks = node.querySelectorAll<HTMLElement>("[data-mark],[data-slot=radio-group-indicator]")
  const channels = Array.from(marks, mark => {
    const checked = () => node.dataset.state === (mark.dataset.mark === "mixed" ? "indeterminate" : "checked")
    const amount = new Spring(+checked(), "toggle", paint, node)
    function paint() {
      mark.style.opacity = String(clamp(amount.value))
      mark.style.scale = String(Math.max(0,amount.value))
    }
    paint()
    return {amount, checked}
  })
  const observer = new MutationObserver(() => {
    for (const {amount,checked} of channels) amount.to(+checked(), "toggle")
  })
  observer.observe(node, {attributeFilter:["data-state"]})
  return () => {
    observer.disconnect()
    for (const {amount} of channels) amount.snap(amount.target)
  }
}

export function useGlassSurface<T extends HTMLElement>(ref?: React.Ref<T>, bend = 1, constrainX = false, profile: GlassProfile = "panel") {
  return useCallback((node: T | null) => {
    const teardown = typeof ref === "function" ? ref(node) : undefined
    if (ref && typeof ref !== "function") ref.current = node
    const exposeNull = () => {
      if (typeof teardown === "function") teardown()
      else if (typeof ref === "function") ref(null)
      else if (ref) ref.current = null
    }
    if (!node) return
    if (node.dataset.slot === "input-group-control" || node.parentElement?.closest('[data-slot="input-group"]') && node.matches('input,textarea')) return exposeNull
    const releasePanel = node.matches('[data-slot="checkbox"],[data-slot="radio-group-item"]') ? bindSelection(node) : bindGlassPanel(node)
    if(node.dataset.mnPanel==="fold")return ()=>{releasePanel?.(); exposeNull()}
    const releasePosition = constrainX ? keepInsideViewport(node) : undefined
    const lens = createGlassRefraction(node,bend,profile)
    if (!lens) return () => { releasePanel?.(); releasePosition?.(); exposeNull() }
    const update = () => {
      const width = node.offsetWidth
      const height = node.offsetHeight
      const style = getComputedStyle(node)
      if (profile === "dock") {
        const inset = Number.parseFloat(style.getPropertyValue("--meniscus-lens-overscan")) || 0
        if (width <= 2 * inset || height <= 2 * inset) return
        lens.update({ width, height, panel: { x: inset, y: inset, width: width - 2 * inset, height: height - 2 * inset } })
        return
      }
      const radii = [style.borderTopLeftRadius,style.borderTopRightRadius,
        style.borderBottomRightRadius,style.borderBottomLeftRadius].map(value=>{
        const number = Number.parseFloat(value) || 0
        return value.endsWith("%") ? Math.min(width,height)*number/100 : number
      })
      lens.update({width,height,radii})
    }
    const size = new ResizeObserver(update)
    size.observe(node)
    update()
    return () => {
      releasePanel?.()
      size.disconnect()
      lens.disconnect()
      releasePosition?.()
      exposeNull()
    }
  },[ref,bend,constrainX,profile])
}
