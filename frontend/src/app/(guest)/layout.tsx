import GuestHeader from '@/components/layouts/GuestHeader/GuestHeader'

type Props = {
  children: Readonly<React.ReactNode>
}

const GuestLayout = ({ children }: Props) => {
  return (
    <>
      <GuestHeader />
      {children}
    </>
  )
}

export default GuestLayout
