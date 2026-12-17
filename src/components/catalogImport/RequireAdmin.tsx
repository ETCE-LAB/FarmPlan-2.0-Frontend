import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '@farm/components/shared/PageHeader';
import { RequireAuth } from '@farm/components/shared/RequireAuth';
import { Card } from '@farm/components/ui/Card';
import { useSessionStore } from '@farm/store/useSessionStore';

/** Catalog editor pages: hidden from non-administrators. The gateway still enforces the role (403). */
export function RequireAdmin({ title, children }: { title: string; children: ReactNode }) {
  const { t } = useTranslation();
  const isAdmin = useSessionStore((s) => s.session?.user.role === 'admin');
  return (
    <RequireAuth guestTitle={title} guestMessage={t('catalogImport.adminOnly')}>
      {isAdmin ? (
        children
      ) : (
        <>
          <PageHeader title={title} />
          <Card className="max-w-xl">
            <p className="text-sm text-ink-soft">{t('catalogImport.adminOnly')}</p>
          </Card>
        </>
      )}
    </RequireAuth>
  );
}
