import { Download, TriangleAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Button } from '@farm/components/ui/Button';
import { backupFileName, createBackup } from '@farm/lib/backup';
import { downloadJson } from '@farm/lib/download';
import { useFarmStore } from '@farm/store/useFarmStore';
import { useSessionStore } from '@farm/store/useSessionStore';
import { showToast } from '@farm/store/useUiStore';

export function GuestDataNotice() {
  const { t } = useTranslation();
  const isGuest = useSessionStore((s) => s.session?.user.accountType === 'guest');
  const hasFarms = useFarmStore((s) => s.farms.length > 0);
  if (!isGuest) return null;

  const handleDownload = () => {
    downloadJson(backupFileName(), createBackup(useFarmStore.getState().snapshot()));
    showToast({ message: t('backup.downloaded') });
  };

  return (
    <section
      aria-labelledby="guest-data-notice-title"
      className="mb-6 flex flex-col gap-3 rounded-md border border-warning-line bg-warning-bg p-4 text-warning-fg sm:flex-row sm:items-start"
    >
      <TriangleAlert size={20} aria-hidden className="shrink-0" />
      <div className="flex-1 space-y-1 text-xs">
        <h2 id="guest-data-notice-title" className="text-sm font-semibold">
          {t('guest.noticeTitle')}
        </h2>
        <p>{t('guest.noticeText')}</p>
        <p>
          {t('guest.noticeAccount')}{' '}
          <Link to="/login" className="font-semibold underline">
            {t('guest.register')}
          </Link>
        </p>
      </div>
      <Button variant="secondary" icon={Download} onClick={handleDownload} disabled={!hasFarms} className="shrink-0">
        {t('guest.download')}
      </Button>
    </section>
  );
}
