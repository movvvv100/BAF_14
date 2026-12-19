# ebuTuoY 백엔드 (Vercel 서버리스, FastAPI)
# 브라우저 대신 Gemini·YouTube를 불러 줍니다. API 키는 코드에 없고 환경변수에서만 읽습니다.
#   - Vercel: 프로젝트 → Settings → Environment Variables에 GEMINI_API_KEY, YOUTUBE_API_KEY
#   - 로컬: .env 파일(깃에 올리지 않음)에 같은 이름으로 적고 `uvicorn api.index:app --reload --port 8000`
from __future__ import annotations

import os
import re
from urllib.parse import urlparse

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
DEFAULT_MODELS = "gemini-3.5-flash-lite,gemini-3.8-flash,gemini-flash-lite-latest"
ALLOWED_MODELS = {m.strip() for m in os.getenv("ALLOWED_GEMINI_MODELS", DEFAULT_MODELS).split(",") if m.strip()}
YT_PATHS = {"search", "videos", "channels", "playlistItems"}  # js/에서 실제로 쓰는 경로만
LOCAL_HOSTS = {"localhost", "127.0.0.1"}


def _host(raw: str) -> str:
    if not raw:
        return ""
    if "://" in raw:
        return (urlparse(raw).hostname or "").lower()
    return raw.split(",", 1)[0].strip().split(":", 1)[0].lower()


EXTRA_HOSTS = {_host(o.strip()) for o in os.getenv("ALLOWED_ORIGINS", "").split(",") if o.strip()}


def is_allowed_origin(request: Request) -> bool:
    """같은 호스트(Vercel 배포·프리뷰)·로컬·ALLOWED_ORIGINS 요청만 허용."""
    allowed = set(LOCAL_HOSTS) | EXTRA_HOSTS
    for h in (request.headers.get("x-forwarded-host", ""), request.headers.get("host", "")):
        hn = _host(h)
        if hn:
            allowed.add(hn)
    origin = request.headers.get("origin", "")
    if origin:
        return _host(origin) in allowed
    referer = request.headers.get("referer", "")
    if referer:
        return _host(referer) in allowed
    sfs = request.headers.get("sec-fetch-site", "").lower()
    if sfs and sfs not in ("same-origin", "same-site", "none"):
        return False
    return True


def error(status: int, message: str, code: str | None = None) -> JSONResponse:
    # 브라우저 코드(js/app.js)가 읽는 모양과 같게: {"error": {"message": ..., "code": ...}}
    payload = {"message": message}
    if code:
        payload["code"] = code
    return JSONResponse({"error": payload}, status_code=status)


def passthrough(r: httpx.Response, cache: str | None = None) -> Response:
    # 구글 응답을 상태 코드째 그대로 전달
    headers = {"Cache-Control": cache} if cache and r.status_code == 200 else None
    return Response(content=r.content, status_code=r.status_code, media_type="application/json", headers=headers)


@app.post("/api/gemini")
async def gemini(request: Request, model: str = ""):
    """POST /api/gemini?model=모델이름, 본문 = generateContent 요청 본문 그대로"""
    if not is_allowed_origin(request):
        return error(403, "허용되지 않은 출처의 요청이에요")
    key = os.getenv("GEMINI_API_KEY")
    if not key:
        return error(500, "키가 설정되지 않았어요", code="MISSING_KEY")
    if not MODEL.match(model) or model not in ALLOWED_MODELS:
        return error(400, "허용되지 않는 모델이에요")
    body = await request.body()
    if len(body) > 4_400_000:
        return error(413, "요청 용량이 너무 커요")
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
    if not is_allowed_origin(request):
        return error(403, "허용되지 않은 출처의 요청이에요")
    key = os.getenv("YOUTUBE_API_KEY")
    if not key:
        return error(500, "키가 설정되지 않았어요", code="MISSING_KEY")
    if path not in YT_PATHS:
        return error(400, "허용하지 않는 경로예요")
    params = [(k, v) for k, v in request.query_params.multi_items() if k not in ("path", "key")]
    params.append(("key", key))
    is_popular = path == "videos" and request.query_params.get("chart") == "mostPopular"
    cache = "public, s-maxage=1800, stale-while-revalidate=3600" if is_popular else None
    try:
        async with httpx.AsyncClient(timeout=30) as client:
            r = await client.get(f"https://www.googleapis.com/youtube/v3/{path}", params=params)
    except httpx.HTTPError:
        return error(502, "YouTube에 연결하지 못했어요")
    return passthrough(r, cache=cache)
