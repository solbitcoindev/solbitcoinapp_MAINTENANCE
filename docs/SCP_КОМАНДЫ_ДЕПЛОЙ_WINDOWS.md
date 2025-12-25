# Команды SCP для деплоя файлов на сервер (Windows PowerShell)

## Бекенд файлы (core/)

### admin.py
```powershell
scp "e:\Frontend\Sites\SolBitcoin dev\solbitcoinapp\edit\Backend\sBTC (edited)\core\admin.py" projects-srv:/home/admsrv/sbtc/core/admin.py
```

### apps.py
```powershell
scp "e:\Frontend\Sites\SolBitcoin dev\solbitcoinapp\edit\Backend\sBTC (edited)\core\apps.py" projects-srv:/home/admsrv/sbtc/core/apps.py
```

### auth.py
```powershell
scp "e:\Frontend\Sites\SolBitcoin dev\solbitcoinapp\edit\Backend\sBTC (edited)\core\auth.py" projects-srv:/home/admsrv/sbtc/core/auth.py
```

### models.py
```powershell
scp "e:\Frontend\Sites\SolBitcoin dev\solbitcoinapp\edit\Backend\sBTC (edited)\core\models.py" projects-srv:/home/admsrv/sbtc/core/models.py
```

### referral_v2.py
```powershell
scp "e:\Frontend\Sites\SolBitcoin dev\solbitcoinapp\edit\Backend\sBTC (edited)\core\referral_v2.py" projects-srv:/home/admsrv/sbtc/core/referral_v2.py
```

### serializers.py
```powershell
scp "e:\Frontend\Sites\SolBitcoin dev\solbitcoinapp\edit\Backend\sBTC (edited)\core\serializers.py" projects-srv:/home/admsrv/sbtc/core/serializers.py
```

### signals.py
```powershell
scp "e:\Frontend\Sites\SolBitcoin dev\solbitcoinapp\edit\Backend\sBTC (edited)\core\signals.py" projects-srv:/home/admsrv/sbtc/core/signals.py
```

### tasks.py
```powershell
scp "e:\Frontend\Sites\SolBitcoin dev\solbitcoinapp\edit\Backend\sBTC (edited)\core\tasks.py" projects-srv:/home/admsrv/sbtc/core/tasks.py
```

### tests.py
```powershell
scp "e:\Frontend\Sites\SolBitcoin dev\solbitcoinapp\edit\Backend\sBTC (edited)\core\tests.py" projects-srv:/home/admsrv/sbtc/core/tests.py
```

### urls.py
```powershell
scp "e:\Frontend\Sites\SolBitcoin dev\solbitcoinapp\edit\Backend\sBTC (edited)\core\urls.py" projects-srv:/home/admsrv/sbtc/core/urls.py
```

### utils.py
```powershell
scp "e:\Frontend\Sites\SolBitcoin dev\solbitcoinapp\edit\Backend\sBTC (edited)\core\utils.py" projects-srv:/home/admsrv/sbtc/core/utils.py
```

### views.py
```powershell
scp "e:\Frontend\Sites\SolBitcoin dev\solbitcoinapp\edit\Backend\sBTC (edited)\core\views.py" projects-srv:/home/admsrv/sbtc/core/views.py
```

---

## Файлы в корне проекта

### boosters.py
```powershell
scp "e:\Frontend\Sites\SolBitcoin dev\solbitcoinapp\edit\Backend\sBTC (edited)\boosters.py" projects-srv:/home/admsrv/sbtc/boosters.py
```

### generation.py
```powershell
scp "e:\Frontend\Sites\SolBitcoin dev\solbitcoinapp\edit\Backend\sBTC (edited)\generation.py" projects-srv:/home/admsrv/sbtc/generation.py
```

### mining.py
```powershell
scp "e:\Frontend\Sites\SolBitcoin dev\solbitcoinapp\edit\Backend\sBTC (edited)\mining.py" projects-srv:/home/admsrv/sbtc/mining.py
```

### sender.py
```powershell
scp "e:\Frontend\Sites\SolBitcoin dev\solbitcoinapp\edit\Backend\sBTC (edited)\sender.py" projects-srv:/home/admsrv/sbtc/sender.py
```

### staking.py
```powershell
scp "e:\Frontend\Sites\SolBitcoin dev\solbitcoinapp\edit\Backend\sBTC (edited)\staking.py" projects-srv:/home/admsrv/sbtc/staking.py
```

### mint_nft.py
```powershell
scp "e:\Frontend\Sites\SolBitcoin dev\solbitcoinapp\edit\Backend\sBTC (edited)\mint_nft.py" projects-srv:/home/admsrv/sbtc/mint_nft.py
```

### charts.py
```powershell
scp "e:\Frontend\Sites\SolBitcoin dev\solbitcoinapp\edit\Backend\sBTC (edited)\charts.py" projects-srv:/home/admsrv/sbtc/charts.py
```

### restart.sh
```powershell
scp "e:\Frontend\Sites\SolBitcoin dev\solbitcoinapp\edit\Backend\sBTC (edited)\restart.sh" projects-srv:/home/admsrv/sbtc/restart.sh
```

---

## Команды для перезапуска сервисов

### Перезапуск s_charts (charts.py)
```powershell
ssh projects-srv "screen -S s_charts -X quit 2>/dev/null || true; screen -dmS s_charts bash -lc 'cd /home/admsrv/sbtc && source .venv/bin/activate && python charts.py'"
```

### Создание миграций
```powershell
ssh projects-srv "cd /home/admsrv/sbtc && .venv/bin/python manage.py makemigrations"
```

### Применение миграций
```powershell
ssh projects-srv "cd /home/admsrv/sbtc && .venv/bin/python manage.py migrate"
```

### Создание и применение миграций (одной командой)
```powershell
ssh projects-srv "cd /home/admsrv/sbtc && .venv/bin/python manage.py makemigrations && .venv/bin/python manage.py migrate"
```

---

## Файлы tasks/

### tasks/admin.py
```powershell
scp "e:\Frontend\Sites\SolBitcoin dev\solbitcoinapp\edit\Backend\sBTC (edited)\tasks\admin.py" projects-srv:/home/admsrv/sbtc/tasks/admin.py
```

### tasks/models.py
```powershell
scp "e:\Frontend\Sites\SolBitcoin dev\solbitcoinapp\edit\Backend\sBTC (edited)\tasks\models.py" projects-srv:/home/admsrv/sbtc/tasks/models.py
```

### tasks/serializers.py
```powershell
scp "e:\Frontend\Sites\SolBitcoin dev\solbitcoinapp\edit\Backend\sBTC (edited)\tasks\serializers.py" projects-srv:/home/admsrv/sbtc/tasks/serializers.py
```

### tasks/services.py
```powershell
scp "e:\Frontend\Sites\SolBitcoin dev\solbitcoinapp\edit\Backend\sBTC (edited)\tasks\services.py" projects-srv:/home/admsrv/sbtc/tasks/services.py
```

### tasks/views.py
```powershell
scp "e:\Frontend\Sites\SolBitcoin dev\solbitcoinapp\edit\Backend\sBTC (edited)\tasks\views.py" projects-srv:/home/admsrv/sbtc/tasks/views.py
```

### tasks/urls.py
```powershell
scp "e:\Frontend\Sites\SolBitcoin dev\solbitcoinapp\edit\Backend\sBTC (edited)\tasks\urls.py" projects-srv:/home/admsrv/sbtc/tasks/urls.py
```

---

## Файлы tonbtc/ (настройки проекта)

### tonbtc/settings.py
```powershell
scp "e:\Frontend\Sites\SolBitcoin dev\solbitcoinapp\edit\Backend\sBTC (edited)\tonbtc\settings.py" projects-srv:/home/admsrv/sbtc/tonbtc/settings.py
```

### tonbtc/urls.py
```powershell
scp "e:\Frontend\Sites\SolBitcoin dev\solbitcoinapp\edit\Backend\sBTC (edited)\tonbtc\urls.py" projects-srv:/home/admsrv/sbtc/tonbtc/urls.py
```

### tonbtc/wsgi.py
```powershell
scp "e:\Frontend\Sites\SolBitcoin dev\solbitcoinapp\edit\Backend\sBTC (edited)\tonbtc\wsgi.py" projects-srv:/home/admsrv/sbtc/tonbtc/wsgi.py
```

### tonbtc/asgi.py
```powershell
scp "e:\Frontend\Sites\SolBitcoin dev\solbitcoinapp\edit\Backend\sBTC (edited)\tonbtc\asgi.py" projects-srv:/home/admsrv/sbtc/tonbtc/asgi.py
```

### tonbtc/celery.py
```powershell
scp "e:\Frontend\Sites\SolBitcoin dev\solbitcoinapp\edit\Backend\sBTC (edited)\tonbtc\celery.py" projects-srv:/home/admsrv/sbtc/tonbtc/celery.py
```

### tonbtc/middleware.py
```powershell
scp "e:\Frontend\Sites\SolBitcoin dev\solbitcoinapp\edit\Backend\sBTC (edited)\tonbtc\middleware.py" projects-srv:/home/admsrv/sbtc/tonbtc/middleware.py
```

---

## Файлы tgbot/

### tgbot/views.py
```powershell
scp "e:\Frontend\Sites\SolBitcoin dev\solbitcoinapp\edit\Backend\sBTC (edited)\tgbot\views.py" projects-srv:/home/admsrv/sbtc/tgbot/views.py
```

### tgbot/models.py
```powershell
scp "e:\Frontend\Sites\SolBitcoin dev\solbitcoinapp\edit\Backend\sBTC (edited)\tgbot\models.py" projects-srv:/home/admsrv/sbtc/tgbot/models.py
```

### tgbot/admin.py
```powershell
scp "e:\Frontend\Sites\SolBitcoin dev\solbitcoinapp\edit\Backend\sBTC (edited)\tgbot\admin.py" projects-srv:/home/admsrv/sbtc/tgbot/admin.py
```

### tgbot/utils.py
```powershell
scp "e:\Frontend\Sites\SolBitcoin dev\solbitcoinapp\edit\Backend\sBTC (edited)\tgbot\utils.py" projects-srv:/home/admsrv/sbtc/tgbot/utils.py
```

### tgbot/urls.py
```powershell
scp "e:\Frontend\Sites\SolBitcoin dev\solbitcoinapp\edit\Backend\sBTC (edited)\tgbot\urls.py" projects-srv:/home/admsrv/sbtc/tgbot/urls.py
```

---

## Полезные команды для работы с сервером

### Проверка структуры проекта
```powershell
ssh projects-srv "cd /home/admsrv/sbtc && pwd && ls -la"
```

### Просмотр логов
```powershell
ssh projects-srv "cd /home/admsrv/sbtc && tail -f logs/*.log"
```

### Проверка статуса screen сессий
```powershell
ssh projects-srv "screen -ls"
```

### Подключение к screen сессии
```powershell
ssh projects-srv "screen -r s_charts"
```

### Выход из screen сессии
```
Нажать: Ctrl+A, затем D
```

### Остановка screen сессии
```powershell
ssh projects-srv "screen -S s_charts -X quit"
```

### Перезапуск Django приложения
```powershell
ssh projects-srv "cd /home/admsrv/sbtc && ./restart.sh"
```

---

## Примечания

1. **Пути в Windows**: Все пути к локальным файлам используют прямые слэши `/` или обратные `\` в кавычках. В PowerShell можно использовать оба варианта.

2. **Кавычки**: В PowerShell используйте двойные кавычки `"` для путей с пробелами.

3. **SSH конфигурация**: Убедитесь, что у вас настроен SSH ключ для подключения к `projects-srv` без пароля.

4. **Виртуальное окружение**: На сервере используется `.venv`, поэтому команды Python выполняются через `.venv/bin/python`.

5. **Миграции**: После изменения `models.py` всегда создавайте и применяйте миграции.

