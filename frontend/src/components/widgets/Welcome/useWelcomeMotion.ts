'use client'

import { useEffect, useRef } from 'react'

export const useWelcomeMotion = () => {
  const heroRef = useRef<HTMLElement>(null)
  const pageRef = useRef<HTMLElement>(null)
  useEffect(() => {
    const hero = heroRef.current
    const page = pageRef.current
    if (!hero || !page) return
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    let visible = true
    const move = (event: PointerEvent) => {
      if (motion.matches || event.pointerType !== 'mouse') return
      const bounds = hero.getBoundingClientRect()
      const fraction = (event.clientX - bounds.left) / bounds.width
      hero.dataset.pointer =
        fraction < 0.4 ? 'left' : fraction > 0.6 ? 'right' : 'center'
    }
    const leave = () => {
      hero.dataset.pointer = 'center'
    }
    const update = () => {
      const running = !document.hidden && !motion.matches
      page.dataset.motion = running ? 'running' : 'paused'
      hero.dataset.motion = running && visible ? 'running' : 'paused'
      if (!running) leave()
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      update()
    })
    observer.observe(hero)
    hero.addEventListener('pointermove', move, { passive: true })
    hero.addEventListener('pointerleave', leave)
    document.addEventListener('visibilitychange', update)
    motion.addEventListener('change', update)
    update()
    return () => {
      observer.disconnect()
      hero.removeEventListener('pointermove', move)
      hero.removeEventListener('pointerleave', leave)
      document.removeEventListener('visibilitychange', update)
      motion.removeEventListener('change', update)
    }
  }, [])
  return { heroRef, pageRef }
}
