
import os
import json

from dotenv import load_dotenv
from google import genai
from google.genai import types
from rag.common import ROOT


class LLM:

    def __init__(self):

        load_dotenv(ROOT / ".env", override=True)

        key = os.getenv("GEMINI_API_KEY")

        if not key:
            raise RuntimeError(
                "Isi GEMINI_API_KEY di file .env terlebih dahulu."
            )

        self.client = genai.Client(api_key=key)

        self.model = os.getenv(
            "GEMINI_MODEL",
            "gemini-3.1-flash-lite"
        )

    def call(self, instructions, payload, schema=None):

        config = {
            "system_instruction": instructions,
            "temperature": 0.3,
            "max_output_tokens": 4096
        }

        if schema:
            config["response_mime_type"] = "application/json"
            config["response_json_schema"] = schema

        response = self.client.models.generate_content(
            model=self.model,
            contents=json.dumps(
                payload,
                ensure_ascii=False
            ),
            config=types.GenerateContentConfig(**config)
        )

        text = response.text

        if not text or not text.strip():
            raise RuntimeError(
                "Respons Gemini kosong atau tidak lengkap."
            )

        if schema:
            return json.loads(text)

        return text


def context(hits):

    return [
        {
            "source_id": str(i + 1),
            "title": h["title"],
            "url": h["url"],
            "text": h["text"]
        }
        for i, h in enumerate(hits)
    ]


def refs(ctx, ids):

    return [
        {
            k: s[k]
            for k in ("source_id", "title", "url")
        }
        for s in ctx
        if s["source_id"] in ids
    ]
