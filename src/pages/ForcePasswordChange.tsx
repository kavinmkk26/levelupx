import { useState } from 'react';
import { Lock } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { apiRequest } from '../services/api.ts';
import type { UserProfile } from '../types/models.ts';

export function ChangePasswordView({ mandatory = false }: { mandatory?: boolean }) {
  const { user, updateUser, pushToast } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (newPassword !== confirmPassword) {
      setError('New passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<{ message: string; user: UserProfile }>(
        '/api/auth/change-password',
        {
          method: 'POST',
          body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
        },
      );
      updateUser(res.user);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      pushToast('success', 'Password updated successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update password.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className={mandatory ? 'min-h-screen bg-[#080B10] flex items-center justify-center p-6' : 'max-w-lg'}>
      <div className="w-full max-w-md bg-[#111820] border border-[rgba(0,229,255,0.18)] rounded-xl p-6 sm:p-8">
        <div className="flex items-center gap-2.5 mb-2">
          <Lock className="w-5 h-5 text-[#00E5FF]" />
          <h2 className="font-display text-xl font-bold text-[#F4FAFC]">
            {mandatory ? 'Change initial password' : 'Update password'}
          </h2>
        </div>
        <p className="text-sm text-[#94A3B8] mb-6 leading-relaxed">
          {mandatory
            ? `Welcome, ${user?.fullName}. For security, please set a new password before continuing to the administration console.`
            : 'Choose a strong password with at least 6 characters.'}
        </p>

        {error && (
          <div className="mb-4 px-3.5 py-2.5 rounded-lg bg-red-500/10 border border-red-500/35 text-xs text-red-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">Current password</label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full bg-[#0D131B] border border-[rgba(0,229,255,0.18)] rounded-lg px-3.5 py-2.5 text-sm text-[#F4FAFC] focus:outline-none focus:border-[#00E5FF]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">New password</label>
            <input
              type="password"
              required
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full bg-[#0D131B] border border-[rgba(0,229,255,0.18)] rounded-lg px-3.5 py-2.5 text-sm text-[#F4FAFC] focus:outline-none focus:border-[#00E5FF]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">Confirm new password</label>
            <input
              type="password"
              required
              minLength={6}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full bg-[#0D131B] border border-[rgba(0,229,255,0.18)] rounded-lg px-3.5 py-2.5 text-sm text-[#F4FAFC] focus:outline-none focus:border-[#00E5FF]"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 px-4 rounded-lg bg-[#00E5FF] text-[#080B10] font-semibold text-sm hover:bg-[#67F5FF] disabled:opacity-50 transition-colors"
          >
            {loading ? 'Updating...' : 'Save new password'}
          </button>
        </form>
      </div>
    </div>
  );
}
