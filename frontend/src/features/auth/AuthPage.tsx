import { useState, type ComponentProps, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Eye, EyeOff, Mail } from 'lucide-react'
import { useAuth } from '../../auth/AuthContext'
import { AuthRequestError } from '../../services/auth'
import { Button } from '../../components/ui/Button'
import { IconButton } from '../../components/ui/IconButton'
import { Input } from '../../components/ui/Input'
import { Tabs, TabsPanel } from '../../components/ui/Tabs'
import { AppBackground } from '../../components/common/AppBackground'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function destinationFrom(state: unknown): string {
  const from = (state as { from?: { pathname?: string; search?: string } } | null)?.from
  return from?.pathname ? from.pathname + (from.search ?? '') : '/'
}

/** Password input with a Lucide visibility toggle (no fake credentials). */
function PasswordInput(props: ComponentProps<typeof Input>) {
  const [visible, setVisible] = useState(false)
  return (
    <Input
      type={visible ? 'text' : 'password'}
      autoComplete="current-password"
      trailing={
        <IconButton
          icon={visible ? EyeOff : Eye}
          label={visible ? 'Hide password' : 'Show password'}
          size="sm"
          className="text-on-surface-variant hover:text-on-surface"
          onClick={() => setVisible((v) => !v)}
        />
      }
      {...props}
    />
  )
}

function ErrorBanner({ message }: { message: string }) {
  return (
    <div role="alert" className="flex items-center gap-2 rounded-md border border-error bg-error-container p-3">
      <span className="font-body text-body-sm text-on-error-container">{message}</span>
    </div>
  )
}

function LoginForm({ onSuccess }: { onSuccess: () => void }) {
  const { login } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({})
  const [formError, setFormError] = useState('')
  const [pending, setPending] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const next: typeof errors = {}
    if (!email.trim()) next.email = 'Email is required.'
    else if (!EMAIL_RE.test(email.trim())) next.email = 'Enter a valid email address.'
    if (!password) next.password = 'Password is required.'
    else if (password.length < 8 || password.length > 128)
      next.password = 'Password must be 8–128 characters.'
    setErrors(next)
    if (Object.keys(next).length > 0) return

    setPending(true)
    setFormError('')
    try {
      await login({ email: email.trim(), password })
      onSuccess()
    } catch (err) {
      setFormError(
        err instanceof AuthRequestError ? err.message : 'Sign-in failed. Please try again.',
      )
    } finally {
      setPending(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-gutter-md">
      {formError && <ErrorBanner message={formError} />}
      <Input
        label="Email"
        type="email"
        icon={Mail}
        placeholder="you@krikbuzz.live"
        autoComplete="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        error={errors.email}
      />
      <PasswordInput
        label="Password"
        placeholder="Enter your password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        error={errors.password}
      />
      <Button type="submit" size="lg" className="mt-2 w-full" disabled={pending}>
        {pending ? 'Signing in…' : 'Sign In to Krikbuzz Live'}
      </Button>
    </form>
  )
}

function SignupForm({ onSuccess }: { onSuccess: () => void }) {
  const { signup } = useAuth()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<{ name?: string; email?: string; password?: string }>({})
  const [formError, setFormError] = useState('')
  const [pending, setPending] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const next: typeof errors = {}
    if (!name.trim()) next.name = 'Full name is required.'
    else if (name.trim().length > 100) next.name = 'Name must be 100 characters or fewer.'
    if (!email.trim()) next.email = 'Email is required.'
    else if (!EMAIL_RE.test(email.trim())) next.email = 'Enter a valid email address.'
    if (!password) next.password = 'Password is required.'
    else if (password.length < 8 || password.length > 128)
      next.password = 'Password must be 8–128 characters.'
    setErrors(next)
    if (Object.keys(next).length > 0) return

    setPending(true)
    setFormError('')
    try {
      await signup({ name: name.trim(), email: email.trim(), password })
      onSuccess()
    } catch (err) {
      if (err instanceof AuthRequestError && err.code === 'EMAIL_TAKEN') {
        setErrors((prev) => ({ ...prev, email: 'An account with this email already exists.' }))
      } else {
        setFormError(
          err instanceof AuthRequestError ? err.message : 'Sign-up failed. Please try again.',
        )
      }
    } finally {
      setPending(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-gutter-md">
      {formError && <ErrorBanner message={formError} />}
      <Input
        label="Full name"
        type="text"
        placeholder="Enter your full name"
        autoComplete="name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        error={errors.name}
      />
      <Input
        label="Email"
        type="email"
        icon={Mail}
        placeholder="you@krikbuzz.live"
        autoComplete="email"
        inputMode="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        error={errors.email}
      />
      <PasswordInput
        label="Password"
        placeholder="At least 8 characters"
        autoComplete="new-password"
        hint="Password must be at least 8 characters."
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        error={errors.password}
      />
      <Button type="submit" size="lg" className="mt-2 w-full" disabled={pending}>
        {pending ? 'Creating account…' : 'Create Fan Account'}
      </Button>
    </form>
  )
}

export function AuthPage() {
  const { user } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const destination = destinationFrom(location.state)
  // Deep-linkable tab: /login?tab=login opens sign-in, anything else signup.
  const initialTab = searchParams.get('tab') === 'login' ? 'login' : 'signup'

  // Already signed in — go where they intended (or home).
  if (user) {
    return <Navigate to={destination} replace />
  }

  const onSuccess = () => navigate(destination, { replace: true })

  return (
    <div className="relative flex min-h-[70vh] flex-col items-center justify-center p-gutter-md sm:p-gutter-lg">
      <AppBackground />
      <div className="relative z-10 flex w-full max-w-md flex-col gap-gutter-lg">
        {/* Brand header */}
        <div className="flex flex-col items-center gap-2 text-center">
          <Link
            to="/"
            className="flex size-12 items-center justify-center rounded-xl bg-linear-to-br from-primary to-secondary font-headline text-headline-md font-extrabold text-on-primary shadow-lift focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            K
          </Link>
          <h1 className="font-headline text-headline-lg text-on-surface">Krikbuzz Live</h1>
          <p className="font-body text-body-md text-on-surface-variant">
            Every Ball. Every Fan. Every Moment.
          </p>
        </div>

        {/* Auth card */}
        <main className="flex flex-col gap-gutter-lg rounded-2xl border border-outline-variant bg-surface-container p-gutter-lg shadow-lift">
          <Tabs
            tabs={[
              { id: 'signup', label: 'Create Account' },
              { id: 'login', label: 'Sign In' },
            ]}
            defaultValue={initialTab}
            aria-label="Authentication mode"
            className="flex flex-col gap-gutter-lg"
          >
            <TabsPanel value="signup">
              <SignupForm onSuccess={onSuccess} />
            </TabsPanel>
            <TabsPanel value="login">
              <LoginForm onSuccess={onSuccess} />
            </TabsPanel>
          </Tabs>
        </main>

        <p className="text-center font-body text-body-sm text-on-surface-variant">
          <Link to="/" className="inline-flex items-center gap-1 text-primary hover:underline">
            <ArrowLeft className="size-4" aria-hidden /> Back to Match Centre
          </Link>
        </p>
      </div>
    </div>
  )
}
