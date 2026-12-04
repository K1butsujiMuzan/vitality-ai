'use client'

import Script from 'next/script'
import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type Ref,
} from 'react'
import styles from './Recaptcha.module.scss'

type CaptchaApi = {
  ready: (callback: () => void) => void
  render: (container: HTMLElement, options: Record<string, unknown>) => number
  getResponse: (id: number) => string
  reset: (id: number) => void
}
declare global {
  interface Window {
    grecaptcha?: CaptchaApi
  }
}
export type RecaptchaHandle = { token: () => string; reset: () => void }

export default function Recaptcha({
  ref,
  onVerifiedChange,
}: {
  ref: Ref<RecaptchaHandle>
  onVerifiedChange?: (verified: boolean) => void
}) {
  const container = useRef<HTMLDivElement>(null)
  const viewport = useRef<HTMLDivElement>(null)
  const widget = useRef<number | null>(null)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const key = process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY
  useImperativeHandle(
    ref,
    () => ({
      token: () => {
        const token =
          widget.current === null
            ? ''
            : window.grecaptcha?.getResponse(widget.current)
        if (!token) throw new Error('Подтвердите, что вы не робот.')
        return token
      },
      reset: () => {
        onVerifiedChange?.(false)
        setError('')
        if (widget.current !== null) window.grecaptcha?.reset(widget.current)
      },
    }),
    [onVerifiedChange]
  )
  useEffect(() => {
    const element = viewport.current
    if (!element) return
    const resize = () => {
      const scale = Math.min(1, element.clientWidth / 304)
      element.style.setProperty('--captcha-scale', String(scale))
      element.style.setProperty('--captcha-height', String(78 * scale) + 'px')
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    if (!ready || !key || !container.current) return
    let active = true
    const host = container.current
    window.grecaptcha?.ready(() => {
      if (!active) return
      const target = document.createElement('div')
      host.appendChild(target)
      widget.current = window.grecaptcha!.render(target, {
        sitekey: key,
        size: 'normal',
        'expired-callback': () => {
          if (!active) return
          onVerifiedChange?.(false)
          setError('Проверка истекла. Подтвердите, что вы не робот ещё раз.')
        },
        'error-callback': () => {
          if (!active) return
          onVerifiedChange?.(false)
          setError(
            'Не удалось загрузить проверку. Проверьте соединение и повторите попытку.'
          )
        },
        callback: () => {
          if (!active) return
          onVerifiedChange?.(true)
          setError('')
        },
      })
    })
    return () => {
      active = false
      onVerifiedChange?.(false)
      widget.current = null
      host.replaceChildren()
    }
  }, [ready, key, onVerifiedChange])
  return (
    <div className={styles.wrapper}>
      <Script
        src="https://www.google.com/recaptcha/api.js?render=explicit&hl=ru"
        onReady={() => setReady(true)}
        onError={() =>
          setError(
            'Не удалось загрузить проверку. Обновите страницу и попробуйте ещё раз.'
          )
        }
      />
      <div ref={viewport} className={styles.viewport}>
        <div ref={container} className={styles.widget} />
      </div>
      {!ready && key && !error && (
        <p className={styles.loading} role="status">
          Загрузка проверки…
        </p>
      )}
      {(!key || error) && (
        <p role="alert">
          {error || 'Проверка временно недоступна. Обратитесь в поддержку.'}
        </p>
      )}
    </div>
  )
}
