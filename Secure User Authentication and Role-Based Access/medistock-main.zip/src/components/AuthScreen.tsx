import { useState, type FormEvent } from 'react';
import { BellRing, Cross, Lock, ShieldCheck, UserPlus } from 'lucide-react';
import { apiRequest, setAuthToken } from '../api';
import type { AppMeta, Role, User } from '../types';

interface AuthScreenProps {
  meta: AppMeta;
  initialMode?: 'login' | 'register';
  onBackToWebsite?: () => void;
  onAuthenticated: (user: User) => void;
}

export function AuthScreen({ meta, initialMode = 'login', onBackToWebsite, onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>(initialMode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Login form
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);

  // Register form
  const [fullName, setFullName] = useState('');
  const [mobile, setMobile] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [role, setRole] = useState<Role>('Pharmacy Staff');

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const data = await apiRequest<{ token: string; user: User }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password, remember }),
      });
      setAuthToken(data.token);
      onAuthenticated(data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRegister(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (password !== confirmPassword) {
      setError('Password and confirm password do not match.');
      return;
    }
    setBusy(true);
    try {
      const data = await apiRequest<{ token: string; user: User }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          full_name: fullName,
          email,
          mobile,
          password,
          confirm_password: confirmPassword,
          role,
        }),
      });
      setAuthToken(data.token);
      onAuthenticated(data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleForgot(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const data = await apiRequest<{ message: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      setNotice(data.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process request.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDemoLogin(targetRole: 'admin' | 'staff' | 'customer') {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const data = await apiRequest<{ token: string; user: User }>('/api/auth/demo-login', {
        method: 'POST',
        body: JSON.stringify({ role: targetRole }),
      });
      setAuthToken(data.token);
      onAuthenticated(data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo preview login failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F4F7FB] flex items-stretch">
      <div className="grid w-full grid-cols-1 lg:grid-cols-12">
        {/* Left brand & clinical overview panel */}
        <section className="hidden lg:flex lg:col-span-5 flex-col justify-between bg-[#0F5FC2] p-12 text-white">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/15">
                <Cross className="h-5 w-5 text-white" />
              </div>
              <span className="font-display text-xl font-bold tracking-tight">MediStock</span>
            </div>

            <h1 className="mt-14 font-display text-3xl font-bold leading-tight tracking-tight text-balance">
              Medical inventory control built for hospital pharmacies.
            </h1>
            <p className="mt-4 text-sm leading-relaxed text-blue-100 max-w-md">
              Monitor live medicine quantities, block expired batch dispensing, automate low-stock Amazon SNS alerts, and maintain complete audit trails.
            </p>

            <div className="mt-10 space-y-5 border-t border-white/15 pt-8 text-sm">
              <div className="flex items-start gap-3">
                <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#86EFAC]" />
                <div>
                  <div className="font-semibold text-white">Conditional Stock Safeguards</div>
                  <div className="text-blue-100/90 text-xs mt-0.5">
                    Atomic updates prevent negative balances and expired batch issuance.
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <BellRing className="mt-0.5 h-5 w-5 shrink-0 text-[#86EFAC]" />
                <div>
                  <div className="font-semibold text-white">Automated SNS Threshold Alerts</div>
                  <div className="text-blue-100/90 text-xs mt-0.5">
                    Publishes deduplicated notifications to {meta.sns_topic}.
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Lock className="mt-0.5 h-5 w-5 shrink-0 text-[#86EFAC]" />
                <div>
                  <div className="font-semibold text-white">IAM Role Cloud Architecture</div>
                  <div className="text-blue-100/90 text-xs mt-0.5">
                    Zero hardcoded AWS keys, ready for Ubuntu EC2, Gunicorn, and Nginx.
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="text-xs text-blue-100/80">
            {meta.hospital_name} · Region {meta.region}
          </div>
        </section>

        {/* Right authentication card */}
        <section className="lg:col-span-7 flex items-center justify-center p-6 sm:p-10">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8">
            {onBackToWebsite && (
              <button
                type="button"
                onClick={onBackToWebsite}
                className="mb-4 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-[#0F5FC2] transition-colors"
              >
                <span aria-hidden="true">&larr;</span> Back to MediStock Website
              </button>
            )}
            <div className="lg:hidden mb-6 flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0F5FC2] text-white">
                <Cross className="h-4 w-4" />
              </div>
              <span className="font-display text-lg font-bold text-slate-900">MediStock</span>
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 mb-6">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                  setNotice(null);
                }}
                className={`flex-1 rounded-md py-1.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  mode === 'login' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError(null);
                  setNotice(null);
                }}
                className={`flex-1 rounded-md py-1.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  mode === 'register' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Register
              </button>
            </div>

            {error && (
              <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700" role="alert">
                {error}
              </div>
            )}
            {notice && (
              <div className="mb-4 rounded-lg border border-emerald-200 bg-[#E6F6EF] px-3.5 py-2.5 text-sm text-[#0E8A5C]" role="status">
                {notice}
              </div>
            )}

            {mode === 'login' && (
              <>
                <h2 className="font-display text-xl font-bold text-slate-900">Welcome back</h2>
                <p className="mt-1 text-sm text-slate-500">Sign in to manage inventory and monitoring alerts.</p>
                <form onSubmit={handleLogin} className="mt-5 space-y-4">
                  <div>
                    <label htmlFor="login-email" className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Email Address
                    </label>
                    <input
                      id="login-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@hospital.org"
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-[#0F5FC2] focus:outline-none focus:ring-2 focus:ring-[#0F5FC2]/15"
                    />
                  </div>
                  <div>
                    <label htmlFor="login-password" className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Password
                    </label>
                    <input
                      id="login-password"
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-[#0F5FC2] focus:outline-none focus:ring-2 focus:ring-[#0F5FC2]/15"
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <label className="flex items-center gap-2 text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={remember}
                        onChange={(e) => setRemember(e.target.checked)}
                        className="rounded border-slate-300 text-[#0F5FC2]"
                      />
                      Remember me
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('forgot');
                        setError(null);
                      }}
                      className="font-medium text-[#0F5FC2] hover:underline"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full rounded-lg bg-[#0F5FC2] py-2.5 text-sm font-semibold text-white hover:bg-[#0A4794] transition-colors disabled:opacity-60"
                  >
                    {busy ? 'Signing in...' : 'Sign In'}
                  </button>
                </form>
              </>
            )}

            {mode === 'register' && (
              <>
                <h2 className="font-display text-xl font-bold text-slate-900">Create account</h2>
                <p className="mt-1 text-sm text-slate-500">Enroll as an Administrator or Pharmacy Staff member.</p>
                <form onSubmit={handleRegister} className="mt-5 space-y-3.5">
                  <div>
                    <label htmlFor="reg-name" className="block text-xs font-semibold text-slate-700 mb-1">
                      Full Name
                    </label>
                    <input
                      id="reg-name"
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0F5FC2] focus:outline-none focus:ring-2 focus:ring-[#0F5FC2]/15"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="reg-email" className="block text-xs font-semibold text-slate-700 mb-1">
                        Email
                      </label>
                      <input
                        id="reg-email"
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0F5FC2] focus:outline-none focus:ring-2 focus:ring-[#0F5FC2]/15"
                      />
                    </div>
                    <div>
                      <label htmlFor="reg-mobile" className="block text-xs font-semibold text-slate-700 mb-1">
                        Mobile
                      </label>
                      <input
                        id="reg-mobile"
                        type="tel"
                        required
                        value={mobile}
                        onChange={(e) => setMobile(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0F5FC2] focus:outline-none focus:ring-2 focus:ring-[#0F5FC2]/15"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="reg-pw" className="block text-xs font-semibold text-slate-700 mb-1">
                        Password
                      </label>
                      <input
                        id="reg-pw"
                        type="password"
                        required
                        minLength={8}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0F5FC2] focus:outline-none focus:ring-2 focus:ring-[#0F5FC2]/15"
                      />
                    </div>
                    <div>
                      <label htmlFor="reg-cpw" className="block text-xs font-semibold text-slate-700 mb-1">
                        Confirm Password
                      </label>
                      <input
                        id="reg-cpw"
                        type="password"
                        required
                        minLength={8}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0F5FC2] focus:outline-none focus:ring-2 focus:ring-[#0F5FC2]/15"
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="reg-role" className="block text-xs font-semibold text-slate-700 mb-1">
                      Role
                    </label>
                    <select
                      id="reg-role"
                      value={role}
                      onChange={(e) => setRole(e.target.value as Role)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-[#0F5FC2] focus:outline-none focus:ring-2 focus:ring-[#0F5FC2]/15"
                    >
                      <option value="Customer">Customer</option>
                      <option value="Pharmacy Staff">Pharmacy Staff</option>
                      <option value="Admin">Admin</option>
                    </select>
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="mt-1 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#0F5FC2] py-2.5 text-sm font-semibold text-white hover:bg-[#0A4794] transition-colors disabled:opacity-60"
                  >
                    <UserPlus className="h-4 w-4" />
                    {busy ? 'Creating account...' : 'Create Account'}
                  </button>
                </form>
              </>
            )}

            {mode === 'forgot' && (
              <>
                <h2 className="font-display text-xl font-bold text-slate-900">Reset password</h2>
                <p className="mt-1 text-sm text-slate-500">Enter your email to queue password reset instructions.</p>
                <form onSubmit={handleForgot} className="mt-5 space-y-4">
                  <div>
                    <label htmlFor="forgot-email" className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Account Email
                    </label>
                    <input
                      id="forgot-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0F5FC2] focus:outline-none focus:ring-2 focus:ring-[#0F5FC2]/15"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full rounded-lg bg-[#0F5FC2] py-2.5 text-sm font-semibold text-white hover:bg-[#0A4794] transition-colors"
                  >
                    Send Reset Link
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('login')}
                    className="w-full text-xs font-medium text-slate-600 hover:text-slate-900"
                  >
                    Back to Sign In
                  </button>
                </form>
              </>
            )}

            {meta.use_mock_db && (
              <div className="mt-6 border-t border-slate-200 pt-5">
                <p className="text-xs text-slate-500 mb-2.5">
                  Local mock preview mode active (USE_MOCK_DB=true)
                </p>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleDemoLogin('admin')}
                    className="rounded-lg border border-[#0F5FC2]/30 bg-[#EAF2FD] px-2.5 py-2 text-xs font-semibold text-[#0F5FC2] hover:bg-[#dbeafe] transition-colors whitespace-nowrap"
                  >
                    Admin
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleDemoLogin('staff')}
                    className="rounded-lg border border-[#0E8A5C]/30 bg-[#E6F6EF] px-2.5 py-2 text-xs font-semibold text-[#0E8A5C] hover:bg-[#d1f0e2] transition-colors whitespace-nowrap"
                  >
                    Staff
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleDemoLogin('customer')}
                    className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 transition-colors whitespace-nowrap"
                  >
                    Customer
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
