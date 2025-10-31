celery -A tonbtc beat -l INFO --scheduler django_celery_beat.schedulers:DatabaseScheduler
celery -A tonbtc worker -l INFO --pool=eventlet