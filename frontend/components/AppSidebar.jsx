'use client';

import { useCallback, useEffect, useMemo, useState, Suspense } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/components/AuthProvider';
import AdminIcon from '@/components/admin/AdminIcons';
import ChangePasswordModal from '@/components/ChangePasswordModal';
import { getGateSession } from '@/lib/gateSession';
import { buildEntryExitUrl } from '@/lib/entryExit';
import { getNavItemsForUser, getUserRoleLabel } from '@/lib/app/navItems';

const STORAGE_COLLAPSED = 'sams-app-sidebar-collapsed';

import { isPathActive, isGroupActive, getActiveChildPath } from '@/lib/pathMatcher';

function ChevronIcon({ open }) {
  return (
    <span className={`admin-sidebar__group-chevron ${open ? 'admin-sidebar__group-chevron--open' : ''}`}>
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        <polyline points="9 18 15 12 9 6" />
      </svg>
    </span>
  );
}

function NavGroup({ item, collapsed, pathname, searchParams, router }) {
  const active = isGroupActive(pathname, searchParams, item);
  const [open, setOpen] = useState(active);
  const activeChildPath = useMemo(
    () => getActiveChildPath(pathname, searchParams, item.children),
    [pathname, searchParams, item.children]
  );

  useEffect(() => {
    if (active) setOpen(true);
  }, [active]);

  if (collapsed) {
    return (
      <button
        type="button"
        className={`admin-sidebar__group-trigger ${active ? 'admin-sidebar__group-trigger--active' : ''}`}
        title={item.label}
        onClick={() => {
          const target = item.children?.find((c) => c.path && !c.isSeparator && !c.isSection)?.path || item.path;
          if (target && target !== '#') router?.push?.(target);
        }}
      >
        <span className="admin-sidebar__icon-wrap">
          <AdminIcon name={item.icon} className="admin-icon admin-sidebar__icon" />
        </span>
      </button>
    );
  }

  return (
    <div className="admin-sidebar__group">
      <button
        type="button"
        className={`admin-sidebar__group-trigger ${active ? 'admin-sidebar__group-trigger--active' : ''}`}
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
      >
        <span className="admin-sidebar__icon-wrap">
          <AdminIcon name={item.icon} className="admin-icon admin-sidebar__icon" />
        </span>
        <span className="nav-label">{item.label}</span>
        <ChevronIcon open={open} />
      </button>

      <div className={`admin-sidebar__sub-nav ${open ? 'admin-sidebar__sub-nav--open' : ''}`}>
        {item.children.map((child, i) => {
          if (child.isSeparator) {
            return <div key={`sep-${i}`} className="admin-sidebar__sub-nav-separator" style={{ height: 1, background: 'var(--border-color)', margin: '8px 16px' }} />;
          }
          if (child.isSection) {
            return <div key={`sec-${i}`} className="admin-sidebar__sub-nav-section" style={{ fontSize: '10px', fontWeight: 'bold', color: 'var(--text-secondary)', padding: '8px 16px 4px', textTransform: 'uppercase' }}>{child.label}</div>;
          }

          const childActive = child.path === activeChildPath;
          return (
            <Link
              key={`${child.path}-${child.label}`}
              href={child.path}
              prefetch={true}
              onMouseEnter={() => router?.prefetch?.(child.path)}
              onTouchStart={() => router?.prefetch?.(child.path)}
              className={`admin-sidebar__sub-link ${childActive ? 'admin-sidebar__sub-link--active' : ''}`}
            >
              {child.icon && (
                <span style={{ marginRight: '8px', display: 'inline-flex', alignItems: 'center' }}>
                  <AdminIcon name={child.icon} className="admin-icon" style={{ width: 14, height: 14 }} />
                </span>
              )}
              {child.label}
            </Link>
          );
        })}
      </div>
    </div>
  );
}

function AppSidebarInner({ user, can, logout, gateSessionUrl }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);

  useEffect(() => { setMobileOpen(false); }, [pathname]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_COLLAPSED);
      if (saved === 'true') setCollapsed(true);
    } catch {
      // ignore
    }
  }, []);

  const toggleCollapsed = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(STORAGE_COLLAPSED, String(next));
      } catch {
        // ignore
      }
      document.documentElement.style.setProperty('--admin-sidebar-width', next ? '72px' : '256px');
      return next;
    });
  }, []);

  useEffect(() => {
    document.documentElement.style.setProperty('--admin-sidebar-width', collapsed ? '72px' : '256px');
  }, [collapsed]);

  const visibleNavItems = useMemo(
    () => getNavItemsForUser(user, can, gateSessionUrl),
    [can, gateSessionUrl, user]
  );

  // Idle background prefetch all visible routes to make navigation instant
  useEffect(() => {
    if (typeof window === 'undefined' || !router?.prefetch) return;
    const t = setTimeout(() => {
      visibleNavItems.forEach((item) => {
        if (item.path && item.path !== '#') {
          try { router.prefetch(item.path); } catch {}
        }
        if (item.children) {
          item.children.forEach((c) => {
            if (c.path && c.path !== '#') {
              try { router.prefetch(c.path); } catch {}
            }
          });
        }
      });
    }, 600);
    return () => clearTimeout(t);
  }, [visibleNavItems, router]);

  const roleLabel = getUserRoleLabel(user);

  return (
    <>
      <button
        type="button"
        className="admin-mobile-trigger"
        onClick={() => setMobileOpen((o) => !o)}
        aria-label="Toggle navigation"
      >
        <AdminIcon name="dashboard" className="admin-icon" />
      </button>

      {mobileOpen && (
        <button
          type="button"
          className="admin-sidebar-backdrop"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <aside className={`admin-sidebar ${collapsed ? 'admin-sidebar--collapsed' : ''} ${mobileOpen ? 'admin-sidebar--open' : ''}`}>
        <div className="admin-sidebar__brand">
          <span className="admin-sidebar__logo">S</span>
          {!collapsed && (
            <div className="admin-sidebar__brand-text">
              <strong>SAMS</strong>
              <span>Smart Access Management</span>
            </div>
          )}
          <button
            type="button"
            className="admin-sidebar__collapse"
            onClick={toggleCollapsed}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              {collapsed ? <polyline points="9 18 15 12 9 6" /> : <polyline points="15 18 9 12 15 6" />}
            </svg>
          </button>
        </div>

        <nav className="admin-sidebar__nav">
          {(() => {
            let lastSection = null;
            return visibleNavItems.map((item) => {
              const showLabel = !collapsed && item.section && item.section !== lastSection;
              if (showLabel) lastSection = item.section;

              if (item.children?.length) {
                const visibleChildren = item.children.filter((child) =>
                  !child.module || can(child.module, 'read')
                );
                if (!visibleChildren.length) return null;
                return (
                  <div key={item.path + item.label}>
                    {showLabel && (
                      <div className="admin-sidebar__section-label">{item.section}</div>
                    )}
                    <NavGroup
                      item={{ ...item, children: visibleChildren }}
                      collapsed={collapsed}
                      pathname={pathname}
                      searchParams={searchParams}
                      router={router}
                    />
                  </div>
                );
              }

              const href = item.path === '/entry-exit' && gateSessionUrl ? gateSessionUrl : item.path;
              const active = isPathActive(pathname, searchParams, item.path);
              return (
                <div key={item.path}>
                  {showLabel && (
                    <div className="admin-sidebar__section-label">{item.section}</div>
                  )}
                  <Link
                    href={href}
                    prefetch={true}
                    onMouseEnter={() => router?.prefetch?.(href)}
                    onTouchStart={() => router?.prefetch?.(href)}
                    className={`admin-sidebar__link ${active ? 'admin-sidebar__link--active' : ''}`}
                    title={collapsed ? item.label : undefined}
                  >
                    <span className="admin-sidebar__icon-wrap">
                      <AdminIcon name={item.icon} className="admin-icon admin-sidebar__icon" />
                    </span>
                    {!collapsed && <span className="nav-label">{item.label}</span>}
                  </Link>
                </div>
              );
            });
          })()}
        </nav>

        <div className="admin-sidebar__footer">
          {!collapsed && user && (
            <button
              type="button"
              className="admin-sidebar__profile-card"
              onClick={() => setPasswordModalOpen(true)}
              title="Change password"
              aria-label="Open change password"
            >
              <div className="admin-sidebar__profile-avatar">
                {(user.displayName || 'U').charAt(0).toUpperCase()}
                <span className="admin-sidebar__online-dot" aria-hidden="true" />
              </div>
              <div className="admin-sidebar__profile-info">
                <strong>{user.displayName}</strong>
                <span>{roleLabel}</span>
                <span className="admin-sidebar__profile-status">
                  <span className="admin-sidebar__status-dot" aria-hidden="true" />
                  Online
                </span>
              </div>
            </button>
          )}
          <button
            type="button"
            className="admin-sidebar__logout"
            onClick={logout}
            title={collapsed ? 'Sign Out' : undefined}
          >
            <span className="admin-sidebar__icon-wrap admin-sidebar__icon-wrap--logout">
              <AdminIcon name="logout" className="admin-icon admin-sidebar__icon" />
            </span>
            {!collapsed && <span className="nav-label">Sign Out</span>}
          </button>
        </div>

      </aside>

      {passwordModalOpen && user && (
        <ChangePasswordModal user={user} onClose={() => setPasswordModalOpen(false)} />
      )}
    </>
  );
}

function AppSidebarWithGateSession({ user, can, logout }) {
  const pathname = usePathname();
  const [gateSessionUrl, setGateSessionUrl] = useState(null);

  useEffect(() => {
    const syncGateSession = () => {
      const session = getGateSession();
      setGateSessionUrl(session ? buildEntryExitUrl(session) : null);
    };
    syncGateSession();
    window.addEventListener('smas-gate-session', syncGateSession);
    return () => window.removeEventListener('smas-gate-session', syncGateSession);
  }, [pathname]);

  return <AppSidebarInner user={user} can={can} logout={logout} gateSessionUrl={gateSessionUrl} />;
}

export default function AppSidebar() {
  const { user, can, logout } = useAuth();
  return (
    <Suspense fallback={null}>
      <AppSidebarWithGateSession user={user} can={can} logout={logout} />
    </Suspense>
  );
}
