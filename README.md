# Дневник тренировок

Учебный проект, вариант № 11. В дневнике можно добавить тренировку с упражнениями, просмотреть историю и изменить или удалить запись. Сервисы Docker Compose — Django и PostgreSQL 18.

## Запуск

В PowerShell из этой папки выполните:

```powershell
$env:PATH="D:\DockerDesktop\app\resources\bin;$env:PATH"
if (!(Test-Path .env)) {
    @(
        "DIARY_DB_PASSWORD=$([guid]::NewGuid().ToString('N'))"
        "DIARY_SECRET_KEY=$([guid]::NewGuid().ToString('N'))$([guid]::NewGuid().ToString('N'))"
    ) | Set-Content .env
}
docker compose up -d --build --wait
docker compose ps
```

Дневник открывается на http://127.0.0.1:8766/. Создайте аккаунт в интерфейсе, чтобы начать работу. Список HTTP-маршрутов доступен на http://127.0.0.1:8766/api/.

Для регистрации вызовите GET /api/auth/csrf/ и отправьте POST /api/auth/register/ с JSON-полями email и password. Передайте полученное значение csrfToken в заголовке X-CSRFToken и сохраните cookie между запросами. После входа получите свежий CSRF-токен для запросов POST, PUT и DELETE.

Команда docker compose stop останавливает контейнеры. Данные PostgreSQL хранятся в томе diary_data.

## Демонстрация для GitHub Pages

Источником сайта служит каталог `/docs` ветки `main`. В демонстрации `fetch` загружает начальные данные из `demo.json`, а изменения сохраняются в `localStorage` текущего браузера. Для просмотра локально запустите в корне проекта `python -m http.server 8767 --bind 127.0.0.1 --directory docs` и откройте http://127.0.0.1:8767/.
