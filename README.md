# Next Update

Публічна стрічка новин, Cloudflare Pages (Free), гілка `main`.

NewsBot синхронізує до 250 останніх публічних дописів у `news-data/news.json` раз на хвилину за наявності змін. Сайт читає JSON та дозволені фото з GitHub; HTTP-сервер FadeHost не потрібен. Префікс [CF-Pages-Skip] пропускає збірку Pages для оновлень стрічки. Відображення може затримуватися через кеш GitHub.

Для налаштування у FadeHost: NEWS_GH_SYNC=1, NEWS_GH_TOKEN (приватний fine-grained PAT, лише NextUpdate, Contents Read and write), NEWS_WEB_ENABLED=0. Вимкнути Web address. Фото: NEWS_GH_MEDIA=1 і NEWS_WEB_MEDIA=1 лише за наявності прав на публічне збереження. Токен ніколи не додавати в репозиторій. Публічна Git-історія зберігає попередні версії навіть після видалення допису зі стрічки.
