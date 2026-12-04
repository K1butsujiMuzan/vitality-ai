import GuestHeader from '@/components/layouts/GuestHeader/GuestHeader'
import Footer from '@/components/layouts/Footer/Footer'

type Props = {
  children: Readonly<React.ReactNode>
}

const GuestLayout = ({ children }: Props) => {
  return (
    <>
      <GuestHeader />
      {children}
      <Footer />
    </>
  )
}

export default GuestLayout
