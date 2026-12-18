# ebuTuoY 백엔드 (Vercel 서버리스, FastAPI)
# 브라우저 대신 Gemini·YouTube를 불러 줍니다. API 키는 코드에 없고 환경변수에서만 읽습니다.
#   - Vercel: 프로젝트 → Settings → Environment Variables에 GEMINI_API_KEY, YOUTUBE_API_KEY
#   - 로컬: .env 파일(깃에 올리지 않음)에 같은 이름으로 적고 `uvicorn api.index:app --reload --port 8000`
import os
import re

import httpx
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, Response

try:  # 로컬에서만: .env가 있으면 읽기 (Vercel에서는 환경변수가 이미 들어 있음)
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:
    pass

app = FastAPI()

MODEL = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9.\-]*$")          # 모델 이름만 허용(주소에 다른 경로가 끼어들지 않게)
YT_PATHS = {"search", "videos", "channels", "playlistItems"}  # js/에서 실제로 쓰는 경로만


def error(status: int, message: str) -> JSONResponse:
    # 브라우저 코드(js/app.js)가 읽는 모양과 같게: {"error": {"message": ...}}
    return JSONResponse({"error": {"message": message}}, status_code=status)


def passthrough(r: httpx.Response) -> Response:
    # 구글 응답을 상태 코드째 그대로 전달
    return Response(content=r.content, status_code=r.status_code, media_type="application/json")


@app.post("/api/gemini")
async def gemini(request: Request, model: str = ""):
    """POST /api/gemini?model=모델이름, 본문 = generateContent 요청 본문 그대로"""
    key = os.getenv("GEMINI_API_KEY")
    if not key:
        return error(500, "키가 설정되지 않았어요")
    if not MODEL.match(model):
        return error(400, "모델 이름이 올바르지 않아요")
    body = await request.body()
    try:
        async with httpx.AsyncClient(timeout=60) as client:
            r = await client.post(
                f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                headers={"Content-Type": "application/json", "x-goog-api-key": key},
                content=body,
            )
    except httpx.HTTPError:
        return error(502, "Gemini에 연결하지 못했어요")
    return passthrough(r)


@app.get("/api/youtube")
async def youtube(request: Request, path: str = ""):
    """GET /api/youtube?path=search&q=...&part=... (key는 보내지 않음)"""
    key = os.getenv("YOUTUBE_API_KEY")
    if not key:
        return error(500, "키가 설정되지 않았어요")
    if path not in YT_PATHS:
        return error(400, "허용하지 않는 경로예요")
    params = [(k, v) for k, v in request.query_params.multi_items() if k not in ("path", "key")]
    params.append(("key", key))
    try:
        async with httpx.AsyncClient(timeout=30) as client:
            r = await client.get(f"https://www.googleapis.com/youtube/v3/{path}", params=params)
    except httpx.HTTPError:
        return error(502, "YouTube에 연결하지 못했어요")
    return passthrough(r)
