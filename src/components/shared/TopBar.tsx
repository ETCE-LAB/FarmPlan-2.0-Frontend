import { Link, useLocation } from 'react-router';
import { LogIn, LogOut, Menu, Search, User } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { signOut, useSessionStore } from '@farm/store/useSessionStore';
import { showToast, useUiStore } from '@farm/store/useUiStore';
import { isSearchablePath } from '@farm/config/navigation';
import { useSearchParam } from '@farm/lib/useSearchParam';
import { MAX_SEARCH_LENGTH } from '@farm/lib/api/catalog';
import { LanguageSwitch, ThemeToggle } from './PreferenceControls';

/**
 * Page search in the top bar. It writes the `q` URL parameter, which the current list page reads
 * (farm filter on `/` and `/farms`, server-side catalog search on `/plants`).
 */
function SearchInput({ pathname }: { pathname: string }) {
  const { t } = useTranslation();
  const [query, setQuery] = useSearchParam('q');
  // The plant catalog searches on the server (names, synonyms, typos from MIN_SEARCH_LENGTH
  // characters), so it gets its own label, placeholder, hint, and the API's length limit.
  const catalog = pathname === '/plants';
  return (
    <div className="relative w-full max-w-96">
      <Search
        size={16}
        aria-hidden
        className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-faint pointer-events-none"
      />
      <input
        type="search"
        aria-label={catalog ? t('catalog.searchLabel') : t('common.search')}
        aria-describedby={catalog ? 'top-search-hint' : undefined}
        title={catalog ? t('catalog.searchHint') : undefined}
        maxLength={catalog ? MAX_SEARCH_LENGTH : undefined}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={catalog ? t('catalog.searchPlaceholder') : t('topBar.searchPlaceholder')}
        className="w-full bg-surface-muted border border-line rounded-md pl-10 pr-4 py-2 text-sm text-ink placeholder:text-ink-faint focus:outline-none focus:border-brand-700 focus:ring-1 focus:ring-brand-700 transition"
      />
      {catalog && (
        <span id="top-search-hint" className="sr-only">
          {t('catalog.searchHint')}
        </span>
      )}
    </div>
  );
}

export function TopBar() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const user = useSessionStore((s) => s.session?.user ?? null);
  const sidebarOpen = useUiStore((s) => s.sidebarOpen);
  const setSidebarOpen = useUiStore((s) => s.setSidebarOpen);

  return (
    <header className="h-16 bg-surface border-b border-line px-4 lg:px-8 flex items-center justify-between gap-3 sm:gap-6 shrink-0 z-10">
      <button
        type="button"
        onClick={() => setSidebarOpen(true)}
        aria-label={t('nav.openMenu')}
        aria-expanded={sidebarOpen}
        aria-controls="app-sidebar"
        className="lg:hidden p-2 -ml-2 rounded text-ink-soft hover:text-ink hover:bg-surface-sunken cursor-pointer"
      >
        <Menu size={20} aria-hidden />
      </button>

      <div className="flex-1 min-w-0">{isSearchablePath(pathname) && <SearchInput pathname={pathname} />}</div>

      <div className="flex items-center gap-2 sm:gap-4">
        <ThemeToggle />
        <LanguageSwitch />

        <div className="flex items-center gap-3 sm:pl-4 sm:border-l border-line">
          {user ? (
            <>
              <Link
                to="/account"
                title={t('account.link')}
                className="flex items-center gap-3 rounded-full hover:bg-surface-sunken transition focus-visible:outline-2 focus-visible:outline-brand-700"
              >
                <span className="text-right leading-tight hidden md:block">
                  <span className="block text-sm font-semibold text-ink">{user.displayName}</span>
                  <span className="block text-xs text-ink-muted">{t(`auth.accountTypes.${user.accountType}`)}</span>
                </span>
                <span className="w-9 h-9 rounded-full bg-brand-50 border border-line flex items-center justify-center text-brand-fg">
                  <User size={18} aria-hidden />
                  <span className="sr-only md:hidden">{t('account.link')}</span>
                </span>
              </Link>
              <button
                type="button"
                onClick={() => {
                  void signOut().then(() => showToast({ message: t('auth.loggedOut'), tone: 'info' }));
                }}
                aria-label={t('auth.logout')}
                title={t('auth.logout')}
                className="p-2 rounded-full text-ink-muted hover:text-ink hover:bg-surface-sunken transition cursor-pointer focus-visible:outline-2 focus-visible:outline-brand-700"
              >
                <LogOut size={16} aria-hidden />
              </button>
            </>
          ) : (
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-fg hover:underline"
            >
              <LogIn size={16} aria-hidden />
              {t('topBar.login')}
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
