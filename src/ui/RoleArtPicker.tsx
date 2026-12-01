import { useState } from 'react';
import { Button, Modal } from './components';
import { Icon } from './Icons';
import { RoleGlyph, roleArtChoices, roleArtIconId, resolveRoleGlyph } from './RoleGlyph';
import { usePrefs } from './preferences';
import './role-art-picker.css';

interface RoleArtPickerProps {
  name: { fa: string; en: string };
  value: string;
  team?: string;
  versionKey?: string;
  disabled?: boolean;
  onChange: (iconId: string) => void;
}

const normalizeSearch = (value: string) =>
  value
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[\u064b-\u065f\u0670\u200c]/g, '')
    .trim();

/** Browsing art never edits the imported role. Only an explicit owned choice
 * writes a new icon identifier; unknown identifiers remain intact otherwise. */
export function RoleArtPicker({
  name,
  value,
  team,
  versionKey,
  disabled = false,
  onChange,
}: RoleArtPickerProps) {
  const { t, n, prefs } = usePrefs();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const currentId = resolveRoleGlyph(`${name.fa} ${name.en}`, value);
  const current = roleArtChoices.find((choice) => choice.id === currentId);
  const roleName = name[prefs.language] || name.fa || name.en || t('نقش', 'Role');
  const search = normalizeSearch(query);
  const choices = open
    ? roleArtChoices.filter((choice) =>
        normalizeSearch(`${choice.name.fa} ${choice.name.en} ${choice.id}`).includes(search),
      )
    : [];
  return (
    <div className="role-art-field">
      <span className="role-art-label">{t('تصویر نقش', 'Role artwork')}</span>
      <button
        type="button"
        className="role-art-trigger"
        disabled={disabled}
        aria-label={`${t('انتخاب تصویر برای', 'Choose artwork for')} ${roleName}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          if (disabled) return;
          setQuery('');
          setOpen(true);
        }}
      >
        <RoleGlyph
          name={`${name.fa} ${name.en}`}
          iconId={value}
          team={team}
          versionKey={versionKey}
          size={60}
        />
        <span className="role-art-current">
          <strong>{current?.name[prefs.language] || t('تصویر فعلی', 'Current artwork')}</strong>
          <span>{t('انتخاب تصویر', 'Choose artwork')}</span>
        </span>
        <Icon name="edit" size={18} />
      </button>
      {open && (
        <Modal title={t('انتخاب تصویر نقش', 'Choose role artwork')} onClose={() => setOpen(false)} wide>
          <div className="role-art-dialog">
            <label className="search role-art-search">
              <Icon name="search" size={20} />
              <input
                type="search"
                value={query}
                aria-label={t('جست‌وجوی تصویر نقش', 'Search role artwork')}
                placeholder={t('مثلا کارآگاه، گرگ یا دادستان…', 'e.g. Detective, Wolf or Prosecutor…')}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
            <p className="role-art-count" role="status">
              {n(choices.length)} {t('طرح', 'designs')}
            </p>
            <div className="role-art-grid" role="group" aria-label={t('طرح‌های نقش', 'Role artwork choices')}>
              {choices.map((choice) => {
                const selected = choice.id === currentId;
                return (
                  <button
                    key={choice.id}
                    type="button"
                    className="role-art-choice"
                    aria-label={`${t('انتخاب', 'Choose')} ${choice.name[prefs.language]}`}
                    aria-pressed={selected}
                    onClick={() => {
                      if (disabled) return;
                      onChange(roleArtIconId(choice.id));
                      setOpen(false);
                    }}
                  >
                    <RoleGlyph
                      name={`${choice.name.fa} ${choice.name.en}`}
                      iconId={roleArtIconId(choice.id)}
                      team={team}
                      size={64}
                    />
                    <span>{choice.name[prefs.language]}</span>
                    {selected && (
                      <span className="role-art-selected" aria-hidden="true">
                        <Icon name="check" size={15} />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            {!choices.length && (
              <p className="role-art-empty">
                {t('تصویری با این نام پیدا نشد.', 'No artwork matches this name.')}
              </p>
            )}
            <div className="actions">
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
                {t('انصراف', 'Cancel')}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
