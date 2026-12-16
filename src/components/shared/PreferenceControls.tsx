import { Globe, Moon, Sun } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useFarmStore } from '@farm/store/useFarmStore';
import { cn } from '@farm/lib/utils';
import { useIsDark } from '@farm/theme';
import type { Language } from '@farm/types';

const LANGUAGES: Language[] = ['de', 'en'];

/** Light/dark switch; used in the top bar and on screens without it, such as setup. */
export function ThemeToggle() {
  const { t } = useTranslation();
  const setTheme = useFarmStore((s) => s.setTheme);
  const isDark = useIsDark();
  const label = isDark ? t('topBar.toLight') : t('topBar.toDark');
  return (
    <button
      type="button"
      onClick={() => setTheme(isDark ? 'light' : 'dark')}
      aria-label={label}
      title={label}
      className="p-2 rounded-full text-ink-muted hover:text-ink hover:bg-surface-sunken transition cursor-pointer focus-visible:outline-2 focus-visible:outline-brand-700"
    >
      {isDark ? <Sun size={16} aria-hidden /> : <Moon size={16} aria-hidden />}
    </button>
  );
}

export function LanguageSwitch() {
  const { t } = useTranslation();
  const language = useFarmStore((s) => s.language);
  const setLanguage = useFarmStore((s) => s.setLanguage);
  return (
    <fieldset className="flex items-center gap-1 sm:gap-2 bg-surface-muted border border-line rounded-full p-1 text-xs">
      <legend className="sr-only">{t('common.language')}</legend>
      <Globe size={14} aria-hidden className="text-ink-muted ml-1.5 hidden sm:block" />
      {LANGUAGES.map((lang) => (
        <button
          key={lang}
          type="button"
          aria-pressed={language === lang}
          onClick={() => setLanguage(lang)}
          className={cn(
            'px-2.5 py-0.5 rounded-full font-semibold uppercase transition cursor-pointer',
            language === lang ? 'bg-brand-700 text-white shadow-xs' : 'text-ink-soft hover:text-ink',
          )}
        >
          {lang}
        </button>
      ))}
    </fieldset>
  );
}
