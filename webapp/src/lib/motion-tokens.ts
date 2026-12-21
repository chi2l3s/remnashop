export const tokens = {
  press: [0.2, 0],
  release: [0.45, 0.4],
  toggle: [0.4, 0.25],
  "present-alert": [0.5, 0.3],
  dismiss: [0.28, 0],
  "present-sheet": [0.5, 0.15],
  settle: [0.45, 0],
  "present-menu": [0.4, 0.2],
  thumb: [0.3, 0.15],
  fade: [0.19, 0],
  shade: [0.26, 0],
  light: [0.26, 0.12],
  ripple: [0.2, 0.69]
}
export const limits = {
  position: 0.001,
  velocity: 0.01,
  frame: 1 / 30,
  sampleMs: 100,
  capacity: 64,
  projection: 0.16,
  elasticity: 0.55,
  slop: 5,
  hold: 0.43,
  press: 0.96,
  alert: 0.85,
  menu: 0.6,
  exit: 0.95,
  stretch: 0.09,
  travel: 22,
  thumbW: 58 / 38,
  thumbH: 38 / 24,
  sheetStops: [0, 0.5, 1],
  reduced: 0.48,
  tolerance: 0.15,
  firstStep: 1 / 240
}
export const reduced = () => globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false
export type MotionToken = keyof typeof tokens
export type Curve = MotionToken | { duration: number; bounce: number }
export function parameters(token: Curve, element?: Element) {
  let [duration, bounce] = typeof token === "string" ? tokens[token] : [token.duration, token.bounce]
  if (element && typeof token === "string") {
    const css = getComputedStyle(element)
    const read = (key: string) => parseFloat(css.getPropertyValue("--spring-" + token + "-" + key))
    if (read("duration") > 0) duration = read("duration")
    if (Number.isFinite(read("bounce"))) bounce = read("bounce")
  }
  if (!(duration > 0 && bounce < 1)) throw new RangeError("Invalid spring parameters")
  const preference = element?.closest<HTMLElement>("[data-meniscus-motion]")?.dataset.meniscusMotion
  return preference === "reduce" || preference === "off" || (preference !== "full" && reduced())
    ? { duration: duration * limits.reduced, bounce: 0 }
    : { duration, bounce }
}
