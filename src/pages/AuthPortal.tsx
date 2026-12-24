import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, KeyRound, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { apiRequest } from '../services/api.ts';
import { signInWithGooglePopup } from '../lib/firebase.ts';
import type { UserProfile } from '../types/models.ts';
import { BrandMark } from '../components/ui/BrandMark.tsx';

type AuthMode = 'student-login' | 'student-register' | 'admin-login' | 'forgot-password' | 'reset-password';

export function AuthPortal() {
  const { setSession, pushToast } = useAuth();
  const [mode, setMode] = useState<AuthMode>('student-login');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  // Admin setup status (zero hardcoded passwords)
  const [adminSetupStatus, setAdminSetupStatus] = useState<{
    hasAdmin: boolean;
    needsSetup: boolean;
    envConfigured: boolean;
  } | null>(null);

  // Student Login state
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Student Register state
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirm, setRegConfirm] = useState('');

  // Admin Login / Bootstrap state
  const [adminUsername, setAdminUsername] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminFullName, setAdminFullName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminConfirm, setAdminConfirm] = useState('');

  // Forgot / Reset state
  const [forgotEmail, setForgotEmail] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [resetNewPass, setResetNewPass] = useState('');
  const [resetConfirmPass, setResetConfirmPass] = useState('');

  useEffect(() => {
    if (mode === 'admin-login') {
      apiRequest<{ hasAdmin: boolean; needsSetup: boolean; envConfigured: boolean }>(
        '/api/auth/admin/setup-status',
      )
        .then(setAdminSetupStatus)
        .catch(() => setAdminSetupStatus(null));
    }
  }, [mode]);

  function switchMode(next: AuthMode) {
    setMode(next);
    setError(null);
    setInfoMsg(null);
  }

  async function handleStudentLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier: loginIdentifier, password: loginPassword }),
      });
      setSession(res.token, res.user);
      pushToast('success', `Welcome back, ${res.user.fullName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleLogin() {
    setError(null);
    setGoogleLoading(true);
    try {
      const cred = await signInWithGooglePopup();
      const idToken = await cred.user.getIdToken();
      const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/firebase', {
        method: 'POST',
        body: JSON.stringify({ idToken }),
      });
      setSession(res.token, res.user);
      pushToast('success', `Signed in as ${res.user.fullName}.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In was cancelled or failed.';
      setError(msg.includes('popup-closed') ? 'Sign-in popup was closed before completing.' : msg);
    } finally {
      setGoogleLoading(false);
    }
  }

  async function handleStudentRegister(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (regPassword !== regConfirm) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          fullName: regName,
          email: regEmail,
          username: regUsername,
          password: regPassword,
          confirmPassword: regConfirm,
        }),
      });
      setSession(res.token, res.user);
      pushToast('success', `Account created. Welcome, ${res.user.fullName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create account.');
    } finally {
      setLoading(false);
    }
  }

  async function handleAdminLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/admin/login', {
        method: 'POST',
        body: JSON.stringify({ username: adminUsername, password: adminPassword }),
      });
      setSession(res.token, res.user);
      pushToast('success', 'Administrator session started.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid administrator credentials.');
    } finally {
      setLoading(false);
    }
  }

  async function handleAdminBootstrap(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (adminPassword !== adminConfirm) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/admin/bootstrap', {
        method: 'POST',
        body: JSON.stringify({
          fullName: adminFullName,
          email: adminEmail,
          username: adminUsername,
          password: adminPassword,
          confirmPassword: adminConfirm,
        }),
      });
      setSession(res.token, res.user);
      pushToast('success', 'Administrator account initialized.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not initialize administrator account.');
    } finally {
      setLoading(false);
    }
  }

  async function handleForgotPassword(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ message: string; resetToken?: string }>(
        '/api/auth/forgot-password',
        {
          method: 'POST',
          body: JSON.stringify({ email: forgotEmail }),
        },
      );
      setInfoMsg(res.message);
      if (res.resetToken) {
        setResetToken(res.resetToken);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to request password reset.');
    } finally {
      setLoading(false);
    }
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);
    if (resetNewPass !== resetConfirmPass) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({
          token: resetToken,
          newPassword: resetNewPass,
          confirmPassword: resetConfirmPass,
        }),
      });
      pushToast('success', res.message);
      switchMode('student-login');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reset password.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#080B10] text-[#F4FAFC] grid lg:grid-cols-12">
      {/* Left Architectural Brand Column */}
      <div className="hidden lg:flex lg:col-span-6 relative overflow-hidden border-r border-[rgba(0,229,255,0.12)] flex-col justify-between p-12">
        <img
          src="/src/assets/images/auth_academic_obsidian_1798007379834.jpg"
          alt="Quiet academic library architecture"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#080B10] via-[#080B10]/70 to-[#080B10]/45" />

        <div className="relative z-10">
          <BrandMark />
        </div>

        <div className="relative z-10 max-w-lg space-y-6">
          <h1 className="font-display text-4xl xl:text-[42px] font-bold tracking-tight leading-[1.12] text-[#F4FAFC]">
            Learn Smarter.
            <br />
            Perform Better.
          </h1>
          <p className="text-[15px] text-[#94A3B8] leading-relaxed">
            A structured mock examination platform built around the official 32-question, 70-mark university blueprint — complete with PYQ document analysis, real-time autosave, and transparent performance analytics.
          </p>

          <div className="pt-4 border-t border-[rgba(0,229,255,0.18)] grid grid-cols-3 gap-6">
            <div>
              <p className="font-mono tabular-nums text-2xl font-semibold text-[#00E5FF]">32</p>
              <p className="text-xs text-[#94A3B8] mt-0.5">Structured questions</p>
            </div>
            <div>
              <p className="font-mono tabular-nums text-2xl font-semibold text-[#F4FAFC]">70</p>
              <p className="text-xs text-[#94A3B8] mt-0.5">Maximum marks</p>
            </div>
            <div>
              <p className="font-mono tabular-nums text-2xl font-semibold text-[#F4FAFC]">4</p>
              <p className="text-xs text-[#94A3B8] mt-0.5">Blueprint sections</p>
            </div>
          </div>
        </div>
      </div>

      {/* Right Authentication Form Column */}
      <div className="lg:col-span-6 flex flex-col justify-center items-center px-6 py-10 sm:px-12">
        <div className="w-full max-w-[440px]">
          <div className="lg:hidden mb-8">
            <BrandMark />
          </div>

          {/* Clean Portal Switcher */}
          <div className="flex items-center gap-1 p-1 bg-[#0D131B] border border-[rgba(0,229,255,0.14)] rounded-lg mb-8">
            <button
              type="button"
              onClick={() => switchMode('student-login')}
              className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'student-login' || mode === 'forgot-password' || mode === 'reset-password'
                  ? 'bg-[#111820] text-[#00E5FF] border border-[#00E5FF]/25'
                  : 'text-[#94A3B8] hover:text-[#F4FAFC]'
              }`}
            >
              Student Login
            </button>
            <button
              type="button"
              onClick={() => switchMode('student-register')}
              className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'student-register'
                  ? 'bg-[#111820] text-[#00E5FF] border border-[#00E5FF]/25'
                  : 'text-[#94A3B8] hover:text-[#F4FAFC]'
              }`}
            >
              Create Account
            </button>
            <button
              type="button"
              onClick={() => switchMode('admin-login')}
              className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'admin-login'
                  ? 'bg-[#111820] text-[#00E5FF] border border-[#00E5FF]/25'
                  : 'text-[#94A3B8] hover:text-[#F4FAFC]'
              }`}
            >
              Admin
            </button>
          </div>

          <motion.div
            key={mode}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16 }}
            className="bg-[#111820] border border-[rgba(0,229,255,0.15)] rounded-xl p-6 sm:p-8"
          >
            {error && (
              <div className="mb-5 px-3.5 py-2.5 rounded-lg bg-red-500/10 border border-red-500/35 text-xs text-red-200 leading-relaxed">
                {error}
              </div>
            )}
            {infoMsg && (
              <div className="mb-5 px-3.5 py-2.5 rounded-lg bg-[#00E5FF]/10 border border-[#00E5FF]/30 text-xs text-[#F4FAFC] leading-relaxed break-all">
                {infoMsg}
                {resetToken && mode === 'forgot-password' && (
                  <div className="mt-2 pt-2 border-t border-[#00E5FF]/20">
                    <span className="text-[#94A3B8] block mb-1">Reset token:</span>
                    <code className="font-mono text-[11px] text-[#00E5FF]">{resetToken}</code>
                    <button
                      type="button"
                      onClick={() => switchMode('reset-password')}
                      className="block mt-2 text-[#67F5FF] underline text-xs"
                    >
                      Proceed to Reset Password
                    </button>
                  </div>
                )}
              </div>
            )}

            {mode === 'student-login' && (
              <>
                <h2 className="font-display text-2xl font-bold text-[#F4FAFC] mb-1">Sign in to your account</h2>
                <p className="text-sm text-[#94A3B8] mb-6">Continue your mock exams and track your progress.</p>

                <form onSubmit={handleStudentLogin} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">Username or email</label>
                    <input
                      type="text"
                      required
                      value={loginIdentifier}
                      onChange={(e) => setLoginIdentifier(e.target.value)}
                      placeholder="your.username"
                      className="w-full bg-[#0D131B] border border-[rgba(0,229,255,0.18)] rounded-lg px-3.5 py-2.5 text-sm text-[#F4FAFC] placeholder:text-[#94A3B8]/50 focus:outline-none focus:border-[#00E5FF]"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-medium text-[#94A3B8]">Password</label>
                      <button
                        type="button"
                        onClick={() => switchMode('forgot-password')}
                        className="text-xs text-[#00B8D4] hover:text-[#67F5FF]"
                      >
                        Forgot password?
                      </button>
                    </div>
                    <input
                      type="password"
                      required
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full bg-[#0D131B] border border-[rgba(0,229,255,0.18)] rounded-lg px-3.5 py-2.5 text-sm text-[#F4FAFC] placeholder:text-[#94A3B8]/50 focus:outline-none focus:border-[#00E5FF]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#00E5FF] text-[#080B10] font-semibold text-sm hover:bg-[#67F5FF] disabled:opacity-50 transition-colors"
                  >
                    <span>{loading ? 'Signing in...' : 'Sign in'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>

                <div className="my-5 flex items-center gap-3 text-xs text-[#94A3B8]">
                  <span className="h-px flex-1 bg-[rgba(0,229,255,0.12)]" />
                  <span>or</span>
                  <span className="h-px flex-1 bg-[rgba(0,229,255,0.12)]" />
                </div>

                <button
                  type="button"
                  onClick={handleGoogleLogin}
                  disabled={googleLoading}
                  className="w-full py-2.5 px-4 rounded-lg bg-[#0D131B] border border-[rgba(0,229,255,0.22)] hover:border-[#00E5FF] text-sm font-medium text-[#F4FAFC] transition-colors disabled:opacity-50"
                >
                  {googleLoading ? 'Connecting Google...' : 'Continue with Google'}
                </button>
              </>
            )}

            {mode === 'student-register' && (
              <>
                <h2 className="font-display text-2xl font-bold text-[#F4FAFC] mb-1">Create student account</h2>
                <p className="text-sm text-[#94A3B8] mb-6">Your personal exam history and analytics stay linked to your account.</p>

                <form onSubmit={handleStudentRegister} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-medium text-[#94A3B8] mb-1">Full name</label>
                    <input
                      type="text"
                      required
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      placeholder="Full name"
                      className="w-full bg-[#0D131B] border border-[rgba(0,229,255,0.18)] rounded-lg px-3.5 py-2.5 text-sm text-[#F4FAFC] placeholder:text-[#94A3B8]/50 focus:outline-none focus:border-[#00E5FF]"
                    />
                  </div>
                  <div className="grid sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-medium text-[#94A3B8] mb-1">Email address</label>
                      <input
                        type="email"
                        required
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        placeholder="you@example.edu"
                        className="w-full bg-[#0D131B] border border-[rgba(0,229,255,0.18)] rounded-lg px-3.5 py-2.5 text-sm text-[#F4FAFC] placeholder:text-[#94A3B8]/50 focus:outline-none focus:border-[#00E5FF]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#94A3B8] mb-1">Username</label>
                      <input
                        type="text"
                        required
                        value={regUsername}
                        onChange={(e) => setRegUsername(e.target.value)}
                        placeholder="username"
                        className="w-full bg-[#0D131B] border border-[rgba(0,229,255,0.18)] rounded-lg px-3.5 py-2.5 text-sm text-[#F4FAFC] placeholder:text-[#94A3B8]/50 focus:outline-none focus:border-[#00E5FF]"
                      />
                    </div>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-medium text-[#94A3B8] mb-1">Password</label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        placeholder="Min 6 characters"
                        className="w-full bg-[#0D131B] border border-[rgba(0,229,255,0.18)] rounded-lg px-3.5 py-2.5 text-sm text-[#F4FAFC] placeholder:text-[#94A3B8]/50 focus:outline-none focus:border-[#00E5FF]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#94A3B8] mb-1">Confirm password</label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={regConfirm}
                        onChange={(e) => setRegConfirm(e.target.value)}
                        placeholder="Repeat password"
                        className="w-full bg-[#0D131B] border border-[rgba(0,229,255,0.18)] rounded-lg px-3.5 py-2.5 text-sm text-[#F4FAFC] placeholder:text-[#94A3B8]/50 focus:outline-none focus:border-[#00E5FF]"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full mt-2 py-2.5 px-4 rounded-lg bg-[#00E5FF] text-[#080B10] font-semibold text-sm hover:bg-[#67F5FF] disabled:opacity-50 transition-colors"
                  >
                    {loading ? 'Creating account...' : 'Create Student Account'}
                  </button>
                </form>
              </>
            )}

            {mode === 'admin-login' && adminSetupStatus?.needsSetup && (
              <>
                <div className="flex items-center gap-2 text-[#00E5FF] mb-2">
                  <ShieldCheck className="w-5 h-5" />
                  <h2 className="font-display text-xl font-bold text-[#F4FAFC]">Initialize Administrator</h2>
                </div>
                <p className="text-xs text-[#94A3B8] mb-5 leading-relaxed">
                  No administrator account exists yet. Create the first administrator account now — this setup locks automatically once claimed.
                </p>

                <form onSubmit={handleAdminBootstrap} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-medium text-[#94A3B8] mb-1">Full name</label>
                    <input
                      type="text"
                      required
                      value={adminFullName}
                      onChange={(e) => setAdminFullName(e.target.value)}
                      placeholder="Administrator Name"
                      className="w-full bg-[#0D131B] border border-[rgba(0,229,255,0.18)] rounded-lg px-3.5 py-2.5 text-sm text-[#F4FAFC] focus:outline-none focus:border-[#00E5FF]"
                    />
                  </div>
                  <div className="grid sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-medium text-[#94A3B8] mb-1">Email</label>
                      <input
                        type="email"
                        required
                        value={adminEmail}
                        onChange={(e) => setAdminEmail(e.target.value)}
                        placeholder="admin@institution.edu"
                        className="w-full bg-[#0D131B] border border-[rgba(0,229,255,0.18)] rounded-lg px-3.5 py-2.5 text-sm text-[#F4FAFC] focus:outline-none focus:border-[#00E5FF]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#94A3B8] mb-1">Username</label>
                      <input
                        type="text"
                        required
                        value={adminUsername}
                        onChange={(e) => setAdminUsername(e.target.value)}
                        placeholder="admin"
                        className="w-full bg-[#0D131B] border border-[rgba(0,229,255,0.18)] rounded-lg px-3.5 py-2.5 text-sm text-[#F4FAFC] focus:outline-none focus:border-[#00E5FF]"
                      />
                    </div>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-medium text-[#94A3B8] mb-1">Password</label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={adminPassword}
                        onChange={(e) => setAdminPassword(e.target.value)}
                        className="w-full bg-[#0D131B] border border-[rgba(0,229,255,0.18)] rounded-lg px-3.5 py-2.5 text-sm text-[#F4FAFC] focus:outline-none focus:border-[#00E5FF]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#94A3B8] mb-1">Confirm</label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={adminConfirm}
                        onChange={(e) => setAdminConfirm(e.target.value)}
                        className="w-full bg-[#0D131B] border border-[rgba(0,229,255,0.18)] rounded-lg px-3.5 py-2.5 text-sm text-[#F4FAFC] focus:outline-none focus:border-[#00E5FF]"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 rounded-lg bg-[#00E5FF] text-[#080B10] font-semibold text-sm hover:bg-[#67F5FF] disabled:opacity-50 transition-colors"
                  >
                    {loading ? 'Creating...' : 'Create Administrator Account'}
                  </button>
                </form>
              </>
            )}

            {mode === 'admin-login' && !adminSetupStatus?.needsSetup && (
              <>
                <div className="flex items-center gap-2 text-[#00E5FF] mb-1.5">
                  <ShieldCheck className="w-5 h-5" />
                  <h2 className="font-display text-2xl font-bold text-[#F4FAFC]">Administrator Portal</h2>
                </div>
                <p className="text-sm text-[#94A3B8] mb-6">
                  Authorized faculty and administrators only.
                </p>

                <form onSubmit={handleAdminLogin} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">Admin username</label>
                    <input
                      type="text"
                      required
                      value={adminUsername}
                      onChange={(e) => setAdminUsername(e.target.value)}
                      placeholder="Enter admin username"
                      className="w-full bg-[#0D131B] border border-[rgba(0,229,255,0.18)] rounded-lg px-3.5 py-2.5 text-sm text-[#F4FAFC] placeholder:text-[#94A3B8]/50 focus:outline-none focus:border-[#00E5FF]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">Password</label>
                    <input
                      type="password"
                      required
                      value={adminPassword}
                      onChange={(e) => setAdminPassword(e.target.value)}
                      placeholder="Enter admin password"
                      className="w-full bg-[#0D131B] border border-[rgba(0,229,255,0.18)] rounded-lg px-3.5 py-2.5 text-sm text-[#F4FAFC] placeholder:text-[#94A3B8]/50 focus:outline-none focus:border-[#00E5FF]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 rounded-lg bg-[#00E5FF] text-[#080B10] font-semibold text-sm hover:bg-[#67F5FF] disabled:opacity-50 transition-colors"
                  >
                    {loading ? 'Signing in...' : 'Sign in to Admin Dashboard'}
                  </button>
                </form>
              </>
            )}

            {mode === 'forgot-password' && (
              <>
                <div className="flex items-center gap-2 text-[#00E5FF] mb-1.5">
                  <KeyRound className="w-5 h-5" />
                  <h2 className="font-display text-xl font-bold text-[#F4FAFC]">Forgot password</h2>
                </div>
                <p className="text-sm text-[#94A3B8] mb-5">Enter your registered email to generate a secure reset token.</p>
                <form onSubmit={handleForgotPassword} className="space-y-4">
                  <input
                    type="email"
                    required
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    placeholder="you@example.edu"
                    className="w-full bg-[#0D131B] border border-[rgba(0,229,255,0.18)] rounded-lg px-3.5 py-2.5 text-sm text-[#F4FAFC] focus:outline-none focus:border-[#00E5FF]"
                  />
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 rounded-lg bg-[#00E5FF] text-[#080B10] font-semibold text-sm hover:bg-[#67F5FF] disabled:opacity-50"
                  >
                    {loading ? 'Requesting...' : 'Request Reset Token'}
                  </button>
                  <button
                    type="button"
                    onClick={() => switchMode('reset-password')}
                    className="w-full text-xs text-[#94A3B8] hover:text-[#F4FAFC]"
                  >
                    Already have a reset token? Reset password
                  </button>
                </form>
              </>
            )}

            {mode === 'reset-password' && (
              <>
                <h2 className="font-display text-xl font-bold text-[#F4FAFC] mb-1.5">Set new password</h2>
                <p className="text-sm text-[#94A3B8] mb-5">Enter your reset token and choose a new password.</p>
                <form onSubmit={handleResetPassword} className="space-y-3.5">
                  <input
                    type="text"
                    required
                    value={resetToken}
                    onChange={(e) => setResetToken(e.target.value)}
                    placeholder="Paste reset token"
                    className="w-full bg-[#0D131B] border border-[rgba(0,229,255,0.18)] rounded-lg px-3.5 py-2.5 text-sm font-mono text-[#F4FAFC] focus:outline-none focus:border-[#00E5FF]"
                  />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={resetNewPass}
                    onChange={(e) => setResetNewPass(e.target.value)}
                    placeholder="New password (min 6 chars)"
                    className="w-full bg-[#0D131B] border border-[rgba(0,229,255,0.18)] rounded-lg px-3.5 py-2.5 text-sm text-[#F4FAFC] focus:outline-none focus:border-[#00E5FF]"
                  />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={resetConfirmPass}
                    onChange={(e) => setResetConfirmPass(e.target.value)}
                    placeholder="Confirm new password"
                    className="w-full bg-[#0D131B] border border-[rgba(0,229,255,0.18)] rounded-lg px-3.5 py-2.5 text-sm text-[#F4FAFC] focus:outline-none focus:border-[#00E5FF]"
                  />
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 rounded-lg bg-[#00E5FF] text-[#080B10] font-semibold text-sm hover:bg-[#67F5FF] disabled:opacity-50"
                  >
                    {loading ? 'Updating...' : 'Reset Password'}
                  </button>
                </form>
              </>
            )}
          </motion.div>
        </div>
      </div>
    </div>
  );
}
