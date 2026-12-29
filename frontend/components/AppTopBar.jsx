'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/components/AuthProvider';
import { APP_NAV_ITEMS, getUserRoleLabel } from '@/lib/app/navItems';
import NotificationBell from '@/components/NotificationBell';

function buildBreadcrumbs(pathname) {
  if (!pathname || pathname === '/') {
    return [{ label: 'Dashboard', href: '/' }];
  }

  for (const item of APP_NAV_ITEMS) {
    if (item.path === pathname) {
      return [{ label: item.label, href: item.path }];
    }
    if (item.children) {
      for (const child of item.children) {
        if (child.isSeparator || child.isSection || !child.path) continue;
        const [base] = child.path.split('?');
        if (base === pathname) {
          return [
            { label: item.label, href: item.path },
            { label: child.label, href: child.path },
          ];
        }
      }
    }
  }

  // Fallback: humanize path segments
  const parts = pathname.split('/').filter(Boolean);
  return parts.map((seg, i) => ({
    label: seg.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
    href: '/' + parts.slice(0, i + 1).join('/'),
  }));
}

export default function AppTopBar() {
  const pathname = usePathname();
  const { user } = useAuth();
  const crumbs = useMemo(() => buildBreadcrumbs(pathname), [pathname]);
  const roleLabel = getUserRoleLabel(user);
  const initial = (user?.displayName || user?.username || 'U').charAt(0).toUpperCase();

  return (
    <header className="sams-topbar" aria-label="Application top bar">
      <div className="sams-topbar__left">
        <nav className="sams-topbar__breadcrumbs" aria-label="Breadcrumb">
          <Link href="/" className="sams-topbar__crumb">
            SAMS
          </Link>
          {crumbs.map((c, idx) => {
            const isLast = idx === crumbs.length - 1;
            return (
              <span key={`${c.href}-${idx}`} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', minWidth: 0 }}>
                <span className="sams-topbar__sep" aria-hidden="true">/</span>
                {isLast ? (
                  <span className="sams-topbar__crumb sams-topbar__crumb--current">{c.label}</span>
                ) : (
                  <Link href={c.href} className="sams-topbar__crumb">{c.label}</Link>
                )}
              </span>
            );
          })}
        </nav>
      </div>

      <div className="sams-topbar__right">
        <NotificationBell />
        {user && (
          <div className="sams-topbar__user" title={`${user.displayName || user.username} (${roleLabel})`}>
            <span className="sams-topbar__avatar">{initial}</span>
            <div className="sams-topbar__user-meta">
              <strong>{user.displayName || user.username}</strong>
              <span>{roleLabel}</span>
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
