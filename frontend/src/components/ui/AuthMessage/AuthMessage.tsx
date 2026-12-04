import styles from './AuthMessage.module.scss'

const AuthMessage = ({
  message,
  error = false,
}: {
  message?: string
  error?: boolean
}) =>
  message ? (
    <p
      className={error ? styles.error : styles.message}
      role={error ? 'alert' : 'status'}
    >
      {message}
    </p>
  ) : null

export default AuthMessage
