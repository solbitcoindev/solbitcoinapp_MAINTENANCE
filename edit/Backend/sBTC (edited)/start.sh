#!/bin/bash

# Activate the virtual environment
source .venv/bin/activate

# Start the Django development server
python3 manage.py runserver 0.0.0.0:8000