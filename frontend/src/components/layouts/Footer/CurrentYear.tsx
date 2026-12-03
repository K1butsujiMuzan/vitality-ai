'use client'

import { useSyncExternalStore } from 'react'

const subscribe = (onChange: () => void) => {
  const timer = window.setInterval(onChange, 60_000)
  window.addEventListener('focus', onChange)
  return () => {
    window.clearInterval(timer)
    window.removeEventListener('focus', onChange)
  }
}

const getYear = () => new Date().getFullYear()
const getServerYear = () => null

const CurrentYear = () => {
  const year = useSyncExternalStore(subscribe, getYear, getServerYear)
  return <span>{year}</span>
}

export default CurrentYear
