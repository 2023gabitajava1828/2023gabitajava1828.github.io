# کارگاه گردانندگی — Moderator Workshop

**شناسه:** `moderator-workshop` · **نسخه:** `1.0.0` · **تاریخ تألیف:** ۲۰۲۶-۱۱-۲۳

این قواعد محتوای آموزشیِ تألیفی همین پروژه‌اند. به کلاسیک، یک سازندهٔ بیرونی یا سناریوی پژوهش‌شده نسبت داده نمی‌شوند. هدف، تمرین ثبت رأی، پاس، ترتیب اثر، محرمانگی و بازبینی نتیجه است. ترکیب‌ها توصیهٔ تعادل، مسابقه یا کیفیت آماری نیستند. تغییر قواعد این سند یک نسخه یا ترکیب سفارشی تازه می‌سازد.

These are original project teaching rules. They are not a version of Classic or a researched third-party scenario. The exercises teach vote recording, explicit passes, ordered effects, privacy, and result review. No balanced-play or tournament claim is made.

## محدودهٔ اجرا / Execution boundary

فقط **حل اکشن‌های شب** خودکار است. روز، شمارش و پذیرش رأی، حذف روز و تأیید نتیجه به گرداننده نیاز دارند. انتخاب هدف شب نیز با گرداننده است. ارزیابی شرط برد یک پیشنهاد قاعده‌ای پس از حل کامل فاز می‌دهد؛ خودش بازی را تمام یا نتیجه را منتشر نمی‌کند. نشان درست «آموزشیِ پروژه؛ شب با حل ترتیبی، روز دستی» است. `execution: assisted` هیچ نشان رسمی، پژوهشی، متوازن یا اعتبارسنجی همهٔ سناریوها ایجاد نمی‌کند.

Only the resolution of submitted **night actions** is automated. The moderator collects decisions, adjudicates the day ballot, records day elimination, and confirms the final outcome. A win check is an explicit proposal, not an automatic announcement or game finish. The correct label is **Project teaching scenario; sequential night resolution, manual day**.

<a id="mw-01"></a>

## MW-01 — آماده‌سازی و اطلاعات آغازین / Setup and initial knowledge

هر بازیکن یک صندلی و یک نقش دارد. تمام بازیکنان زنده شروع می‌کنند. نقش و تیم هر نفر خصوصی نشان داده می‌شود. در این تمرین، شناسایی جمعی مافیا یا شب معارفه وجود ندارد: اعضای مافیا صرفاً از نقش خودشان هم‌تیمی‌ها را نمی‌شناسند. بازی از روز شروع می‌شود و، تا وقتی ادامه مجاز است، روز و شب به نوبت تکرار می‌شوند. گرداننده بازیکنِ دارای رأی نیست.

حداقل و حداکثر نقش فعال در این نسخه دقیقاً یک مهاجم و یک کاوشگر است؛ نقش سادهٔ شهروند و مافیای بی‌اکشن می‌توانند تکرار شوند یا صفر باشند. این محدودیت برای همین تمرین است و سقف عمومی موتور نیست. ترکیب غیرپیشنهادی باید همچنان این دو نقش تک‌نسخه‌ای را داشته باشد. هیچ کارت مرکز، نقش مستقل یا کارت ذخیره وجود ندارد.

Each player has one seat and one secret role and starts alive. Reveal only that player's own role and team. There is no collective Mafia introduction; teammates are not automatically identified. Begin with day, then alternate day and night while continuation is permitted. The moderator does not vote. This version requires exactly one Attacker and one Investigator; Citizen and Mafia Member copies are unrestricted. There are no center cards or independent teams.

<a id="mw-02"></a>

## MW-02 — نقش‌ها و تیم‌ها / Roles and teams

| شناسه          | نام                           | تیم        | کار ویژه                               |
| -------------- | ----------------------------- | ---------- | -------------------------------------- |
| `attacker`     | مهاجم / Attacker              | `mafia`    | یک انتخاب حمله یا پاس در هر شب         |
| `mafia`        | مافیای بی‌اکشن / Mafia Member | `mafia`    | هیچ اکشن شب ندارد؛ صحبت و رأی روز دارد |
| `investigator` | کاوشگر / Investigator         | `citizens` | یک انتخاب کاوش تیم یا پاس در هر شب     |
| `citizen`      | شهروند ساده / Citizen         | `citizens` | هیچ اکشن شب ندارد؛ صحبت و رأی روز دارد |

مافیای بی‌اکشن پس از حذف مهاجم توانایی او را به ارث نمی‌برد. کاوشگر پاسخ دقیقِ تیم هدف را می‌گیرد؛ نقش، توانایی یا پوشش استعلامی وجود ندارد. حذف، نقش و تیم را تغییر نمی‌دهد. بازیکن حذف‌شده دیگر صحبت، رأی یا اکشن ندارد. پرچم‌های عمومی rights در موتور مفهومی جدا هستند؛ وضعیت زنده نیز برای رأی و عمل لازم است.

Mafia Member never inherits the Attacker's ability. Investigation reports the target's actual team, not their role. There is no camouflage, protection, block, resurrection, conversion, item, or inherited action. Eliminated players no longer speak, vote, or act, but keep their team. A living-status requirement applies in addition to the engine's rights flags.

<a id="mw-03"></a>

## MW-03 — روز و رأی دستی / Manual day and ballot

در هر روز، افراد زنده به ترتیب شمارهٔ صندلی یک نوبت صحبت حداکثر ۴۵ثانیه‌ای دارند. گذشتن از نوبت مجاز است؛ چالش، دفاع جدا و صحبت خارج از نوبت در این نسخه وجود ندارد. نگهداری زمان و نوبت وظیفهٔ گرداننده است. ادعا و دروغ دربارهٔ نقش مجاز است؛ نمایش کارت یا صفحهٔ محرمانه مجاز نیست.

پس از صحبت، گرداننده تعداد زنده‌ها را برای همان رأی‌گیری ثبت می‌کند. هر فرد زنده دقیقاً یک انتخاب نهایی دارد: یک **بازیکن زندهٔ دیگر**، یا امتناع (`targetId: null`). اشاره‌ها هم‌زمان‌اند؛ ورودشان به برنامه می‌تواند متوالی باشد. رأی به خود یا حذف‌شده معتبر نیست و باید پیش از تأیید، اصلاح شود. نبود رکورد رأی، امتناع محسوب نمی‌شود. تا تأیید نهایی، گرداننده می‌تواند ثبت اشتباه را اصلاح کند.

حذف فقط با **اکثریت مطلق تمام زنده‌های آغاز رأی‌گیری** انجام می‌شود: بیشتر از نصف، یعنی `floor(living / 2) + 1`. امتناع از مخرج کم نمی‌شود. اگر هیچ‌کس این حد را نیاورد، از جمله تساوی در بیشترین رأی، کسی حذف نمی‌شود. دور دوم رأی وجود ندارد. یک نفر با اکثریت مطلق نمی‌تواند هم‌زمان با نفر دیگری مساوی باشد، چون هر نفر فقط یک رأی دارد.

گرداننده نتیجهٔ شمارش و دلیل را با یک حکم دستی ثبت می‌کند: در صورت اکثریت، یک `set-status: eliminated`؛ در غیر این صورت، فهرست اثر خالی. حکم باید `resolvesPhase: true` داشته باشد. ثبت رأی به‌تنهایی کسی را حذف نمی‌کند. `record-vote` موتور فقط ثبت پایه را انجام می‌دهد و همهٔ قواعد این بند را خودکار داوری نمی‌کند. نتیجهٔ روز سپس بررسی و اعلام می‌شود؛ بدون اعلام، رفتن به شب مجاز نیست.

Living players speak once in seat order, for at most 45 seconds each; they may pass. There are no challenges or separate defenses. The moderator manages turns and time. Players may lie, but may not show private cards/screens. Then each living voter simultaneously chooses another living player or abstains. Record every vote; an omitted record is not an abstention. Self-votes and votes for eliminated players must be corrected before acceptance.

Eliminate a player only with more than half of all players alive when the ballot opens. Abstentions remain in the denominator. Without an absolute majority, including a tie at the top, nobody is eliminated and there is no second ballot. The moderator records a reasoned manual ruling, with one elimination or no effects, and marks the phase resolved. The engine does not derive this ruling from vote records. Review and announce before advancing.

<a id="mw-04"></a>

## MW-04 — اکشن‌های شب / Night actions

`mafia-kill`: مهاجمِ زنده یک بازیکن زندهٔ دیگر را انتخاب می‌کند یا صریحاً پاس می‌دهد. حملهٔ معتبر همان بازیکن را حذف می‌کند. **هدف می‌تواند هم‌تیمی مهاجم باشد**؛ این انتخاب عمدیِ قواعد آموزشی است. حمله به خود مجاز نیست.

`observe-team`: کاوشگرِ زنده یک بازیکن زندهٔ دیگر را انتخاب می‌کند یا صریحاً پاس می‌دهد. کاوش معتبر یک مشاهدهٔ خصوصی از تیم هدف در همان لحظه می‌سازد. کاوش خود مجاز نیست. مشاهده، نام نقش را گزارش نمی‌کند.

`mafia-kill`: a living Attacker may eliminate one other living player, or explicitly pass. Friendly fire is allowed in these teaching rules; self-targeting is forbidden. `observe-team`: a living Investigator may learn one other living player's current team, or explicitly pass. Self-investigation is forbidden; the observation does not reveal the role.

<a id="mw-05"></a>

## MW-05 — ترتیب و شرط زنده‌بودن / Order and actor eligibility

ترتیب بیداری و راهنمای جمع‌آوری: مهاجم، سپس کاوشگر. **ترتیب قطعی اعمال اثر نیز حمله، سپس کاوش است**. ترتیب ورود رکوردها، صندلی و شناسهٔ بازیکن این تقدم را عوض نمی‌کند. تمام تصمیم‌های لازم پیش از یک فرمان حل شب جمع می‌شوند؛ گرداننده نتیجهٔ میانی را افشا نمی‌کند.

پیش از هر اکشن، زنده‌بودن، داشتن حق عمل و مالکیت همان توانایی دوباره بررسی می‌شود. کاوشگری که حملهٔ قبلی حذفش کرده، عمل نمی‌کند؛ حتی اگر انتخاب خود را قبلاً ثبت کرده باشد. «شلیک یا استعلامِ هم‌زمان پس از مرگ» در این تمرین وجود ندارد. درس این تقدم، تفاوت انتخاب قبلی با اجازهٔ عمل در لحظهٔ اجراست.

Wake and collection guidance is Attacker, then Investigator. Effects always resolve in that same order, regardless of submission order or seat. Collect all required decisions before one night-resolution command. Recheck the actor's life, action right, and ability ownership immediately before their action. An Investigator killed by the earlier attack does not investigate, even if their choice was already recorded. There are no simultaneous posthumous actions.

<a id="mw-06"></a>

## MW-06 — هدف، تکرار و مصرف / Targets, repetition, and use accounting

هر اکشنِ غیرپاس دقیقاً یک هدف یکتا، موجود و غیرخود دارد. زنده‌بودن و حق هدف‌شدن هم هنگام ثبت و هم پیش از اجرای همان اکشن بررسی می‌شود (`recheck: both`). اگر هدف کاوش با حملهٔ قبلی حذف شده باشد، کل کاوش نامعتبر است: مشاهده‌ای تولید نمی‌شود و هدف دیگری جایگزین نمی‌شود. حملهٔ قبلی معتبر همچنان جزئی از نتیجهٔ کامل شب است؛ نامعتبرشدنِ شناخته‌شدهٔ یک اکشن، خطای فنیِ کل تراکنش نیست.

انتخاب دوبارهٔ همان هدف در شب‌های بعد مجاز است، مشروط به زنده و قابل‌هدف‌بودن او. در هر شب، هر دارندهٔ توانایی فقط یک تصمیم دارد. توانایی سقف کل بازی ندارد (`maxUses: null`). شمارندهٔ مصرف فقط با اثر موفق افزایش می‌یابد (`consumeOn: success`): حملهٔ واقعاً حذف‌کننده یا مشاهدهٔ واقعاً ایجادشده. عملِ مسدود یا نامعتبر مصرف موفق ندارد. سابقهٔ هدف، ثبت انتخاب پذیرفته‌شده است و اثبات موفقیت نیست.

An act decision has exactly one distinct, existing, non-self target. Check target life and targeting rights both at submission and immediately before resolution. If an earlier attack eliminates the investigation target, invalidate the whole investigation without retargeting or creating an observation. The valid earlier attack remains part of the complete night result. Repeated targets on later nights are allowed if still eligible. There is no lifetime use cap; count a use only when an effect succeeds. Target history records accepted choices, not proof of success.

<a id="mw-07"></a>

## MW-07 — پاس و تصمیم ناقص / Explicit passes and missing decisions

هر دارندهٔ زنده و مجازِ توانایی شب باید «عمل» یا «پاس» را ثبت کند. پاس هدف ندارد، مصرف ندارد و سابقهٔ هدف ایجاد نمی‌کند. نبود تصمیم، پاس نیست و حل خودکار شب را متوقف می‌کند. نقش ساده یا دارندهٔ حذف‌شده به تصمیم شب نیاز ندارد. پیش از حل، تصمیم اشتباه باید حذف و تصمیم تازه ثبت شود؛ دو تصمیم برای همان فرد و توانایی در یک شب مجاز نیست.

Every living, eligible night actor must explicitly act or pass. A pass has no targets, use charge, or target history. A missing decision prevents automatic resolution. Idle roles and eliminated actors need no night decision. Correct a pending choice by removing it and recording a new one; one actor cannot submit two decisions for the same ability in one night.

<a id="mw-08"></a>

## MW-08 — اتمی‌بودن و محرمانگی / Atomic resolution and privacy

پیش‌نمایش هیچ تغییری در وضعیت بازی نمی‌دهد. حل کامل شب یک فرمانِ اتمی دامنه است. تصمیم ناقص، توانایی پشتیبانی‌نشده، ترتیب مبهم یا خطای پردازش نباید حذف، مشاهده یا مصرف نیمه‌کاره ذخیره کند. نتیجهٔ پذیرفته‌شده باید به‌صورت اتمی ذخیره شود؛ موفقیت موتور به‌تنهایی اثبات ذخیره نیست.

پس از ذخیره، گرداننده نتیجه را بازبینی می‌کند. مشاهدهٔ کاوشگر فقط با ثبت افشای مستقل به همان بازیکن نمایش داده می‌شود. اعلان عمومی فقط وضعیت حذف/زنده و متن مناسب را نشان می‌دهد؛ نقش، تیم و مشاهده را خودکار افشا نمی‌کند. حذف روز یا شب به‌خودی‌خود افشای نقش ندارد. اصلاحِ پس از افشا تاریخچه را بازنویسی یا واقعیتِ افشای قبلی را پاک نمی‌کند.

A preview must not mutate state. Night resolution is one atomic domain command: incomplete collection, unsupported rules, ambiguous order, or processing failure may not commit a partial kill, observation, or use. The application must then save the accepted result atomically. Engine acceptance is not proof of persistence. Disclose an observation separately and only to its recipient after saving. Public announcements reveal statuses, not roles, teams, or private observations. Corrections retain the audit trail and prior disclosures.

<a id="mw-09"></a>

## MW-09 — برد و پایان / Victory and finishing

برد فقط با درخواست صریحِ گرداننده در checkpoint `manual` و **پس از حل کامل فاز جاری** بررسی می‌شود. `phase-resolved: true` بخشی از تمام شرط‌های برد است؛ هیچ بررسی `after-elimination` یا بررسی خودکار وسط شب نداریم. ثبت حذف موقت در فاز ناتمام مجوز پایان قاعده‌ای نیست.

1. اگر حداقل یک شهروند زنده و هیچ مافیای زنده وجود داشته باشد، تیم شهروند می‌برد؛ اولویت **۱۰۰**.
2. اگر حداقل یک مافیای زنده وجود داشته و تعداد مافیای زنده دست‌کم برابر شهروندان زنده باشد، تیم مافیا می‌برد؛ اولویت **۵۰**.
3. در سایر حالت‌ها بازی ادامه دارد، به‌جز حالت غیرعادیِ صفر زنده در هر دو تیم: هیچ تیمی برنده نیست و گرداننده باید پایان دستیِ `no-winner` را با دلیل ثبت کند.

برد تیم، اعضای آن تیم را شامل می‌شود، حتی اگر حذف شده باشند. نتیجهٔ قاعده‌ای با شناسهٔ تیم ثبت می‌شود؛ نیازی به ساختن فهرست جداگانهٔ برندگان فردی نیست. پس از تحقق برد یا حالت صفر زنده، انتقال به فاز بعد مجاز نیست. بررسی برد به‌خودی‌خود lifecycle را عوض نمی‌کند؛ گرداننده با ثبت پایان، نتیجه را تأیید و عمومی می‌کند.

Request a win check explicitly at the `manual` checkpoint, only after the current phase is fully resolved. Every win predicate includes `phase-resolved: true`; there is no per-elimination or mid-night check. Citizens win when at least one Citizen-team player is alive and no Mafia player is alive (priority100). Mafia wins when at least one Mafia player is alive and living Mafia count is at least living Citizen count (priority50). Otherwise continue, except an abnormal all-dead state, which requires a reasoned manual `no-winner` finish. Team victory includes eliminated teammates. Do not advance after a terminal condition; an explicit finish confirms and publishes the outcome.

<a id="mw-10"></a>

## MW-10 — تقدم و تعارض / Priority and conflicts

در نسخهٔ ثابت حاضر دو شرط برد تیمی هم‌زمان درست نمی‌شوند. برای معنای روشنِ اولویت، اگر در نسخهٔ سفارشی چند شرط برقرار شد، فقط بیشترین عدد اولویت بررسی می‌شود. اگر در همان اولویت چند بردِ ناسازگار برقرار باشند، هیچ تیمی خودکار انتخاب نمی‌شود و تصمیم دلیل‌دار لازم است. `allowShared: false` است؛ این تمرین برد مشترک تعریف نمی‌کند. تغییر شرط یا اولویت، نسخهٔ سفارشی است و نتیجهٔ آزمون نسخهٔ۱.۰.۰ را به ارث نمی‌برد.

The two fixed team-win conditions are mutually exclusive. Higher numeric priority takes precedence if a custom revision creates overlapping rules. Conflicting wins at the same highest priority require a ruling; never silently pick the first rule. Shared victory is disabled. A custom rule/priority change does not inherit the test evidence for version1.0.0.

<a id="mw-11"></a>

## MW-11 — ترکیب‌های پیشنهادیِ تمرین / Exercise compositions

|  تمرین | مهاجم | مافیای بی‌اکشن | کاوشگر | شهروند ساده |
| -----: | ----: | -------------: | -----: | ----------: |
|  ۴نفره |     ۱ |              ۰ |      ۱ |           ۲ |
|  ۷نفره |     ۱ |              ۱ |      ۱ |           ۴ |
| ۱۰نفره |     ۱ |              ۲ |      ۱ |           ۶ |

این‌ها صرفاً سه اندازه برای تمرین رابط و قواعد هستند. نسبت تیم‌ها نتیجهٔ مطالعهٔ تعادل نیست. گرداننده برای دیدن یک شب می‌تواند در روز نخست، نمونهٔ رأی‌های بدون اکثریت را تمرین کند؛ رأی واقعی بازیکنان نباید پنهانی تغییر کند. نسخهٔ شخصی با تعداد دیگر، محدودیت تک‌نسخه‌ای مهاجم/کاوشگر را حفظ می‌کند.

These are interface/rule exercises at three sizes, not balance recommendations. To practice a night, the group may openly rehearse a first-day ballot without a majority; never secretly alter real votes. Other custom sizes retain the singleton Attacker/Investigator restrictions.

<a id="mw-12"></a>

## MW-12 — نمونه‌های پذیرش مستقل / Independent acceptance examples

این انتظارها پیش از دادهٔ سناریو و تست، از قواعد بالا تعیین شده‌اند. تست نباید نتیجهٔ مورد انتظار را از خود reducer یا از ارزیابی همان predicate تولید کند.

| شناسه | وضعیت و انتخاب                                     | انتظار مستقل                                                        |
| ----- | -------------------------------------------------- | ------------------------------------------------------------------- |
| T01   | کاوش ثبت می‌شود؛ سپس حمله به خود کاوشگر ثبت می‌شود | حمله نخست اجرا؛ کاوشگر حذف؛ مشاهده صفر؛ مصرف موفق کاوش صفر          |
| T02   | حمله و کاوش هدف زندهٔ یکسان دارند                  | هدف حذف؛ کاوش نامعتبر؛ نتیجهٔ تیم ساخته نمی‌شود                     |
| T03   | حمله به شهروند، کاوش به مافیای بی‌اکشن             | حذف شهروند و مشاهدهٔ خصوصی تیم مافیا؛ ترتیب ورود اثر را عوض نمی‌کند |
| T04   | هر دو صاحب توانایی پاس می‌دهند                     | بدون حذف/مشاهده/مصرف؛ شب حل‌شده                                     |
| T05   | فقط مهاجم تصمیم داده است                           | حل ناممکن؛ هیچ اثر نیمه‌کاره یا revision تازه‌ای ایجاد نمی‌شود      |
| T06   | هدف خود، ناشناس، حذف‌شده یا بیش از یک نفر          | ثبت اکشن رد؛ وضعیت و منابع ثابت                                     |
| T07   | شمارش برای برد مناسب، ولی فاز ناتمام               | برد قاعده‌ای و finish با basis:rule رد/بی‌نتیجه                     |
| T08   | فاز حل‌شده؛ صفر مافیا و شهروند زنده                | پیشنهاد برد شهروند؛ بدون پایان خودکار                               |
| T09   | فاز حل‌شده؛ مافیا و شهروند زنده برابر و مثبت       | پیشنهاد برد مافیا؛ after-elimination همچنان نتیجه ندارد             |
| T10   | رأی‌های روز اکثریت دارند، ولی حکم ثبت نشده         | رأی‌ها صرفاً داده‌اند؛ کسی خودکار حذف نمی‌شود                       |
| T11   | رویدادهای معتبر به‌ترتیب بازپخش می‌شوند            | وضعیت، مشاهده و نتیجهٔ نهایی دقیقاً بازسازی می‌شوند                 |
| T12   | مشاهده یا نتیجهٔ رویداد ذخیره‌شده دستکاری شده      | بازپخش ناسازگاری را رد می‌کند                                       |

These expectations are authored from the rules above, independently of reducer output. Test success is evidence for this project exercise and these cases; it does not certify published Mafia/Werewolf scenarios, balance, mobile usability, or storage durability.

<a id="mw-13"></a>

## MW-13 — نسخه، بازپخش و ارجاع / Version pinning, replay, and references

بازی ذخیره‌شده همین تعریف نسخه را همراه خود دارد. تغییر کاتالوگ، بازی در جریان را تغییر نمی‌دهد. بازپخش از فرمان‌ها و رویدادهای ذخیره‌شده با همان قواعد انجام می‌شود؛ نقش، نتیجه یا مشاهده از وضعیت کاتالوگ تازه بازسازی حدسی نمی‌شود. تمام `ruleRefs` این سناریو به همین شناسه‌های `MW-01` تا `MW-13` اشاره دارند. منبع `project-reference` است، URL بیرونی ندارد و هیچ استناد بیرونی جعل نشده است.

Saved games pin this definition. Catalogue updates cannot change a running game's rules. Replay uses the recorded commands/events and pinned scenario, rejecting inconsistent results. Every rule reference resolves to an anchor in this authored document; provenance is `project-reference`, with no invented external authority.
