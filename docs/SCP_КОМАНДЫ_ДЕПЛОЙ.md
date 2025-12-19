# Команды SCP для деплоя файлов на сервер

## Бекенд файлы (core/)

### admin.py
```bash
scp "/Users/vladskorobahatko/Dev/SolBitcoinDev/solbitcoinapp/edit/Backend/sBTC (edited)/core/admin.py" projects-srv:/home/admsrv/sbtc/core/admin.py
```

### apps.py
```bash
scp "/Users/vladskorobahatko/Dev/SolBitcoinDev/solbitcoinapp/edit/Backend/sBTC (edited)/core/apps.py" projects-srv:/home/admsrv/sbtc/core/apps.py
```

### auth.py
```bash
scp "/Users/vladskorobahatko/Dev/SolBitcoinDev/solbitcoinapp/edit/Backend/sBTC (edited)/core/auth.py" projects-srv:/home/admsrv/sbtc/core/auth.py
```

### models.py
```bash
scp "/Users/vladskorobahatko/Dev/SolBitcoinDev/solbitcoinapp/edit/Backend/sBTC (edited)/core/models.py" projects-srv:/home/admsrv/sbtc/core/models.py
```

### referral_v2.py
```bash
scp "/Users/vladskorobahatko/Dev/SolBitcoinDev/solbitcoinapp/edit/Backend/sBTC (edited)/core/referral_v2.py" projects-srv:/home/admsrv/sbtc/core/referral_v2.py
```

### serializers.py
```bash
scp "/Users/vladskorobahatko/Dev/SolBitcoinDev/solbitcoinapp/edit/Backend/sBTC (edited)/core/serializers.py" projects-srv:/home/admsrv/sbtc/core/serializers.py
```

### signals.py
```bash
scp "/Users/vladskorobahatko/Dev/SolBitcoinDev/solbitcoinapp/edit/Backend/sBTC (edited)/core/signals.py" projects-srv:/home/admsrv/sbtc/core/signals.py
```

### tasks.py
```bash
scp "/Users/vladskorobahatko/Dev/SolBitcoinDev/solbitcoinapp/edit/Backend/sBTC (edited)/core/tasks.py" projects-srv:/home/admsrv/sbtc/core/tasks.py
```

### tests.py
```bash
scp "/Users/vladskorobahatko/Dev/SolBitcoinDev/solbitcoinapp/edit/Backend/sBTC (edited)/core/tests.py" projects-srv:/home/admsrv/sbtc/core/tests.py
```

### urls.py
```bash
scp "/Users/vladskorobahatko/Dev/SolBitcoinDev/solbitcoinapp/edit/Backend/sBTC (edited)/core/urls.py" projects-srv:/home/admsrv/sbtc/core/urls.py
```

### utils.py
```bash
scp "/Users/vladskorobahatko/Dev/SolBitcoinDev/solbitcoinapp/edit/Backend/sBTC (edited)/core/utils.py" projects-srv:/home/admsrv/sbtc/core/utils.py
```

### views.py
```bash
scp "/Users/vladskorobahatko/Dev/SolBitcoinDev/solbitcoinapp/edit/Backend/sBTC (edited)/core/views.py" projects-srv:/home/admsrv/sbtc/core/views.py
```

---

## Файлы в корне проекта

### boosters.py
```bash
scp "/Users/vladskorobahatko/Dev/SolBitcoinDev/solbitcoinapp/edit/Backend/sBTC (edited)/boosters.py" projects-srv:/home/admsrv/sbtc/boosters.py
```

### generation.py
```bash
scp "/Users/vladskorobahatko/Dev/SolBitcoinDev/solbitcoinapp/edit/Backend/sBTC (edited)/generation.py" projects-srv:/home/admsrv/sbtc/generation.py
```

### mining.py
```bash
scp "/Users/vladskorobahatko/Dev/SolBitcoinDev/solbitcoinapp/edit/Backend/sBTC (edited)/mining.py" projects-srv:/home/admsrv/sbtc/mining.py
```

### sender.py
```bash
scp "/Users/vladskorobahatko/Dev/SolBitcoinDev/solbitcoinapp/edit/Backend/sBTC (edited)/sender.py" projects-srv:/home/admsrv/sbtc/sender.py
```

### staking.py
```bash
scp "/Users/vladskorobahatko/Dev/SolBitcoinDev/solbitcoinapp/edit/Backend/sBTC (edited)/staking.py" projects-srv:/home/admsrv/sbtc/staking.py
```

### mint_nft.py
```bash
scp "/Users/vladskorobahatko/Dev/SolBitcoinDev/solbitcoinapp/edit/Backend/sBTC (edited)/mint_nft.py" projects-srv:/home/admsrv/sbtc/mint_nft.py
```

### charts.py
```bash
scp "/Users/vladskorobahatko/Dev/SolBitcoinDev/solbitcoinapp/edit/Backend/sBTC (edited)/charts.py" projects-srv:/home/admsrv/sbtc/charts.py
```

### restart.sh
```bash
scp "/Users/vladskorobahatko/Dev/SolBitcoinDev/solbitcoinapp/edit/Backend/sBTC (edited)/restart.sh" projects-srv:/home/admsrv/sbtc/restart.sh
```

---

## Команды для перезапуска сервисов

### Перезапуск s_charts (charts.py)
```bash
ssh projects-srv "screen -S s_charts -X quit 2>/dev/null || true; screen -dmS s_charts bash -lc 'cd /home/admsrv/sbtc && source .venv/bin/activate && python charts.py'"
```
---

## Файлы tasks/

### tasks/admin.py
```bash
scp "/Users/vladskorobahatko/Dev/SolBitcoinDev/solbitcoinapp/edit/Backend/sBTC (edited)/tasks/admin.py" projects-srv:/home/admsrv/sbtc/tasks/admin.py
```

### tasks/models.py
```bash
scp "/Users/vladskorobahatko/Dev/SolBitcoinDev/solbitcoinapp/edit/Backend/sBTC (edited)/tasks/models.py" projects-srv:/home/admsrv/sbtc/tasks/models.py
```

### tasks/serializers.py
```bash
scp "/Users/vladskorobahatko/Dev/SolBitcoinDev/solbitcoinapp/edit/Backend/sBTC (edited)/tasks/serializers.py" projects-srv:/home/admsrv/sbtc/tasks/serializers.py
```

### tasks/services.py
```bash
scp "/Users/vladskorobahatko/Dev/SolBitcoinDev/solbitcoinapp/edit/Backend/sBTC (edited)/tasks/services.py" projects-srv:/home/admsrv/sbtc/tasks/services.py
```

### tasks/views.py
```bash
scp "/Users/vladskorobahatko/Dev/SolBitcoinDev/solbitcoinapp/edit/Backend/sBTC (edited)/tasks/views.py" projects-srv:/home/admsrv/sbtc/tasks/views.py
```

### tasks/urls.py
```bash
scp "/Users/vladskorobahatko/Dev/SolBitcoinDev/solbitcoinapp/edit/Backend/sBTC (edited)/tasks/urls.py" projects-srv:/home/admsrv/sbtc/tasks/urls.py
```

---

## Файлы tonbtc/ (настройки проекта)

### tonbtc/settings.py
```bash
scp "/Users/vladskorobahatko/Dev/SolBitcoinDev/solbitcoinapp/edit/Backend/sBTC (edited)/tonbtc/settings.py" projects-srv:/home/admsrv/sbtc/tonbtc/settings.py
```

### tonbtc/urls.py
```bash
scp "/Users/vladskorobahatko/Dev/SolBitcoinDev/solbitcoinapp/edit/Backend/sBTC (edited)/tonbtc/urls.py" projects-srv:/home/admsrv/sbtc/tonbtc/urls.py
```

### tonbtc/wsgi.py
```bash
scp "/Users/vladskorobahatko/Dev/SolBitcoinDev/solbitcoinapp/edit/Backend/sBTC (edited)/tonbtc/wsgi.py" projects-srv:/home/admsrv/sbtc/tonbtc/wsgi.py
```

### tonbtc/asgi.py
```bash
scp "/Users/vladskorobahatko/Dev/SolBitcoinDev/solbitcoinapp/edit/Backend/sBTC (edited)/tonbtc/asgi.py" projects-srv:/home/admsrv/sbtc/tonbtc/asgi.py
```

### tonbtc/celery.py
```bash
scp "/Users/vladskorobahatko/Dev/SolBitcoinDev/solbitcoinapp/edit/Backend/sBTC (edited)/tonbtc/celery.py" projects-srv:/home/admsrv/sbtc/tonbtc/celery.py
```

### tonbtc/middleware.py
```bash
scp "/Users/vladskorobahatko/Dev/SolBitcoinDev/solbitcoinapp/edit/Backend/sBTC (edited)/tonbtc/middleware.py" projects-srv:/home/admsrv/sbtc/tonbtc/middleware.py
```

---

## Файлы tgbot/

### tgbot/views.py
```bash
scp "/Users/vladskorobahatko/Dev/SolBitcoinDev/solbitcoinapp/edit/Backend/sBTC (edited)/tgbot/views.py" projects-srv:/home/admsrv/sbtc/tgbot/views.py
```

### tgbot/models.py
```bash
scp "/Users/vladskorobahatko/Dev/SolBitcoinDev/solbitcoinapp/edit/Backend/sBTC (edited)/tgbot/models.py" projects-srv:/home/admsrv/sbtc/tgbot/models.py
```

### tgbot/admin.py
```bash
scp "/Users/vladskorobahatko/Dev/SolBitcoinDev/solbitcoinapp/edit/Backend/sBTC (edited)/tgbot/admin.py" projects-srv:/home/admsrv/sbtc/tgbot/admin.py
```

### tgbot/utils.py
```bash
scp "/Users/vladskorobahatko/Dev/SolBitcoinDev/solbitcoinapp/edit/Backend/sBTC (edited)/tgbot/utils.py" projects-srv:/home/admsrv/sbtc/tgbot/utils.py
```

### tgbot/urls.py
```bash
scp "/Users/vladskorobahatko/Dev/SolBitcoinDev/solbitcoinapp/edit/Backend/sBTC (edited)/tgbot/urls.py" projects-srv:/home/admsrv/sbtc/tgbot/urls.py
```

