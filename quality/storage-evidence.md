# شواهد ذخیره‌سازی و انتقال — توسعه داخلی

ثبت در ۲۰۲۶-۱۱-۲۳. این سند گواهی امنیت مستقل، آزمون دستگاه واقعی یا مجوز انتشار نیست.

## نتیجه اجراشده

فرمان `npx vitest run tests/storage tests/integration/domain-storage.test.ts` در checkout فعلی اجرا شد:

- ۵ فایل آزمون، ۳۹ آزمون موفق و صفر شکست.
- ۳۶ آزمون storage و ۳ آزمون ترکیبی domain/storage.
- محیط: Node.js `v24.22.3`، Vitest `5.1.1`، `fake-indexeddb` نسخه `6.2.8`، WebCrypto محیط Node.
- آخرین اجرای ثبت‌شده ساعت ۰۹:۳۵ (زمان محلی گزارش‌شده runner؛ America/Los_Angeles)؛ مدت کل گزارش‌شده Vitest برابر ۱٫۷۲ ثانیه است. این عدد benchmark KDF یا مرورگر موبایل نیست.
- typecheck همان اجرا هیچ خطای storage یا آزمون ترکیبی گزارش نکرد. خطای باقی در آن لحظه مربوط به استفاده رابط PublicDisplay از فیلد حذف‌شده `reason` در projection عمومی بود و برای مالک UI ارسال شد؛ وضعیت کلی پروژه را مالک integration ثبت می‌کند.

## پوشش واقعی

| مرز                           | شاهد                                                                                                                                                                                                     |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CRUD، resume و جداسازی        | ساخت چند workspace، read/update/delete، بستن و باز کردن connection، داده مستقل، tombstone و جلوگیری از ABA                                                                                               |
| CAS                           | دو connection مستقل و revision مشترک؛ تنها یک نویسنده متفاوت پذیرفته می‌شود                                                                                                                              |
| atomic commit                 | شکست مصنوعی quota بعد از نوشتن snapshot/بخشی از batch و شکست asynchronous unique index؛ snapshot/event/receipt همگی rollback و notification موفقیت صادر نمی‌شود                                          |
| idempotency                   | retry هم‌زمان و پس از reopen، یک receipt و یک batch؛ reuse فرمان با محتوای متفاوت رد می‌شود                                                                                                              |
| قفل workspace                 | پیام BroadcastChannel میان instanceها، epoch پایدار، read/write/resume تب فاقد پیام، delayed notification و token جعلی                                                                                   |
| رمزگذاری                      | DEK تصادفی wrapشده با PBKDF2/AES-GCM؛ unwrap مستقل از helper پیاده‌سازی، non-extractable key، عدم plaintext داده/عبارت عبور، nonce تازه، wrong phrase، ciphertext tamper، AAD swap و plaintext downgrade |
| Backup محدود و غیرقابل اعتماد | plain/encrypted round-trip، انتخاب یک بازی یا collection، حجم فایل قبل از خواندن، JSON ناقص/عمیق، prototype key، duplicate identity، sequence/batch ناقص، نسخه ناشناخته، محدودیت KDF پیش از مشتق‌سازی    |
| stage/restore                 | عدم write در stage، token جعلی/instance دیگر/مصرف‌شده، concurrent restore، rollback چند رکورد و قابلیت retry، namespace تازه و حفظ داده قبلی                                                             |
| حذف و Reset                   | clear اتمیک چهار store همین DB، حفظ DB نامرتبط، قفل sessionها/عدم بازنویسی تب stale، rollback clear و حذف محدود یک workspace                                                                             |
| نسخه DB                       | نسخه آینده ناشناخته بدون reset/downgrade رد می‌شود و داده آن حفظ می‌شود                                                                                                                                  |
| اتصال domain                  | ایجاد بازی ساختگی، تخصیص، افشای کارت، شب دستی، اعلان عمومی، export/restore رمزگذاری‌شده، reopen و replay دقیق                                                                                            |
| سازگاری معنایی Import         | snapshot معتبر ساختاری ولی ناسازگار با log، و event معتبر schema ولی دارای نتیجه جعلی، حتی با checksum بازسازی‌شده پیش از restore رد می‌شوند                                                             |

fixtureها عمدا ساختگی‌اند. هیچ آزمون این بخش، قاعده یک سناریوی منتشرشده مافیا را تأیید نمی‌کند.

## قرارداد integration

App باید `openLocalStore` را با `validateDocument`، `validateEvent` و `validateGameHistory` trusted بسازد. callback تاریخچه از `replayGame(null,events)` و مقایسه ساختاری canonical نتیجه با snapshot استفاده می‌کند. snapshot/رویدادها در callback immutable هستند؛ خطای callback داده خصوصی را در پیام storage تکرار نمی‌کند. حالت بدون callback برای storage عمومی فقط کنترل JSON/ساختار/CAS دارد و تأیید قواعد یا معنای بازی نیست.

در resume/visibilitychange، App باید `refreshSession` را فراخوانی کند. قفل، حذف workspace و reset از notificationهای متفاوت استفاده می‌کنند؛ reset فقط پس از تأیید صریح UI فراخوانی می‌شود. تولید فایل پشتیبان بازی کامل باید همه رویدادهای آن را همراه snapshot داشته باشد.

## محدودیت‌ها و کار باز

- `fake-indexeddb` اجرای IndexedDB در حافظه است؛ دوام دیسک، eviction، quota واقعی، private browsing و قطع برق را اثبات نمی‌کند.
- چند instance و notification در Node آزموده شدند؛ تب frozen واقعی، Safari/iOS، WebKit، Firefox و Chromium هنوز آزمون مرورگر/دستگاه می‌خواهند.
- هزینه ۶۰۰٬۰۰۰ iteration انتخاب اولیه است؛ benchmark تأخیر، حافظه و UX روی موبایل انجام نشده است.
- bounds سخت فایل/JSON اعمال می‌شود. نسخه بعدی این کار API signal/لغو و callback async Worker را افزود که در بخش تکمیلی زیر آزموده شده است؛ تجربه پیشرفت/لغو روی دستگاه و هزینه parsing/serialization main thread همچنان gate UI/عملکرد است.
- مقدار `durability:'strict'` و persistence درخواست از مرورگرند؛ Backup مستقل همچنان لازم است.
- این لایه محافظت در برابر XSS، extension پرقدرت، دستگاه آلوده، دست‌کاری مرورگر توسط مالک یا پاک‌سازی قطعی حافظه را تضمین نمی‌کند.
- دسترس‌پذیری UI، آفلاین سرد، service worker، CSP، نصب PWA و تایید گردانندگان در این آزمون‌ها پوشش داده نشده‌اند.

## تکمیل مرز اعتبارسنجی برنامه

در بازبینی رابط، callback سند آرگومان سوم recordId را نیز دریافت کرد. تطبیق payload با کلید واقعی در read/write/export/stage/restore اعمال می‌شود. شش آزمون `tests/app/record-identity.test.ts` حمله Backup با checksum معتبر و شناسه منحرف‌شده، رد نوشتن اشتباه، خواندن/export داده قبلی نامعتبر و اجرای مجدد کنترل هنگام restore را پوشش می‌دهند؛ دو آزمون آخر کلید مرکب ۲۰۹، سقف record key برابر ۲۵۶ و رد ۲۵۷ را در API/Backup می‌سنجند. حدود شناسه domain و workspace/event همان ۱۲۸ باقی مانده‌اند. جزئیات و شواهد جدید در `quality/app-audit.md` ثبت شده‌اند.

مسیرهای مالکیت مرحله نخست: `src/storage/`، `tests/storage/`، `tests/integration/domain-storage.test.ts` و `docs/storage-contract.md`. در مرحله نخست UI/domain تغییر نکردند؛ مالکیت adapter و Worker در مرحله بعد جداگانه واگذار شد. هیچ deployment، remote Git یا تغییر package configuration در این کار انجام نشده است.

## تکمیل Worker، callback async و DB نسخه ۲

فرمان نهایی مرتبط در همین checkout:

`npx vitest run tests/storage tests/integration/domain-storage.test.ts tests/app/engineClient.test.ts tests/app/validation.test.ts tests/app/record-identity.test.ts tests/app/public-channel.test.ts`

نتیجه: **۱۲ فایل و ۱۴۰ آزمون موفق، صفر شکست**؛ شروع ثبت‌شده Vitest برابر ۱۰:۲۵:۵۹ و مدت ۵٫۹۲ ثانیه است. این زمان یک اجرای Node است، نه benchmark مرورگر/KDF/گوشی. آزمون‌های هم‌زمان دیگر مالکین در این شمارش نیستند.

| تغییر                       | شاهد افزوده و محدوده اثبات                                                                                                                                                                                                   |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| history callback قابل await | ۱۲ آزمون `tests/storage/async-history.test.ts`: رد Promise در stage/restore/export، حتی reject با undefined؛ عدم صدور token زودهنگام؛ Retry کنترل‌شده؛ callback با signal.                                                   |
| لغو و reset بین awaitها     | همان فایل: reset/close محلی، reset تب دیگر بدون BroadcastChannel، token قدیمی، reset حین crypto، abort تراکنش شروع‌شده و releaseImport. هیچ write transaction هنگام await validator نگه داشته نمی‌شود.                       |
| epoch پایدار و مهاجرت       | ۳ آزمون `tests/storage/migration.test.ts`: v1 populated با بازی plain و encrypted، event/settings/receipt؛ بایت رکوردها پس از v2 یکسان، unlock و replay دقیق، versionchange، blocked upgrade و rollback epoch همراه clear.   |
| بودجه دو سطح                | ۴ آزمون `tests/storage/backup-budget.test.ts`: plain/encrypted round-trip با مجموع بیش از ۵۰۰٬۰۰۰ node، رد رکورد منفرد بزرگ، رد encrypted expansion پیش از Blob و KDF. سقف کل ۴٬۱۹۴٬۳۰۴ node و سقف متن فایل ۶۴ MiB باقی است. |
| Worker و context            | ۱۹ آزمون `tests/app/engineClient.test.ts`: allowlist پنج عملیات، port Mock قابل terminate، صف محدود، لغو active/queued، callback دیررس، context/null، timeout، خطای ثابت، عدم fallback synchronous و replay aggregate.       |
| adapter همگام legacy        | `validateStoredHistory` نیز بودجه aggregate و per-event جدا دارد؛ تست اضافی، رسیدن دو رکورد امن به اعتبارسنجی معنایی و رد رکورد منفرد بزرگ را کنترل می‌کند. App اصلی برای replay سنگین callback Worker دارد.                 |

### پروب همان بازی سنگین، قبل و بعد

فرمان `node tests/performance/probe-backup-budget.mjs tests/performance/backup-budget-after.json` روی داده مصنوعیِ ۱۰۰ بازیکن، ۵۰۰ منبع توانایی و ۱۰۰ intent پذیرفته‌شده اجرا شد. یک سند بازی با revision برابر ۱۰۳ و ۱۰۳ event تولید می‌کند. snapshot برابر ۹۷٬۰۹۱ node و ۱٬۵۰۲٬۴۳۵ byte است؛ log برابر ۵۲۴٬۵۵۵ node و ۸٬۰۱۰٬۸۶۹ byte است. bundle نهایی **۶۲۱٬۶۵۷ node و ۹٬۵۱۳٬۴۸۰ byte** دارد. بزرگ‌ترین event فقط ۵٬۷۶۳ node و ۸۹٬۳۳۴ byte دارد.

گزارش `backup-budget-probe.json` نشان می‌دهد نسخه قبلی با وجود معتبر بودن domain state و همه eventها، مجموع را به اشتباه با سقف یک رکورد رد می‌کرد. `backup-budget-after.json` همان ساختار را پس از تفکیک حدود معتبر گزارش می‌کند. گزارش قبل حفظ شده است. پروب هیچ داده‌ای در DB نمی‌نویسد؛ فقط ساختار/بودجه bundle را می‌آزماید و به‌تنهایی round-trip رمزگذاری، Worker مرورگر یا سرعت دستگاه را ثابت نمی‌کند.

### محدودیت اندازه که هنوز باز است

`docs/open-issues.md` مورد P1-BACKUP-LARGE را ثبت می‌کند. یک بازی منفرد با journal حدود ۵۴٫۷ MB ممکن است پس از base64 از سقف فایل encrypted عبور کند. اکنون export با خطای صریح `BACKUP_TOO_LARGE` و بدون Blob متوقف می‌شود؛ compression/multipart پیاده نشده و تاریخچه بی‌صدا حذف نمی‌شود. این رفتار، خطای فایل غیرقابل‌ورود را پیشگیری می‌کند اما تکمیل پشتیبان بازی‌های بسیار بزرگ نیست؛ gate کامل F15 همچنان باز است.

typecheck هم‌زمان این دور به خطای JSX فایل در حال ویرایش `src/features/StatsPage.tsx:64` برخورد کرد و برای مالک integration گزارش شد؛ نتیجه typecheck نهایی پس از ثبات checkout توسط مالک ثبت می‌شود. این گزارش قبولی سراسری build یا انتشار را ادعا نمی‌کند.

## تکمیل نشست بی‌استفاده و بازبینی AppProvider

پس از ثبات ویرایش StatsPage، typecheck دوباره موفق شد. در بازبینی بعدی، مالک root دو اصلاح AppProvider و API محدود `discardSession` را مجاز کرد. این API بدون I/O فقط ارجاع همان token/کلید را در instance کنار می‌گذارد؛ قفل سراسری، epoch و داده workspace تغییر نمی‌کنند.

فرمان `npx vitest run tests/integration/app-provider.test.ts tests/storage/encryption.test.ts` در ۱۰:۳۳:۱۹ اجرا شد: **۱۴ آزمون موفق در ۲ فایل**، مدت ۲٫۴۹ ثانیه؛ typecheck همراه این تغییر هم موفق شد. یکی از شش آزمون encryption جدید است و بی‌اعتبار شدن token انتخابی، معتبر ماندن دو session دیگر در همان instance/connection مستقل و عدم تغییر metadata/notification را می‌سنجد. هشت آزمون AppProvider، raceهای attach/load و بسته شدن اتصال/لغو Worker را روی HookHarness واقعی با I/O کنترل‌شده بررسی می‌کنند. جزئیات AUD-10 تا AUD-12 در `quality/app-audit.md` است.

این اجرای هدفمند با اجرای ۱۴۰تستی قبلی هم‌پوشانی دارد؛ دو عدد نباید با هم جمع و به‌عنوان شمار آزمون‌های مستقل همان اجرا معرفی شوند. gateهای مرورگر، دستگاه واقعی، پشتیبان بسیار بزرگ و انتشار همچنان جدا هستند.
