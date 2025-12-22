# Проблема с остановкой майнинга для пользователя 468

## Текущая ситуация

**Пользователь 468:**
- `is_mining: False` ❌
- `kw_wallet: 999870.4` ✅ (энергии достаточно)
- `farm_consumption: 54.0` ✅ (требуется 54.0, энергии хватает)
- Последняя остановка: 2025-12-22 18:48:26

## Причина остановки

**Ошибка в логах:**
```
BrokenPipeError: [Errno 32] Broken pipe
UnboundLocalError: cannot access local variable 'mined' where it is not associated with a value
STOPPED MINING 468 - error Traceback
```

## Проблема

Процесс `s_mine` был запущен в 15:13, но код обновлялся позже. Процесс мог использовать старый код из памяти Python (.pyc файлы или загруженные модули).

## Решение

**Перезапустить процесс `s_mine`:**

```bash
ssh projects-srv "cd sbtc && screen -S s_mine -X quit && sleep 2 && screen -dmS s_mine bash -c 'source .venv/bin/activate && python mining.py'"
```

Это загрузит новый код, который:
- ✅ Не останавливает майнинг при `BrokenPipeError`
- ✅ Не останавливает майнинг при временных ошибках
- ✅ Правильно обрабатывает `UnboundLocalError`

## После перезапуска

Майнинг должен продолжить работать даже при временных ошибках. Если проблема повторится, проверьте логи:

```bash
ssh projects-srv "cd sbtc && tail -100 logs/mining.log | grep -E '(468|STOPPED|ERROR)'"
```

