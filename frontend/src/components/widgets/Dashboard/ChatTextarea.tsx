'use client'

import { useEffect, useState, type ComponentProps } from 'react'

const prompts = [
  'Задайте вопрос или опишите задачу...',
  'Опишите документ, который нужно подготовить...',
  'Что необходимо проверить?',
  'Какой документ нужно проанализировать?',
  'Опишите задачу своими словами...',
  'С чего начнём?',
]

export default function ChatTextarea({
  animatePlaceholder,
  value,
  ...props
}: ComponentProps<'textarea'> & { animatePlaceholder: boolean }) {
  const [placeholder, setPlaceholder] = useState(prompts[0])

  useEffect(() => {
    if (!animatePlaceholder || value) return
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    let timer: ReturnType<typeof setTimeout>
    let index = 0
    let length = prompts[0].length
    let deleting = true

    function tick() {
      length += deleting ? -1 : 1
      setPlaceholder(prompts[index].slice(0, length))
      if (length === 0) {
        index = (index + 1) % prompts.length
        deleting = false
        timer = setTimeout(tick, 300)
      } else if (length === prompts[index].length) {
        deleting = true
        timer = setTimeout(tick, 2100)
      } else {
        timer = setTimeout(tick, deleting ? 30 : 55)
      }
    }

    function update() {
      clearTimeout(timer)
      if (motion.matches) setPlaceholder(prompts[0])
      else if (!document.hidden) timer = setTimeout(tick, 1800)
    }

    update()
    motion.addEventListener('change', update)
    document.addEventListener('visibilitychange', update)
    return () => {
      clearTimeout(timer)
      motion.removeEventListener('change', update)
      document.removeEventListener('visibilitychange', update)
    }
  }, [animatePlaceholder, value])

  return (
    <textarea
      {...props}
      value={value}
      placeholder={animatePlaceholder ? placeholder : prompts[0]}
    />
  )
}
