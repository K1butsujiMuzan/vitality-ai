import { useSyncExternalStore } from 'react'

const subscribe = () => () => {}
const clientSnapshot = () => true
const serverSnapshot = () => false

export const useIsMounted = () =>
  useSyncExternalStore(subscribe, clientSnapshot, serverSnapshot)
