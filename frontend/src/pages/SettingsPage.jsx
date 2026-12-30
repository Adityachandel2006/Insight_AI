import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  LogOut,
  Save,
  Shield,
  ShieldCheck,
  User,
  Users,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardHeader } from '../components/ui/Card';
import { PageTransition } from '../components/ui/States';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import api from '../services/api';

export function SettingsPage() {
  const { user, isAdmin, updateProfile, changePassword, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { toast } = useToast();
  const navigate = useNavigate();

  // Profile state
  const [name, setName] = useState(user?.name || '');
  const [company, setCompany] = useState(user?.company || '');
  const [defaultModel, setDefaultModel] = useState(
    user?.preferences?.defaultModel || 'ensemble'
  );
  const [emailAlerts, setEmailAlerts] = useState(
    user?.preferences?.emailAlerts ?? true
  );
  const [savingProfile, setSavingProfile] = useState(false);

  // Password change state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState('');

  // Admin RBAC user list state (loaded only when user.role === 'admin')
  const [adminUsers, setAdminUsers] = useState([]);
  const [loadingAdmin, setLoadingAdmin] = useState(isAdmin);
  const [updatingRoleId, setUpdatingRoleId] = useState('');

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    api
      .get('/admin/users')
      .then((res) => {
        if (active) setAdminUsers(res.data.data || []);
      })
      .catch(() => {
        // Handled cleanly if admin check fails
      })
      .finally(() => {
        if (active) setLoadingAdmin(false);
      });
    return () => {
      active = false;
    };
  }, [isAdmin]);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      toast({
        title: 'Invalid Name',
        description: 'Name must be at least 2 characters.',
        variant: 'warning',
      });
      return;
    }

    setSavingProfile(true);
    try {
      await updateProfile({
        name: name.trim(),
        company: company.trim(),
        preferences: { defaultModel, emailAlerts },
      });
      toast({ title: 'Profile Updated', variant: 'success' });
    } catch (err) {
      const msg = err.response?.data?.error || err.message || 'Could not update profile.';
      toast({ title: 'Update Failed', description: msg, variant: 'error' });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPasswordError('');

    if (newPassword !== confirmPassword) {
      setPasswordError('New password and confirmation do not match.');
      return;
    }

    setSavingPassword(true);
    try {
      await changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      toast({
        title: 'Password Changed',
        description: 'Your password has been securely updated with bcrypt.',
        variant: 'success',
      });
    } catch (err) {
      const msg = err.response?.data?.error || err.message || 'Could not change password.';
      setPasswordError(msg);
      toast({ title: 'Password Change Failed', description: msg, variant: 'error' });
    } finally {
      setSavingPassword(false);
    }
  };

  const handleRoleToggle = async (targetUser) => {
    const nextRole = targetUser.role === 'admin' ? 'user' : 'admin';
    setUpdatingRoleId(targetUser._id);
    try {
      const res = await api.patch(`/admin/users/${targetUser._id}/role`, { role: nextRole });
      setAdminUsers((prev) =>
        prev.map((u) => (u._id === targetUser._id ? res.data.data : u))
      );
      toast({
        title: 'Role Updated',
        description: `${targetUser.email} is now ${nextRole}.`,
        variant: 'success',
      });
    } catch (err) {
      const msg = err.response?.data?.error || err.message || 'Failed to update role.';
      toast({ title: 'Role Update Failed', description: msg, variant: 'error' });
    } finally {
      setUpdatingRoleId('');
    }
  };

  const handleLogout = async () => {
    await logout();
    toast({ title: 'Signed Out', variant: 'info' });
    navigate('/login');
  };

  return (
    <PageTransition className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="accent" dot>
              Account & Security
            </Badge>
            <Badge variant={isAdmin ? 'violet' : 'neutral'}>
              Role: {user?.role || 'user'}
            </Badge>
          </div>
          <h2 className="mt-2 text-xl font-semibold tracking-tight text-[var(--text-primary)]">
            Profile & Workspace Settings
          </h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Manage your account details, default NLP preferences, password security, and session.
          </p>
        </div>

        <Button variant="danger" size="md" onClick={handleLogout}>
          <LogOut className="h-3.5 w-3.5" />
          Sign Out
        </Button>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Profile Management Card */}
        <Card className="lg:col-span-7">
          <CardHeader
            title="Profile & ML Preferences"
            description="Update your display name, workspace company, and default classifier"
            action={<User className="h-4 w-4 text-indigo-400" />}
          />
          <CardContent>
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={80}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                    Email Address (Read-only)
                  </label>
                  <input
                    type="email"
                    disabled
                    value={user?.email || ''}
                    className="h-10 w-full cursor-not-allowed rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 text-sm text-[var(--text-muted)]"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                    Company / Organization
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    value={company}
                    onChange={(e) => setCompany(e.target.value)}
                    placeholder="e.g. InsightAI Labs"
                    className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                    Default Sentiment Model
                  </label>
                  <select
                    value={defaultModel}
                    onChange={(e) => setDefaultModel(e.target.value)}
                    className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="ensemble">Ensemble (LR + NB + SVM)</option>
                    <option value="logistic_regression">Logistic Regression</option>
                    <option value="naive_bayes">Naive Bayes</option>
                    <option value="svm">Linear SVM</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-3">
                <div>
                  <p className="text-xs font-medium text-[var(--text-primary)]">
                    Negative Spike Alert Preferences
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Store alert preference on your account profile.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={emailAlerts}
                  onChange={(e) => setEmailAlerts(e.target.checked)}
                  className="h-4 w-4 accent-indigo-600"
                />
              </div>

              <div className="flex items-center justify-between pt-1">
                <Button type="button" variant="secondary" size="sm" onClick={toggleTheme}>
                  Theme: {theme === 'dark' ? 'Dark Navy' : 'Light'}
                </Button>
                <Button type="submit" size="md" loading={savingProfile}>
                  <Save className="h-3.5 w-3.5" />
                  Save Profile
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Change Password + Security Status */}
        <div className="space-y-5 lg:col-span-5">
          <Card>
            <CardHeader
              title="Change Password"
              description="Verified against your existing bcrypt password hash"
              action={<KeyRound className="h-4 w-4 text-indigo-400" />}
            />
            <CardContent>
              <form onSubmit={handleChangePassword} className="space-y-3.5">
                {passwordError && (
                  <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-400">
                    {passwordError}
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                    Current Password
                  </label>
                  <input
                    type="password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="h-9 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                    New Password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="8+ chars, letter & number"
                    className="h-9 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                    Confirm New Password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="h-9 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)] focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <Button type="submit" variant="secondary" className="w-full" loading={savingPassword}>
                  Update Password
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="border-emerald-500/20 p-4">
            <div className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
              <div className="space-y-1 text-xs">
                <p className="font-semibold text-[var(--text-primary)]">
                  Session & Security Posture
                </p>
                <p className="text-[var(--text-secondary)]">
                  Authenticated via server-signed JWT inside an <code>HttpOnly</code> cookie.
                  No JWT secrets or raw tokens are exposed to client-side <code>localStorage</code>.
                </p>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  <Badge variant="positive">
                    <CheckCircle2 className="h-3 w-3" />
                    Bcrypt (12 rounds)
                  </Badge>
                  <Badge variant="accent">NoSQL Sanitized</Badge>
                </div>
              </div>
            </div>
          </Card>
        </div>
      </div>

      {/* Role-Based Admin Panel (Visible Only to Admins) */}
      {isAdmin && (
        <Card className="border-violet-500/30">
          <CardHeader
            title="Admin Role Management (RBAC)"
            description="Protected by requireRole('admin') — manage user vs. admin privileges"
            action={<Shield className="h-4 w-4 text-violet-400" />}
          />
          <CardContent>
            {loadingAdmin ? (
              <p className="text-xs text-[var(--text-muted)]">Loading workspace users...</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)] uppercase">
                      <th className="py-2 pr-3">Name</th>
                      <th className="py-2 pr-3">Email</th>
                      <th className="py-2 pr-3">Role</th>
                      <th className="py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {adminUsers.map((u) => (
                      <tr key={u._id}>
                        <td className="py-2.5 pr-3 font-medium text-[var(--text-primary)]">
                          {u.name}
                        </td>
                        <td className="py-2.5 pr-3 text-[var(--text-secondary)]">{u.email}</td>
                        <td className="py-2.5 pr-3">
                          <Badge variant={u.role === 'admin' ? 'violet' : 'neutral'}>
                            {u.role}
                          </Badge>
                        </td>
                        <td className="py-2.5 text-right">
                          {String(u._id) === String(user?.id) ? (
                            <span className="text-[11px] text-[var(--text-muted)]">Current Admin</span>
                          ) : (
                            <Button
                              variant="secondary"
                              size="sm"
                              loading={updatingRoleId === u._id}
                              onClick={() => handleRoleToggle(u)}
                            >
                              <Users className="h-3 w-3" />
                              Set {u.role === 'admin' ? 'user' : 'admin'}
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </PageTransition>
  );
}
