import Dashboard from '@/components/widgets/Dashboard/Dashboard'
import { Suspense } from 'react'
import RequireSession from '@/components/providers/RequireSession/RequireSession'
import SessionStatus from '@/components/ui/SessionStatus/SessionStatus'

export default function MainPage() {
  return (
    <Suspense fallback={<SessionStatus />}>
      <RequireSession>{(user) => <Dashboard user={user} />}</RequireSession>
    </Suspense>
  )
}
