# بازبینی مرز داده و رقابت عملیات رابط

تاریخ: ۲۰۲۶-۱۱-۲۳. این بررسی، بازبینی کد و آزمون کنترل‌شده Promise/IndexedDB است؛ اجرای مرورگر واقعی، آزمون موبایل یا تایید انتشار نیست. فایل‌های AppProvider، useDraft، history، PrivateCards، GamePage، PublicDisplay و ModeratorControls و مسیرهای مصرف مرتبط خوانده شدند. تغییرهای AppProvider و رابط هم‌زمان توسط مالک integration انجام می‌شوند؛ وضعیت زیر آخرین شاهد این بازبین است.

## اصلاح‌های انجام‌شده در این کار

### AUD-01 — شناسه داخلی متفاوت از کلید ذخیره — P1، اصلاح و آزموده شد

مسیر: `src/app/validation.ts`، `src/storage/{types,backup,store}.ts`.

بازسازی: یک Backup با checksum معتبر بسازید که دو گروه در کلیدهای `first` و `other`، هر دو revision برابر ۱، داشته باشد؛ payload گروه اول دارای `id: 'other'` باشد. پیش‌تر اعتبارسنجی ساختار هر گروه موفق بود. GroupsPage برای ویرایش از `group.value.id` استفاده می‌کند، بنابراین ذخیره گروه اول به کلید گروه دوم و با همان revision می‌رفت و CAS مانع آن نمی‌شد.

اصلاح: storage کلید واقعی را به آرگومان سوم trusted callback می‌دهد. validator برای games/groups/presets برابری `value.id` با آن کلید و برای scenarios برابری `id@version` را کنترل می‌کند. کنترل در read/write/export/stage/restore اجرا می‌شود. داده و URL ورودی تغییر نمی‌کنند. settings/history تنها JSON محدود و بی‌اثر می‌پذیرند و ممکن است پیش‌نویس ناقص داشته باشند.

شاهد: `tests/app/record-identity.test.ts` فایل قابل حمل را پیش از restore رد می‌کند، سالم ماندن مقصد را بررسی می‌کند، نوشتن منحرف‌شده را رد می‌کند، داده قبلی نامعتبر را در read/export رد می‌کند و ارسال مجدد کلید در restore را می‌سنجد. `validation.test.ts` تطبیق چهار خانواده سند، نسخه سناریو و عدم تحمیل شناسه payload به settings را می‌سنجد.

### AUD-02 — پایان زودهنگام pending و flush پیش‌نویس — P1، اصلاح و آزموده شد

مسیر: `src/app/useDraft.ts` و کنترلر مشترک واقعی `src/app/draftQueue.ts`.

بازسازی: نوشتن A را معلق نگه دارید؛ ویرایش AB را در صف بگذارید؛ A را تکمیل کنید ولی AB هنوز منتظر بماند. پیاده‌سازی قبلی در finally مربوط به A، pending را false می‌کرد. همچنین flush فقط Promise موجود هنگام فراخوانی را انتظار می‌کشید؛ ویرایش اضافه‌شده در طول انتظار از این تضمین بیرون می‌ماند.

اصلاح: pending بر اساس تعداد کارهای صف است، نسخه ویرایش امکان ادغام تغییرهای هنوز آغازنشده را می‌دهد، و flush تا ثابت شدن آخرین tail ادامه می‌یابد. مقدار نوشتن از ویرایش‌های بعدی مستقل است. خطای CAS صف را متوقف و متن محلی تازه را حفظ می‌کند؛ retry خودکار روی revision جدید انجام نمی‌شود. beforeunload وضعیت همگام خود صف را می‌خواند و به زمان render وابسته نیست.

شاهد: `tests/app/draftQueue.test.ts` دو نوشتن کنترل‌شده، تغییر حین flush، ادغام بدون revision تکراری، توقف پس از CAS و عدم تاثیر mutation بیرونی را می‌سنجد.

### AUD-03 — تکمیل دیرهنگام فضای قبلی در پیش‌نویس جدید — P1، اصلاح و آزموده شد

بازسازی: خواندن draft در فضای A را معلق کنید؛ context را به فضای B یا شناسه سند دیگر تغییر دهید؛ خواندن A را با WORKSPACE_LOCKED رد کنید. قبلاً catch قدیمی بدون بررسی cancelled، conflict را برای B فعال و report را فراخوانی می‌کرد. revision، ready و current نیز برای سند جدید صریح reset نمی‌شدند.

اصلاح: هر ترکیب store/session/id یک DraftQueue و مقدار اولیه مستقل می‌سازد. در render پیش از effect نیز مقدار context قبلی نمایش داده نمی‌شود. dispose دریافت ویرایش و publish/report را می‌بندد؛ کارهای قبلاً پذیرفته‌شده فقط با adapter و کلید قبلی خود خاتمه می‌یابند. flush context منقضی‌شده false است. سند جدید absent با expectedRevision برابر null آغاز می‌شود.

شاهد: تست دیررس read موفق/ناموفق، صف قدیمی در حال تخلیه، revision مستقل سند جدید و ممنوعیت overwrite داده ناخوانا. بستن اجباری مرورگر همچنان تضمین پایان I/O ایجاد نمی‌کند.

## یافته‌های تحویل‌شده به مالک رابط

### AUD-04 — ذخیره قدیمی و خروج از دفتر، یادداشت تازه را ناقص نگه می‌داشت — P1، اصلاح و آزمون Node انجام شد؛ پذیرش مرورگر باز است

مسیر اولیه: `ModeratorNotes` در GamePage. بازسازی نخست: A را تایپ کنید، command آن را شروع و پاسخ را معلق کنید؛ AB را تایپ کنید؛ پاسخ A را آزاد کنید. پاسخ قدیمی و همگام‌سازی با saved می‌توانستند AB را با A جایگزین کنند. بازسازی دوم: پیش از debounce از Notes به Table بروید و پشتیبان تک‌بازی بگیرید. پس از افزودن draft مستقل، متن در settings باقی می‌ماند اما cleanup صف را پیش از flush یادداشت dispose می‌کرد؛ در نتیجه game.notes و فایل تک‌بازی هنوز متن قدیمی داشتند. همچنین شکست CAS خودِ draft، دفتر را غیرفعال می‌کرد ولی پنل بازیابی فقط تعارض game.notes را نشان می‌داد و متن ناموفق راه دانلود مشخصی نداشت.

اصلاح اجراشده در `src/app/useModeratorNote.ts` و اتصال آن در `src/features/GamePage.tsx`: hook در طول عمر GamePage باقی می‌ماند؛ تغییر تب آن را unmount نمی‌کند. شاخه خصوصی کارت همچنان early return دارد و دفتر در DOM آن شاخه رندر نمی‌شود. `flush(): Promise<boolean>` پیش‌نویس محلی را پیش از فرمان بازی پایدار می‌کند، فراخوانی‌های همزمان را به همان عملیات متصل می‌کند، متن تازه حین فرمان را در دور بعد ثبت می‌کند و تا ذخیره acknowledgement نهایی منتظر می‌ماند. پیش از Export تک‌بازی، flush موفق الزامی است؛ شکست یا تعارض ساخت فایل را متوقف و کاربر را به Notes هدایت می‌کند. بستن dialog، Export معلق را abort می‌کند و پاسخ دیرهنگام آن دانلود نمی‌شود.

تعارض draft اکنون متن کاربر، گزینه دانلود و مسیر خواندن نسخه تازه برای مقایسه را نگه می‌دارد. `useDraft.reload()` فقط با درخواست صریح کاربر صف همان scope را جایگزین می‌کند؛ در حالت pending اجرا نمی‌شود، flush صف قبلی false می‌شود و خواندن نسخه تازه به‌تنهایی هیچ نوشتن یا auto-rebase ایجاد نمی‌کند. انتخاب نسخه پس از بررسی لازم است. اگر یادداشت بازی پس از نمایش تعارض دوباره تغییر کند، بررسی قبلی اجازه بازنویسی متن تازه را نمی‌دهد. پیش‌نویس بازیابی‌شده‌ای که متنش قبلاً در بازی ثبت شده، بدون فرمان تکراری clean می‌شود. سقف اعتبارسنجی و ویرایش با یادداشت معتبر دامنه، ۲۰٬۰۰۰ نویسه، هماهنگ شد؛ یادداشت legacy معتبر در این اندازه مسدود نمی‌شود. ساختار GameState/GameEvent و فایل‌های P0 تغییر نکردند.

شاهد آزمون: در ۲۰۲۶-۱۱-۲۳، `tests/integration/moderator-note.test.ts` با ۱۰ آزمون و `tests/integration/game-note-backup.test.ts` با ۴ آزمون سبز شدند؛ ۸ آزمون موجود `tests/app/draftQueue.test.ts` نیز سبز ماندند و typecheck کامل گذشت. آزمون‌های تازه از `tests/integration/hookHarness.ts` برای زمان‌بندی کنترل‌شده hooks، effectها و Promiseها استفاده می‌کنند؛ خودِ useModeratorNote، useDraft، DraftQueue و مسیر component در GamePage اجرا می‌شوند. پوشش شامل A/AB با فرمان معلق، flush همزمان، CAS پیش‌نویس و انتخاب صریح پس از reload، تغییر دوباره متن پیش از انتخاب، یادداشت legacy، بازیابی پس از بازکردن مجدد صفحه، Notes → Table → Backup، جلوگیری از فایل در تعارض، شاخه کارت و دانلود دیرهنگام است. این شواهد Node با React mock هستند و تایید اجرای واقعی DOM، IndexedDB مرورگر یا آفلاین محسوب نمی‌شوند.

معیار باقی‌مانده برای بستن AUD-04: در build نهایی و مرورگر واقعی، مسیر Notes → Table → Backup را با تغییر سریع A/AB و ذخیره کند اجرا و محتویات فایل یا Import آن را بررسی کنید؛ آخرین متن باید در game.notes باشد. با دو تب واقعی، تعارض draft و یادداشت بازی را ایجاد کنید؛ نسخه دیگر نباید خودکار بازنویسی شود و فایل تک‌بازی تا حل تعارض نباید دانلود شود. دانلود متن ناموفق، reload برای مقایسه و انتخاب نسخه باید عملی بررسی شوند. خروج کامل از GamePage و بازکردن دوباره آن باید draft ثبت‌شده را بازیابی کند؛ بستن dialog هنگام Export نباید دانلود دیرهنگام بسازد. DOM و درخت دسترس‌پذیری کارت خصوصی نباید متن دفتر را داشته باشند. مسیر اصلی پس از آماده‌سازی آفلاین، با قطع واقعی شبکه نیز باید آزموده شود.

مرز ماندگاری: خروج کامل از صفحه فقط به پیش‌نویسی متکی است که نوشتن آن در ذخیره محلی موفق شده است؛ async cleanup تضمین ثبت فرمان تازه در بازی نیست. شکست ذخیره، بستن اجباری مرورگر/سیستم‌عامل و توقف پیش از پایان I/O می‌توانند آخرین ویرایش را ناتمام بگذارند. متن دارای تعارض ممکن است فقط در حافظه صفحه باقی مانده باشد؛ رابط پیش از خروج، دانلود آن را پیشنهاد می‌کند. موفقیت اجباری flush در این وضعیت‌ها ادعا نمی‌شود.

### AUD-05 — شکست تراکنش lock و باقی ماندن اطلاعات روی صفحه — P1، اصلاح کد مالک دیده شد؛ آزمون رابط هنوز باز

بازسازی در نسخه خوانده‌شده: کارت/یادداشت خصوصی را باز کنید؛ تراکنش پایدار lock را با خطای ذخیره شکست دهید؛ `store.lock` session محلی را invalidate می‌کند اما `AppProvider.lock` تنها پس از موفقیت await، clearSession را اجرا می‌کرد. در catch معمولی نقش/یادداشت قبلی روی صفحه باقی می‌ماند.

نسخه تازه AppProvider اکنون clearSession را پیش از await store.lock اجرا می‌کند و خطای قفل سایر تب‌ها را با متن مستقل گزارش می‌دهد. بنابراین UI در همین تب به موفقیت تراکنش قفل وابسته نیست. بازبینی کد اصلاح را تایید می‌کند؛ شکست مصنوعی ذخیره در browser QA هنوز باید همین رفتار را نشان دهد.

### AUD-06 — گزارش عملیات context قبلی و پاک شدن فضای جدید — P1، تحویل مالک AppProvider

بازسازی: command یا load فضای A را معلق کنید؛ فضای B را باز کنید؛ Promise قدیمی A را با WORKSPACE_LOCKED رد کنید. report عمومی قبلی بدون بررسی session صادرکننده، clearSession را روی B اجرا می‌کرد. دو درخواست unlock که با ترتیب معکوس کامل شوند نیز می‌توانند intent تازه‌تر کاربر را جابه‌جا کنند. Boolean saving مشترک نیز با دو عملیات هم‌پوشان زود false می‌شود.

اصلاح لازم: generation/token برای intent ورود و session مرجع برای عملیات، کنترل context در catch/return، و شمارنده کارهای فعال. WORKSPACE_NOT_FOUND/closed پس از reset و resume باید پاک‌سازی داده صفحه را نیز پوشش دهند. load فعلی برای موفقیت قدیمی کنترل sequence و session دارد؛ همین محافظت باید خطا و عملیات ورودی را نیز در بر بگیرد. برخی خوانندگان ویژگی مانند GameHistory مستقیماً `.catch(app.report)` دارند و باید از خطای منقضی‌شده جلوگیری کنند.

### AUD-07 — فضای نام و چرخه عمر نمای عمومی — P1/P2، اصلاح و آزموده شد

بازسازی اولیه: بازی را به workspace تازه restore کنید؛ شناسه game عمداً حفظ می‌شود. دو بازی مستقل در دو تب با کانال قدیمی `mafia-public:gameId` به یک نمای عمومی پیام می‌فرستادند. نسخه خوانده‌شده اکنون workspaceId و gameId را در کانال/مسیر عمومی دارد؛ این بخش اصلاح شده است.

بازسازی باقی‌مانده: یک بازی در یک workspace را در دو تب گرداننده باز کنید، نمای عمومی را باز نگه دارید، یکی از گرداننده‌ها از GamePage خارج شود. پیام عمومی public-closed بدون publisherId، نمایش مرتبط با گرداننده دیگر را نیز پاک می‌کند. پیام public-state قدیمی نیز بدون guard revision پذیرفته می‌شود؛ قطع ناگهانی publisher ممکن است اصلاً cleanup نفرستد و connected برای همیشه صحیح باقی بماند.

اصلاح اجراشده: `src/app/public-channel.ts` برای هر ناشر publisherId مستقل، revision نزولی‌ناپذیر و liveness نگه می‌دارد. فقط آخرین view مجاز یک بار نگهداری می‌شود؛ map ناشرها صرفاً revision/lastSeen دارد. closed تنها ناشر مربوط را حذف و درخواست refresh می‌کند. پاسخ قدیمی یا محتوای متناقض در یک revision نتیجه تازه‌تر را جایگزین نمی‌کند. heartbeat هر ۴ ثانیه و expiry پس از بیش از ۱۲ ثانیه، disconnected/stale را آشکار می‌کند. آخرین وضعیت عمومی قبلی با اخطار صریح نگهداری می‌شود؛ این زمان‌ها تضمین زمان‌بندی تب پس‌زمینه نیستند. درخواست refresh برای پاسخ تکراری stale تکرار بی‌پایان ایجاد نمی‌کند. pagehide ناشر را می‌بندد و pageshow شناسه ناشر تازه می‌سازد. نام کانال از segmentهای encodeشده workspaceId و gameId تشکیل می‌شود.

parser پیش از نمایش، کلیدهای دقیق پیام و همه objectهای تو در تو را کنترل می‌کند؛ full GameState، role/team بازیکن، notes، scenario، reason، ruleRefs و تایمر moderator رد می‌شوند و silently strip نمی‌شوند. خواص getter/prototype و payload غیر JSON اجرا نمی‌شوند. ظرف داده کانال ۳۲ MiB، رشته ۸۰٬۰۰۰ بایت، نامزدهای ناشر ۱۶ و tombstoneهای closed حداکثر ۱۲۸ است؛ این bounds با سقف schema دامنه برای ۱۰٬۰۰۰ بازیکن و ۱۰۰ تیم سازگارند و هدف عملکرد تضمین‌شده برای چنین تعداد بزرگی نیستند.

PublicDisplay بدون اتصال DB/session فقط این projection را دریافت می‌کند. نام winnerTeamNames و نام winnerPlayerIds پس از پایان در UI نمایش می‌یابد؛ دلیل داوری هرگز پذیرفته نمی‌شود. phaseName=null در فاز فعال عنوانی تولید نمی‌کند. این اتصال همان مرورگر است؛ دفاع در برابر کد مخرب دارای دسترسی همان origin یا احراز هویت مستقل نیست. آزمون‌های ۲۴گانه در `tests/app/public-channel.test.ts` مرز payload، ادعای نتیجه نهایی، namespace، چند ناشر، ترتیب revision، expiry و bounds را پوشش می‌دهند؛ رفتار واقعی BroadcastChannel و BFCache در browser QA باقی است.

### AUD-08 — ساخت بازی از snapshot قدیمی پیش از flush — P1، اصلاح کد مالک دیده شد؛ آزمون رابط هنوز باز

بازسازی: create را هنگامی بزنید که ذخیره draft منتظر است؛ پیش از پایان flush، نام یا نقش‌ها را تغییر دهید. create قبلی مقدار d و validation را از render قدیمی capture کرده بود و busy را پس از await فعال می‌کرد. نتیجه ممکن است با پیش‌نویس تازه ذخیره‌شده متفاوت ساخته شود.

نسخه تازه SetupPage، busy را پیش از await فعال می‌کند و همه کنترل‌های فرم را در fieldset با disabled={busy} قرار می‌دهد. بنابراین snapshot شروع create تا پایان آن از مسیر ورودی عادی فرم ثابت است. اصلاح flush به‌تنهایی closure قدیمی را تازه نمی‌کرد؛ این تغییر UI مکمل آن است. آزمون Promise معلق/ویرایش فرم در browser QA همچنان لازم است.

### AUD-09 — طول کلید مرکب سناریو — P2، اصلاح و آزموده شد

بازسازی اولیه: Schema دامنه برای id تا ۱۲۸ نویسه و version تا ۸۰ نویسه اجازه می‌دهد؛ کلید id@version تا ۲۰۹ نویسه می‌رسد ولی storage قبلاً برای همه کلیدها سقف ۱۲۸ داشت. سناریوی معتبر با شناسه بلند پس از اعتبارسنجی domain در ذخیره رد می‌شد.

اصلاح مصوب اجرا شد: `recordKey` با سقف ۲۵۶ code point مستقل از `id` با سقف ۱۲۸ است. همه کلیدهای collection در write/read/delete/notification/export/stage/restore از حد جدید استفاده می‌کنند؛ شناسه workspace، game، event و حدود payload دامنه افزایش نیافته‌اند. هیچ hash، کوتاه‌سازی، normalize یا تغییر متن شناسه صورت نمی‌گیرد. آزمون مرزی سناریو با کلید ۲۰۹، draft.builder با prefix، رکورد ۲۵۶، round-trip و delete موفق است. کلید ۲۵۷ در API و Backup دارای checksum بازسازی‌شده رد می‌شود؛ group.id برابر ۱۲۹ همچنان نامعتبر است. این دو آزمون به `tests/app/record-identity.test.ts` اضافه شده‌اند.

## مرزهای محرمانگی که در کد تایید شدند

- PrivateCards فقط کارت فعلی را render می‌کند، پس از ثبت disclosure آن را نشان می‌دهد و نسل درخواست را با hide/blur/visibility/pagehide/pageshow/hashchange باطل می‌کند.
- Shell با workspaceId و GamePage با gameId کلیدگذاری شده‌اند؛ route فعلی local state کارت را میان دو بازی/فضا reuse نمی‌کند. این شاهد کد است، نه تایید رفتار screenshot یا task switcher یک دستگاه خاص.
- PublicDisplay خارج از AppProvider است و workspace را unlock یا DB را load نمی‌کند؛ publisher از projectPublicGame استفاده می‌کند. صحت allowlist در تست‌های دامنه پوشش جدا دارد.
- فایل Backup و گزارش کامل محرمانه‌اند. رمزگذاری workspace حفاظت یک PDF چاپ‌شده، فایل plain export یا دستگاه/افزونه دارای دسترسی را وعده نمی‌دهد.
- ModeratorControls تصمیم دستی را با reason و command ثبت می‌کند؛ نتیجه شب تا اعلان جداگانه عمومی نمی‌شود. بررسی کد رابط جای Golden Test قواعد سناریو نیست.

## شواهد آزمون

۱. `npx vitest run tests/app/validation.test.ts tests/app/record-identity.test.ts tests/storage tests/integration/domain-storage.test.ts`: تعداد ۷ فایل و ۷۵ آزمون، بدون شکست؛ ساعت ۰۹:۴۸ (زمان محلی گزارش‌شده runner؛ America/Los_Angeles).

۲. `npx vitest run tests/app`: تعداد ۵ فایل و ۶۰ آزمون، بدون شکست؛ ساعت ۰۹:۵۱ (زمان محلی گزارش‌شده runner؛ America/Los_Angeles). از این‌ها ۸ آزمون صف، ۴ آزمون مرز شناسه و ۳۲ آزمون validator متعلق به تغییرهای این بازبین‌اند؛ بقیه آزمون‌های setup/utilities موجودند.

۳. `npx vitest run tests/storage tests/integration/domain-storage.test.ts tests/app`: تعداد ۱۰ فایل و ۹۹ آزمون بدون شکست، ساعت ۰۹:۵۳ (زمان محلی گزارش‌شده runner؛ America/Los_Angeles)؛ پیش از افزودن پروتکل عمومی.

۴. `npx vitest run tests/app/public-channel.test.ts`: تعداد ۲۴ آزمون بدون شکست، ساعت ۰۹:۵۹ (زمان محلی گزارش‌شده runner؛ America/Los_Angeles). آزمون پایان بازی از فرمان واقعی domain، projection و parser کانال عبور می‌کند و نبود SECRET\_ در پیام را بررسی می‌کند.

۵. `npx vitest run tests/storage tests/integration/domain-storage.test.ts tests/app`: تعداد ۱۱ فایل و ۱۲۳ آزمون بدون شکست، ساعت ۱۰:۰۰ (زمان محلی گزارش‌شده runner؛ America/Los_Angeles)؛ شامل پروتکل عمومی جدید.

۶. `npx vitest run tests/storage tests/integration/domain-storage.test.ts tests/app`: تعداد ۱۱ فایل و ۱۲۵ آزمون بدون شکست، ساعت ۱۰:۰۲ (زمان محلی گزارش‌شده runner؛ America/Los_Angeles)؛ شامل دو آزمون مرزی کلید مرکب.

۷. `npm run typecheck`: پس از اتصال پروتکل، UI عمومی و اصلاح کلید مرکب موفق. این نتیجه وضعیت آن لحظه checkout مشترک است؛ مالک integration نتیجه build و تست مجموعه نهایی را مستقل ثبت می‌کند.

هیچ browser QA، تست screen reader، آزمون native Safari/iOS یا تایید نهایی امنیت در این سند ادعا نشده است. نبود شکست در این آزمون‌ها جای رفع یافته‌های باز بالا و gateهای انتشار را نمی‌گیرد.

## تکمیل اجرای Worker و async Backup

EngineClient در `src/app/engineClient.ts` و endpoint در `src/domain/engine.worker.ts` داده-only هستند. token نشست فقط در main thread می‌ماند؛ تغییر identity آن، پاک کردن نشست یا dispose، Worker فعال و Promiseهای قبلی را باطل می‌کند. شناسه درخواست/generation و instance Worker مانع اعمال پاسخ دیررس می‌شوند. Worker پنج عملیات ثابت دارد، به DB/key/network متصل نیست و نبود آن fallback همگام ایجاد نمی‌کند. قرارداد کامل در `docs/worker-contract.md` است.

۱۹ آزمون `tests/app/engineClient.test.ts` صف FIFO، سقف active+pending، تغییر ورودی caller پس از enqueue، queued/active abort، context change/null، late callback، metadata اشتباه، timeout، dispose، worker/messageerror، خطای خصوصی بدون echo، نبود Worker و dispatch واقعی پنج عملیات را می‌سنجند. یک fixture aggregate بیش از ۵۰۰٬۰۰۰ node به مرز semantic می‌رسد؛ چنین fixtureی عمداً event معتبر نیست و نتیجه invalid صحیح است. این تست mock، DedicatedWorker واقعی یا cache آفلاین asset را اثبات نمی‌کند.

Storage اکنون history callback `void | Promise<void>` با signal دارد. stage token پس از await همه کنترل‌ها صادر می‌شود؛ restore validation/crypto بیرون تراکنش و write نهایی پس از بررسی durable resetEpoch است. در DB v2 فقط metadata غیرخصوصی افزوده شده است. ۱۲ تست async و ۳ تست migration، رد callback، لغو، reset بدون notification، releaseImport، حفظ byte داده قبلی و unlock/replay را پوشش می‌دهند. جزئیات در `quality/storage-evidence.md` ثبت است.

آخرین اجرای مرتبط: **۱۲ فایل، ۱۴۰ آزمون موفق** با فرمان درج‌شده در همان سند، ساعت شروع ۱۰:۲۵:۵۹. typecheck سراسری هم‌زمان به StatsPage در حال ویرایش برخورد کرد و به root گزارش شد؛ هیچ فایل متعلق به مالک دیگر برای رفع آن تغییر نکرد.

مشکل حجم فایل encrypted بازی منفرد به‌صورت **P1 باز** در `docs/open-issues.md` باقی مانده است. جلوگیری از دانلود فایل بزرگ‌تر از سقف با `BACKUP_TOO_LARGE` آزموده شد؛ این رفتار نباید به‌عنوان پشتیبانی کامل همه اندازه‌ها یا بسته شدن gate Backup معرفی شود.

مالکیت ادامه `useDraft` و `draftQueue` برای افزودن reload صریح پس از تعارض، به مالک `useModeratorNote` منتقل شد؛ این بازبین پس از انتقال آن فایل‌ها را تغییر نداد. سناریوی A/AB و conflict recovery رابط همچنان باید همراه آن تغییر و مرورگر بررسی شود.

## بازبینی دوم AppProvider و اصلاح محدود

### AUD-10 — load منقضی می‌توانست load فضای تازه را بی‌اثر کند — P1، اصلاح و آزموده شد

مسیر: `src/app/AppProvider.tsx`، تابع `load` و فراخوانی آن پس از await در `saveDocument`/`command`/`create`/حذف. در نسخه پیش از اصلاح، `load(s)` پیش از کنترل اینکه s هنوز نشست جاری است، `loadSequence` را افزایش می‌داد.

بازسازی کنترل‌شده: completion یک write متعلق به A را معلق کنید؛ B را باز کنید و خواندن بازی‌های B را معلق نگه دارید؛ completion قبلی A را آزاد کنید تا callback آن `load(A)` را بخواند؛ سپس داده B را آزاد کنید. پیش‌تر load(A) شمارنده را عوض می‌کرد، سپس با token منقضی شکست می‌خورد؛ پاسخ معتبر B هم به علت sequence قدیمی کنار گذاشته می‌شد. در این ترتیب Promiseها، B می‌توانست با games خالی باقی بماند. این بازسازی مرز async API است و مدعی اثبات زمان‌بندی خاص دیسک یک مرورگر نیست.

اصلاح: کنترل `sessionRef.current === s` پیش از هر تغییر sequence و پیش از شروع خواندن. تست خودِ AppProvider با HookHarness و adapter دارای I/O معلق، حفظ `game-B`، عدم read دوباره با token A و عدم پیام خطای قدیمی را بررسی می‌کند.

### AUD-11 — شکست attach با افزایش epoch خودش بی‌صدا می‌شد — P1، اصلاح و آزموده شد

مسیر: `attach` و `authenticate` در همان فایل. بازسازی: unlock موفق باشد، ولی خواندن یک game به علت داده نامعتبر `INVALID_DATA` بدهد. attach قبلی clearSession می‌کرد و epoch را بالا می‌برد؛ catch بیرونی authenticate، همین شکست جاری را خطای منقضی می‌پنداشت و report را حذف می‌کرد. UI به gate برمی‌گشت ولی دلیل شکست دیده نمی‌شد. همچنین موفقیت attach بعد از lock در await نهایی workspace list هنوز می‌توانست true برگردد.

اصلاح: attach نتیجه boolean دارد و پس از هر await، epoch و reference نشست را کنترل می‌کند. در خطای متعلق به همان attach، clear و report بدون await بینشان انجام می‌شوند؛ خطای منقضی هیچ پیام جدیدی را پاک نمی‌کند. authenticate همان boolean را برمی‌گرداند. `DialogNoticeContext` بیرونی حفظ شده است.

### AUD-12 — token نشست بازشده ولی attach نشده در RAM می‌ماند — P2، اصلاح و آزموده شد

clearSession مالک UI/Worker است و به‌تنهایی Set/WeakMap نشست‌های storage را پاک نمی‌کند. در شکست attach پس از unlock، token و ارجاع CryptoKey می‌توانستند تا close/reset در instance باقی بمانند. قفل عمومی برای پاک کردن یک token بی‌استفاده، اثر ناخواسته روی تب‌های دیگر همان فضا داشت.

API مصوب `discardSession(session):void` فقط token معین را از Set/WeakMap همان instance حذف می‌کند؛ idempotent است و هیچ DB write، lockEpoch یا broadcast ندارد. attach شکست‌خورده/منقضی و unlock دیررسِ استفاده‌نشده از آن استفاده می‌کنند. clearSession عمومی و دکمه lock همچنان مسیر قفل سراسری قبلی را دارند. حذف ارجاع برنامه، تضمین پاک‌سازی فیزیکی حافظه نیست.

آزمون storage روی فضای encrypted، token کنارگذاشته را در read/refresh نامعتبر می‌بیند، اما session دیگر همان instance و session یک connection مستقل را معتبر نگه می‌دارد؛ رکورد workspace/epoch و notificationها ثابت می‌مانند. discard دوباره و پس از close نیز بی‌اثر و بدون خطاست.

### شاهد نهایی این اصلاح

`npx vitest run tests/integration/app-provider.test.ts tests/storage/encryption.test.ts`: **۲ فایل، ۱۴ آزمون موفق**؛ شروع ثبت‌شده ۱۰:۳۳:۱۹ و مدت ۲٫۴۹ ثانیه. هشت آزمون نخست، خودِ تابع AppProvider با HookHarness و EngineClient واقعی را اجرا می‌کنند؛ storage I/O و Worker port برای کنترل ترتیب پاسخ‌ها mock هستند. شش آزمون encryption از IndexedDB آزمایشی و WebCrypto استفاده می‌کنند. `npm run typecheck` پس از همین تغییر موفق شد.

علاوه بر دو race بالا، تست‌ها پاسخ attach منقضی، lock در آخرین await، unlock دیررس بدون قفل سراسری، پیام lock قدیمی برای token تازه، پاک شدن state و terminate شدن compute هنگام closed/versionchange و انتقال signal تاریخچه به replay را پوشش می‌دهند. این‌ها آزمون DOM، DedicatedWorker مرورگر، BFCache یا رفتار واقعی موبایل نیستند. جزئیات UI/مرورگر همچنان gate مستقلی دارند.
