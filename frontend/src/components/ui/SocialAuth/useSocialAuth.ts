'use client'

import { useState } from 'react'
import {
  authService,
  getAuthError,
  requireAuthSuccess,
} from '@/services/auth.service'

export const useSocialAuth = () => {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const signIn = async (provider: 'google' | 'github') => {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      requireAuthSuccess(await authService.social(provider))
    } catch (error) {
      setError(getAuthError(error))
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, signIn }
}
