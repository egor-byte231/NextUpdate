# Next Update

Новини України та світу. Сайт підключений до публічного API NewsBot: https://newsbot.fadehost.app/api/news.

## Cloudflare Pages (Free)

Cloudflare Dashboard → Workers & Pages → Create application → Pages → Import an existing Git repository. Дозволь доступ лише до NextUpdate, обери main. Project name: nextupdate (якщо вільний), framework preset None, build command exit 0, build output directory . (корінь). Запусти розгортання. Cloudflare видасть адресу *.pages.dev.

На FadeHost у NewsBot потрібні NEWS_WEB_ENABLED=1, NEWS_SITE_NAME=Next Update, актуальна версія NewsBot та публічний HTTPS Web address. У NEWS_WEB_ORIGIN вкажи фактичну HTTPS-адресу Cloudflare, наприклад https://nextupdate.pages.dev; можна через кому додати https://egor-byte231.github.io, щоб залишити працювати обидва сайти. Без шляху та без токена. Після зміни змінної перезапусти бота.

GitHub Pages також підтримується (Settings → Pages → Deploy from a branch → main → / (root) → Save), адреса https://egor-byte231.github.io/NextUpdate/.

Токен бота й приватні дані не входять до цього репозиторію.
