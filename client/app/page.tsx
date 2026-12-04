"use client";

import { useRef, useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";
import { getAuthError } from "@/lib/auth-errors";
import Recaptcha, { type RecaptchaHandle } from '@/components/Recaptcha/Recaptcha';
import AccountDashboard from "./account/AccountDashboard";

export default function Home() {
  const captcha = useRef<RecaptchaHandle>(null);
  const [mode, setMode] = useState<"sign-in" | "sign-up">("sign-in");

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState<"error" | "success">("error");
  const [loading, setLoading] = useState(false);

  const { data: session, isPending } = authClient.useSession();

  function showMessage(text: string, type: "error" | "success" = "error") {
    setMessage(text);
    setMessageType(type);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setMessage("");
    setLoading(true);

    try {
      const options = { headers: { 'x-recaptcha-token': captcha.current!.token() } };
      if (mode === "sign-up") {
        const result = await authClient.signUp.email({
          name,
          email,
          password,
        }, options);

        if (result.error) {
          showMessage(getAuthError(result.error));
          return;
        }

        showMessage("Регистрация прошла успешно!", "success");
        setPassword("");
        return;
      }

      const result = await authClient.signIn.email({
        email,
        password,
      }, options);

      if (result.error) {
        showMessage(getAuthError(result.error));
        return;
      }

      if (result.data && 'twoFactorRedirect' in result.data && result.data.twoFactorRedirect) {
        showMessage('Вход в этот аккаунт требует дополнительного подтверждения. Обратитесь в поддержку.');
        return;
      }
      showMessage("Вы успешно вошли!", "success");
      setPassword("");
    } catch (error) {
      showMessage(getAuthError(error));
    } finally {
      captcha.current?.reset();
      setLoading(false);
    }
  }

  async function handleSocialSignIn(provider: "google" | "github") {
    setMessage("");
    setLoading(true);

    try {
      const result = await authClient.signIn.social({
        provider,
        callbackURL: window.location.origin,
      });

      if (result.error) {
        showMessage(getAuthError(result.error));
      }
    } catch {
      showMessage("Не удалось выполнить вход");
    } finally {
      setLoading(false);
    }
  }

  if (isPending) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50">
        <p className="text-sm text-slate-500">Загрузка...</p>
      </main>
    );
  }

  if (session?.user) {
    return (
      <AccountDashboard
        user={{
          name: session.user.name,
          email: session.user.email,
        }}
      />
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 px-4 py-10">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-xl shadow-slate-200/50">
        <div className="mb-8">
          <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-xl bg-violet-100 text-violet-700">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="25"
              height="25"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 2 4 5v6c0 5 3.4 8.5 8 11 4.6-2.5 8-6 8-11V5l-8-3Z" />
              <path d="m9 12 2 2 4-4" />
            </svg>
          </div>

          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {mode === "sign-in" ? "С возвращением!" : "Создать аккаунт"}
          </h1>

          <p className="mt-2 text-sm text-slate-500">
            {mode === "sign-in"
              ? "Войдите, чтобы продолжить работу."
              : "Зарегистрируйтесь, чтобы начать работу."}
          </p>
        </div>

        
        <div className="mb-6 grid grid-cols-2 rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => {
              setMode("sign-in");
              setMessage("");
            }}
            className={`rounded-lg py-2.5 text-sm font-semibold transition ${
              mode === "sign-in"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-500 hover:text-slate-700"
            }`}
          >
            Вход
          </button>

          <button
            type="button"
            onClick={() => {
              setMode("sign-up");
              setMessage("");
            }}
            className={`rounded-lg py-2.5 text-sm font-semibold transition ${
              mode === "sign-up"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-500 hover:text-slate-700"
            }`}
          >
            Регистрация
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === "sign-up" && (
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                Имя
              </label>

              <input
                type="text"
                placeholder="Ваше имя"
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
                autoComplete="name"
                className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-violet-500 focus:ring-4 focus:ring-violet-100"
              />
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              Email
            </label>

            <input
              type="email"
              placeholder="example@mail.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
              autoComplete="email"
              className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-violet-500 focus:ring-4 focus:ring-violet-100"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              Пароль
            </label>

            <input
              type="password"
              placeholder="Не менее 8 символов"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              minLength={8}
              autoComplete={
                mode === "sign-in" ? "current-password" : "new-password"
              }
              className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-violet-500 focus:ring-4 focus:ring-violet-100"
            />
          </div>

          <Recaptcha ref={captcha} />
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-violet-600 px-4 py-3.5 text-sm font-semibold text-white transition hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading
              ? "Подождите..."
              : mode === "sign-up"
                ? "Зарегистрироваться"
                : "Войти"}
          </button>
        </form>

        <div className="my-6 flex items-center gap-3">
          <div className="h-px flex-1 bg-slate-200" />
          <span className="text-xs font-medium uppercase tracking-wider text-slate-400">
            или
          </span>
          <div className="h-px flex-1 bg-slate-200" />
        </div>

        
        <div className="space-y-3">
          <button
            type="button"
            disabled={loading}
            onClick={() => handleSocialSignIn("google")}
            className="flex w-full items-center justify-center gap-3 rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
          >
            <svg width="19" height="19" viewBox="0 0 48 48">
              <path
                fill="#EA4335"
                d="M24 9.5c3.5 0 6.6 1.2 9 3.5l6.7-6.7C35.6 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.3l7.8 6.1C12.3 13.8 17.7 9.5 24 9.5Z"
              />
              <path
                fill="#4285F4"
                d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.8-2.1 5.2-4.5 6.8l7.2 5.6c4.2-3.9 7-9.7 7-16.9Z"
              />
              <path
                fill="#FBBC05"
                d="M10.4 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.8-6.1C.9 17 .0 20.4 0 24s.9 7 2.6 10.7l7.8-6.1Z"
              />
              <path
                fill="#34A853"
                d="M24 48c6.3 0 11.6-2.1 15.1-5.8l-7.2-5.6c-2 1.3-4.5 2-7.9 2-6.3 0-11.7-4.3-13.6-10.1l-7.8 6.1C6.5 42.6 14.6 48 24 48Z"
              />
            </svg>
            Продолжить с Google
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={() => handleSocialSignIn("github")}
            className="flex w-full items-center justify-center gap-3 rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
          >
            <svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 .8a11.2 11.2 0 0 0-3.54 21.82c.56.1.76-.24.76-.54v-2.1c-3.1.67-3.76-1.32-3.76-1.32-.5-1.3-1.24-1.64-1.24-1.64-1.02-.7.08-.69.08-.69 1.13.08 1.72 1.16 1.72 1.16 1 .1.78 2.4 3.55 1.7.1-.73.39-1.22.7-1.5-2.47-.28-5.06-1.24-5.06-5.52 0-1.22.44-2.22 1.16-3-.12-.29-.5-1.43.11-2.98 0 0 .95-.3 3.08 1.15a10.7 10.7 0 0 1 5.6 0c2.13-1.45 3.08-1.15 3.08-1.15.61 1.55.23 2.69.11 2.98.72.78 1.16 1.78 1.16 3 0 4.3-2.6 5.23-5.08 5.5.4.35.75 1.03.75 2.08v3.08c0 .3.2.65.77.54A11.2 11.2 0 0 0 12 .8Z" />
            </svg>
            Продолжить с GitHub
          </button>
        </div>

        {message && (
          <p
            role="alert"
            className={`mt-5 rounded-xl px-4 py-3 text-sm ${
              messageType === "success"
                ? "bg-green-50 text-green-700"
                : "bg-red-50 text-red-600"
            }`}
          >
            {message}
          </p>
        )}

        <p className="mt-8 text-center text-xs leading-5 text-slate-400">
          Продолжая, вы соглашаетесь с условиями использования сервиса.
        </p>
      </section>
    </main>
  );
}
