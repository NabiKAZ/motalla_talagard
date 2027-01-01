# روبات بازی «طلاگَرد» مُطلا

ربات خط فرمان Node.js برای بازی گلدن هانت مُطلا؛ شخصیت‌ها را در صفحات مختلف پیدا می‌کند، کشف را ثبت می‌کند و آمار اجرای محلی را نگه می‌دارد.

- عضویت در بازی: https://motalla.ir/golden-hunt
- عضویت در سایت: https://motalla.ir/app/login?ref=827FAQ

این پروژه مستقل و غیررسمی است و وابستگی یا تأیید مُطلا را ندارد.

<img width="1272" height="892" alt="7EIQoWv6SG" src="https://github.com/user-attachments/assets/e1ac07ff-a46e-4172-910a-9c91de1cc13e" />

## امکانات

- پشتیبانی از چند حساب تنظیم‌شده
- کشف خودکار شخصیت‌ها در مسیرهای بازی
- مد مرورگر Playwright برای کاوش واقعی صفحات و کلیک روی پرنده‌های دیده‌شده
- حالت بررسی، وضعیت و اجرای خشک
- آمار کلی و روزانه در `stats.json`
- حالت تماشا و شمارش معکوس تا ریست روزانه
- خروجی رنگی و جدول‌های منظم
- قفل فایل برای اجرای هم‌زمان امن‌تر

## تصاویر پروژه

<img width="973" height="799" alt="Code_oS88KtiAXR" src="https://github.com/user-attachments/assets/482d0311-0350-4b37-a3a2-556f6c02d0f6" />

<img width="1179" height="337" alt="Code_PI7YAy4s2b" src="https://github.com/user-attachments/assets/78bd58db-55d3-4d8c-b231-e833f77a456a" />

## نصب و راه‌اندازی

پیش‌نیازها:

- Node.js نسخه‌ی ۱۸ یا بالاتر
- npm
- اتصال اینترنت
- Chrome یا Microsoft Edge برای مد مرورگر
- حساب مجاز در [مُطلا](https://motalla.ir/golden-hunt)

```powershell
npm install
Copy-Item .\users.example.mjs .\users.mjs
```

فایل `users.mjs` را با نام‌ها و کوکی‌های نشست حساب‌های خودتان تکمیل کنید. این فایل در `.gitignore` است و نباید منتشر شود.

```js
export const USERS = [
  { name: "account-name", cookie: "SESSION_COOKIE" },
];
```

## شروع سریع

```powershell
node .\bot.mjs --help
node .\bot.mjs --list-users
node .\bot.mjs --check
node .\bot.mjs --status
node .\bot.mjs --stats
node .\bot.mjs --dry-run --no-watch
```

برای کاوش با مرورگر واقعی و کلیک روی پرنده‌ای که در DOM دیده می‌شود:

```powershell
node .\bot.mjs --browser-mode --headed --user nabi --no-watch
```

برای اجرای مخفی مرورگر:

```powershell
node .\bot.mjs --browser-mode --user nabi --no-watch
```

برای آزمایش تشخیص پرنده بدون کلیک:

```powershell
node .\bot.mjs --browser-mode --headed --dry-run --no-watch
```

بدون `--user` همه‌ی حساب‌های تنظیم‌شده انتخاب می‌شوند. برای انتخاب حساب‌ها:

```powershell
node .\bot.mjs --user alice --no-watch
node .\bot.mjs --user "alice,bob" --no-watch
node .\bot.mjs --user "al*" --no-watch
```

## گزینه‌های CLI

| گزینه | توضیح |
|---|---|
| `--help`, `-h` | نمایش راهنما |
| `--version`, `-V` | نمایش نسخه |
| `--list-users`, `-lu` | نمایش حساب‌های تنظیم‌شده |
| `--user`, `-u <names>` | انتخاب حساب‌ها با نام یا پیشوند `*` |
| `--check`, `-ck` | فقط بررسی وضعیت حساب |
| `--status`, `-s` | نمایش وضعیت حساب‌ها به‌صورت جدول |
| `--mask` | پنهان‌کردن بخشی از نام و شماره‌ی موبایل |
| `--stats`, `-st` | نمایش آمار محلی به‌صورت جدول |
| `--dry-run`, `-dr` | آزمایش بدون کشف واقعی |
| `--browser-mode` | کاوش صفحات با Playwright و کلیک روی `.gh-actor` دیده‌شده |
| `--headed` | باز کردن مرورگر قابل مشاهده در مد مرورگر |
| `--browser-slow-mo <ms>` | کند کردن عملیات Playwright به میلی‌ثانیه |
| `--max-rounds <n>` | حداکثر راند؛ `0` یعنی نامحدود |
| `--round-gap <seconds>` | مکث بین راندها |
| `--turn-gap <seconds>` | مکث بین بررسی‌ها |
| `--stage-delay-min-ms <ms>` | حداقل تأخیر بین درخواست‌ها |
| `--stage-delay-max-ms <ms>` | حداکثر تأخیر بین درخواست‌ها |
| `--watch`, `-w` | ادامه‌ی پایش؛ پیش‌فرض روشن |
| `--no-watch` | خروج پس از چرخه‌ی جاری |
| `--verbose`, `-v` | ذخیره‌ی جزئیات API در `logs/` |

## مد مرورگر

مد `--browser-mode` با Playwright یک context مرورگر جدا برای هر حساب می‌سازد، کوکی‌های `users.mjs` را روی دامنه‌ی `motalla.ir` ست می‌کند و صفحات را با تأخیر تصادفی و حرکت موس کاوش می‌کند.

پرنده‌ها با انتخابگر `.gh-marker .gh-actor` تشخیص داده می‌شوند. اگر عنصر پیدا شود، روی آن کلیک می‌شود تا درخواست کشف توسط خود مرورگر اجرا شود؛ هیچ درخواست `spawnGoldenHunt` در این مد ارسال نمی‌شود.

برنامه ابتدا Chrome را در مسیرهای استاندارد ویندوز جستجو می‌کند و سپس Edge را بررسی می‌کند. برای استفاده از مرورگر سفارشی، متغیر محیطی زیر را تنظیم کنید:

```powershell
$env:CHROME_EXECUTABLE="C:\مسیر\chrome.exe"
node .\bot.mjs --browser-mode --headed --no-watch
```

## ساختار داده‌ها

- `users.mjs`: کوکی‌های نشست حساب‌ها؛ خصوصی و نادیده‌گرفته‌شده توسط Git.
- `stats.json`: آمار کلی و روزانه‌ی محلی.
- `logs-run/`: لاگ‌های هر اجرا.
- `logs/`: جزئیات درخواست و پاسخ API در حالت verbose.
- `config.mjs`: آدرس API، مسیرها و زمان‌های مکث.

## بررسی محلی

```powershell
npm run check
npm test
```


## سلب مسئولیت

این ابزار تضمین نمی‌کند که امتیاز یا جایزه‌ای دریافت شود. استفاده از این روبات ممکن است با قوانین بازی در تضاد باشد و ریسک بن یا مسدودشدن حساب بازی وجود دارد. فقط برای حساب خودتان از آن استفاده کنید و پیش از اجرای واقعی، قوانین و شرایط استفاده‌ی سایت را بررسی کنید. اطلاعات حساب، توکن‌ها و فایل‌های محلی را منتشر نکنید. مسئولیت هرگونه عواقب با خود شماست.

## حمایت از پروژه

اگر این پروژه برایتان مفید بود، می‌توانید:

- ⭐ **استار** بدهید در [گیت‌هاب](https://github.com/NabiKAZ/motalla_talagard)
- 💎 ولت در شبکه تن جهت **دونیت**: `nabikaz.ton`

## تماس

- 🐦 Twitter: [twitter.com/NabiKAZ](https://twitter.com/NabiKAZ)
- 💬 Telegram: [t.me/BotSorati](https://t.me/BotSorati)
- 💻 GitHub: [github.com/NabiKAZ](https://github.com/NabiKAZ)

## مجوز
این پروژه تحت مجوز GNU General Public License نسخهٔ ۳، فقط همین نسخه (GPL-3.0-only)، منتشر شده است. \
متن کامل مجوز در فایل [LICENSE](./LICENSE) موجود است.
