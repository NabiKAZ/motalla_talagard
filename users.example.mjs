// کپی این فایل را به نام users.mjs بسازید و اطلاعات کاربران را وارد کنید.
//
// احراز هویت در motalla.ir از طریق کوکی‌های نشست انجام می‌شود:
//   - motalla_session  : کوکی نشست (JWT)
//   - motalla_logged_in: نشانگر ورود کاربر
//
// برای به دست آوردن کوکی‌ها:
//   1. در مرورگر وارد motalla.ir شوید.
//   2. ابزار توسعه‌دهنده (F12) → تب Network را باز کنید.
//   3. یکی از درخواست‌های /api/... را انتخاب کنید.
//   4. از بخش Request Headers مقدار هدر Cookie را کپی کنید.
//
// مقدار cookie باید دقیقاً همان رشته‌ای باشد که مرورگر می‌فرستد،
// مثلاً:
//   motalla_session=eyJhbGciOi...; motalla_logged_in=1; ...
//
// نام کاربری (name) فقط برای نمایش در لاگ‌ها و آمار استفاده می‌شود.

export const USERS = [
  {
    name: "user1",
    cookie:
      "motalla_session=YOUR_SESSION_COOKIE_HERE; motalla_logged_in=1",
  },
];
