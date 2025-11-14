#!/bin/bash

source .venv/bin/activate

docker compose up -d

declare -A SCREENS=(
  # ["staking"]="python staking.py"
  # ["sender"]="python sender.py"
  ["s_gen"]="python generation.py"
  ["s_mine"]="python mining.py"
  # ["boost"]="python boosters.py"
  ["s_serv"]="python manage.py runserver 0.0.0.0:8001"
  # ["s_serv"]="gunicorn --workers 20 --bind 0.0.0.0:8001 tonbtc.wsgi:application"
  # ["mail"]="python -m tgbot.mail.main"
)

for NAME in "${!SCREENS[@]}"; do
  if screen -list | grep -q "\.${NAME}"; then
    echo "Вбиваю старий screen '$NAME'..."
    screen -S "$NAME" -X quit
    sleep 1
  fi
  
  echo "Запуск screen '$NAME'..."
  screen -dmS "$NAME" ${SCREENS[$NAME]}
done
