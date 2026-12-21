"use client"

import { glassContact } from "@/lib/glass-contact"

import { Samples, project, rubber } from "@/lib/motion-spring"
import { limits } from "@/lib/motion-tokens"
import * as React from "react"
import { cn } from "cn"
import { cva, type VariantProps } from "class-variance-authority"
import { Tabs as Primitive } from "radix-ui"
import { clamp, follow, motionFactor, spring, useGlassFrames } from "@/lib/glass-motion"
import { useGlassSurface } from "@/lib/use-glass-surface"

const TabsContext = React.createContext<{ select: (value: string) => void } | null>(null)

function Tabs({ className, orientation = "horizontal", value, defaultValue, onValueChange, ...props }: React.ComponentProps<typeof Primitive.Root>) {
  const [local, setLocal] = React.useState(defaultValue)
  const select = (next: string) => {
    if (next === (value ?? local)) return
    if (value === undefined) setLocal(next)
    onValueChange?.(next)
  }
  return (
    <TabsContext.Provider value={{ select }}>
      <Primitive.Root orientation={orientation} value={value ?? local} onValueChange={select}
        data-slot="tabs" data-orientation={orientation}
        className={cn("group/tabs flex gap-3 data-horizontal:flex-col",className)} {...props} />
    </TabsContext.Provider>
  )
}

const tabsListVariants = cva("meniscus-tabs-list",{
  variants: { variant: { default: "meniscus-tab-tray", dock: "meniscus-tab-tray meniscus-tab-dock", line: "meniscus-tab-line" } },
  defaultVariants: { variant: "default" },
})

function dockContour(span: number, depth: number, position: number, reach: number, lift: number, vertical: boolean) {
  // Match the overscan on both the tray material and its SVG rim.
  const inset = 8
  const edge = .4
  const end = span - edge
  const base = depth - edge
  const radius = Math.min(span, depth) / 2 - edge
  const start = edge + radius
  const finish = end - radius
  const sweep = vertical ? 0 : 1
  const center = clamp(position, start, finish)
  const first = Math.max(start, center - reach)
  const last = Math.min(finish, center + reach)
  const bulge = Math.min(4.5, depth * .08) * lift
  const point = (x: number, y: number) => vertical
    ? `${(y + inset).toFixed(2)} ${(x + inset).toFixed(2)}`
    : `${(x + inset).toFixed(2)} ${(y + inset).toFixed(2)}`
  const bow = (from: number, to: number, y: number, amount: number) =>
    `L ${point(from, y)} C ${point((from + center) / 2, y)} ${point((from + center) / 2, y + amount)} ${point(center, y + amount)}
     C ${point((to + center) / 2, y + amount)} ${point((to + center) / 2, y)} ${point(to, y)}`

  return `M ${point(start, edge)} ${bow(first, last, edge, -bulge)} L ${point(finish, edge)}
    A ${radius} ${radius} 0 0 ${sweep} ${point(end, edge + radius)} L ${point(end, base - radius)}
    A ${radius} ${radius} 0 0 ${sweep} ${point(finish, base)}
    ${bow(last, first, base, bulge)} L ${point(start, base)}
    A ${radius} ${radius} 0 0 ${sweep} ${point(edge, base - radius)} L ${point(edge, edge + radius)}
    A ${radius} ${radius} 0 0 ${sweep} ${point(start, edge)} Z`.replace(/\s+/g, " ")
}

function TabsList({
  className, variant = "default", children, ref, asChild,
  onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onLostPointerCapture, onPointerLeave, ...props
}: React.ComponentProps<typeof Primitive.List> & VariantProps<typeof tabsListVariants>) {
  const node = React.useRef<HTMLDivElement>(null)
  const lens = React.useRef<HTMLSpanElement>(null)
  const sample = React.useRef<HTMLSpanElement>(null)
  const rim = React.useRef<SVGPathElement>(null)
  const dock = variant === "dock"
  const hasLens = variant === "default" || dock
  const lensSurface = useGlassSurface(dock ? sample : lens, dock ? 1.18 : 1, false, dock ? "dock" : "lens")
  const geometry = React.useRef<{ vertical: boolean; width: number; height: number; span: number; depth: number } | null>(null)
  const active = React.useContext(TabsContext)
  const [springs] = React.useState(() => [spring(0),spring(0,"thumb"),spring(0)])
  const [position,lift,cross] = springs
  const drag = React.useRef<{ id: number; start: number; offset: number; samples: Samples; moved: boolean } | null>(null)
  React.useImperativeHandle(ref, () => node.current!, [])

  function paint() {
    const thumb = lens.current
    const rect = geometry.current
    if (!thumb || !rect) return
    const held = clamp(lift.value)
    const growX = rect.width * (dock ? .21 : .14) * held
    const growY = rect.height * (dock ? .24 : .19) * held
    const axisLength = rect.vertical ? rect.height : rect.width
    const inside = clamp(position.value, 0, Math.max(0,rect.span-axisLength))
    const offset = drag.current ? position.value : inside+rubber(position.value-inside, Math.max(1,rect.height/3))
    const x = rect.vertical ? cross.value : offset
    const y = rect.vertical ? offset : cross.value
    const strength = held.toFixed(2)
    const opticalLayer = sample.current ?? thumb
    if (opticalLayer.dataset.meniscusLensLift !== strength) {
      opticalLayer.dataset.meniscusLensLift = strength
      thumb.style.setProperty("--meniscus-lens-rim", strength)
    }
    const stretch = limits.stretch * clamp(Math.abs(position.velocity) / (Math.max(1,rect.width) * position.omega))
    const sx = 1 + 2 * growX / Math.max(1,rect.width) + (rect.vertical ? 0 : stretch)
    const sy = 1 + 2 * growY / Math.max(1,rect.height) + (rect.vertical ? stretch : 0)
    thumb.style.transform = `translate(${x}px,${y}px) scale(${sx},${sy})`
    thumb.style.visibility = "visible"
    if (dock && rect.span > 1 && rect.depth > 1) {
      const size = rect.vertical ? rect.height : rect.width
      const shape = dockContour(rect.span, rect.depth, offset + size / 2, size * .78, held, rect.vertical)
      rim.current?.setAttribute("d", shape)
      node.current?.style.setProperty("--meniscus-dock-contour", `path("${shape}")`)
    }
  }
  const invalidate = useGlassFrames(node, springs, paint)

  function align() {
    const list = node.current
    if (!list || drag.current) return
    const selected = list.querySelector<HTMLElement>('[role="tab"][data-state="active"]')
    if (!selected) {
      if (lens.current) lens.current.style.visibility = "hidden"
      geometry.current = null
      return
    }
    const vertical = list.dataset.orientation === "vertical"
    const next = vertical ? selected.offsetTop : selected.offsetLeft
    const nextCross = vertical ? selected.offsetLeft : selected.offsetTop
    if (!geometry.current) {
      follow(position,next)
      follow(cross,nextCross)
    }
    geometry.current = {
      vertical,
      width: selected.offsetWidth,
      height: selected.offsetHeight,
      span: vertical ? list.clientHeight : list.clientWidth,
      depth: vertical ? list.clientWidth : list.clientHeight,
    }
    if (lens.current) {
      lens.current.style.width = geometry.current.width + "px"
      lens.current.style.height = geometry.current.height + "px"
      lens.current.style.transformOrigin = "center"
    }
    position.target = next
    cross.target = nextCross
    paint()
    invalidate()
  }

  React.useLayoutEffect(() => {
    const list = node.current
    if (!list || !hasLens) return
    const resize = new ResizeObserver(align)
    const observe = () => {
      resize.disconnect()
      resize.observe(list)
      list.querySelectorAll("[role=tab]").forEach(tab => resize.observe(tab))
      align()
    }
    const mutation = new MutationObserver(observe)
    mutation.observe(list,{ subtree:true, childList:true, attributes:true, attributeFilter:["data-state","data-orientation"] })
    observe()
    return () => {
      resize.disconnect()
      mutation.disconnect()
      if (dock) list.style.removeProperty("--meniscus-dock-contour")
    }
  }, [hasLens, dock])

  const coordinate = (e: React.PointerEvent) => geometry.current?.vertical ? e.clientY : e.clientX

  function release(e: React.PointerEvent, commit: boolean) {
    const action = drag.current
    const rect = geometry.current
    if (!action || action.id !== e.pointerId) return
    drag.current = null
    lift.target = 0
    if (commit && action.moved && rect) {
      const midpoint = position.value + (rect.vertical ? rect.height : rect.width)/2
      action.samples.add(e)
      const velocity = action.samples.velocity()[rect.vertical ? 1 : 0]
      const projected = project(midpoint, velocity)
      const list = node.current!
      const listBounds = list.getBoundingClientRect()
      const pointerCross = rect.vertical ? e.clientX-listBounds.left : e.clientY-listBounds.top
      const tabs = Array.from(list.querySelectorAll<HTMLElement>('[role="tab"]:not([disabled])'))
      const distance = (tab: HTMLElement) => {
        const centerX = tab.offsetLeft + tab.offsetWidth/2
        const centerY = tab.offsetTop + tab.offsetHeight/2
        return rect.vertical ? Math.hypot(pointerCross-centerX,projected-centerY) : Math.hypot(projected-centerX,pointerCross-centerY)
      }
      const selected = tabs.sort((a,b)=>distance(a)-distance(b))[0]
      if (selected?.dataset.value) {
        position.velocity = velocity
        active?.select(selected.dataset.value)
        requestAnimationFrame(() => selected.focus({preventScroll:true}))
      }
    }
    align()
    invalidate()
  }

  const optics = hasLens && <>
    {dock && <svg className="meniscus-tab-dock-rim" aria-hidden="true" focusable="false">
      <path ref={rim}/>
    </svg>}
    <span aria-hidden ref={dock ? lens : lensSurface} className="meniscus-tab-lens">
      {dock && <span ref={lensSurface} className="meniscus-tab-sample"/>}
    </span>
  </>
  const child = React.isValidElement<{children?: React.ReactNode}>(children) ? children : null
  return (
    <Primitive.List
      {...props} asChild={asChild && !!child} ref={node} data-slot="tabs-list" data-variant={variant} className={cn(tabsListVariants({variant}),className)}
      onPointerDown={e => {
        onPointerDown?.(e)
        if (e.defaultPrevented || !hasLens || e.button !== 0 || !e.isPrimary || !geometry.current) return
        const selected = (e.target as HTMLElement).closest('[role="tab"][data-state="active"]')
        if (!selected) return
        const axis = coordinate(e)
        drag.current = { id:e.pointerId,start:axis,offset:position.value,samples:new Samples(),moved:false }
        drag.current.samples.add(e)
        lift.target = motionFactor(e.currentTarget) ? 1 : 0
        if (!lift.value) lift.step(limits.firstStep)
        paint()
        invalidate()
      }}
      onPointerMove={e => {
        onPointerMove?.(e)
        const action = drag.current
        const rect = geometry.current
        if (e.defaultPrevented || !action || !rect || action.id !== e.pointerId) return
        const axis = coordinate(e)
        if (!action.moved && Math.abs(axis-action.start) <= limits.slop) return
        if (!action.moved) e.currentTarget.setPointerCapture(e.pointerId)
        action.moved = true
        const span = rect.vertical ? e.currentTarget.clientHeight-rect.height : e.currentTarget.clientWidth-rect.width
        const inset = dock ? 4 : 2
        const desired = action.offset+axis-action.start
        const value = clamp(desired,inset,Math.max(inset,span-inset))
        follow(position,value+rubber(desired-value, Math.max(inset,rect.height/3)))
        action.samples.add(e)
        paint()
      }}
      onPointerUp={e => { onPointerUp?.(e); release(e,!e.defaultPrevented) }}
      onPointerCancel={e => { onPointerCancel?.(e); release(e,false) }}
      onLostPointerCapture={e => { onLostPointerCapture?.(e); release(e,false) }}
      onPointerLeave={e => {
        onPointerLeave?.(e)
        if (drag.current && !drag.current.moved) { drag.current = null; lift.target = 0; align() }
      }}
    >
      {asChild && child
        ? React.cloneElement(child, undefined, <>{optics}{child.props.children}</>)
        : <>{optics}{children}</>}
    </Primitive.List>
  )
}

function TabsTrigger({ className, value, ...props }: React.ComponentProps<typeof Primitive.Trigger>) {
  return <Primitive.Trigger {...glassContact} data-slot="tabs-trigger" data-value={value} value={value}
    className={cn("meniscus-tabs-trigger disabled:opacity-50",className)} {...props} />
}

function TabsContent({ className, ...props }: React.ComponentProps<typeof Primitive.Content>) {
  return <Primitive.Content data-slot="tabs-content" className={cn("flex-1 text-sm outline-none",className)} {...props} />
}

export { Tabs, TabsList, TabsTrigger, TabsContent, tabsListVariants }
