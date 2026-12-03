'use client'

import { useId, useState, type ComponentProps } from 'react'
import clsx from 'clsx'
import styles from './FormField.module.scss'

type Props = ComponentProps<'input'> & {
  label: string
  error?: string
  showError?: boolean
  hint?: string
}

const FormField = ({
  label,
  error,
  showError = false,
  hint,
  type = 'text',
  id,
  ...props
}: Props) => {
  const generatedId = useId()
  const fieldId = id ?? generatedId
  const [visible, setVisible] = useState(false)
  const isPassword = type === 'password'
  const visibleError = showError ? error : undefined

  return (
    <div
      className={clsx(
        styles.field,
        error && styles.invalid,
        visibleError && styles.submittedInvalid
      )}
    >
      <div className={styles.control}>
        <input
          {...props}
          id={fieldId}
          type={isPassword && visible ? 'text' : type}
          placeholder=" "
          className={clsx(styles.input, isPassword && styles.password)}
          aria-invalid={!!error}
          aria-describedby={
            visibleError || hint ? `${fieldId}-message` : undefined
          }
        />
        <label className={styles.label} htmlFor={fieldId}>
          {label}
        </label>
        {isPassword && (
          <button
            className={styles.visibility}
            type="button"
            onClick={() => setVisible(!visible)}
            aria-label={visible ? 'Скрыть пароль' : 'Показать пароль'}
            aria-pressed={visible}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z"
                stroke="currentColor"
                strokeWidth="1.8"
              />
              <circle
                cx="12"
                cy="12"
                r="2.5"
                stroke="currentColor"
                strokeWidth="1.8"
              />
              {visible && (
                <path d="m3 3 18 18" stroke="currentColor" strokeWidth="1.8" />
              )}
            </svg>
          </button>
        )}
      </div>
      {(visibleError || hint) && (
        <p
          id={`${fieldId}-message`}
          className={clsx(styles.message, visibleError && styles.error)}
          aria-live="polite"
        >
          {visibleError || hint}
        </p>
      )}
    </div>
  )
}

export default FormField
