
import os
from pathlib import Path
from dotenv import load_dotenv
from google import genai

load_dotenv(
    Path(__file__).resolve().parent / ".env",
    override=True
)

print("Memulai pengujian Gemini API...")

api_key = os.getenv("GEMINI_API_KEY")

if not api_key:
    print("ERROR: GEMINI_API_KEY tidak ditemukan!")
    exit(1)

print("API Key: Terdeteksi")

try:
    client = genai.Client(api_key=api_key)

    response = client.models.generate_content(
        model=os.getenv(
            "GEMINI_MODEL",
            "gemini-3.1-flash-lite"
        ),
        contents="Halo, apakah API Gemini sudah terhubung?"
    )

    print("SUCCESS:", response.text)

except Exception as e:
    print("ERROR:", str(e))
        