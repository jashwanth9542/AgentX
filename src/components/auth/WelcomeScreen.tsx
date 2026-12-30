import React, { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  User,
} from 'lucide-react';
import {
  checkGoogleLoginAvailable,
  evaluatePasswordStrength,
  isSupabaseAuthConfigured,
  requestPasswordReset,
  signInWithEmail,
  signUpWithEmail,
  startGoogleOAuth,
} from '../../services/authService';
import type { AuthSession } from '../../types/auth';
import { CompanionRobot } from '../companion/CompanionRobot';
import { AgentXLogo } from '../common/AgentXLogo';

type AuthTab = 'login' | 'signup' | 'forgot';

interface WelcomeScreenProps {
  onAuthenticated: (session: AuthSession) => void;
  onContinueAsGuest: () => void;
}

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({
  onAuthenticated,
  onContinueAsGuest,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const providerConfigured = isSupabaseAuthConfigured();
  const [googleAuthAvailable, setGoogleAuthAvailable] = React.useState(false);

  React.useEffect(() => {
    if (!providerConfigured) return;
    void checkGoogleLoginAvailable().then(setGoogleAuthAvailable);
  }, [providerConfigured]);

  const [tab, setTab] = useState<AuthTab>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const strength = evaluatePasswordStrength(password);

  const switchTab = (next: AuthTab) => {
    setTab(next);
    setErrorMsg(null);
    setInfoMsg(null);
  };

  const transitionAndEnter = (callback: () => void) => {
    if (prefersReducedMotion) {
      callback();
      return;
    }
    setIsTransitioning(true);
    window.setTimeout(() => {
      callback();
    }, 650);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      const res = await signInWithEmail(email, password, rememberMe);
      if (!res.ok || !res.session) {
        setErrorMsg(res.message || 'Sign in failed.');
        return;
      }
      const session = res.session;
      transitionAndEnter(() => onAuthenticated(session));
    } finally {
      setLoading(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const res = await signUpWithEmail(fullName, email, password);
      if (!res.ok) {
        setErrorMsg(res.message || 'Account creation failed.');
        return;
      }
      if (res.requiresEmailVerification) {
        setInfoMsg(
          res.message || 'Check your email to verify your account before signing in.'
        );
        setTab('login');
        return;
      }
      if (res.session) {
        const session = res.session;
        transitionAndEnter(() => onAuthenticated(session));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      const res = await requestPasswordReset(email);
      if (!res.ok) {
        setErrorMsg(res.message || 'Unable to send reset email.');
        return;
      }
      setInfoMsg(res.message || 'Password reset email requested.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = () => {
    setErrorMsg(null);
    const res = startGoogleOAuth();
    if (!res.ok) {
      setErrorMsg(res.message || 'Google sign-in is currently unavailable.');
    }
  };

  const handleGuestEntry = () => {
    transitionAndEnter(onContinueAsGuest);
  };

  return (
    <div className="relative flex min-h-screen w-full items-center justify-center overflow-x-hidden overflow-y-auto bg-[#070a14] px-4 py-5 text-white sm:px-8 lg:py-6">
      {/* Exact Cozy Realistic Studio Background Asset from AgentX Dashboard */}
      <img
        src="./studio-night.jpg"
        alt=""
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 h-full w-full object-cover object-center"
      />

      {/* Subtle dark overlay for legibility while preserving skyline, wooden interior, bookshelf & desk */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 bg-gradient-to-r from-[#060914]/75 via-[#070b18]/45 to-[#060914]/78"
      />

      <div className="relative z-10 mx-auto grid w-full max-w-[1140px] grid-cols-1 items-center gap-6 lg:grid-cols-12 lg:gap-10">
        {/* LEFT SIDE — AI Companion & Branding */}
        <div className="flex flex-col items-center text-center lg:col-span-6 lg:items-start lg:text-left">
          {/* Top-Left AgentX Logo */}
          <motion.div
            animate={
              isTransitioning && !prefersReducedMotion
                ? { opacity: 0, y: -8 }
                : { opacity: 1, y: 0 }
            }
            transition={{ duration: 0.45 }}
            className="inline-flex items-center"
          >
            <AgentXLogo size="md" />
          </motion.div>

          <motion.div
            animate={
              isTransitioning && !prefersReducedMotion
                ? { opacity: 0, y: -8 }
                : { opacity: 1, y: 0 }
            }
            transition={{ duration: 0.45 }}
            className="mt-4 space-y-2 drop-shadow-[0_4px_20px_rgba(0,0,0,0.85)]"
          >
            <h1 className="font-display text-3xl font-bold tracking-tight text-white sm:text-4xl lg:text-[42px] lg:leading-[1.12]">
              Your AI companion, always here.
            </h1>
            <p className="max-w-md text-sm leading-relaxed text-slate-200/90 sm:text-base">
              Learn, plan, and solve everyday problems together.
            </p>
          </motion.div>

          {/* Hero Robot with Gentle Floating, Blinking, Cursor Tracking & Chameleon Colours */}
          <motion.div
            animate={
              isTransitioning && !prefersReducedMotion
                ? { x: 180, scale: 1.04 }
                : { x: 0, scale: 1 }
            }
            transition={{ duration: 0.6, ease: 'easeInOut' }}
            className="relative mt-6 flex flex-col items-center lg:mt-7"
          >
            {/* Welcome Bubble above robot */}
            <motion.div
              animate={
                isTransitioning && !prefersReducedMotion
                  ? { opacity: 0 }
                  : { opacity: 1 }
              }
              transition={{ duration: 0.3 }}
              className="mb-2 rounded-full border border-white/15 bg-[#0b1122]/80 px-3.5 py-1.5 text-xs font-medium text-slate-100 shadow-lg backdrop-blur-md"
            >
              Hey, I&apos;m AgentX. Ready when you are.
            </motion.div>

            <motion.div
              animate={
                prefersReducedMotion
                  ? undefined
                  : { y: [0, -7, 0] }
              }
              transition={{
                duration: 4.5,
                repeat: Infinity,
                ease: 'easeInOut',
              }}
              className="relative flex h-40 w-40 items-center justify-center sm:h-52 sm:w-52 lg:h-[235px] lg:w-[235px]"
            >
              <CompanionRobot />
            </motion.div>
          </motion.div>
        </div>

        {/* RIGHT SIDE — Dark Translucent Navy Glass Authentication Card */}
        <motion.div
          animate={
            isTransitioning && !prefersReducedMotion
              ? { opacity: 0, y: 12, scale: 0.98 }
              : { opacity: 1, y: 0, scale: 1 }
          }
          transition={{ duration: 0.55, ease: 'easeOut' }}
          className="flex w-full justify-center lg:col-span-6 lg:justify-end"
        >
          <div className="w-full max-w-[420px] rounded-[22px] border border-white/15 bg-[#0b1122]/78 p-6 shadow-[0_24px_64px_rgba(0,0,0,0.55)] backdrop-blur-xl sm:p-7">
            <AnimatePresence mode="wait">
              <motion.div
                key={tab}
                initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReducedMotion ? undefined : { opacity: 0, y: -6 }}
                transition={{ duration: 0.18 }}
              >
                {/* Header */}
                <div className="mb-4">
                  <h2 className="font-display text-2xl font-bold tracking-tight text-white">
                    {tab === 'signup'
                      ? 'Create your account'
                      : tab === 'forgot'
                      ? 'Reset your password'
                      : 'Welcome back'}
                  </h2>
                  <p className="mt-1 text-sm text-slate-300">
                    {tab === 'signup'
                      ? 'Start your personal AgentX workspace.'
                      : tab === 'forgot'
                      ? 'Enter your email to receive a recovery link.'
                      : 'Sign in to continue with AgentX.'}
                  </p>
                </div>

                {/* Sign in / Create account Tabs */}
                {tab !== 'forgot' && (
                  <div className="mb-4 flex gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] p-1">
                    <button
                      type="button"
                      onClick={() => switchTab('login')}
                      className={`min-h-[40px] flex-1 rounded-lg text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-cyan-400 ${
                        tab === 'login'
                          ? 'bg-white/15 text-white shadow-sm'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Sign in
                    </button>
                    <button
                      type="button"
                      onClick={() => switchTab('signup')}
                      className={`min-h-[40px] flex-1 rounded-lg text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-cyan-400 ${
                        tab === 'signup'
                          ? 'bg-white/15 text-white shadow-sm'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Create account
                    </button>
                  </div>
                )}

                {/* Friendly message when cloud auth is unavailable (no env var names) */}
                {!providerConfigured && (
                  <div className="mb-4 rounded-xl border border-cyan-400/25 bg-cyan-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-cyan-100">
                    Account sign-in is currently unavailable. You can still explore
                    AgentX as a guest.
                  </div>
                )}

                {errorMsg && (
                  <div
                    role="alert"
                    className="mb-4 flex items-start gap-2 rounded-xl border border-rose-400/35 bg-rose-500/15 px-3 py-2.5 text-xs text-rose-100"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                {infoMsg && (
                  <div className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3 py-2.5 text-xs text-emerald-100">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
                    <span>{infoMsg}</span>
                  </div>
                )}

                {tab === 'login' && (
                  <form onSubmit={(e) => void handleLogin(e)} className="space-y-3">
                    <label className="block space-y-1 text-xs">
                      <span className="text-slate-300">Email address</span>
                      <div className="relative">
                        <Mail className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-slate-400" />
                        <input
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="you@example.com"
                          className="min-h-[46px] w-full rounded-xl border border-white/15 bg-black/35 pr-3.5 pl-10 text-sm text-white placeholder-slate-400 transition focus:border-cyan-400/60 focus:outline-none"
                        />
                      </div>
                    </label>

                    <label className="block space-y-1 text-xs">
                      <span className="text-slate-300">Password</span>
                      <div className="relative">
                        <Lock className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-slate-400" />
                        <input
                          type={showPassword ? 'text' : 'password'}
                          required
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Enter your password"
                          className="min-h-[46px] w-full rounded-xl border border-white/15 bg-black/35 pr-11 pl-10 text-sm text-white placeholder-slate-400 transition focus:border-cyan-400/60 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((p) => !p)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute top-2 right-2 rounded-lg p-2 text-slate-400 hover:bg-white/10 hover:text-white"
                        >
                          {showPassword ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </label>

                    <div className="flex items-center justify-between text-xs">
                      <label className="inline-flex cursor-pointer items-center gap-2 text-slate-300">
                        <input
                          type="checkbox"
                          checked={rememberMe}
                          onChange={(e) => setRememberMe(e.target.checked)}
                          className="h-4 w-4 rounded accent-cyan-400"
                        />
                        Remember me
                      </label>
                      <button
                        type="button"
                        onClick={() => switchTab('forgot')}
                        className="text-cyan-300 hover:underline"
                      >
                        Forgot password?
                      </button>
                    </div>

                    <button
                      type="submit"
                      disabled={loading || !providerConfigured}
                      className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-500 to-cyan-500 text-sm font-semibold text-white shadow-md transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-cyan-300 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                      <span>{loading ? 'Signing in...' : 'Sign in'}</span>
                    </button>
                  </form>
                )}

                {tab === 'signup' && (
                  <form onSubmit={(e) => void handleSignup(e)} className="space-y-2.5">
                    <label className="block space-y-1 text-xs">
                      <span className="text-slate-300">Full name</span>
                      <div className="relative">
                        <User className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-slate-400" />
                        <input
                          type="text"
                          required
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="Your full name"
                          className="min-h-[46px] w-full rounded-xl border border-white/15 bg-black/35 pr-3.5 pl-10 text-sm text-white placeholder-slate-400 transition focus:border-cyan-400/60 focus:outline-none"
                        />
                      </div>
                    </label>

                    <label className="block space-y-1 text-xs">
                      <span className="text-slate-300">Email address</span>
                      <div className="relative">
                        <Mail className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-slate-400" />
                        <input
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="you@example.com"
                          className="min-h-[46px] w-full rounded-xl border border-white/15 bg-black/35 pr-3.5 pl-10 text-sm text-white placeholder-slate-400 transition focus:border-cyan-400/60 focus:outline-none"
                        />
                      </div>
                    </label>

                    <label className="block space-y-1 text-xs">
                      <span className="text-slate-300">Password</span>
                      <div className="relative">
                        <Lock className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-slate-400" />
                        <input
                          type={showPassword ? 'text' : 'password'}
                          required
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="At least 8 characters"
                          className="min-h-[46px] w-full rounded-xl border border-white/15 bg-black/35 pr-11 pl-10 text-sm text-white placeholder-slate-400 transition focus:border-cyan-400/60 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((p) => !p)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute top-2 right-2 rounded-lg p-2 text-slate-400 hover:bg-white/10 hover:text-white"
                        >
                          {showPassword ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                      {password && (
                        <div className="mt-1 flex items-center justify-between text-[11px]">
                          <div className="flex flex-1 gap-1 pr-2">
                            {[1, 2, 3, 4].map((lvl) => (
                              <span
                                key={lvl}
                                className={`h-1.5 flex-1 rounded-full ${
                                  strength.score >= lvl
                                    ? strength.score >= 3
                                      ? 'bg-emerald-400'
                                      : 'bg-amber-400'
                                    : 'bg-white/10'
                                }`}
                              />
                            ))}
                          </div>
                          <span className="text-slate-300">{strength.label}</span>
                        </div>
                      )}
                    </label>

                    <label className="block space-y-1 text-xs">
                      <span className="text-slate-300">Confirm password</span>
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter password"
                        className="min-h-[46px] w-full rounded-xl border border-white/15 bg-black/35 px-3.5 text-sm text-white placeholder-slate-400 transition focus:border-cyan-400/60 focus:outline-none"
                      />
                    </label>

                    <button
                      type="submit"
                      disabled={loading || !providerConfigured}
                      className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-500 to-cyan-500 text-sm font-semibold text-white shadow-md transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-cyan-300 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                      <span>{loading ? 'Creating account...' : 'Create account'}</span>
                    </button>
                  </form>
                )}

                {tab === 'forgot' && (
                  <form onSubmit={(e) => void handleForgot(e)} className="space-y-3">
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="min-h-[46px] w-full rounded-xl border border-white/15 bg-black/35 px-3.5 text-sm text-white placeholder-slate-400 transition focus:border-cyan-400/60 focus:outline-none"
                    />
                    <div className="flex gap-2.5">
                      <button
                        type="button"
                        onClick={() => switchTab('login')}
                        className="min-h-[46px] flex-1 rounded-xl border border-white/15 bg-white/5 text-xs font-medium text-slate-200 hover:bg-white/10"
                      >
                        Back to sign in
                      </button>
                      <button
                        type="submit"
                        disabled={loading || !providerConfigured}
                        className="min-h-[46px] flex-1 rounded-xl bg-gradient-to-r from-violet-500 to-cyan-500 text-xs font-semibold text-white hover:brightness-110 disabled:opacity-45"
                      >
                        {loading ? 'Sending...' : 'Send reset link'}
                      </button>
                    </div>
                  </form>
                )}

                {/* Google (when configured) & Continue as Guest */}
                <div className="mt-4 space-y-2.5 border-t border-white/10 pt-4">
                  {providerConfigured && googleAuthAvailable && tab !== 'forgot' && (
                    <button
                      type="button"
                      onClick={handleGoogle}
                      className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 text-sm font-medium text-white transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-cyan-300"
                    >
                      <span>Continue with Google</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleGuestEntry}
                    disabled={isTransitioning}
                    className={`flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-cyan-300 ${
                      providerConfigured
                        ? 'border border-white/15 bg-white/[0.06] text-slate-100 hover:bg-white/12'
                        : 'bg-gradient-to-r from-violet-500 to-cyan-500 text-white shadow-md hover:brightness-110'
                    }`}
                  >
                    <span>Continue as Guest</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </motion.div>
            </AnimatePresence>
          </div>
        </motion.div>
      </div>
    </div>
  );
};
