import { useState } from 'react';
import { Badge, Button, PageTitle } from '../ui/components';
import { Icon } from '../ui/Icons';
import { usePrefs } from '../ui/preferences';

const lessons = [
  {
    fa: 'از صفر تا اولین میز',
    en: 'Your first table',
    items: [
      [
        'یک نفر گرداننده باشد. گرداننده نقش‌ها را می‌داند و طبق نسخه انتخابی، نوبت‌ها و نتیجه‌ها را مدیریت می‌کند.',
        'Choose a moderator. The moderator knows the roles and manages turns and results using the selected rules.',
      ],
      [
        'قبل از پخش کارت‌ها، نسخه سناریو، ترکیب، قوانین رای، زمان صحبت و موارد نیازمند توافق را برای جمع روشن کنید.',
        'Before dealing, agree on the scenario version, composition, voting, speaking time and any unresolved choices.',
      ],
      [
        'کارت را فقط به صاحبش نشان بدهید. در گوشی مشترک، قبل از تحویل گوشی به نفر بعد کارت را ببندید.',
        'Show each card only to its owner. On a shared device, hide the card before passing it to the next person.',
      ],
      [
        'در این برنامه، نتیجه شب ابتدا خصوصی ثبت می‌شود. فقط با اعلان جداگانه، وضعیت مجاز برای جمع منتشر می‌شود.',
        'In this app, night results are first recorded privately. A separate announcement publishes the permitted information.',
      ],
    ],
  },
  {
    fa: 'راهنمای گرداننده',
    en: 'Moderator checklist',
    items: [
      [
        'پیش از شروع، نام‌ها، صندلی‌ها، تعداد کارت‌ها و نسخه قواعد را بررسی کن. بعد از نمایش اولین کارت، تغییر قرعه همان بازی قفل می‌شود.',
        'Before starting, check names, seats, card counts and the rule version. The deal locks after the first card is shown.',
      ],
      [
        'ترتیب بیدار شدن نقش‌ها لزوما ترتیب اجرای اثر نیست. این دو ترتیب را از همان نسخه قواعد بخوان.',
        'Wake order is not necessarily effect order. Read both from the same rules version.',
      ],
      [
        'اگر نتیجه به قاعده ناقص یا مکانیزم پشتیبانی‌نشده وابسته است، برنامه نباید نتیجه بسازد. تصمیم را با دلیل در داوری دستی ثبت کن.',
        'When a result depends on an incomplete rule or unsupported mechanic, the app must not invent it. Record a reasoned manual ruling.',
      ],
      [
        'قبل از اعلان، اکشن‌ها، مصرف‌ها و نتیجه را مرور کن. افشای نقش یا اعلان عمومی یک مرز برای Undo ایجاد می‌کند.',
        'Review choices, usage and outcomes before announcing. A role reveal or public announcement creates an Undo barrier.',
      ],
      [
        'پس از جلسه، نتیجه و یادداشت‌ها را مرور و یک پشتیبان مستقل ذخیره کن. نگهداری داده مرورگر تضمین همیشگی ندارد.',
        'After the session, review the result and notes and save an independent backup. Browser storage is not permanent by guarantee.',
      ],
    ],
  },
  {
    fa: 'رای‌گیری با مثال',
    en: 'Voting with an example',
    items: [
      [
        'اگر قاعده سناریو «بیش از نصف رای‌دهندگان واجد شرایط» باشد، با ۱۰ رای‌دهنده حدنصاب ۶ است. حدنصاب هر سناریو را از قوانین همان نسخه بخوان.',
        'If the scenario requires “more than half of eligible voters,” the threshold with 10 voters is 6. Use the threshold specified in your scenario’s rules.',
      ],
      [
        'شرط «حداقل نصف»، «بیش از نصف»، اکثریت حاضران، اکثریت افراد زنده و بیشترین رای با هم متفاوت‌اند. مخرج و نحوه گرد کردن باید مشخص باشد.',
        '“At least half,” “more than half,” a majority of those present, a majority of living players and a plurality are different. Define the denominator and rounding.',
      ],
      [
        'قانون تساوی، رای ممتنع، رای خودی و مراحل دفاع را از نسخه سناریو بگیرید. شمارش آرا به‌تنهایی مجوز حذف نیست.',
        'Use the scenario’s rules for ties, abstentions, self-votes and defense rounds. A vote count alone is not permission to eliminate.',
      ],
    ],
  },
  {
    fa: 'ذخیره، حریم خصوصی و بازیابی',
    en: 'Storage, privacy & recovery',
    items: [
      [
        'فضای محلی ساده برای نظم دادن به اطلاعات است. کسی که همین مرورگر را کنترل کند می‌تواند به آن دسترسی داشته باشد.',
        'A plain workspace organizes your data. Someone who controls the same browser can access it.',
      ],
      [
        'فضای رمزگذاری‌شده، داده حساس ذخیره‌شده را با عبارت عبور حفاظت می‌کند. وقتی فضا باز است، دستگاه یا کد مخرب همچنان می‌تواند داده در حال استفاده را ببیند.',
        'An encrypted workspace protects stored sensitive data with a passphrase. While unlocked, a compromised device or malicious code may still access data in use.',
      ],
      [
        'پشتیبان رمزگذاری‌شده قابل انتقال است. رمز فایل و رمز فضای مقصد می‌توانند جدا باشند. هیچ بازیابی سروری برای رمز فراموش‌شده وجود ندارد.',
        'An encrypted backup is portable. The file and destination workspace may use different passphrases. There is no server recovery for a forgotten passphrase.',
      ],
      [
        'بازیابی ابتدا فایل را بررسی می‌کند و سپس در فضای تازه می‌نویسد. اطلاعات قبلی را با فایل ورودی جایگزین نمی‌کند.',
        'Restore validates the file before writing into a new workspace. Existing data is not replaced by the import.',
      ],
    ],
  },
  {
    fa: 'آفلاین و نصب',
    en: 'Offline use & installation',
    items: [
      [
        'اولین بار با اینترنت برنامه را باز کن و منتظر نشان «آماده آفلاین» بمان. هر دستگاه باید جدا آماده شود.',
        'Open the app with an internet connection and wait for “Offline ready.” Prepare each device separately.',
      ],
      [
        'نصب از گزینه مرورگر انجام می‌شود و به پشتیبانی مرورگر وابسته است. نصب، تضمین ماندن داده برای همیشه نیست.',
        'Install using your browser’s option where supported. Installation does not guarantee that data will be retained forever.',
      ],
      [
        'لینک منبع و جست‌وجو، آنلاین هستند. بازی‌ها، سناریوهای محلی، ذخیره و فایل‌های ضروری باید بدون آنها کار کنند.',
        'Source and search links are online features. Games, local scenarios, storage and essential assets should work without them.',
      ],
      [
        'نمای عمومی در تب دیگری از همین مرورگر کار می‌کند و می‌توان آن را روی نمایشگر متصل به دستگاه نشان داد. انتقال فایل برای جابه‌جایی اطلاعات است، نه همگام‌سازی زنده دستگاه‌ها.',
        'The public display works in another tab of this browser and can be shown on a connected screen. File transfers move data between devices without live synchronization.',
      ],
    ],
  },
];
const terms = [
  [
    'گرداننده',
    'Moderator',
    'فرد مسئول اجرای نسخه قواعد و مدیریت جلسه.',
    'The person responsible for applying the selected rules and managing the session.',
  ],
  [
    'فاز',
    'Phase',
    'یک مرحله تعریف‌شده بازی، مانند روز، شب یا رای.',
    'A defined stage of a game, such as day, night or a vote.',
  ],
  [
    'اکشن',
    'Action',
    'انتخاب یا استفاده از یک توانایی با هدف و محدودیت مشخص.',
    'A choice or use of an ability with explicit targets and restrictions.',
  ],
  [
    'افشا',
    'Disclosure',
    'اطلاعاتی که به بازیکن یا جمع نشان داده شده و نمی‌توان دیدن آن را پس گرفت.',
    'Information shown to a player or the group that cannot be unseen.',
  ],
  [
    'ترکیب',
    'Composition',
    'تعداد کارت‌های هر نقش در یک بازی.',
    'The number of cards of each role in a game.',
  ],
  [
    'نسخه قواعد',
    'Rules version',
    'تعریف مشخصی که باید در طول یک بازی ثابت بماند.',
    'The exact rules definition pinned for the duration of a game.',
  ],
  [
    'داوری دستی',
    'Manual ruling',
    'تصمیم گرداننده همراه دلیل و اثرهای ثبت‌شده.',
    'A moderator’s decision with a recorded reason and effects.',
  ],
];

export function LearningPage({ navigate }: { navigate: (path: string) => void }) {
  const { t } = usePrefs();
  const [selected, setSelected] = useState(0);
  return (
    <>
      <PageTitle
        eyebrow={t('دانش همراه میز', 'KNOWLEDGE AT THE TABLE')}
        title={t('راهنمای بازی و گردانندگی', 'Learn & moderate')}
        description={t(
          'راهنمای استفاده از برنامه و اصول آماده‌سازی جلسه؛ قواعد هر سناریو را باید از همان نسخه بخوانی.',
          'App guidance and session preparation. Read the exact rules of your chosen scenario separately.',
        )}
        actions={<Badge tone="good">{t('مطالعه آفلاین', 'Available offline')}</Badge>}
      />
      <div className="learning-grid">
        <nav className="lesson-nav" aria-label={t('درس‌ها', 'Lessons')}>
          {lessons.map((lesson, index) => (
            <button
              key={lesson.en}
              aria-current={selected === index ? 'page' : undefined}
              onClick={() => setSelected(index)}
            >
              <Icon name="book" size={19} />
              {t(lesson.fa, lesson.en)}
            </button>
          ))}
        </nav>
        <article className="panel lesson">
          <span className="eyebrow">{t('راهنمای میز مافیا', 'MAFIA TABLE GUIDE')}</span>
          <h2>{t(lessons[selected].fa, lessons[selected].en)}</h2>
          <ol>
            {lessons[selected].items.map(([fa, en], index) => (
              <li key={index}>{t(fa, en)}</li>
            ))}
          </ol>
          <div className="actions">
            <Button icon="plus" onClick={() => navigate('/new')}>
              {t('آماده‌سازی بازی', 'Set up a game')}
            </Button>
            <Button variant="secondary" icon="cards" onClick={() => navigate('/roles')}>
              {t('کتابخانه نقش‌ها', 'Role library')}
            </Button>
          </div>
        </article>
      </div>
      <section className="panel glossary">
        <h2>{t('فرهنگ کوتاه اصطلاحات', 'Short glossary')}</h2>
        <dl>
          {terms.map(([fa, en, descFa, descEn]) => (
            <div key={en}>
              <dt>{t(fa, en)}</dt>
              <dd>{t(descFa, descEn)}</dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  );
}
