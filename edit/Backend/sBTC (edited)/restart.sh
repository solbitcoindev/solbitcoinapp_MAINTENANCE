#!/bin/bash

source .venv/bin/activate

docker compose up -d

declare -A SCREENS=(
  # ["staking"]="python staking.py"
  # ["sender"]="python sender.py"
  ["s_gen"]="python generation.py"
  ["s_mine"]="python mining.py"
  ["s_boost"]="python boosters.py"
  ["s_charts"]="python charts.py"
  ["s_serv"]="gunicorn --workers 4 --bind 0.0.0.0:8001 --timeout 120 tonbtc.wsgi:application"
  ["s_check_sbtc_balance"]="python check_sbtc_balance.py"
  # ["mail"]="python -m tgbot.mail.main"
)

for NAME in "${!SCREENS[@]}"; do
  if screen -list | grep -q "\.${NAME}"; then
    echo "Вбиваю старий screen '$NAME'..."
    screen -S "$NAME" -X quit
    sleep 1
  fi
  
  echo "Запуск screen '$NAME'..."
  if [[ "$NAME" == "s_serv" ]]; then
    echo "Проверяю порт 8001..."
    if lsof -ti :8001 >/dev/null 2>&1; then
      echo "Останавливаю процессы на порту 8001..."
      kill -9 $(lsof -t -i :8001) 2>/dev/null || true
      sleep 1
    fi
  fi
  screen -dmS "$NAME" bash -c "${SCREENS[$NAME]}"
done
