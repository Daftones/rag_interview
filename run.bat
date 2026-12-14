@echo off
cd /d "%~dp0"
if not exist .venv\Scripts\python.exe (
  echo Jalankan setup.bat terlebih dahulu.
  exit /b 1
)
if not exist artifacts\best_config.json (
  echo Jalankan eksperimen terlebih dahulu.
  exit /b 1
)
if not exist .env copy .env.example .env
.venv\Scripts\python.exe -m uvicorn app:app --host 127.0.0.1 --port 8000
