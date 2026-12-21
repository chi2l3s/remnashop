type Box = { x: number; y: number; width: number; height: number }
type Shape = { width: number; height: number; radii?: number[]; panel?: Box; path?: string }
export type GlassProfile = "panel" | "lens" | "dock"

const svgNS = "http://www.w3.org/2000/svg"
const svg = <K extends keyof SVGElementTagNameMap>(tag: K) => document.createElementNS(svgNS,tag)
let nextId = 0

// SVG-backed backdrop filters sample the real composited backdrop in Chromium.
function supportsRefraction() {
  return typeof window !== "undefined"
    && /(?:Chrome|Chromium|Edg)\//.test(navigator.userAgent)
    && CSS.supports("backdrop-filter", "url(#glass-refraction)")
}

function smoothstep(from: number, to: number, value: number) {
  const t = Math.max(0, Math.min(1, (value - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

function displacement(
  canvas: HTMLCanvasElement,
  context: CanvasRenderingContext2D,
  shape: Shape,
  profile: GlassProfile,
) {
  const box = shape.panel ?? { x: 0, y: 0, width: shape.width, height: shape.height }
  const radii = (shape.radii ?? [27, 27, 27, 27]).map(radius =>
    Math.min(radius, box.width / 2, box.height / 2)
  )
  const density = profile === "dock"
    ? Math.min(3, Math.max(2, canvas.ownerDocument.defaultView?.devicePixelRatio ?? 1))
    : profile === "panel" ? Math.min(2, canvas.ownerDocument.defaultView?.devicePixelRatio ?? 1) : 1
  const sample = Math.max(1 / density, shape.width / (256 * density), shape.height / (192 * density))
  const width = canvas.width = Math.max(2, Math.ceil(shape.width / sample))
  const height = canvas.height = Math.max(2, Math.ceil(shape.height / sample))
  const map = context.createImageData(width, height)
  const halfWidth = box.width / 2
  const halfHeight = box.height / 2
  const scale = profile === "panel" ? Math.min(30, halfWidth, halfHeight) * .7 : Math.max(halfWidth, halfHeight, 12)

  // The distance from the rounded boundary drives the rim on straight sides
  // as well as corners. Keep the 30pt optical depth independent of corner radius.
  const depth = Math.min(30, halfWidth, halfHeight)
  for (let row = 0; row < height; row++) {
    const y = (row + .5) * shape.height / height - box.y
    for (let column = 0; column < width; column++) {
      const x = (column + .5) * shape.width / width - box.x
      let bendX = 0
      let bendY = 0
      if (profile === "dock") {
        const dx = x - halfWidth
        const dy = y - halfHeight
        const rim = smoothstep(.18, 1.2, Math.hypot(dx / halfWidth, dy / halfHeight))
        const magnification = .22 + .08 * rim
        bendX = -dx * magnification
        bendY = -dy * magnification
      } else if (x >= 0 && x <= box.width && y >= 0 && y <= box.height) {
        if (profile === "lens") {
          // Sleep 3 DockLens: magnify the captured scene, increasingly toward the lip.
          const dx = x - halfWidth
          const dy = y - halfHeight
          const rim = smoothstep(.35, 1, Math.hypot(dx / halfWidth, dy / halfHeight))
          const magnification = .16 + .18 * rim
          bendX = -dx * magnification
          bendY = -dy * magnification
        } else {
          const cx = x - halfWidth
          const cy = y - halfHeight
          const r = radii[cy < 0 ? (cx < 0 ? 0 : 1) : (cx < 0 ? 3 : 2)]
          const qx = Math.abs(cx) - halfWidth + r
          const qy = Math.abs(cy) - halfHeight + r
          const nx = Math.max(qx, 0)
          const ny = Math.max(qy, 0)
          const corner = Math.hypot(nx, ny)
          const inset = r - corner - Math.min(Math.max(qx, qy), 0)
          if (inset >= 0 && inset < depth) {
            const t = 1 - inset / depth
            const bend = .7 * depth * .48 * t * t * (2 - t)
            // Blend normals at the diagonal seam of shallow corners.
            const weight = smoothstep(-1, 1, qx - qy)
            bendX = -Math.sign(cx) * bend * (corner ? nx / corner : weight)
            bendY = -Math.sign(cy) * bend * (corner ? ny / corner : 1 - weight)
          }
        }
      }
      const i = (row * width + column) * 4
      map.data[i] = 255 * (.5 + bendX / scale)
      map.data[i + 1] = 255 * (.5 + bendY / scale)
      map.data[i + 2] = 128
      map.data[i + 3] = 255
    }
  }
  context.putImageData(map, 0, 0)
  return { url: canvas.toDataURL(), scale }
}

export function createGlassRefraction(element: HTMLElement, bend = 1, profile: GlassProfile = "panel") {
  if (!supportsRefraction()) return
  const canvas = element.ownerDocument.createElement("canvas")
  const context = canvas.getContext("2d",{ willReadFrequently:true })
  if (!context) return
  const root = svg("svg")
  const filter = svg("filter")
  const image = svg("feImage")
  const field = svg("feDisplacementMap")
  const id = "meniscus-refraction-"+(++nextId)
  root.setAttribute("aria-hidden","true")
  root.setAttribute("width","0")
  root.setAttribute("height","0")
  root.style.cssText = "position:fixed;inset:0;pointer-events:none"
  filter.id = id
  filter.setAttribute("x","0%")
  filter.setAttribute("y","0%")
  filter.setAttribute("width","100%")
  filter.setAttribute("height","100%")
  filter.setAttribute("color-interpolation-filters","sRGB")
  image.setAttribute("x","0")
  image.setAttribute("y","0")
  image.setAttribute("preserveAspectRatio","none")
  image.setAttribute("result","vector")
  field.setAttribute("in","SourceGraphic")
  field.setAttribute("in2","vector")
  field.setAttribute("xChannelSelector","R")
  field.setAttribute("yChannelSelector","G")
  filter.append(image,field)
  root.append(filter)
  element.ownerDocument.body.append(root)

  let timer: ReturnType<typeof setTimeout> | undefined
  let latest: Shape | undefined
  let rendered = ""
  let lastFrame = -Infinity
  let scale = 0
  function updateStrength() {
    const intensity = Number.parseFloat(getComputedStyle(element).getPropertyValue("--meniscus-glass"))
    const amount = Number.isFinite(intensity) ? Math.max(0,Math.min(intensity,1.5)) : 1
    const lift = profile === "panel" ? 1 : Number(element.dataset.meniscusLensLift ?? 0)
    field.setAttribute("scale", String(scale * bend * amount * lift))
  }
  function draw() {
    timer = undefined
    if (!latest || !element.isConnected) return
    const { width, height, radii, panel, path } = latest
    const key = [width, height, radii?.join(":"), panel ? Object.values(panel).join(":") : path].join("|")
    if (key === rendered || width < 2 || height < 2) return
    lastFrame = performance.now()
    let shape = latest
    // Registry menus installed before the panel geometry change still pass a clip contour.
    if (path && !panel) {
      const outline = svg("path")
      outline.setAttribute("d", path)
      root.append(outline)
      const bounds = outline.getBBox()
      outline.remove()
      if (bounds.width > 0 && bounds.height > 0) shape = { ...latest, panel: bounds }
    }
    const data = displacement(canvas, context!, shape, profile)
    scale = data.scale
    image.setAttribute("width",String(width))
    image.setAttribute("height",String(height))
    image.setAttribute("href", data.url)
    element.style.setProperty("--meniscus-refraction",`url("#${id}")`)
    element.style.setProperty("--meniscus-material-blur", profile === "lens" ? "1.25px" : profile === "dock" ? "2.75px" : "6px")
    rendered = key
    updateStrength()
  }
  function update(shape: Shape) {
    latest = shape
    if (timer !== undefined) return
    const untilNext = 32-(performance.now()-lastFrame)
    if (untilNext > 0) timer = setTimeout(draw,untilNext)
    else draw()
  }

  const theme = new MutationObserver(updateStrength)
  theme.observe(element.ownerDocument.documentElement,{attributes:true,attributeFilter:["style","class"]})
  if (profile !== "panel") theme.observe(element, { attributes: true, attributeFilter: ["data-meniscus-lens-lift"] })
  const preferences = [
    matchMedia("(prefers-reduced-transparency: reduce)"),
    matchMedia("(prefers-contrast: more)"),
  ]
  preferences.forEach(preference=>preference.addEventListener("change",updateStrength))
  return {
    update,
    disconnect() {
      clearTimeout(timer)
      theme.disconnect()
      preferences.forEach(preference=>preference.removeEventListener("change",updateStrength))
      element.style.removeProperty("--meniscus-refraction")
      element.style.removeProperty("--meniscus-material-blur")
      root.remove()
    },
  }
}
