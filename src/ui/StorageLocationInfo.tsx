import { localDataLocation } from '../app/storageLocation';
import { usePrefs } from './preferences';

export function StorageLocationInfo() {
  const { t, n } = usePrefs();
  if (typeof window === 'undefined') return null;
  const location = localDataLocation(window.location.href);
  return (
    <details className="info-callout">
      <summary>{t('اگر بازی‌های قبلی را نمی‌بینی', 'If previous games are missing')}</summary>
      <p>
        {t(
          'مرورگر، پروفایل، نشانی و مسیر برنامه را با دفعه قبل مقایسه کن. داده نشانی یا مسیر دیگر خودکار به اینجا منتقل نمی‌شود. برای انتقال از پشتیبان و بازیابی استفاده کن.',
          'Compare the browser, profile, address and app path with your previous session. Data from another address or path does not move here automatically. Use backup and restore to transfer it.',
        )}
      </p>
      <dl>
        <dt>{t('نشانی داده‌های این نسخه', 'Data address for this version')}</dt>
        <dd>
          <bdi>
            {location.origin}
            {location.basePath}
          </bdi>
        </dd>
        <dt>{t('نام پایگاه محلی', 'Local database name')}</dt>
        <dd>
          <bdi>{location.databaseName}</bdi>
        </dd>
        <dt>{t('نسخه ساختار مورد استفاده برنامه', 'Storage version configured by this build')}</dt>
        <dd>{n(location.configuredVersion)}</dd>
      </dl>
      <p>
        {t(
          'پیدا نشدن یک مجموعه، حذف شدن آن را ثابت نمی‌کند. تا بررسی نشانی قبلی و پشتیبان‌ها، داده مرورگر را پاک نکن.',
          'A missing workspace does not prove it was deleted. Keep browser data while checking the earlier address and independent backups.',
        )}
      </p>
    </details>
  );
}
