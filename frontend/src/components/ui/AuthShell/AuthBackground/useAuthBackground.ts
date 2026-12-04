'use client'

import { useEffect, useRef } from 'react'

type Dot = {
  x: number
  y: number
  offsetX: number
  offsetY: number
  glow: number
}

export const useAuthBackground = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return

    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    let width = 0
    let height = 0
    let color = ''
    let opacity = 0.18
    let baseRadius = 1.25
    let dots: Dot[] = []
    let frame = 0
    let previousTime = 0
    let visible = true
    let bounds = canvas.getBoundingClientRect()
    let pointer: { x: number; y: number } | null = null

    const draw = (time: number) => {
      frame = 0
      if (document.hidden || !visible) return
      if (!motion.matches && time - previousTime < 1000 / 30) {
        frame = requestAnimationFrame(draw)
        return
      }
      const step = Math.min((time - previousTime) / 16.67 || 1, 3)
      previousTime = time
      context.clearRect(0, 0, width, height)
      context.fillStyle = color
      const easing = 1 - Math.pow(0.88, step)

      for (const dot of dots) {
        const dx = pointer ? dot.x - pointer.x : 0
        const dy = pointer ? dot.y - pointer.y : 0
        const distance = pointer ? Math.hypot(dx, dy) : 0
        const influence = pointer ? Math.max(0, 1 - distance / 170) : 0
        const force = influence * influence * 28
        dot.offsetX += ((dx / (distance || 1)) * force - dot.offsetX) * easing
        dot.offsetY += ((dy / (distance || 1)) * force - dot.offsetY) * easing
        dot.glow += (influence - dot.glow) * easing
        const wave = motion.matches
          ? 0
          : Math.sin(time / 1600 + dot.x / 110 + dot.y / 150)
        const x = dot.x + dot.offsetX
        const y = dot.y + dot.offsetY + wave * 2
        const radius = baseRadius + dot.glow * 2.5

        if (dot.glow > 0.02) {
          context.globalAlpha = dot.glow * 0.08
          context.beginPath()
          context.arc(x, y, radius * 4, 0, Math.PI * 2)
          context.fill()
        }
        context.globalAlpha = Math.min(
          1,
          opacity + (wave + 1) * 0.04 + dot.glow * 0.6
        )
        context.beginPath()
        context.arc(x, y, radius, 0, Math.PI * 2)
        context.fill()
      }
      context.globalAlpha = 1
      if (!motion.matches && !document.hidden && visible)
        frame = requestAnimationFrame(draw)
    }

    const refresh = () => {
      cancelAnimationFrame(frame)
      previousTime = 0
      if (!document.hidden && visible) frame = requestAnimationFrame(draw)
    }

    const resize = () => {
      bounds = canvas.getBoundingClientRect()
      width = bounds.width
      height = bounds.height
      const scale = Math.min(window.devicePixelRatio || 1, 1.5)
      canvas.width = Math.round(width * scale)
      canvas.height = Math.round(height * scale)
      context.setTransform(scale, 0, 0, scale, 0, 0)
      const spacing = Math.max(32, Math.sqrt((width * height) / 600))
      dots = []
      for (let y = spacing / 2; y < height; y += spacing) {
        for (let x = spacing / 2; x < width; x += spacing) {
          dots.push({ x, y, offsetX: 0, offsetY: 0, glow: 0 })
        }
      }
      refresh()
    }

    const updateColor = () => {
      const style = getComputedStyle(canvas)
      color = style.color
      opacity =
        Number.parseFloat(style.getPropertyValue('--dot-opacity')) || 0.18
      baseRadius =
        Number.parseFloat(style.getPropertyValue('--dot-radius')) || 1.25
      refresh()
    }
    const move = (event: PointerEvent) => {
      if (motion.matches || event.pointerType === 'touch') return
      pointer = {
        x: event.clientX - bounds.left,
        y: event.clientY - bounds.top,
      }
    }
    const leave = () => {
      pointer = null
    }
    const updateMotion = () => {
      leave()
      resize()
    }
    const updateBounds = () => {
      bounds = canvas.getBoundingClientRect()
    }
    const visibilityObserver = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      refresh()
    })
    visibilityObserver.observe(canvas)
    window.addEventListener('scroll', updateBounds, { passive: true })
    const resizeObserver = new ResizeObserver(resize)
    const themeObserver = new MutationObserver(updateColor)
    resizeObserver.observe(canvas)
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'style'],
    })
    canvas.addEventListener('pointermove', move)
    canvas.addEventListener('pointerleave', leave)
    motion.addEventListener('change', updateMotion)
    document.addEventListener('visibilitychange', refresh)
    updateColor()
    resize()

    return () => {
      cancelAnimationFrame(frame)
      resizeObserver.disconnect()
      visibilityObserver.disconnect()
      window.removeEventListener('scroll', updateBounds)
      themeObserver.disconnect()
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerleave', leave)
      motion.removeEventListener('change', updateMotion)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])

  return canvasRef
}
