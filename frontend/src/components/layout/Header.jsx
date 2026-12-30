import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bell,
  ChevronDown,
  ExternalLink,
  LogIn,
  LogOut,
  Menu,
  Moon,
  Search,
  Settings,
  Sun,
  User,
} from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ALL_NAV_ITEMS } from '../../config/navigation';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useToast } from '../../context/ToastContext';
import {
  ALERTS_UPDATED_EVENT,
  fetchAlerts,
  markAlertAsRead,
  markAllAlertsAsRead,
} from '../../services/alertService';

function formatRelativeTime(isoDate) {
  if (!isoDate) return '';
  const diffMs = Date.now() - new Date(isoDate).getTime();
  const mins = Math.max(0, Math.floor(diffMs / 60000));
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return new Date(isoDate).toLocaleDateString();
}

export function Header({ onOpenMobileNav }) {
  const { theme, toggleTheme } = useTheme();
  const { user, isAuthenticated, logout } = useAuth();
  const { toast } = useToast();
  const location = useLocation();
  const navigate = useNavigate();

  const [searchQuery, setSearchQuery] = useState('');
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [alerts, setAlerts] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const notifRef = useRef(null);
  const profileRef = useRef(null);
  const searchInputRef = useRef(null);

  const currentNav = ALL_NAV_ITEMS.find((item) => item.path === location.pathname);

  useEffect(() => {
    if (!isAuthenticated) {
      return;
    }
    let active = true;
    const loadNotifications = () => {
      fetchAlerts({ limit: 6 })
        .then((res) => {
          if (!active) return;
          setAlerts(res.alerts || []);
          setUnreadCount(res.unreadCount || 0);
        })
        .catch(() => {
          // Keep current state silently if background poll fails
        });
    };

    loadNotifications();
    window.addEventListener(ALERTS_UPDATED_EVENT, loadNotifications);
    return () => {
      active = false;
      window.removeEventListener(ALERTS_UPDATED_EVENT, loadNotifications);
    };
  }, [isAuthenticated, location.pathname]);

  useEffect(() => {
    const handleOutsideClick = (event) => {
      if (notifRef.current && !notifRef.current.contains(event.target)) {
        setNotifOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(event.target)) {
        setProfileOpen(false);
      }
    };

    const handleKeyDown = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        searchInputRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    toast({
      title: 'Quick Search',
      description: `Filtering feedback intelligence for "${searchQuery.trim()}"`,
      variant: 'info',
    });
    navigate(`/app/history?q=${encodeURIComponent(searchQuery.trim())}`);
  };

  const markAllRead = async () => {
    try {
      await markAllAlertsAsRead();
      setAlerts((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
      toast({ title: 'All alerts marked as read', variant: 'success', duration: 2500 });
    } catch (err) {
      toast({ title: 'Could not mark alerts read', description: err.message, variant: 'error' });
    }
  };

  const handleOpenAlert = async (item) => {
    if (!item.isRead) {
      try {
        await markAlertAsRead(item._id);
        setAlerts((prev) => prev.map((a) => (a._id === item._id ? { ...a, isRead: true } : a)));
        setUnreadCount((c) => Math.max(0, c - 1));
      } catch {
        // Ignore silent read error during navigation
      }
    }
    setNotifOpen(false);
    navigate('/app/alerts');
  };

  return (
    <header className="glass-surface sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b px-4 sm:px-6">
      {/* Left: Mobile drawer trigger + active page title */}
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileNav}
          className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] lg:hidden"
          aria-label="Open navigation menu"
        >
          <Menu className="h-4 w-4" />
        </button>
        <div className="min-w-0">
          <h1 className="truncate text-sm font-semibold tracking-tight text-[var(--text-primary)] sm:text-base">
            {currentNav ? currentNav.label : 'InsightAI'}
          </h1>
          {currentNav?.description && (
            <p className="hidden truncate text-xs text-[var(--text-muted)] md:block">
              {currentNav.description}
            </p>
          )}
        </div>
      </div>

      {/* Right: Search + Theme Toggle + Notifications + Profile */}
      <div className="flex items-center gap-2 sm:gap-3">
        <form onSubmit={handleSearchSubmit} className="relative hidden sm:block">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            ref={searchInputRef}
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search reviews, aspects..."
            className="h-9 w-52 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] pr-12 pl-8 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-all focus:w-64 focus:border-indigo-500/60 focus:outline-none md:w-64"
          />
          <kbd className="pointer-events-none absolute top-1/2 right-2.5 hidden -translate-y-1/2 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)] md:inline-block">
            Ctrl K
          </kbd>
        </form>

        {/* Dark / Light Theme Toggle */}
        <button
          type="button"
          onClick={toggleTheme}
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
          title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>

        {/* Notifications Dropdown */}
        <div className="relative" ref={notifRef}>
          <button
            type="button"
            onClick={() => setNotifOpen((prev) => !prev)}
            className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
            aria-label="Notifications"
          >
            <Bell className="h-4 w-4" />
            {unreadCount > 0 && (
              <span className="absolute top-2 right-2 h-2 w-2 rounded-full bg-indigo-500 ring-2 ring-[var(--bg-surface)]" />
            )}
          </button>

          <AnimatePresence>
            {notifOpen && (
              <motion.div
                initial={{ opacity: 0, y: 8, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 6, scale: 0.97 }}
                transition={{ duration: 0.14 }}
                className="surface-card absolute right-0 mt-2 w-80 overflow-hidden rounded-2xl shadow-xl"
              >
                <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    Sentiment Alerts ({unreadCount})
                  </span>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={markAllRead}
                      className="text-[11px] font-medium text-indigo-400 hover:text-indigo-300"
                    >
                      Mark all read
                    </button>
                  )}
                </div>
                <div className="max-h-80 divide-y divide-[var(--border-subtle)] overflow-y-auto">
                  {alerts.length === 0 ? (
                    <div className="px-4 py-6 text-center text-xs text-[var(--text-muted)]">
                      No sentiment alerts triggered yet.
                    </div>
                  ) : (
                    alerts.map((item) => (
                      <button
                        key={item._id}
                        type="button"
                        onClick={() => handleOpenAlert(item)}
                        className="flex w-full items-start gap-2.5 px-4 py-3 text-left transition-colors hover:bg-[var(--bg-surface-hover)]"
                      >
                        <span
                          className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                            !item.isRead
                              ? item.severity === 'critical'
                                ? 'bg-rose-500'
                                : 'bg-amber-400'
                              : 'bg-transparent'
                          }`}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium text-[var(--text-primary)]">
                            {item.title}
                          </p>
                          <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                            {item.explanation}
                          </p>
                          <span className="mt-1 block font-mono text-[10px] text-[var(--text-muted)]">
                            {formatRelativeTime(item.createdAt)} • {item.productName || 'All Products'}
                          </span>
                        </div>
                      </button>
                    ))
                  )}
                </div>
                <div className="border-t border-[var(--border-subtle)] px-4 py-2 text-center">
                  <Link
                    to="/app/alerts"
                    onClick={() => setNotifOpen(false)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-400 hover:text-indigo-300"
                  >
                    Open Alerts & Monitoring
                    <ExternalLink className="h-3 w-3" />
                  </Link>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Profile Menu */}
        <div className="relative" ref={profileRef}>
          <button
            type="button"
            onClick={() => setProfileOpen((prev) => !prev)}
            className="flex h-9 items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-hover)]"
          >
            <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-400">
              <User className="h-3.5 w-3.5" />
            </div>
            <span className="hidden md:inline">
              {isAuthenticated ? user?.name : 'Guest'}
            </span>
            <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)]" />
          </button>

          <AnimatePresence>
            {profileOpen && (
              <motion.div
                initial={{ opacity: 0, y: 8, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 6, scale: 0.97 }}
                transition={{ duration: 0.14 }}
                className="surface-card absolute right-0 mt-2 w-56 overflow-hidden rounded-2xl p-1.5 shadow-xl"
              >
                <div className="border-b border-[var(--border-subtle)] px-3 py-2">
                  <p className="text-xs font-semibold text-[var(--text-primary)]">
                    {isAuthenticated ? user?.name : 'Guest Workspace'}
                  </p>
                  <p className="truncate text-[11px] text-[var(--text-muted)]">
                    {isAuthenticated ? user?.email : 'Sign in for private history & reports'}
                  </p>
                </div>
                <Link
                  to="/app/settings"
                  onClick={() => setProfileOpen(false)}
                  className="mt-1 flex items-center gap-2 rounded-xl px-3 py-2 text-xs text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
                >
                  <Settings className="h-3.5 w-3.5" />
                  Profile & Settings
                </Link>
                <Link
                  to="/"
                  onClick={() => setProfileOpen(false)}
                  className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  View Landing Page
                </Link>
                {isAuthenticated ? (
                  <button
                    type="button"
                    onClick={async () => {
                      await logout();
                      setProfileOpen(false);
                      toast({ title: 'Signed out', variant: 'info' });
                      navigate('/login');
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs text-rose-400 transition-colors hover:bg-rose-500/10"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign Out
                  </button>
                ) : (
                  <Link
                    to="/login"
                    onClick={() => setProfileOpen(false)}
                    className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs text-indigo-400 transition-colors hover:bg-[var(--accent-soft)]"
                  >
                    <LogIn className="h-3.5 w-3.5" />
                    Sign In / Register
                  </Link>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </header>
  );
}
