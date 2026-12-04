import Account from '@/components/widgets/Account/Account'
import { Suspense } from 'react'
import RequireSession from '@/components/providers/RequireSession/RequireSession'
import SessionStatus from '@/components/ui/SessionStatus/SessionStatus'

export default function AccountPage() {
  return (
    <Suspense fallback={<SessionStatus />}>
      <RequireSession>{(user) => <Account user={user} />}</RequireSession>
    </Suspense>
  )
}
