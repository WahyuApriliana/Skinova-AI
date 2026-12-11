
import os

import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from pathlib import Path

# Load konfigurasi dari .env di folder induk (Skinova)
env_path = Path(__file__).resolve().parent.parent / ".env"
load_dotenv(dotenv_path=env_path)

LLM_BASE_URL = os.getenv("LLM_BASE_URL", "http://192.168.56.1:1234/v1")
LLM_MODEL = os.getenv("LLM_MODEL", "qwen2.5-vl-7b-instruct")
LLM_API_KEY = os.getenv("LLM_API_KEY", "local")
FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:5173")

app = FastAPI(
    title="Skinova AI",
    description="AI Skin Health Assistant API",
    version="1.0.0"
)

# CORS untuk frontend React
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        FRONTEND_URL,
        "http://127.0.0.1:5173"
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# Request model
class ChatRequest(BaseModel):
    message: str
    mode: str = "standard"


# Root endpoint
@app.get("/")
async def root():
    return {
        "application": "Skinova AI",
        "status": "running"
    }


# Health check
@app.get("/api/health")
async def health():
    return {
        "status": "online",
        "application": "Skinova AI",
        "model": LLM_MODEL,
        "provider": "Bionic"
    }


# Cek koneksi Bionic
@app.get("/api/model/status")
async def model_status():
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            response = await client.get(
                f"{LLM_BASE_URL}/models",
                headers={
                    "Authorization": f"Bearer {LLM_API_KEY}"
                }
            )
            response.raise_for_status()

            models = response.json().get("data", [])
            model_ids = [item.get("id") for item in models]

            return {
                "status": "connected",
                "model": LLM_MODEL,
                "available_models": model_ids,
                "model_available": LLM_MODEL in model_ids
            }

    except httpx.HTTPError as error:
        raise HTTPException(
            status_code=503,
            detail=f"Tidak dapat terhubung ke Bionic: {str(error)}"
        )


# Standard LLM chat
@app.post("/api/chat")
async def chat(request: ChatRequest):

    if not request.message.strip():
        raise HTTPException(
            status_code=400,
            detail="Pesan tidak boleh kosong."
        )

    if request.mode != "standard":
        raise HTTPException(
            status_code=400,
            detail="Saat ini hanya mode Standard yang tersedia."
        )

    payload = {
        "model": LLM_MODEL,
        "messages": [
            {
                "role": "system",
                "content": (
                    "Kamu adalah Skinova AI, asisten informasi "
                    "kesehatan kulit. Berikan jawaban yang jelas, "
                    "informatif, dan mudah dipahami. "
                    "Jangan memberikan diagnosis medis pasti. "
                    "Sarankan konsultasi dengan dokter kulit "
                    "untuk masalah medis."
                )
            },
            {
                "role": "user",
                "content": request.message
            }
        ],
        "temperature": 0.7,
        "stream": False
    }

    try:
        async with httpx.AsyncClient(timeout=180) as client:
            response = await client.post(
                f"{LLM_BASE_URL}/chat/completions",
                headers={
                    "Authorization": f"Bearer {LLM_API_KEY}",
                    "Content-Type": "application/json"
                },
                json=payload
            )

            response.raise_for_status()
            result = response.json()

            answer = result["choices"][0]["message"]["content"]

            return {
                "status": "success",
                "mode": "standard",
                "model": LLM_MODEL,
                "answer": answer
            }

    except httpx.HTTPStatusError as error:
        detail = error.response.text[:2000]
        raise HTTPException(
            status_code=502,
            detail=f"Error dari Bionic: {detail}"
        )

    except httpx.HTTPError as error:
        raise HTTPException(
            status_code=503,
            detail=f"Koneksi ke Bionic gagal: {str(error)}"
        )

    except (KeyError, IndexError, TypeError):
        raise HTTPException(
            status_code=502,
            detail="Format respons dari model tidak sesuai."
        )
