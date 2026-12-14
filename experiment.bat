@echo off
cd /d "%~dp0"
if not exist .venv\Scripts\python.exe (
  echo Jalankan setup.bat terlebih dahulu.
  exit /b 1
)
.venv\Scripts\python.exe collect.py
if errorlevel 1 exit /b 1
if exist data\review_labels.jsonl (
  .venv\Scripts\python.exe evaluate.py --labels data/review_labels.jsonl --device cpu
) else (
  .venv\Scripts\python.exe evaluate.py --device cpu
)
