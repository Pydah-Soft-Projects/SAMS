'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

/**
 * Reusable tab navigation component for page-level sub-navigation.
 * @param {Object[]} tabs - Array of tab objects { label, path }
 */
export default function PageTabs({ tabs = [] }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();

  const isTabActive = (tabPath) => {
    const [basePath, query] = tabPath.split('?');

    if (pathname !== basePath) return false;

    if (query) {
      const params = new URLSearchParams(query);
      for (const [key, value] of params.entries()) {
        if (searchParams.get(key) !== value) return false;
      }
      return true;
    }

    const currentQueryString = searchParams.toString();
    if (currentQueryString) {
      const moreSpecificMatchExists = tabs.some((t) => {
        if (t.path === tabPath) return false;
        const [tBase, tQuery] = t.path.split('?');
        if (tBase !== pathname || !tQuery) return false;

        const tParams = new URLSearchParams(tQuery);
        for (const [key, value] of tParams.entries()) {
          if (searchParams.get(key) !== value) return false;
        }
        return true;
      });
      if (moreSpecificMatchExists) return false;
    }

    return true;
  };

  return (
    <div className="sams-tabs-wrap">
      <nav className="sams-tabs" aria-label="Section tabs">
        {tabs.map((tab) => {
          const active = isTabActive(tab.path);
          return (
            <Link
              key={tab.path + tab.label}
              href={tab.path}
              prefetch={true}
              onMouseEnter={() => router?.prefetch?.(tab.path)}
              onTouchStart={() => router?.prefetch?.(tab.path)}
              className={`sams-tab ${active ? 'sams-tab--active' : ''}`}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
