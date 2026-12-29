import { useEffect, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import { ThemeToggle } from '../components/ThemeToggle'
import { useAuth } from '../context/AuthContext'
import type { HealthResponse } from '../types/api'

type AuthMode = 'login' | 'register'

const DEMO_ACCOUNTS = [
  { name: 'Alice', email: 'alice@demo.test' },
  { name: 'Bob', email: 'bob@demo.test' },
  { name: 'Carol', email: 'carol@demo.test' },
] as const

const DEMO_PASSWORD = 'DemoPass123'

interface PasswordRule {
  label: string
  met: boolean
}

function getPasswordRules(password: string): PasswordRule[] {
  return [
    { label: 'At least 8 characters', met: password.length >= 8 },
    { label: 'One uppercase letter', met: /[A-Z]/.test(password) },
    { label: 'One lowercase letter', met: /[a-z]/.test(password) },
    { label: 'One number', met: /\d/.test(password) },
  ]
}

export function LoginPage({ initialMode = 'login' }: { initialMode?: AuthMode }) {
  const { user, loading: authLoading, login, register } = useAuth()
  const navigate = useNavigate()

  const [mode, setMode] = useState<AuthMode>(initialMode)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [health, setHealth] = useState<HealthResponse | null>(null)
  const [healthError, setHealthError] = useState<string | null>(null)

  useEffect(() => {
    setMode(initialMode)
  }, [initialMode])

  useEffect(() => {
    document.title = mode === 'login' ? 'Sign in — DocShare' : 'Create account — DocShare'
  }, [mode])

  useEffect(() => {
    api
      .health()
      .then((res) => setHealth(res))
      .catch((err: unknown) =>
        setHealthError(err instanceof Error ? err.message : 'API unavailable'),
      )
  }, [])

  if (authLoading) {
    return (
      <main className="min-h-screen bg-slate-50 flex items-center justify-center p-6 dark:bg-slate-950">
        <div className="text-sm text-slate-500 dark:text-slate-400">Checking session…</div>
      </main>
    )
  }

  if (user) {
    return <Navigate to="/" replace />
  }

  const passwordRules = getPasswordRules(password)
  const allPasswordRulesMet = passwordRules.every((rule) => rule.met)

  function switchMode(nextMode: AuthMode) {
    setMode(nextMode)
    setError(null)
    setPassword('')
    setConfirmPassword('')
  }

  function fillDemoAccount(demoEmail: string) {
    setMode('login')
    setEmail(demoEmail)
    setPassword(DEMO_PASSWORD)
    setError(null)
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)

    const trimmedEmail = email.trim()
    if (!trimmedEmail) {
      setError('Please enter your email address.')
      return
    }

    if (mode === 'register') {
      if (!name.trim()) {
        setError('Please enter your name.')
        return
      }
      if (!allPasswordRulesMet) {
        setError('Please meet all password requirements before creating your account.')
        return
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.')
        return
      }
    } else if (!password) {
      setError('Please enter your password.')
      return
    }

    setSubmitting(true)
    try {
      if (mode === 'login') {
        await login(trimmedEmail, password)
      } else {
        await register(name.trim(), trimmedEmail, password)
      }
      navigate('/', { replace: true })
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Authentication failed.')
      setSubmitting(false)
    }
  }

  return (
    <main className="relative min-h-screen bg-slate-50 flex flex-col items-center justify-center px-4 py-12 dark:bg-slate-950">
      <div className="absolute right-4 top-4 sm:right-6 sm:top-6">
        <ThemeToggle />
      </div>

      <div className="w-full max-w-md">
        <div className="text-center mb-7">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-blue-600 text-lg font-bold text-white shadow-sm">
            D
          </div>
          <h1 className="mt-4 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            {mode === 'login' ? 'Sign in to DocShare' : 'Create your DocShare account'}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            {mode === 'login'
              ? 'Access your documents and shared drafts securely.'
              : 'Sign up with a strong password to start collaborating.'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div
            role="tablist"
            aria-label="Authentication mode"
            className="grid grid-cols-2 rounded-lg bg-slate-100 p-1 text-sm font-medium dark:bg-slate-800"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              onClick={() => switchMode('login')}
              className={`rounded-md py-1.5 transition cursor-pointer ${
                mode === 'login'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-50'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              onClick={() => switchMode('register')}
              className={`rounded-md py-1.5 transition cursor-pointer ${
                mode === 'register'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-50'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              Create account
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300"
            >
              {error}
            </div>
          )}

          <form onSubmit={(event) => void handleSubmit(event)} className="mt-5 space-y-4" noValidate>
            {mode === 'register' && (
              <div>
                <label
                  htmlFor="auth-name"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Full name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  autoComplete="name"
                  maxLength={120}
                  value={name}
                  disabled={submitting}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Alex Rivera"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Email address
              </label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                value={email}
                disabled={submitting}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="alice@demo.test"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label
                  htmlFor="auth-password"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer dark:text-blue-400 dark:hover:text-blue-300"
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                disabled={submitting}
                onChange={(event) => setPassword(event.target.value)}
                placeholder={mode === 'login' ? 'Enter your password' : 'Create a strong password'}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
              />

              {mode === 'register' && (
                <ul className="mt-2.5 grid grid-cols-2 gap-1.5 text-xs">
                  {passwordRules.map((rule) => (
                    <li
                      key={rule.label}
                      className={`flex items-center gap-1.5 ${
                        rule.met
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          rule.met
                            ? 'bg-emerald-500 dark:bg-emerald-400'
                            : 'bg-slate-300 dark:bg-slate-600'
                        }`}
                      />
                      {rule.label}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {mode === 'register' && (
              <div>
                <label
                  htmlFor="auth-confirm-password"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Confirm password
                </label>
                <input
                  id="auth-confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmPassword}
                  disabled={submitting}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  placeholder="Re-enter your password"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-1 disabled:opacity-60 cursor-pointer dark:focus:ring-offset-slate-900"
            >
              {submitting
                ? mode === 'login'
                  ? 'Signing in…'
                  : 'Creating account…'
                : mode === 'login'
                  ? 'Sign in'
                  : 'Create account'}
            </button>
          </form>
        </div>

        <div className="mt-5 rounded-xl border border-slate-200 bg-white/80 p-4 dark:border-slate-800 dark:bg-slate-900/80">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              Seeded demo accounts
            </span>
            <span className="font-mono text-slate-500 dark:text-slate-400">
              Password: {DEMO_PASSWORD}
            </span>
          </div>
          <div className="mt-2.5 grid grid-cols-3 gap-2">
            {DEMO_ACCOUNTS.map((account) => (
              <button
                key={account.email}
                type="button"
                onClick={() => fillDemoAccount(account.email)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-left transition hover:border-blue-300 hover:bg-blue-50/50 cursor-pointer dark:border-slate-700 dark:bg-slate-800 dark:hover:border-blue-500/60 dark:hover:bg-slate-700/80"
              >
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                  {account.name}
                </div>
                <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                  {account.email}
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="mt-6 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
          {healthError ? (
            <span className="inline-flex items-center gap-1.5 text-red-600 dark:text-red-400">
              <span className="h-2 w-2 rounded-full bg-red-500" />
              API offline: {healthError}
            </span>
          ) : health ? (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              API {health.status} · Database {health.database}
            </span>
          ) : (
            <span>Checking API health…</span>
          )}
        </div>
      </div>
    </main>
  )
}
