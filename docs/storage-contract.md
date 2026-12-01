# قرارداد ذخیره‌سازی، فضای محلی و پشتیبان — ساختار DB نسخه ۲

وضعیت: قرارداد مشترک تأییدشده برای پیاده‌سازی داخلی در ۲۰۲۶-۱۱-۲۳؛ کارایی KDF و رفتار دستگاه واقعی هنوز gate انتشارند. این سند متعلق به مخزن محصول است. API در این سند حد مشترک `src/storage/` با domain و UI را مشخص می‌کند؛ وابستگی مستقیم به domain، React یا سرویس شبکه ندارد.

## ۱. تصمیم و محدوده

داده‌های کاربر در IndexedDB همان origin نگهداری می‌شوند. `localStorage` محل نگهداری بازی، نقش، کلید، عبارت عبور یا Backup نیست. فایل‌های ثابت برنامه و service worker مسئولیت جدا دارند؛ حذف cache برنامه نباید DB را حذف کند.

| گزینه                            | تناسب با نیاز فعلی                                                                                                                     | تصمیم                                                             |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| IndexedDB خام + wrapper شخصی     | تراکنش و کلید مرکب کافی دارد؛ مدیریت lifecycle، خطا و completion باید در پروژه بازنویسی و آزموده شود.                                  | ممکن، ولی صرفه‌ای در بازنویسی wrapper عمومی دیده نشد.             |
| `idb` بسته‌بندی‌شده همراه برنامه | API نزدیک استاندارد، Promise برای request و `tx.done` برای پایان تراکنش؛ برای collectionهای کلیدمحور و CAS مناسب است.                  | انتخاب پیشنهادی؛ نسخه دقیق و lockfile را مالک ابزار تثبیت می‌کند. |
| Dexie                            | query، schema DSL و قابلیت‌های پیشرفته مفید دارد؛ این لایه اکنون query واکنشی یا join پیچیده ندارد. قوانین عمر تراکنش همچنان برقرارند. | وابستگی اضافه فعلا توجیه ندارد.                                   |

هیچ dependency از CDN بارگذاری نمی‌شود. تست واحد از `fake-indexeddb` و Vitest استفاده می‌کند؛ fake اثبات رفتار دیسک، quota، Safari، eviction یا قطع برق نیست.

## ۲. مدل داده و نسخه‌ها

- نام DB پیش‌فرض: `mafia-platform-local`؛ نسخه ساختار IndexedDB: `2`.
- نسخه wire schema ذخیره: `1`؛ envelope پیش‌فرض پشتیبان نسخه `1` و خروجی فشرده اختیاری نسخه `2` است. این‌ها با نسخه قواعد سناریو و `engineContract` تفاوت دارند.
- collectionها: `games`, `groups`, `presets`, `scenarios`, `settings`, `history`.
- همه payloadها JSON-safe هستند: null، boolean، رشته، عدد finite، آرایه و plain object. Date، Map، Set، bigint، undefined، function، cycle و prototype سفارشی پذیرفته نیستند.
- کلیدهای `__proto__`، `prototype` و `constructor` در هر عمق رد می‌شوند؛ هیچ import با merge ناامن وارد object موجود نمی‌شود.
- شناسه‌ها رشته محدود و غیرتهی‌اند. مرز workspace در کلید ذخیره است؛ `workspaceId` نباید بخشی از GameState باشد تا انتقال به namespace تازه معنای بازی را تغییر ندهد.

Object storeها:

| Store        | کلید                              | داده/هدف                                                                                                                  |
| ------------ | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `workspaces` | `id`                              | label عمومی، زمان‌ها، نسخه ساختار، lockEpoch، نوع حفاظت و DEK تصادفی wrapشده با کلید مشتق از عبارت عبور                   |
| `documents`  | `[workspaceId, collection, id]`   | revision، tombstone یا payload کدشده؛ index روی workspace و workspace+collection                                          |
| `events`     | `[workspaceId, gameId, sequence]` | رویدادهای append-only با header هماهنگی و payload کدشده؛ index روی workspace و workspace+game                             |
| `commits`    | `[workspaceId, gameId, commitId]` | رسید idempotency شامل fingerprint درخواست و revision/lastSequence نتیجه؛ بخش حساس در workspace محافظت‌شده رمزگذاری می‌شود |
| `metadata`   | `reset-epoch`                     | فقط `{key:'reset-epoch',schemaVersion:1,resetEpoch:number}`؛ شمارنده ابطال پایدار، بدون داده خصوصی                        |

مهاجرت DB از نسخه ۱ به ۲ فقط store `metadata` و مقدار اولیه `resetEpoch=0` را اضافه می‌کند. چهار store قبلی، payload، ciphertext، AAD، revision و شناسه‌ها عوض نمی‌شوند. نسخه schema رکورد و فایل Backup همچنان ۱ است. `versionchange` اتصال قدیمی را می‌بندد؛ تب قدیمی ناسازگار یا ارتقای مسدودشده باید خطای روشن بدهد، نه حذف داده.

revision سندهای موجود عدد صحیح مثبت است. `expectedRevision:null` یعنی caller انتظار دارد این شناسه هرگز ایجاد نشده باشد؛ اولین revision برابر ۱ است. مقدار عددی revision در همه writeها الزامی است. حذف tombstone با revision جدید باقی می‌گذارد تا حذف و ساخت مجدد یک شناسه باعث مشکل ABA نشود؛ کپی بازی شناسه تازه می‌گیرد.

## ۳. API مشترک

این بلوک فقط قرارداد نوع/رفتار است، نه کد پیاده‌سازی محصول:

```ts
type Collection = 'games' | 'groups' | 'presets' | 'scenarios' | 'settings' | 'history';
type ExpectedRevision = number | null;
type Document<T> = { id: string; revision: number; value: T };

openLocalStore({ validateDocument?, validateEvent?, validateGameHistory?, ...options }?): Promise<LocalStore>;
store.listWorkspaces(): Promise<WorkspaceInfo[]>;
store.createWorkspace({ label, protection }): Promise<WorkspaceSession>;
store.unlockWorkspace(workspaceId, passphrase?): Promise<WorkspaceSession>;
store.discardSession(session): void;
store.lock(session): Promise<void>;
store.refreshSession(session): Promise<void>;
store.deleteWorkspace(session): Promise<void>;
store.resetAllData(): Promise<void>;
store.read<T>(session, collection, id): Promise<Document<T> | null>;
store.list<T>(session, collection): Promise<Document<T>[]>;
store.put<T>(session, collection, id, value, { expectedRevision }): Promise<Document<T>>;
store.delete(session, collection, id, { expectedRevision }): Promise<void>;
store.commitGame(session, input): Promise<{ revision: number; lastSequence: number; replayed: boolean }>;
store.readGameEvents<T>(session, gameId, { afterSequence?, limit? }?): Promise<T[]>;
store.subscribe(listener): () => void;
store.storageStatus(): Promise<{ usage?: number; quota?: number; persisted?: boolean }>;
store.requestPersistence(): Promise<boolean | undefined>;
store.close(): void;

store.exportBackup(selection, { passphrase?, compression?: 'gzip', signal? }?): Promise<Blob>;
store.stageImport(fileOrText, { passphrase?, signal? }?): Promise<StagedImport>;
store.releaseImport(stage): void;
store.restoreImport(stage, { protection, labelSuffix?, signal? }): Promise<WorkspaceInfo[]>;

validateGameHistory(snapshot, events, { signal? }): void | Promise<void>;
```

`protection` صریح است: `{mode:'plain'}` یا `{mode:'encrypted',passphrase:string}`. `WorkspaceSession` و `StagedImport` opaque هستند؛ کلید یا payload خام در خود token قرار نمی‌گیرد. اعتبار token با مالکیت داخلی instance و WeakMap کنترل می‌شود؛ ساخت object مشابه، کپی کردن، cast TypeScript یا عوض کردن summary اعتبار ایجاد نمی‌کند. session بعد از lock/close نامعتبر می‌شود. summary مرحله import immutable و بدون اختیار نوشتن است. `validateDocument(collection,value,recordId)` و `validateEvent(value)` callbackهای همگام و trusted برنامه‌اند؛ در stage/read/write اعمال می‌شوند و در صورت شکست خطای ثابت بدون echo داده برمی‌گردد. UI باید storage را با validator دقیق domain برای games/scenarios و رویدادها بسازد؛ این امر نسخه ناشناخته engine در event واردشده را نیز پیش از restore رد می‌کند. callback از فایل ورودی گرفته نمی‌شود و payload را تغییر نمی‌دهد. آرگومان سوم کلید واقعی سند است؛ validator برنامه برای games/groups/presets برابری `value.id === recordId` و برای scenarios برابری `id@version` را کنترل می‌کند. این کنترل در خواندن، نوشتن، export، stage و restore اجرا می‌شود تا شناسه داخل payload نتواند ویرایش بعدی را به رکورد دیگری هدایت کند.

`read/list` همه collectionها را یکسان می‌خوانند. `put` برای collectionهای غیر بازی است؛ نوشتن `games` فقط از `commitGame` می‌گذرد تا invariant تاریخچه دور زده نشود. حذف بازی، tombstone و حذف event/receiptهای همان بازی را در یک تراکنش انجام می‌دهد. نام، archive و وضعیت بازی باید از فرمان domain و `commitGame` تغییر کنند.

`discardSession` فقط token داده‌شده و ارجاع کلید همان نشست را از WeakMap/Set داخلی instance کنار می‌گذارد. همگام و idempotent است، حتی پس از close؛ DB، lockEpoch و BroadcastChannel را تغییر نمی‌دهد و نشست دیگر همان workspace در همین instance یا تب دیگر را قفل نمی‌کند. این API برای unlock دیررسِ بی‌استفاده یا شکست attach است. دکمه قفل عمومی همچنان `lock(session)` را فراخوانی می‌کند؛ نباید پیش از آن همان token discard شود. حذف ارجاع، تضمین پاک‌سازی فیزیکی حافظه نیست.

پارامتر generic فقط برای ergonomics TypeScript است؛ تضمین معنای `T` ایجاد نمی‌کند. storage مرز JSON/نسخه/ایمنی را کنترل می‌کند؛ اعتبار قواعد، schema دقیق GameState و اعتماد به claims سناریوی واردشده با domain/app است. Import هرگز با یک claim مانند `tested:true` نقش را اجرایی یا معتبر اعلام نمی‌کند.

## ۴. ثبت اتمیک بازی و چند تب

ورودی `commitGame`: `gameId`, `expectedRevision`, `snapshot`, `events`, `commitId`. `commitId` همان `commandId` domain است. snapshot دارای header ساختاری `revision` و `lastSequence` است؛ eventها `gameId`, `commandId`, `sequence`, `revision`, `index` دارند و بقیه payload JSON-safe است.

- بازی تازه: `expectedRevision:null`، snapshot revision=۱. حالت مقدماتی درون domain می‌تواند revision=۰/lastSequence=۰ باشد اما هنوز سند ذخیره‌شده نیست.
- بازی موجود: snapshot revision باید `expectedRevision + 1` باشد.
- sequenceها از ۱ شروع می‌شوند و در کل بازی پیوسته‌اند. index در batch فرمان از ۰ شروع می‌شود. همه eventهای یک فرمان همان revision جدید و commitId را دارند.
- `snapshot.lastSequence` برابر آخرین sequence ثبت‌شونده است؛ هر commit دست‌کم یک event دارد تا revision بدون تاریخچه تولید نشود. شناسه رویدادها/بازی باید با ورودی سازگار باشد.
- snapshot خودش log رویداد را تکرار نمی‌کند. revision ذخیره و revision domain در commitGame باید برابر باشند.

ترتیب عملیات:

1. ورودی و headerها کنترل و fingerprint canonical درخواست محاسبه می‌شود؛ crypto و serialize خارج از تراکنش write انجام می‌شود.
2. snapshot فعلی/آخرین sequence خوانده می‌شود تا payloadها با AAD درست آماده شوند. این خواندن به تنهایی مجوز write نیست.
3. یک `readwrite` transaction روی workspace، documents، events و commits باز می‌شود. workspace موجود، session معتبر، revision فعلی و آخرین sequence دوباره در همین تراکنش کنترل می‌شوند.
4. با revision متفاوت، تراکنش بدون write با `REVISION_CONFLICT` خاتمه می‌یابد. هیچ last-write-wins و retry خودکار فرمان بر state تازه انجام نمی‌شود.
5. snapshot جدید، تمام eventهای batch و رسید commit در همان تراکنش نوشته می‌شوند. UI فقط پس از `tx.done` وضعیت «ذخیره شد» نشان می‌دهد.
6. notification پس از commit فرستاده می‌شود؛ خطای notification موفقیت commit را برنمی‌گرداند.

تکرار commitId با همان fingerprint نتیجه همان commit را با `replayed:true` برمی‌گرداند؛ commitId تکراری با محتوای متفاوت `COMMIT_ID_REUSED` است. در رقابت هم‌زمان ابتدا یک تراکنش برنده می‌شود؛ receipt بازنده خارج از تراکنش decrypt و مقایسه می‌شود. fingerprint در workspace رمزگذاری‌شده plaintext در DB نیست.

`BroadcastChannel` فقط invalidation با workspace/collection/id/revision یا پیام قفل workspace/lockEpoch می‌فرستد؛ نقش، اسم بازیکن، payload، عبارت عبور یا کلید ارسال نمی‌کند. نبودن BroadcastChannel صحت CAS را تضعیف نمی‌کند. correctness به Web Locks، localStorage lease یا زمان دستگاه وابسته نیست. UI با notification داده را دوباره می‌خواند؛ تب stale هنگام write خطای روشن با expected/actual revision می‌گیرد. قفل، lockEpoch پایدار workspace را در تراکنش افزایش می‌دهد و همه sessionهای همان workspace در instance فرستنده/گیرنده را باطل می‌کند. هر read/write و `refreshSession` epoch را با DB کنترل می‌کند؛ UI در resume/visibilitychange آن را فراخوانی می‌کند تا تب frozen بدون اتکا به دریافت پیام قفل شود. رمزگشایی طولانی پیش از بازگرداندن داده نیز اعتبار session را دوباره کنترل می‌کند.

داخل تراکنش تنها Promiseهای IndexedDB await می‌شوند؛ fetch، WebCrypto، تایمر، UI و فایل‌خوانی وارد تراکنش نمی‌شوند. `durability:'strict'` در صورت پشتیبانی درخواست می‌شود؛ fallback استاندارد وجود دارد و هیچ تضمین دوام مطلق ایجاد نمی‌کند.

## ۵. رمزگذاری workspace

حفاظت اختیاری از WebCrypto موجود در secure context استفاده می‌کند:

- PBKDF2-HMAC-SHA-256؛ salt تصادفی ۱۶ بایت مستقل برای هر workspace؛ هزینه اولیه ۶۰۰٬۰۰۰ iteration با ثبت پارامتر در metadata.
- کلید داده DEK به‌صورت تصادفی AES-GCM ۲۵۶ بیتی ساخته می‌شود؛ کلید مشتق از عبارت عبور فقط برای wrap/unwrap آن است. DEK ذخیره‌شده wrapشده و DEK نشست باز `extractable:false` است. کلید موقت هنگام wrap اولیه extractable است و پس از unwrap دوباره با مرجع قابل دسترس برنامه نگهداری نمی‌شود. nonce تصادفی تازه ۱۲ بایتی برای هر encrypt/wrap و tag برابر ۱۲۸ بیت است.
- AAD canonical شامل format/schemaVersion، workspaceId، collection/record identity و revision است؛ event و receipt نیز identity و sequence مربوط به خود را bind می‌کنند. جابه‌جایی ciphertext میان دو سند نباید decode شود.
- احراز AES-GCM هنگام unwrap، عبارت عبور اشتباه یا wrapped key خراب را رد می‌کند؛ هیچ hash ساده از عبارت عبور ذخیره نمی‌شود. AAD برای wrapped key شامل workspaceId، نسخه کلید و هدف wrap است.
- عبارت عبور بدون trim یا Unicode normalization استفاده می‌شود. ایجاد رمزگذاری جدید حداقل ۱۲ code point و حداکثر ۱۰۲۴ بایت UTF-8 می‌پذیرد؛ این قاعده تضمین قدرت رمز نیست و UI عبارت طولانی و یکتا پیشنهاد می‌کند.
- کلید و عبارت عبور در IndexedDB، sessionStorage، localStorage، log یا Backup ذخیره نمی‌شوند. کلید صرفا در حافظه session جاری است. lock ارجاع داخلی به کلید را حذف می‌کند؛ پاک‌شدن فوری حافظه توسط JavaScript/GC قابل تضمین نیست.
- label فضای محلی، شناسه‌ها، تعداد/اندازه تقریبی رکورد و revision metadata عمومی‌اند. اسم بازی، بازیکنان، نقش‌ها، یادداشت و رویداد در payload رمزگذاری‌شده می‌مانند.

این حفاظت علیه خواندن ساده فایل داده در حالت بسته کمک می‌کند؛ در برابر XSS هم‌origin، extension دارای دسترسی، دستگاه آلوده، debugging نشست باز، ضبط صفحه یا فردی که عبارت عبور را می‌داند مرز حساب کاربری نیست. workspace ساده فقط جداسازی منطقی است. قفل در تمام تب‌های همکار برنامه با notification و lockEpoch اعمال می‌شود؛ تضمین پاک‌سازی حافظه دستگاه یا جلوگیری از رفتار تب مخرب وجود ندارد. قفل هنگام عملیات جاری نمی‌تواند تراکنشی را که قبلا commit شده برگرداند.

تغییر عبارت عبور/حالت حفاظت بدون بازنویسی خطرناک درجا از مسیر export و restore به workspace تازه انجام می‌شود؛ حذف نسخه قبلی عمل جدا با تأیید کاربر است. عبارت عبور فراموش‌شده بازیابی سروری ندارد.

## ۶. فایل Backup و stage/restore

انتخاب export شامل یک بازی، collectionهای انتخابی یک workspace یا workspaceهای انتخابی است. export کامل باید همه workspaceهای موردنظر را شامل شود؛ workspace قفل‌شده بی‌صدا حذف نمی‌شود و نیاز به unlock دارد. export از read-only snapshot سازگار هر workspace انجام می‌شود؛ crypto پس از پایان read انجام می‌شود. event و snapshot یک بازی از همان تراکنش خوانده می‌شوند.

Envelope تنها دو حالت allowlisted دارد:

- `plain`: format=`mafia-platform-backup`، version=۱، createdAt، payload نسخه‌دار و SHA-256 از canonical header/payload. checksum فقط خرابی اتفاقی را آشکار می‌کند و امضای سازنده/اثبات اصالت نیست.
- `encrypted`: همان format/version و زمان، KDF شامل نام/hash/iterations/salt، cipher=AES-GCM با IV و tagLength، و ciphertext. header canonical در AAD bind می‌شود. عبارت عبور فایل مستقل از workspace است؛ salt و nonce تازه‌اند. دست‌کاری header یا ciphertext باید احراز را شکست دهد.

payload شامل workspaceها، documentها، snapshot و eventهای بازی است. receiptهای idempotency نیاز نیست به namespace تازه منتقل شوند. revision و شناسه داخلی اسناد/بازی‌ها حفظ می‌شوند تا ارجاع‌ها و replay معتبر بمانند. namespace workspace همیشه تازه است. همه نسخه‌های قدیمی سناریوی موجود به‌صورت داده حفظ می‌شوند؛ domain/app اعتماد اجرایی را دوباره تعیین می‌کند.

حدود اولیه، صریح و قابل بررسی در کد:

| حد                                          | مقدار اولیه                                                                |
| ------------------------------------------- | -------------------------------------------------------------------------- |
| اندازه فایل UTF-8 قبل از parse              | ۶۴ MiB                                                                     |
| عمق JSON                                    | ۳۲                                                                         |
| تعداد nodeهای یک payload سند یا یک event    | ۵۰۰٬۰۰۰؛ برای هر رکورد جدا کنترل می‌شود                                    |
| تعداد nodeهای کل bundle/envelope            | ۴٬۱۹۴٬۳۰۴؛ همراه با سقف ۶۴ MiB، نه جایگزین آن                              |
| طول یک رشته                                 | ۱ MiB UTF-8                                                                |
| طول شناسه domain / workspace / game / event | ۱۲۸ code point                                                             |
| طول کلید سند در collection                  | ۲۵۶ code point؛ برای id@version و prefix پیش‌نویس، بدون کوتاه‌سازی یا hash |
| تعداد workspace در فایل                     | ۶۴                                                                         |
| تعداد کل document                           | ۱۰٬۰۰۰                                                                     |
| تعداد کل event                              | ۱۰۰٬۰۰۰                                                                    |
| iteration ورودی PBKDF2 نسخه ۱               | از ۶۰۰٬۰۰۰ تا ۲٬۰۰۰٬۰۰۰                                                    |

این حدود محدودیت تعداد بازی قابل ساخت نیستند؛ محدودیت یک عملیات import/export برای کنترل مصرف حافظه و CPU هستند. استثنای طول رشته فقط برای ciphertext رمزگذاری‌شده در envelope است و سقف کل فایل را تغییر نمی‌دهد؛ رشته‌های داخل payload همچنان سقف ۱ MiB دارند. عمق ۳۲، رد cycle و prototype key پیش از freeze/clone کنترل می‌شود. یک event بزرگ نمی‌تواند از بودجه کل فایل استفاده کند.

export پس از بررسی ساختار و تاریخچه، متن نهایی envelope را با همان حدود قابل‌ورود می‌سازد. گسترش base64 در حالت encrypted نیز محاسبه می‌شود؛ اگر حتی ciphertext بدون header از ۶۴ MiB عبور کند، پیش از KDF و ساخت Blob خطای `BACKUP_TOO_LARGE` داده می‌شود. کنترل اندازه دقیق envelope پس از serialize نیز پیش از Blob اجرا می‌شود. هیچ خروجی ناقص یا fallback بی‌صدای plaintext ارائه نمی‌شود. این تضمین فقط سازگاری همان نسخه و حدود است، نه پذیرش توسط نسخه‌های آینده یا اثبات معتبر بودن ناشر.

برای مجموع چند بازی، انتخاب workspace/collection/game می‌تواند خروجی را کوچک کند؛ تقسیم تاریخچه یک بازی به چند فایل در نسخه ۱ وجود ندارد. قالب فشرده نسخه ۲ مسیر اختیاری برای یک بازی بزرگ است و تاریخچه را حذف نمی‌کند. هیچ archive عمومی، URL قابل fetch، executable، eval، dynamic import یا script در فایل پذیرفته یا اجرا نمی‌شود.

### ۶.۱. envelope فشرده نسخه ۲

تصمیم فنی ثبت‌شده در ۲۰۲۶-۱۲-۰۱: گزینه `compression:'gzip'` خروجی نسخه ۲ می‌سازد. حذف این گزینه همان مسیر نسخه ۱ را نگه می‌دارد. import هر دو نسخه را می‌خواند؛ نسخه payload داخلی همچنان ۱ است. DB، شناسه‌ها، قالب رکورد و AAD داده محلی و فایل نسخه ۱ تغییر نمی‌کنند.

متن canonical bundle ابتدا به UTF-8 و سپس یک stream استاندارد gzip با یک member تبدیل می‌شود. metadata دقیق فشرده‌سازی شامل `{name:'gzip',compressedBytes,uncompressedBytes}` است. اعداد صحیح مثبت و طول واقعی داده‌اند؛ ورودی نمی‌تواند بودجه‌های برنامه را افزایش دهد.

- حالت plain شامل header مشترک نسخه ۲، metadata فشرده‌سازی، `payload` به صورت base64 بایت‌های gzip و checksum با SHA-256 از canonical header و payload است. checksum امضا یا گواهی ناشر نیست.
- حالت encrypted شامل header مشترک نسخه ۲، metadata فشرده‌سازی، KDF و cipher قبلی و ciphertext است. بایت‌های خام gzip با AES-GCM رمز می‌شوند؛ metadata فشرده‌سازی در AAD canonical احراز می‌شود. رمز مستقل فایل و salt/nonce تازه حفظ می‌شوند. ciphertext باید دقیقا `compressedBytes+16` بایت باشد.
- import رمزگذاری‌شده ابتدا AES-GCM را احراز می‌کند، سپس داده احرازشده را باز می‌کند. هیچ ciphertext احرازنشده وارد decoder نمی‌شود. در plain، checksum پیش از باز کردن gzip تطبیق می‌یابد.
- روش‌های native `CompressionStream` و `DecompressionStream` تنها decoder هستند. نبود روش یا پشتیبانی gzip خطای `COMPRESSION_UNAVAILABLE` می‌دهد؛ خروجی به نسخه ساده یا حفاظت plain تنزل نمی‌کند.

سقف فایل و سقف متن بازشده هر دو ۶۴ MiB هستند. حدود depth، string، node، شمار رکورد و تاریخچه بدون افزایش می‌مانند. نسبت `uncompressedBytes/compressedBytes` حداکثر ۲۰۴۸ است. هر عملیات stream حداکثر ۳۰ ثانیه دارد. این بودجه‌های محافظتی محصول‌اند، نه ادعای سرعت روی دستگاه واقعی.

پیش از decode، اعداد، نسبت، طول بایت‌های gzip و سقف‌ها بررسی می‌شوند. هنگام خواندن خروجی، مقدار جاری باید از طول اعلام‌شده و سقف ۶۴ MiB بیشتر نشود؛ پایان stream باید دقیقا با طول اعلام‌شده برابر باشد. سپس تمام متن UTF-8 معتبر به عنوان یک سند JSON محدود خوانده می‌شود و همه بررسی‌های bundle، تاریخچه و epoch قبلی اعمال می‌شوند. هیچ متن بازشده‌ای پس از یک JSON کامل نادیده گرفته نمی‌شود. خطای native برای gzip ناقص، trailer خراب یا داده اضافی، import را رد می‌کند.

تولیدکننده فقط یک member می‌سازد. در ورودی، اعتبارسنجی gzip به روش native واگذار شده است: WHATWG یک member می‌خواهد، اما پیاده‌سازی Node در بررسی محلی، memberهای متصل سازگار با RFC 1952 را نیز باز می‌کند. در محیطی که این گسترش را می‌پذیرد، فقط مجموع کامل خروجی با همان طول دقیق، سقف، نسبت، زمان، checksum یا AAD و یک سند JSON معتبر قابل قبول است. محیط‌های دیگر می‌توانند چنین فایل غیرقابل‌حملی را رد کنند؛ سازگاری آن میان مرورگرها تعهد نشده و برنامه چنین فایلی تولید نمی‌کند. هیچ decoder اختصاصی DEFLATE برای تفاوت محیط‌ها اضافه نشده است.

لغو، timeout یا عبور از بودجه، reader و writer stream را لغو می‌کند و هیچ Blob، token یا write پذیرفته‌شده نمی‌دهد. timeout و نسبت بیش‌ازحد با `LIMIT_EXCEEDED` و جزئیات غیرخصوصی `compressionTime` یا `compressionRatio` گزارش می‌شوند. طول بازشده بیش‌ازحد `decompressedBytes` است؛ خرابی stream یا اختلاف طول دقیق `CORRUPT_BACKUP` است. export بزرگ‌تر از سقف، همچنان `BACKUP_TOO_LARGE` می‌دهد.

`ImportSummary.version` نسخه واقعی envelope، یعنی ۱ یا ۲، و فیلد اختیاری `compression:'gzip'` را نشان می‌دهد. token فقط پس از پایان همه بررسی‌ها ساخته می‌شود. restore همان تراکنش اتمیک namespace تازه، quota، abort و resetEpoch را نگه می‌دارد. خروجی فشرده تضمین کوچک شدن همه داده‌ها نیست؛ داده غیرقابل‌فشرده‌سازی ممکن است باز هم در سقف جا نشود. پذیرش RAM، دستگاه و آفلاین واقعی جدا باقی می‌ماند.

مرجع روش native: [Compression Standard، قالب gzip و streamها](https://compression.spec.whatwg.org/) و [RFC 1952، بخش 2.2 و memberهای متصل](https://www.rfc-editor.org/rfc/rfc1952#section-2.2)، بازخوانی ۲۰۲۶-۱۲-۰۱.

`stageImport` هیچ تراکنش write باز نمی‌کند:

1. اندازه Blob یا تعداد بایت متن قبل از JSON.parse کنترل می‌شود.
2. parse، عمق/node/string budget، prototype-key rejection و ساختار دقیق envelope بررسی می‌شوند.
3. version ناشناخته پیش از write رد می‌شود؛ KDF/IV/salt/اعداد و base64 معتبر و bounded بررسی می‌شوند.
4. در حالت encrypted احراز AES-GCM و سپس parse محدود payload انجام می‌شود؛ در حالت plain checksum تطبیق می‌یابد.
5. schema، duplicate identity، revisionهای صحیح، sequence پیوسته، ارتباط snapshot/event و bounds تمام workspaceها بررسی می‌شوند.
6. callback trusted تاریخچه، در صورت وجود، تا پایان await می‌شود؛ سپس epoch محلی، سیگنال لغو و resetEpoch پایدار دوباره بررسی می‌شوند.
7. فقط پس از تمام کنترل‌ها token opaque با summary تعداد/حالت حفاظت/نسخه تولید می‌شود؛ داده داخلی copy/freeze شده است. نمایش summary مجوز اعتماد به قانون سناریو نیست.

برای هر بازی فایل کامل، batchهای revision اول تا revision نهایی و تمام sequenceها باید حضور داشته باشند؛ snapshot بدون رویداد رد می‌شود. callback trusted `validateGameHistory(snapshot,events,{signal})` پس از کنترل سند/رویداد/توالی و پیش از صدور token اجرا و await می‌شود؛ callback دوآرگومانی همگام قبلی همچنان سازگار است. app باید replay از `base:null` را در Worker await و نتیجه را با snapshot به‌صورت ساختاری دقیق، مستقل از ترتیب کلیدها، مقایسه کند. Promise ردشده، حتی با علت undefined، موفقیت محسوب نمی‌شود. این callback در stage/restore/export اعمال می‌شود، نه هر autosave عادی. callbacks از ورودی import ساخته نمی‌شوند و صحت ناشر یا قواعد سناریو را اعلام نمی‌کنند.

این awaitها بیرون تراکنش‌اند. یک controller متعلق به عملیات، signal اختیاری caller و operationEpoch در RAM لغو محلی را کنترل می‌کنند. reset/close همه عملیات فعال همان instance را باطل می‌کند؛ `releaseImport` بازیابی در حال استفاده از همان token را لغو می‌کند. callback باید signal را به EngineClient بدهد تا لغو محاسبه Worker را terminate کند؛ storage به‌تنهایی نمی‌تواند کد synchronous callback را متوقف کند. parsing، validation ابتدایی، clone و serialization هنوز هزینه main thread دارند؛ آزمون responsiveness و دستگاه واقعی gate جداست.

`restoreImport` فقط token معتبر همان instance را می‌پذیرد و آن را در زمان اجرا در وضعیت restoring قرار می‌دهد تا مصرف هم‌زمان نشود. ساختار و تاریخچه دوباره بررسی می‌شوند. پیش از write برای هر workspace شناسه تصادفی و کلید/nonce تازه می‌سازد و recordها را آماده می‌کند. تراکنش نهایی ابتدا `resetEpoch` پایدار را با مقدار ثبت‌شده هنگام stage مقایسه و اعتبار token را کنترل می‌کند؛ سپس همه workspaceهای تازه و داده‌هایشان را اتمیک وارد می‌کند. Reset تب دیگر، حتی بدون BroadcastChannel یا با پیام گم‌شده، نمی‌تواند پس از await داده پاک‌شده را از یک stage قدیمی برگرداند. epoch کنترل و write داخل یک تراکنش‌اند تا reset میان آن‌ها قرار نگیرد.

شکست quota، abort، فایل خراب، عبارت عبور اشتباه یا نسخه ناشناخته هیچ سند قبلی را تغییر نمی‌دهد؛ restore هیچ merge/overwrite روی namespace قبلی ندارد. token پس از موفقیت یک‌بارمصرف است؛ در شکست قابل‌بازیابی، فقط اگر هنوز متعلق به همان instance و epoch باشد، برای retry باقی می‌ماند. `releaseImport` ارجاع staged را کنار می‌گذارد و عملیات وابسته را abort می‌کند. Export نیز پس از await تاریخچه/crypto، sessionها و resetEpoch را دوباره بررسی می‌کند؛ فایل لغوشده به caller داده نمی‌شود.

## ۷. خطا، بازیابی و رفتار UI

خطاها class/code پایدار دارند؛ پیام رابط کاربری توسط app ترجمه می‌شود. جزئیات خطا payload محرمانه یا عبارت عبور را echo نمی‌کنند.

| code                                                                                 | رفتار مورد انتظار                                                                                     |
| ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| `REVISION_CONFLICT`                                                                  | expected/actual revision برگردد؛ UI وضعیت تازه را بخواند و فرمان را با تصمیم روشن کاربر دوباره بسازد. |
| `COMMIT_ID_REUSED`                                                                   | شناسه فرمان برای محتوای متفاوت تکرار شده؛ هیچ overwrite انجام نشود.                                   |
| `WORKSPACE_LOCKED` / `WORKSPACE_NOT_FOUND`                                           | unlock یا انتخاب workspace؛ داده خالی به جای خطا ساخته نشود.                                          |
| `INVALID_PASSPHRASE_OR_CORRUPT`                                                      | بدون تشخیص قطعی بین رمز غلط و ciphertext خراب؛ هیچ تغییر داده.                                        |
| `UNSUPPORTED_VERSION`                                                                | نسخه ناشناخته حفظ شود؛ DB خودکار reset یا downgrade نشود.                                             |
| `INVALID_JSON` / `INVALID_DATA` / `LIMIT_EXCEEDED` / `CORRUPT_BACKUP`                | ورودی نامعتبر، توکن تولید نشود؛ داده قبلی ثابت بماند.                                                 |
| `INVALID_IMPORT_TOKEN`                                                               | stage جعلی، آزادشده، مصرف‌شده یا متعلق به instance دیگر رد شود.                                       |
| `OPERATION_ABORTED`                                                                  | لغو caller، reset یا ابطال عملیات؛ فایل/توکن تازه تحویل نشود و write ناتمام rollback شود.             |
| `BACKUP_TOO_LARGE`                                                                   | خروجی نهایی در سقف قابل‌ورود جا نمی‌شود؛ Blob/download ساخته نشود و حفاظت به plaintext تنزل نکند.     |
| `COMPRESSION_UNAVAILABLE`                                                            | روش native فشرده‌سازی موجود نیست؛ فایل فشرده خوانده یا ساخته نشود و روش حفاظت تغییر نکند.             |
| `QUOTA_EXCEEDED`                                                                     | snapshot قبلی معتبر بماند؛ UI ذخیره‌نشدن را نشان دهد و export/آزادسازی فضا پیشنهاد کند.               |
| `STORAGE_UNAVAILABLE` / `STORAGE_BLOCKED` / `DATABASE_CLOSED` / `CRYPTO_UNAVAILABLE` | حالت خطای واقعی؛ موفقیت ساختگی یا fallback بی‌صدا به حافظه موقت ممنوع.                                |

در refresh فقط آخرین commit موفق بازیابی می‌شود. Undo/Redo فرمان domain و event تازه‌اند، نه حذف بی‌صدای تاریخچه. خرابی تشخیص‌داده‌شده باید خطا و امکان export/restore مستقل داشته باشد؛ storage یک snapshot ناسازگار را خودکار «ترمیم» یا نتیجه بازی را حدس نمی‌زند.

`navigator.storage.estimate()` تخمین است، نه رزرو فضا. `persist()` درخواست به مرورگر است و فقط با اقدام مناسب UI فراخوانی می‌شود؛ false یا unavailable طبیعی است. هیچ purge خودکار بازی‌های قدیمی انجام نمی‌شود. DB upgrade با versionchange اتصال تب قدیمی را می‌بندد؛ blocked upgrade پیام روشن دارد. داده‌های قدیمی ناشناخته حذف نمی‌شوند.

حذف workspace و reset کامل فقط در مسیر جداگانه با scope دقیق و تأیید UI انجام می‌شود؛ import/reset یک عملیات مشترک نیست. `deleteWorkspace(session)` فقط workspace انتخابی و داده وابسته آن را اتمیک حذف می‌کند. `resetAllData()` چهار store داده کاربر را clear و شمارنده غیرخصوصی resetEpoch در metadata را در همان تراکنش افزایش می‌دهد؛ rollback هر دو را برمی‌گرداند. هیچ DB دیگر، localStorage نامرتبط یا cache کل origin حذف نمی‌شود و reset به deleteDatabase/upgrade وابسته نیست. کلیدهای حافظه و tokenهای staged در instance باطل می‌شوند، عملیات فعال abort می‌شوند و پیام `data-reset` یا `workspace-deleted` به تب‌های همکار می‌رسد. تب frozen فاقد پیام، در read/write/resume با نبود workspace رد می‌شود؛ stage/restore قدیمی نیز با resetEpoch پایدار رد می‌شود. هیچ آزمون یا migration خودکار reset را روی DB کاربر اجرا نمی‌کند. متن تأیید و فراخوانی عمدی کاربر مسئولیت UI است.

## ۸. آزمون‌های لازم برای این قرارداد

- create/read/update/delete، tombstone و جداسازی workspace؛ بازیابی پس از بستن/باز کردن connection.
- دو connection مستقل با revision یکسان: دقیقا یک commit موفق؛ stale tab خطای روشن.
- snapshot و event و receipt همگی ثبت شوند یا هیچ‌کدام؛ abort و quota/error مصنوعی بدون snapshot نیمه‌کاره.
- retry commitId همان محتوا idempotent؛ محتوای متفاوت رد شود؛ sequence و header ناهماهنگ رد شوند.
- رمزگذاری: داده محرمانه plaintext در رکورد خام نباشد، wrong password/tamper/AAD swap رد، nonceها تکراری نباشند، lock session را بی‌اعتبار کند.
- قفل سراسری در دو instance، قفل تب frozen بدون دریافت notification و رد read/write/resume با epoch قدیمی آزموده شوند.
- plain/encrypted Backup round-trip؛ ciphertext/header خراب، نسخه ناشناخته، JSON ناقص/عمیق/بزرگ، prototype key، duplicate ID و توالی ناقص بدون write رد شوند.
- stage جعلی/دست‌کاری‌شده و restore تکراری رد؛ restore تازه داده قبلی را حتی در شکست حفظ کند.
- رد async callback، لغو حین await/crypto/write، reset بدون notification، آزادسازی token و عدم نگهداری تراکنش write هنگام Worker validation بررسی شوند.
- مهاجرت v1 واقعیِ populated plain/encrypted، حفظ بایت رکوردهای قبلی، unlock و replay، versionchange و blocked upgrade بررسی شوند.
- round-trip چند رکورد با مجموع بیش از ۵۰۰٬۰۰۰ node، رد رکورد منفرد بزرگ و جلوگیری از Blob برای encrypted oversized بررسی شوند.
- round-trip نسخه ۲ plain/encrypted با journal بزرگ، سازگاری فایل نسخه ۱، metadata احرازشده، gzip خراب و ناقص، طول و نسبت جعلی، timeout، abort و quota بدون صدور token یا تغییر داده قبلی بررسی شوند.
- تست fake محدود است؛ gate مستقل مرورگر واقعی برای چند تب، persistence، crash recovery، Safari و quota به برنامه تست انتشار متصل می‌شود.

## ۹. حدود پایداری و منابع تصمیم

atomicity تراکنش با دوام مطلق یکسان نیست. حذف داده مرورگر، private browsing، سیاست eviction، خرابی دستگاه، بسته‌شدن پیش از تکمیل write و تغییر سیاست مرورگر همچنان ممکن‌اند. حتی `strict` و persisted storage جانشین Backup مستقل نیستند. هیچ server backup، cloud sync یا بازیابی عبارت عبور وجود ندارد.

منابع رسمی/اولیه بررسی‌شده در ۲۰۲۶-۱۱-۲۳:

- [`idb`، transaction lifetime و tx.done](https://github.com/jakearchibald/idb)
- [Indexed Database API، تراکنش و durability](https://www.w3.org/TR/IndexedDB/)
- [MDN، transaction durability](https://developer.mozilla.org/en-US/docs/Web/API/IDBDatabase/transaction)
- [Dexie، محدودیت auto-commit تراکنش](https://dexie.org/docs/Dexie/Dexie.transaction%28%29)
- [MDN، WebCrypto deriveKey](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/deriveKey)
- [MDN، AES-GCM nonce و authenticated additional data](https://developer.mozilla.org/en-US/docs/Web/API/AesGcmParams)
- [OWASP، PBKDF2 work factor](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
- [`fake-indexeddb`، پیاده‌سازی in-memory برای آزمون](https://github.com/dumbmatter/fakeIndexedDB)

پارامترهای محدودیت فایل، schema، API، idempotency و restore تصمیم این محصول‌اند؛ از منابع بالا به عنوان استاندارد الزام‌آور محصول نقل نشده‌اند.
