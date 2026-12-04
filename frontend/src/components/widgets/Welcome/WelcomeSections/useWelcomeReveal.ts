'use client'

import { useEffect, useRef } from 'react'

export const useWelcomeReveal = () => {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const root = ref.current
    if (!root) return
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const elements = root.querySelectorAll<HTMLElement>('[data-reveal]')
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          const element = entry.target as HTMLElement
          element.dataset.reveal = 'visible'
          observer.unobserve(element)
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -24px 0px' }
    )
    const show = () => {
      observer.disconnect()
      for (const element of elements) element.dataset.reveal = 'shown'
    }
    if (motion.matches) show()
    else {
      for (const element of elements) {
        if (element.getBoundingClientRect().top < window.innerHeight - 24) {
          element.dataset.reveal = 'shown'
        } else {
          element.dataset.reveal = 'pending'
          observer.observe(element)
        }
      }
    }
    motion.addEventListener('change', show)
    return () => {
      observer.disconnect()
      motion.removeEventListener('change', show)
    }
  }, [])

  return ref
}
