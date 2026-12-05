import { Suspense } from 'react'
import RequireSession from '@/components/providers/RequireSession/RequireSession'
import SessionStatus from '@/components/ui/SessionStatus/SessionStatus'
import DepartmentProfiles from '@/components/widgets/DepartmentAnalysis/DepartmentProfiles'

export default function DepartmentProfilesPage() {
  return (
    <Suspense fallback={<SessionStatus />}>
      <RequireSession>{() => <DepartmentProfiles />}</RequireSession>
    </Suspense>
  )
}
