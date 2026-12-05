import Account from '@/components/widgets/Account/Account'
import { Suspense } from 'react'
import RequireSession from '@/components/providers/RequireSession/RequireSession'
import Dashboard from '@/components/widgets/Dashboard/Dashboard'
import DashboardSkeleton from '@/components/widgets/Dashboard/DashboardSkeleton'

export default function AccountPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <RequireSession>
        {(user) => (
          <Dashboard user={user}>
            <Account user={user} />
          </Dashboard>
        )}
      </RequireSession>
    </Suspense>
  )
}
