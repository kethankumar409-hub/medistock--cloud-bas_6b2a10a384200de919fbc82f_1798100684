import { useEffect, useState, type FormEvent } from 'react';
import { apiRequest } from '../api';
import type { SystemSettings, User } from '../types';

interface SettingsPageProps {
  user: User;
  onUserUpdated: (user: User) => void;
  onHospitalUpdated: (name: string) => void;
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function SettingsPage({
  user,
  onUserUpdated,
  onHospitalUpdated,
  onToast,
}: SettingsPageProps) {
  const isAdmin = user.role === 'Admin';
  const [settings, setSettings] = useState<SystemSettings>({
    hospital_name: '',
    notification_email: '',
    default_threshold: 25,
    expiry_warning_days: 30,
    updated_at: '',
  });
  const [savingSystem, setSavingSystem] = useState(false);

  // Profile form
  const [fullName, setFullName] = useState(user.full_name);
  const [mobile, setMobile] = useState(user.mobile);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    apiRequest<{ settings: SystemSettings }>('/api/settings')
      .then((res) => setSettings(res.settings))
      .catch((err) => onToast('error', err instanceof Error ? err.message : 'Unable to load settings.'));
  }, [onToast]);

  async function saveSystem(e: FormEvent) {
    e.preventDefault();
    setSavingSystem(true);
    try {
      const res = await apiRequest<{ settings: SystemSettings }>('/api/settings/system', {
        method: 'PUT',
        body: JSON.stringify({
          hospital_name: settings.hospital_name,
          notification_email: settings.notification_email,
          default_threshold: Number(settings.default_threshold),
          expiry_warning_days: Number(settings.expiry_warning_days),
        }),
      });
      setSettings(res.settings);
      onHospitalUpdated(res.settings.hospital_name);
      onToast('success', 'Hospital and alert settings saved.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSavingSystem(false);
    }
  }

  async function saveProfile(e: FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await apiRequest<{ user: User }>('/api/settings/profile', {
        method: 'PUT',
        body: JSON.stringify({
          full_name: fullName,
          mobile,
          current_password: currentPassword,
          new_password: newPassword,
        }),
      });
      onUserUpdated(res.user);
      setCurrentPassword('');
      setNewPassword('');
      onToast('success', 'Profile updated.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to update profile.');
    } finally {
      setSavingProfile(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">Settings</h1>
        <p className="mt-1 text-sm text-slate-500">
          Configure facility details, alert thresholds, and personal account credentials.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <form onSubmit={saveSystem} className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <h2 className="font-display text-base font-semibold text-slate-900">Hospital &amp; Alert Configuration</h2>
          <div>
            <label htmlFor="set-hosp" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Hospital / Facility Name
            </label>
            <input
              id="set-hosp"
              required
              disabled={!isAdmin}
              value={settings.hospital_name}
              onChange={(e) => setSettings((s) => ({ ...s, hospital_name: e.target.value }))}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm disabled:bg-slate-50 disabled:text-slate-500 focus:border-[#0F5FC2] focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="set-email" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Admin / Notification Email
            </label>
            <input
              id="set-email"
              type="email"
              required
              disabled={!isAdmin}
              value={settings.notification_email}
              onChange={(e) => setSettings((s) => ({ ...s, notification_email: e.target.value }))}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm disabled:bg-slate-50 disabled:text-slate-500 focus:border-[#0F5FC2] focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="set-thr" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Default Threshold
              </label>
              <input
                id="set-thr"
                type="number"
                min={1}
                disabled={!isAdmin}
                value={settings.default_threshold}
                onChange={(e) => setSettings((s) => ({ ...s, default_threshold: Number(e.target.value) }))}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono disabled:bg-slate-50 focus:border-[#0F5FC2] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="set-exp" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Expiry Warning (Days)
              </label>
              <input
                id="set-exp"
                type="number"
                min={7}
                disabled={!isAdmin}
                value={settings.expiry_warning_days}
                onChange={(e) => setSettings((s) => ({ ...s, expiry_warning_days: Number(e.target.value) }))}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono disabled:bg-slate-50 focus:border-[#0F5FC2] focus:outline-none"
              />
            </div>
          </div>
          {isAdmin ? (
            <button
              type="submit"
              disabled={savingSystem}
              className="rounded-lg bg-[#0F5FC2] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0A4794] disabled:opacity-60"
            >
              {savingSystem ? 'Saving...' : 'Save Settings'}
            </button>
          ) : (
            <p className="text-xs text-slate-500">Only Administrators can change facility-wide thresholds.</p>
          )}
        </form>

        <form onSubmit={saveProfile} className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <h2 className="font-display text-base font-semibold text-slate-900">Profile &amp; Password</h2>
          <div>
            <label htmlFor="prof-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Full Name
            </label>
            <input
              id="prof-name"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0F5FC2] focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="prof-mobile" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Mobile Number
            </label>
            <input
              id="prof-mobile"
              value={mobile}
              onChange={(e) => setMobile(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0F5FC2] focus:outline-none"
            />
          </div>
          <div className="border-t border-slate-100 pt-4 space-y-3">
            <div>
              <label htmlFor="prof-cur-pw" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Current Password (optional)
              </label>
              <input
                id="prof-cur-pw"
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0F5FC2] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="prof-new-pw" className="block text-xs font-semibold text-slate-700 mb-1.5">
                New Password (8+ characters)
              </label>
              <input
                id="prof-new-pw"
                type="password"
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0F5FC2] focus:outline-none"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={savingProfile}
            className="rounded-lg border border-[#0F5FC2] bg-white px-4 py-2 text-sm font-semibold text-[#0F5FC2] hover:bg-[#EAF2FD] disabled:opacity-60"
          >
            {savingProfile ? 'Updating...' : 'Update Profile'}
          </button>
        </form>
      </div>
    </div>
  );
}
