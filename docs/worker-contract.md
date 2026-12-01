# قرارداد اجرای موتور در Worker

نسخه پروتکل انتقال: `1`. این قرارداد به نام scenario یا پروفایل history خاصی وابسته نیست؛ نوع ورودی‌ها همان exportهای پایدار دامنه است.

## API برنامه

`src/app/engineClient.ts`، کلاس `EngineClient` و نوع‌های operation/payload/result را صادر می‌کند.

```ts
const engine = new EngineClient({ maxPending: 8, timeoutMs: 30_000 });
engine.setContext(session); // opaque object identity, main thread only

const result = await engine.run('executeCommand', { state, envelope }, { signal });
// Recheck the current session, then commit the accepted command with storage CAS.

engine.setContext(null); // terminates work and rejects old requests immediately
engine.dispose(); // permanent shutdown
```

| عملیات         | payload                                       | نتیجه                              |
| -------------- | --------------------------------------------- | ---------------------------------- | ------------ |
| createGame     | CreateGameInput                               | EngineResult                       |
| executeCommand | `{state:GameState,envelope:CommandEnvelope}`  | EngineResult                       |
| resolvePhase   | `{state:GameState}`                           | ResolutionPreview                  |
| evaluateWin    | `{state:GameState,checkpoint?:WinCheckpoint}` | WinEvaluation                      |
| replay         | `{base:GameState                              | null,events:readonly GameEvent[]}` | ReplayResult |

`resolvePhase` فقط `resolvePhasePreview` را فراخوانی می‌کند. ثبت نتیجه، فرمان مستقل executeCommand با `resolve-phase` و سپس commitGame است. UI نباید موفقیت محاسبه را به معنی ذخیره‌شدن معرفی کند. ورودی historyPolicy نسخه‌دار بدون تفسیر یا تغییر از همان ورودی دامنه عبور می‌کند؛ Worker آن را به بازی قدیمی اضافه نمی‌کند.

`run` generic است و خروجی از literal عملیات استنتاج می‌شود. `pendingCount` تعداد کار فعال و صف را می‌دهد. این عدد state واکنشی React نیست؛ مالک UI وضعیت مشغول بودن خود را نگه می‌دارد.

## جداسازی context، صف و لغو

- token یک reference به object در main thread است؛ می‌تواند همان WorkspaceSession opaque باشد. مقدار، فیلدها یا شناسه workspace token هرگز به Worker فرستاده نمی‌شوند.
- تغییر identity token، حتی به فضای دیگری با همان gameId، generation را عوض می‌کند، Worker را terminate و همه Promiseهای context قبلی را با ENGINE_CONTEXT_CHANGED رد می‌کند.
- setContext(null) رفتار بالا را دارد؛ درخواست تازه بدون context با ENGINE_NO_CONTEXT رد می‌شود. استفاده از همان object، صف را reset نمی‌کند.
- هر درخواست requestId عددی یکتا و generation عددی غیرمعنادار دارد. پاسخ باید با requestId، generation، operation، نسخه پروتکل و instance Worker فعال منطبق باشد. callback گرفته‌شده از Worker منقضی‌شده نیز نمی‌تواند نتیجه را اعمال کند.
- صف FIFO است و به‌صورت پیش‌فرض حداکثر ۸ کار فعال/منتظر را نگه می‌دارد؛ سقف قابل تنظیم ۱ تا ۶۴ است. پر شدن صف ENGINE_QUEUE_FULL می‌دهد و ورودی تازه اصلاً کپی/صف نمی‌شود.
- لغو کار منتظر فقط همان کار را حذف می‌کند. لغو کار فعال، timeout یا خطای transport، Worker را واقعاً terminate می‌کند؛ کارهای منتظر context فعلی روی Worker تازه ادامه می‌یابند. کار فعال به شکل پنهان retry نمی‌شود.
- مهلت پیش‌فرض ۳۰ ثانیه برای هر کار، پس از شروع آن است؛ قابل تنظیم در محدوده ۱ تا ۳۰۰٬۰۰۰ میلی‌ثانیه. این یک حفاظت عملیاتی است، نه benchmark یا تضمین زمان اجرای سناریو روی دستگاه.
- dispose همه کارها را با ENGINE_CLOSED رد می‌کند و دائمی است. برای lifecycle تازه باید instance تازه ساخت.

در main thread هیچ تابع اجرایی موتور فراخوانی نمی‌شود. نبود Worker، خطای ساخت Worker یا منع CSP به ENGINE_UNAVAILABLE می‌انجامد؛ fallback همگام وجود ندارد. UI باید خطا یا امکان تلاش دوباره را نشان دهد.

## پروتکل و مرز داده

درخواست فقط این کلیدها را دارد:

```ts
{
  version: (1, requestId, generation, operation, payload);
}
```

پاسخ موفق، همین metadata به‌علاوه `status:'success',value` دارد. پاسخ خطای Worker فقط `status:'error',code` را اضافه می‌کند؛ code یکی از ENGINE_INVALID_REQUEST یا ENGINE_FAILED است. نام property یا مسیر تابع از فایل واردشده اجرا نمی‌شود. allowlist پنج عملیات ثابت دارد.

ورودی main پیش از enqueue از نظر JSON بی‌اثر و bounded بودن بررسی و به شکل مستقل clone می‌شود؛ تغییر بعدی object متعلق به caller ورودی در صف را تغییر نمی‌دهد. Worker دوباره envelope، payload عملیات و ایمنی JSON را بررسی می‌کند. اعتبارسنجی عمیق قواعد توسط همان domain اجرا می‌شود. createGame/executeCommand می‌توانند نتیجه rejected یا needs-ruling معتبر برگردانند؛ این‌ها شکست transport نیستند.

گیرنده main فقط envelope، JSON safety و شکل ارزان نوع خروجی را کنترل می‌کند؛ اعتبارسنجی کامل state پیش از ذخیره و CAS همچنان لازم‌اند. داده خروجی مستقل و frozen است. error اصلی، stack، عبارت عبور، token یا payload خصوصی به پیام خطای عمومی تبدیل نمی‌شود. `EngineClientError.code` و message آن ثابت‌اند:

`ENGINE_UNAVAILABLE`, `ENGINE_NO_CONTEXT`, `ENGINE_CONTEXT_CHANGED`, `ENGINE_CANCELLED`, `ENGINE_CLOSED`, `ENGINE_QUEUE_FULL`, `ENGINE_INVALID_REQUEST`, `ENGINE_INVALID_RESPONSE`, `ENGINE_FAILED`, `ENGINE_TIMEOUT`.

بودجه پیام از بودجه هر رکورد جداست: envelope/payload تجمیعی حداکثر ۴٬۱۹۴٬۳۰۴ node دارد؛ هر state، create input، command و event جداگانه همان سقف ۵۰۰٬۰۰۰ node را نگه می‌دارد. replay حداکثر ۱۰۰٬۰۰۰ event می‌پذیرد. محدودیت متن UTF-8 در پیمایش ایمنی ۶۴ MiB، طول رشته ۱ MiB و عمق ۳۲ است؛ cycle، accessor و prototype key ممنوع پیش از clone/freeze رد می‌شوند. این profile با backup سازگار است؛ فایل Backup علاوه بر این، سقف دقیق کل متن serialized برابر ۶۴ MiB را کنترل می‌کند. structured clone پروتکل فایل JSON نیست و این اعداد تضمین زمان اجرا یا اندازه resident memory نیستند.

تعداد nodeهای replay شامل جمع همه eventهاست، اما هیچ event یا state نمی‌تواند از بودجه کل استفاده کند. نتیجه accepted و replay موفق نیز با سقف مستقل state/event بررسی می‌شوند. بنابراین تاریخچه چندصد هزار node با رکوردهای کوچک، به‌اشتباه با سقف یک رکورد رد نمی‌شود.

Worker هیچ دسترسی برنامه‌ریزی‌شده‌ای به IndexedDB، localStorage، WebCrypto key، شبکه، API خارجی، UI یا ذخیره‌سازی ندارد. تمام محاسبه‌ها pure هستند؛ زمان، تخصیص تصادفی و شناسه فرمان در ورودی صریح‌اند. terminate تضمین پاک‌سازی فیزیکی حافظه یا حفاظت در برابر دستگاه/افزونه آلوده نیست.

مقدارهای صف و پیام محدودند؛ clone/validation ابتدایی و انتقال structured clone همچنان روی main هزینه دارند. Worker پردازش سنگین قواعد/replay را منتقل می‌کند، نه تمام هزینه‌های serialization و rendering را. آزمون عملکرد مرورگر و cache شدن asset Worker برای آفلاین، gate جدا دارند.

## اتصال ذخیره‌سازی

App پس از await باید بررسی کند session هنوز همان reference است و فقط نتیجه accepted را با expectedRevision همان snapshot به storage بدهد. Worker مالک commit نیست. ابطال context باید هم‌زمان با پاک‌سازی داده UI، lock، reset یا تعویض session انجام شود.

برای backup، callback async تاریخچه به صورت trusted باید replay از base=null را await و نتیجه را با snapshot به‌صورت مقایسه ساختاری دقیق بررسی کند. token staging تنها بعد از تمام validationها صادر می‌شود. تمام awaitهای Worker/crypto باید بیرون transaction باشند؛ transaction نهایی فقط await درخواست‌های IDB دارد. قرارداد جزئی این مسیر در storage-contract ثبت می‌شود.

Storage یک `{signal}` به callback می‌دهد؛ adapter باید همین signal را به `run('replay', ..., {signal})` منتقل کند. رد Promise مانع export/stage/restore است. reset/close/release عملیات وابسته را لغو می‌کنند؛ durable resetEpoch در تراکنش restore نیز کنترل می‌شود تا حتی نبودن پیام BroadcastChannel نتواند یک stage منقضی را پس از Reset بنویسد. Worker هیچ‌کدام از این writeها یا epochهای DB را در اختیار ندارد.

## آزمون و محدودیت شاهد

`tests/app/engineClient.test.ts` از mock port دارای terminate، callbackهای قابل نگهداری، درخواست‌های واقعی پروتکل و تایمر کنترل‌شده استفاده می‌کند. FIFO، snapshot مستقل، سقف صف، queued/active abort، context change/null، پاسخ دیررس instance منقضی، شناسه و generation اشتباه، timeout، dispose، خطای Worker، messageerror، envelope ناسازگار و نبود fallback بررسی می‌شوند.

dispatcher خود Worker با پنج تابع واقعی دامنه نیز آزموده می‌شود: ایجاد، تغییر نام، preview، برد نیازمند داوری و replay زنجیره رویدادها. تست‌ها قواعد یک سناریوی منتشرشده را تایید نمی‌کنند. این شواهد جای آزمون DedicatedWorker واقعی، CSP، cache آفلاین و مرورگرهای هدف را نمی‌گیرند.

یک تست transport با دو رکورد JSON امن و مجموع بیش از ۵۰۰٬۰۰۰ node، عبور از مرز انتقال و رسیدن به اعتبارسنجی معنایی را بررسی می‌کند؛ این رکوردهای مصنوعی عمداً event دامنه نیستند و خروجی replay آن‌ها invalid است. شاهد bundle معتبر واقعیِ بزرگ، جدا در `tests/performance/backup-budget-after.json` ثبت شده و فقط عبور storage structural validation را اثبات می‌کند؛ آن probe به‌تنهایی اجرای Worker مرورگر را اثبات نمی‌کند.
