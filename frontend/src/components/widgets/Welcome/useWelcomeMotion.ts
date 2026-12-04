'use client'

import { useEffect, useRef } from 'react'

export const useWelcomeMotion = () => {
  const heroRef = useRef<HTMLElement>(null)
  const pageRef = useRef<HTMLElement>(null)
  useEffect(() => {
    const hero = heroRef.current
    const page = pageRef.current
    if (!hero || !page) return
    const glow = hero.querySelector<HTMLElement>('[data-glow]')
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    let bounds = hero.getBoundingClientRect()
    let frame = 0
    let x = 0
    let y = 0
    let visible = true
    const apply = () => {
      frame = 0
      if (!glow) return
      glow.style.setProperty('--glow-x', x + 'px')
      glow.style.setProperty('--glow-y', y + 'px')
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(apply)
    }
    const enter = () => {
      bounds = hero.getBoundingClientRect()
    }
    const move = (event: PointerEvent) => {
      if (motion.matches || event.pointerType !== 'mouse') return
      x = ((event.clientX - bounds.left) / bounds.width - 0.5) * 18
      y = ((event.clientY - bounds.top) / bounds.height - 0.5) * 10
      schedule()
    }
    const leave = () => {
      x = 0
      y = 0
      schedule()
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
    hero.addEventListener('pointerenter', enter)
    hero.addEventListener('pointermove', move, { passive: true })
    hero.addEventListener('pointerleave', leave)
    window.addEventListener('resize', enter, { passive: true })
    window.addEventListener('scroll', enter, { passive: true })
    document.addEventListener('visibilitychange', update)
    motion.addEventListener('change', update)
    update()
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      hero.removeEventListener('pointerenter', enter)
      hero.removeEventListener('pointermove', move)
      hero.removeEventListener('pointerleave', leave)
      window.removeEventListener('resize', enter)
      window.removeEventListener('scroll', enter)
      document.removeEventListener('visibilitychange', update)
      motion.removeEventListener('change', update)
    }
  }, [])
  return { heroRef, pageRef }
}
