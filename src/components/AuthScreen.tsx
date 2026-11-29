import React, { useState } from 'react';
import { Eye, EyeOff, Wrench, ShieldCheck, ArrowRight, CheckCircle2, ExternalLink } from 'lucide-react';
import { signInWithGoogleAndGmailScope } from '../lib/firebase.ts';
import { apiFetch, ApiError, setSessionToken } from '../lib/api.ts';
import type { AuthUser } from '../types/fixgo.ts';

function GoogleGIcon() {
  return (
    <svg viewBox="0 0 48 48" className="w-4 h-4 shrink-0" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

interface AuthScreenProps {
  onAuthenticated: (user: AuthUser) => void;
}

type AuthMode = 'login' | 'register' | 'forgot' | 'verify';

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [location, setLocation] = useState('');
  const [role, setRole] = useState<'user' | 'fixer' | 'both'>('user');
  const [professionalName, setProfessionalName] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [resetStep, setResetStep] = useState<'request' | 'confirm'>('request');
  const [resetPreviewCode, setResetPreviewCode] = useState<string | null>(null);
  const [resetEmailUrl, setResetEmailUrl] = useState<string | null>(null);

  const [pendingUser, setPendingUser] = useState<AuthUser | null>(null);
  const [verificationCode, setVerificationCode] = useState('');
  const [verificationPreview, setVerificationPreview] = useState<string | null>(null);
  const [verificationEmailUrl, setVerificationEmailUrl] = useState<string | null>(null);
  const [senderEmail, setSenderEmail] = useState<string>('pathakhiramani436@gmail.com');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ user: AuthUser; sessionToken?: string }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      if (res.sessionToken) setSessionToken(res.sessionToken);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const res = await apiFetch<{
        user: AuthUser;
        sessionToken?: string;
        emailDeliveryConfigured: boolean;
        emailTransport?: string;
        emailPreviewUrl?: string;
        senderEmail?: string;
        verificationCodePreview?: string;
      }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          fullName,
          email,
          password,
          role,
          location,
          professionalName: role !== 'user' ? professionalName || fullName : undefined,
        }),
      });
      if (res.sessionToken) setSessionToken(res.sessionToken);
      setPendingUser(res.user);
      if (res.senderEmail) setSenderEmail(res.senderEmail);
      setVerificationPreview(res.verificationCodePreview || null);
      setVerificationEmailUrl(res.emailPreviewUrl || null);
      if (res.verificationCodePreview) {
        setVerificationCode(res.verificationCodePreview);
      }
      setMode('verify');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to create account.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await apiFetch('/api/auth/verify-email', {
        method: 'POST',
        body: JSON.stringify({ code: verificationCode }),
      });
      if (pendingUser) {
        onAuthenticated({ ...pendingUser, emailVerified: true });
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Invalid verification code.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setLoading(true);
    try {
      const { idToken } = await signInWithGoogleAndGmailScope();
      const res = await apiFetch<{ user: AuthUser; sessionToken?: string }>('/api/auth/firebase-sync', {
        method: 'POST',
        body: JSON.stringify({ idToken, role: mode === 'register' ? role : undefined }),
      });
      if (res.sessionToken) setSessionToken(res.sessionToken);
      onAuthenticated(res.user);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Google Sign-In did not complete. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const res = await apiFetch<{
        message: string;
        senderEmail?: string;
        emailPreviewUrl?: string;
        resetCodePreview?: string;
      }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      if (res.senderEmail) setSenderEmail(res.senderEmail);
      setNotice(res.message);
      setResetPreviewCode(res.resetCodePreview || null);
      setResetEmailUrl(res.emailPreviewUrl || null);
      if (res.resetCodePreview) setResetCode(res.resetCodePreview);
      setResetStep('confirm');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not initiate password reset.');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await apiFetch('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ email, code: resetCode, newPassword }),
      });
      setNotice('Password updated. You can now sign in with your new password.');
      setResetStep('request');
      setMode('login');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to reset password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Left editorial showcase */}
      <div className="relative lg:w-[46%] bg-slate-900 text-white flex flex-col justify-between p-6 sm:p-10 lg:p-14 overflow-hidden min-h-[260px] lg:min-h-screen">
        <img
          src="/src/assets/images/fixgo_hero_workshop_1795014840357.jpg"
          alt="Organized modern repair workbench with precision tools and brass fittings"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-50"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-900/55 to-slate-950/50" />

        <div className="relative z-10 flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-600 flex items-center justify-center shadow-sm">
            <Wrench className="w-5 h-5 text-white" />
          </div>
          <span className="font-display text-2xl font-bold tracking-tight">FixGo</span>
        </div>

        <div className="relative z-10 my-8 lg:my-0 max-w-lg">
          <p className="text-sm font-medium text-emerald-300 tracking-wide">
            Every Problem Has a Fix.
          </p>
          <h1 className="mt-2 font-display text-3xl sm:text-4xl lg:text-5xl font-bold leading-tight text-balance">
            Skilled local fixers, honest quotes, and safe repair guidance.
          </h1>
          <p className="mt-4 text-sm sm:text-base text-slate-200 leading-relaxed">
            Connect directly with independent repair specialists, track every booking milestone,
            message in real time, and troubleshoot safely with FixAI.
          </p>
        </div>

        <div className="relative z-10 hidden lg:grid grid-cols-2 gap-6 pt-6 border-t border-white/15 text-sm text-slate-200">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-white">Verified Profiles & Reviews</p>
              <p className="text-xs text-slate-300 mt-0.5">
                Ratings come strictly from completed customer bookings.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-sky-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-white">Two-Sided Marketplace</p>
              <p className="text-xs text-slate-300 mt-0.5">
                Book repairs or publish your own services as an independent fixer.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Right auth form */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10 lg:p-14">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm">
          {mode !== 'verify' && (
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl mb-6">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                  setNotice(null);
                }}
                className={`flex-1 min-h-[40px] px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  mode === 'login'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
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
                className={`flex-1 min-h-[40px] px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  mode === 'register'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Create Account
              </button>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700"
            >
              {error}
            </div>
          )}

          {notice && (
            <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">
              {notice}
            </div>
          )}

          {mode === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <h2 className="font-display text-2xl font-bold text-slate-900">Welcome back</h2>
                <p className="text-sm text-slate-600 mt-1">
                  Sign in to access the FixGo marketplace and your bookings.
                </p>
              </div>

              <div>
                <label htmlFor="login-email" className="block text-sm font-medium text-slate-700 mb-1">
                  Email address
                </label>
                <input
                  id="login-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="login-password" className="block text-sm font-medium text-slate-700">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('forgot');
                      setResetStep('request');
                      setError(null);
                    }}
                    className="text-xs font-medium text-sky-700 hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full min-h-[44px] px-3.5 py-2.5 pr-11 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-slate-500 hover:text-slate-700"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[44px] px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors flex items-center justify-center gap-2"
              >
                {loading ? 'Signing in...' : 'Sign In'}
                <ArrowRight className="w-4 h-4" />
              </button>

              <div className="relative my-4">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-200" />
                </div>
                <div className="relative flex justify-center text-xs text-slate-500">
                  <span className="bg-white px-3">or continue with</span>
                </div>
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={handleGoogleSignIn}
                className="w-full min-h-[44px] px-4 py-2.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-medium rounded-xl transition-colors flex items-center justify-center gap-2.5"
              >
                <GoogleGIcon />
                <span>Sign in with Google</span>
              </button>
            </form>
          )}

          {mode === 'register' && (
            <form onSubmit={handleRegister} className="space-y-3.5">
              <div>
                <h2 className="font-display text-2xl font-bold text-slate-900">Create your account</h2>
                <p className="text-sm text-slate-600 mt-1">
                  Join as a customer, an independent fixer, or both.
                </p>
              </div>

              <div>
                <span className="block text-sm font-medium text-slate-700 mb-1.5">Account type</span>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'user', label: 'Customer' },
                    { id: 'fixer', label: 'Fixer' },
                    { id: 'both', label: 'Both' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setRole(opt.id as 'user' | 'fixer' | 'both')}
                      className={`min-h-[40px] px-2 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                        role === opt.id
                          ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="reg-name" className="block text-sm font-medium text-slate-700 mb-1">
                  Full name
                </label>
                <input
                  id="reg-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Aarav Sharma"
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              {role !== 'user' && (
                <div>
                  <label htmlFor="reg-pro-name" className="block text-sm font-medium text-slate-700 mb-1">
                    Professional / Workshop name
                  </label>
                  <input
                    id="reg-pro-name"
                    type="text"
                    value={professionalName}
                    onChange={(e) => setProfessionalName(e.target.value)}
                    placeholder="e.g. Sharma Precision Repairs"
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="reg-email" className="block text-sm font-medium text-slate-700 mb-1">
                    Email
                  </label>
                  <input
                    id="reg-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                <div>
                  <label htmlFor="reg-location" className="block text-sm font-medium text-slate-700 mb-1">
                    City / Area
                  </label>
                  <input
                    id="reg-location"
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="Bengaluru"
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="reg-password" className="block text-sm font-medium text-slate-700 mb-1">
                  Password (min. 8 characters)
                </label>
                <input
                  id="reg-password"
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Create a strong password"
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[44px] px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors"
              >
                {loading ? 'Creating account...' : 'Create FixGo Account'}
              </button>

              <button
                type="button"
                disabled={loading}
                onClick={handleGoogleSignIn}
                className="w-full min-h-[44px] px-4 py-2.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-medium rounded-xl transition-colors flex items-center justify-center gap-2.5"
              >
                <GoogleGIcon />
                <span>Sign in with Google</span>
              </button>
            </form>
          )}

          {mode === 'verify' && pendingUser && (
            <form onSubmit={handleVerifyEmail} className="space-y-4">
              <div>
                <h2 className="font-display text-2xl font-bold text-slate-900">Verify your email</h2>
                <p className="text-sm text-slate-600 mt-1">
                  Confirm ownership of <span className="font-medium text-slate-900">{pendingUser.email}</span> before continuing.
                </p>
              </div>

              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-1.5">
                <p>
                  Verification email sent from <span className="font-semibold">{senderEmail}</span>.
                </p>
                {verificationEmailUrl && (
                  <p>
                    <a
                      href={verificationEmailUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-sky-700 hover:underline"
                    >
                      <span>Open Sent Verification Email</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </p>
                )}
                {verificationPreview && (
                  <p>
                    Code: <span className="font-mono font-bold">{verificationPreview}</span>
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="verify-code" className="block text-sm font-medium text-slate-700 mb-1">
                  Verification code
                </label>
                <input
                  id="verify-code"
                  type="text"
                  required
                  value={verificationCode}
                  onChange={(e) => setVerificationCode(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 min-h-[44px] px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-xl transition-colors"
                >
                  {loading ? 'Verifying...' : 'Verify & Continue'}
                </button>
                <button
                  type="button"
                  onClick={() => onAuthenticated(pendingUser)}
                  className="min-h-[44px] px-4 py-2.5 border border-slate-300 text-slate-700 hover:bg-slate-50 text-sm font-medium rounded-xl transition-colors"
                >
                  Verify later
                </button>
              </div>
            </form>
          )}

          {mode === 'forgot' && (
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-2xl font-bold text-slate-900">Reset password</h2>
                <p className="text-sm text-slate-600 mt-1">
                  Request a reset code to choose a new password.
                </p>
              </div>

              {resetStep === 'request' ? (
                <form onSubmit={handleRequestReset} className="space-y-4">
                  <div>
                    <label htmlFor="forgot-email" className="block text-sm font-medium text-slate-700 mb-1">
                      Account email
                    </label>
                    <input
                      id="forgot-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full min-h-[44px] px-4 py-2.5 bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold rounded-xl"
                  >
                    {loading ? 'Generating code...' : 'Send Reset Code'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleConfirmReset} className="space-y-4">
                  {(resetPreviewCode || resetEmailUrl) && (
                    <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-900 space-y-1.5">
                      <p>
                        Sender: <span className="font-semibold">{senderEmail}</span>
                      </p>
                      {resetEmailUrl && (
                        <p>
                          <a
                            href={resetEmailUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-sky-700 hover:underline"
                          >
                            <span>Open Sent Reset Email</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        </p>
                      )}
                      {resetPreviewCode && (
                        <p>
                          Reset code: <span className="font-mono font-semibold">{resetPreviewCode}</span>
                        </p>
                      )}
                    </div>
                  )}
                  <div>
                    <label htmlFor="reset-code" className="block text-sm font-medium text-slate-700 mb-1">
                      Reset code
                    </label>
                    <input
                      id="reset-code"
                      type="text"
                      required
                      value={resetCode}
                      onChange={(e) => setResetCode(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="reset-new-pw" className="block text-sm font-medium text-slate-700 mb-1">
                      New password (min. 8 characters)
                    </label>
                    <input
                      id="reset-new-pw"
                      type="password"
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full min-h-[44px] px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-xl"
                  >
                    {loading ? 'Updating...' : 'Set New Password'}
                  </button>
                </form>
              )}

              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                  setNotice(null);
                }}
                className="text-sm text-slate-600 hover:text-slate-900 font-medium"
              >
                Back to Sign In
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
