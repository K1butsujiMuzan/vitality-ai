import { z } from 'zod'

const email = z
  .string()
  .trim()
  .min(1, 'Введите почту')
  .email('Проверьте правильность написания почты')
const password = z
  .string()
  .min(8, 'Пароль должен содержать не менее 8 символов')
  .max(128, 'Пароль должен содержать не более 128 символов')
  .regex(/^\S+$/, 'Пароль не должен содержать пробелов')
const passwords = z.object({
  password,
  confirmPassword: z.string().min(1, 'Подтвердите пароль'),
})
const matchPasswords = (data: { password: string; confirmPassword: string }) =>
  data.password === data.confirmPassword
const mismatch = { message: 'Пароли не совпадают', path: ['confirmPassword'] }

export const loginSchema = z.object({ email, password })
export const resetPasswordSchema = z.object({ email })
export const newPasswordSchema = passwords.refine(matchPasswords, mismatch)
export const registerSchema = passwords
  .extend({
    name: z
      .string()
      .trim()
      .min(1, 'Введите имя')
      .max(100, 'Имя должно содержать не более 100 символов'),
    email,
    consent: z
      .boolean()
      .refine(Boolean, 'Необходимо согласие на обработку персональных данных'),
  })
  .refine(matchPasswords, mismatch)
