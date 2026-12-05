import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
}

const easeOutCubic = (k: number) => 1 - (1 - k) ** 3

/**
 * Tween a number towards `target` (ease-out). The first render starts from `from`,
 * later changes animate from the currently displayed value.
 */
export function useAnimatedNumber(target: number, duration = 700, from = 0): number {
  const [value, setValue] = useState(() => (prefersReducedMotion() ? target : from))
  const current = useRef(value)
  useEffect(() => {
    if (prefersReducedMotion() || !Number.isFinite(target)) {
      current.current = target
      setValue(target)
      return
    }
    const start = performance.now()
    const begin = current.current
    let raf = 0
    const tick = (now: number) => {
      const k = Math.min(1, (now - start) / duration)
      const v = begin + (target - begin) * easeOutCubic(k)
      current.current = v
      setValue(v)
      if (k < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, duration])
  return value
}

/** Like useAnimatedNumber for compass angles: always turns the short way round. Result is 0–360. */
export function useAnimatedAngle(target: number, duration = 450): number {
  const [value, setValue] = useState(target)
  const current = useRef(target)
  useEffect(() => {
    const begin = current.current
    const delta = ((((target - begin) % 360) + 540) % 360) - 180
    if (prefersReducedMotion() || Math.abs(delta) < 0.01) {
      current.current = target
      setValue(target)
      return
    }
    const start = performance.now()
    let raf = 0
    const tick = (now: number) => {
      const k = Math.min(1, (now - start) / duration)
      const v = (((begin + delta * easeOutCubic(k)) % 360) + 360) % 360
      current.current = v
      setValue(v)
      if (k < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, duration])
  return value
}

/** Counts up to a whole number, e.g. statistics on the Progress tab. */
export function CountUp({ value, duration = 900 }: { value: number; duration?: number }) {
  return Math.round(useAnimatedNumber(value, duration))
}

/** True once the component has painted — handy for transitions that should run on mount. */
export function useMounted(): boolean {
  const [m, setM] = useState(false)
  useEffect(() => {
    const id = requestAnimationFrame(() => setM(true))
    return () => cancelAnimationFrame(id)
  }, [])
  return m
}

type ViewTransitionDoc = Document & {
  startViewTransition?: (cb: () => void) => { ready: Promise<void> }
}

/**
 * Run a theme change with a circular reveal expanding from (x, y), using the View Transitions API
 * (Android System WebView 111+). Falls back to an instant change.
 */
export function revealThemeChange(x: number, y: number, apply: () => void): void {
  const doc = document as ViewTransitionDoc
  if (!doc.startViewTransition || prefersReducedMotion()) {
    apply()
    return
  }
  const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y))
  const t = doc.startViewTransition(() => flushSync(apply))
  t.ready
    .then(() => {
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        { duration: 520, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', pseudoElement: '::view-transition-new(root)' },
      )
    })
    .catch(() => undefined)
}

/** True while the media query matches; updates on rotation / resize. */
export function useMediaQuery(query: string): boolean {
  const get = () => typeof window !== 'undefined' && window.matchMedia?.(query).matches === true
  const [match, setMatch] = useState(get)
  useEffect(() => {
    const mq = window.matchMedia?.(query)
    if (!mq) return
    const on = () => setMatch(mq.matches)
    on()
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [query])
  return match
}

/** The `land:` breakpoint used throughout the layout. */
export const LANDSCAPE_QUERY = '(orientation: landscape) and (min-width: 768px)'
