import { Icon } from './Icons';
import { usePrefs, type Theme } from './preferences';

/** One preference control shared by the welcome screen and every private page. */
export function ThemePicker() {
  const { prefs, setPrefs, t } = usePrefs();
  const dark = ['dark', 'amoled', 'contrast-dark'].includes(prefs.theme);
  return (
    <label className="theme-picker" title={t('انتخاب ظاهر سایت', 'Choose appearance')}>
      <Icon name={prefs.theme === 'system' ? 'display' : dark ? 'moon' : 'sun'} size={18} />
      <select
        aria-label={t('ظاهر سایت', 'Appearance')}
        value={prefs.theme}
        onChange={(event) => setPrefs({ theme: event.target.value as Theme })}
      >
        <option value="light">{t('روشن', 'Light')}</option>
        <option value="dark">{t('تاریک', 'Dark')}</option>
        <option value="system">{t('خودکار', 'System')}</option>
        <option value="amoled">{t('مشکی', 'Black')}</option>
        <option value="contrast-light">{t('روشن با کنتراست بالا', 'High contrast light')}</option>
        <option value="contrast-dark">{t('تاریک با کنتراست بالا', 'High contrast dark')}</option>
      </select>
    </label>
  );
}
