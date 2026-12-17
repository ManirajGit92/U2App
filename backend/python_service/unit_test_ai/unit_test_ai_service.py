"""
Unit Test Tracker AI Assistant Service (FastAPI Router)
Extracts text from uploaded PRD files (.pdf, .docx, .txt, .md, .csv, .json, .html)
and generates structured QA test cases using Azure AI Foundry / OpenAI.
"""

from __future__ import annotations

import asyncio
import io
import json
import os
import re
import zipfile
import zlib
import xml.etree.ElementTree as ET
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, File, HTTPException, UploadFile
from openai import OpenAI
from pydantic import BaseModel, Field

router = APIRouter(prefix="/api/unit-test-ai", tags=["Unit Test Tracker AI"])

MAX_PRD_BYTES = 15 * 1024 * 1024  # 15 MB
MAX_PRD_CHARS = 45000


class ChatTurn(BaseModel):
    role: str = Field(..., description="user or assistant")
    content: str


class GeneratedTestCase(BaseModel):
    module: str
    title: str
    steps: str
    expectedResult: str
    priority: str = Field(default="Medium", description="High | Medium | Low")


class GenerateTestCasesRequest(BaseModel):
    message: str = Field(default="Generate comprehensive QA test cases from this PRD.")
    prdText: Optional[str] = None
    fileName: Optional[str] = None
    history: List[ChatTurn] = Field(default_factory=list)
    existingTitles: List[str] = Field(default_factory=list)
    model: Optional[str] = None
    api_key: Optional[str] = None
    endpoint: Optional[str] = None


class GenerateTestCasesResponse(BaseModel):
    status: str
    summary: str
    testCases: List[GeneratedTestCase]
    model: str
    prompt_tokens: Optional[int] = None
    completion_tokens: Optional[int] = None
    total_tokens: Optional[int] = None


def _get_llm_config() -> tuple[str, str, str]:
    api_key = os.environ.get("API_KEY") or os.environ.get("API_KEY2") or ""
    endpoint = os.environ.get("LLM_ENDPOINT") or os.environ.get("LLM_ENDPOINT2") or ""
    deployment = os.environ.get("DEPLOYMENT_NAME") or os.environ.get("MODEL_NAME") or "gpt-4o-mini"
    return api_key, endpoint, deployment


def _extract_docx_text(raw_bytes: bytes) -> str:
    """Pure-Python DOCX paragraph and table text extractor."""
    parts: List[str] = []
    with zipfile.ZipFile(io.BytesIO(raw_bytes)) as zf:
        if "word/document.xml" not in zf.namelist():
            return ""
        xml_bytes = zf.read("word/document.xml")
        root = ET.fromstring(xml_bytes)
        ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
        for p in root.findall(".//w:p", ns):
            texts = [t.text for t in p.findall(".//w:t", ns) if t.text]
            if texts:
                parts.append("".join(texts).strip())
    return "\n".join(p for p in parts if p)


def _extract_pdf_text(raw_bytes: bytes) -> str:
    """Extracts text from PDF using pypdf/pymupdf if available, or pure-Python stream decoding."""
    # 1. Try pypdf if installed
    try:
        import pypdf  # type: ignore
        reader = pypdf.PdfReader(io.BytesIO(raw_bytes))
        pages = [page.extract_text() or "" for page in reader.pages]
        joined = "\n\n".join(p.strip() for p in pages if p.strip())
        if joined:
            return joined
    except Exception:
        pass

    # 2. Pure-Python FlateDecode stream text extraction fallback
    chunks: List[str] = []
    for match in re.finditer(rb"stream\r?\n(.*?)\r?\nendstream", raw_bytes, re.DOTALL):
        stream_data = match.group(1)
        try:
            decoded = zlib.decompress(stream_data).decode("latin-1", errors="ignore")
        except Exception:
            decoded = stream_data.decode("latin-1", errors="ignore")

        # Extract text inside PDF (...) Tj / TJ operators
        paren_strings = re.findall(r"\(([^()]{2,})\)", decoded)
        cleaned = []
        for s in paren_strings:
            s = s.replace(r"\n", "\n").replace(r"\r", " ").replace(r"\(", "(").replace(r"\)", ")")
            if re.search(r"[A-Za-z0-9]", s):
                cleaned.append(s)
        if cleaned:
            chunks.append(" ".join(cleaned))

    text = "\n".join(chunks)
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def _extract_file_text(file_name: str, raw_bytes: bytes) -> str:
    lower = (file_name or "").lower()
    if lower.endswith(".docx"):
        return _extract_docx_text(raw_bytes)
    if lower.endswith(".pdf"):
        return _extract_pdf_text(raw_bytes)
    # Plain text / markdown / csv / json / html
    decoded = raw_bytes.decode("utf-8", errors="replace")
    if lower.endswith(".html") or lower.endswith(".htm"):
        decoded = re.sub(r"<script[\s\S]*?</script>", " ", decoded, flags=re.IGNORECASE)
        decoded = re.sub(r"<style[\s\S]*?</style>", " ", decoded, flags=re.IGNORECASE)
        decoded = re.sub(r"<[^>]+>", " ", decoded)
        decoded = re.sub(r"\s+", " ", decoded)
    return decoded.strip()


def _build_system_prompt(existing_titles: List[str]) -> str:
    existing_block = (
        "\nExisting test case titles already in tracker (avoid duplicates):\n- "
        + "\n- ".join(existing_titles[:60])
        if existing_titles
        else ""
    )
    return f"""You are a Senior QA Automation & Test Architect inside U2Tools Unit Test Tracker.
Your job is to read Product Requirements Documents (PRDs) and user instructions, and produce thorough, clear, actionable QA Test Cases.
{existing_block}

RULES:
1. Analyze all requirements, user flows, acceptance criteria, validations, edge cases, negative paths, permissions, and error handling in the PRD.
2. Group test cases cleanly by functional `module` (e.g., "Authentication", "Checkout", "Dashboard", "API Validation").
3. Write clear numbered `steps` separated by newlines (e.g. "1. Open login page\\n2. Enter valid credentials\\n3. Click Sign In").
4. Write a specific, verifiable `expectedResult`.
5. Assign `priority` strictly as one of: "High", "Medium", or "Low".
6. Return ONLY a valid JSON object with NO markdown fences and NO extra commentary outside the JSON, using this exact schema:
{{
  "summary": "Brief helpful summary of the test cases generated and key areas covered",
  "testCases": [
    {{
      "module": "Module Name",
      "title": "Concise test case title",
      "steps": "1. Step one\\n2. Step two\\n3. Step three",
      "expectedResult": "Clear expected outcome",
      "priority": "High"
    }}
  ]
}}"""


def _extract_json(raw_text: str) -> Optional[Dict[str, Any]]:
    if not raw_text:
        return None
    cleaned = raw_text.strip()
    cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\s*```$", "", cleaned)
    try:
        parsed = json.loads(cleaned)
        if isinstance(parsed, dict):
            return parsed
    except json.JSONDecodeError:
        pass

    match = re.search(r"\{[\s\S]*\}", cleaned)
    if match:
        try:
            parsed = json.loads(match.group(0))
            if isinstance(parsed, dict):
                return parsed
        except json.JSONDecodeError:
            return None
    return None


def _normalize_priority(raw: Any) -> str:
    val = str(raw or "Medium").strip().lower()
    if val in ("high", "critical", "p0", "p1"):
        return "High"
    if val in ("low", "minor", "p3"):
        return "Low"
    return "Medium"


def _call_llm_sync(req: GenerateTestCasesRequest) -> tuple[str, str, Optional[int], Optional[int], Optional[int]]:
    backend_key, backend_endpoint, backend_deployment = _get_llm_config()
    selected_key = req.api_key.strip() if req.api_key and req.api_key.strip() else backend_key
    selected_endpoint = req.endpoint.strip() if req.endpoint and req.endpoint.strip() else backend_endpoint
    selected_model = req.model.strip() if req.model and req.model.strip() else backend_deployment

    if not selected_key:
        raise ValueError("LLM API key is not configured on the Python backend.")

    client = OpenAI(base_url=selected_endpoint or None, api_key=selected_key)

    messages: List[Dict[str, str]] = [
        {"role": "system", "content": _build_system_prompt(req.existingTitles)}
    ]
    for turn in req.history[-10:]:
        role = turn.role if turn.role in ("user", "assistant") else "user"
        messages.append({"role": role, "content": turn.content})

    user_parts: List[str] = []
    if req.fileName:
        user_parts.append(f"Uploaded PRD File: {req.fileName}")
    if req.prdText and req.prdText.strip():
        trimmed_prd = req.prdText.strip()[:MAX_PRD_CHARS]
        user_parts.append(f"=== PRD CONTENT START ===\n{trimmed_prd}\n=== PRD CONTENT END ===")
    user_parts.append(f"User Request: {req.message.strip()}")

    messages.append({"role": "user", "content": "\n\n".join(user_parts)})

    response = client.responses.create(model=selected_model, input=messages)
    output_text = getattr(response, "output_text", None)
    if not output_text and hasattr(response, "output") and response.output:
        output_text = str(response.output[0])
    if not output_text:
        output_text = str(response)

    prompt_tokens = None
    completion_tokens = None
    total_tokens = None
    usage = getattr(response, "usage", None)
    if usage:
        prompt_tokens = getattr(usage, "prompt_tokens", None) or getattr(usage, "input_tokens", None)
        completion_tokens = getattr(usage, "completion_tokens", None) or getattr(usage, "output_tokens", None)
        total_tokens = getattr(usage, "total_tokens", None)
        if total_tokens is None and prompt_tokens is not None and completion_tokens is not None:
            total_tokens = prompt_tokens + completion_tokens

    return output_text, selected_model, prompt_tokens, completion_tokens, total_tokens


@router.post("/extract-prd")
async def extract_prd_document(file: UploadFile = File(...)) -> Dict[str, Any]:
    """Extracts plain text from an uploaded PRD document (.pdf, .docx, .txt, .md, .csv, .json, .html)."""
    filename = file.filename or "prd.txt"
    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(raw_bytes) > MAX_PRD_BYTES:
        raise HTTPException(status_code=413, detail="PRD file exceeds 15 MB limit.")

    try:
        extracted = await asyncio.to_thread(_extract_file_text, filename, raw_bytes)
    except Exception as exc:
        raise HTTPException(status_code=422, detail=f"Could not extract text from {filename}: {exc}")

    if not extracted or len(extracted.strip()) < 10:
        raise HTTPException(
            status_code=422,
            detail=f"No readable text found in {filename}. If it is a scanned PDF, please upload a text-based PDF, DOCX, or TXT/MD file.",
        )

    return {
        "status": "success",
        "fileName": filename,
        "charCount": len(extracted),
        "text": extracted[:MAX_PRD_CHARS],
        "truncated": len(extracted) > MAX_PRD_CHARS,
    }


@router.post("/generate-test-cases", response_model=GenerateTestCasesResponse)
async def generate_test_cases(req: GenerateTestCasesRequest) -> GenerateTestCasesResponse:
    """Generates structured QA test cases from PRD text and/or user prompt."""
    try:
        raw_output, used_model, pt, ct, tt = await asyncio.to_thread(_call_llm_sync, req)
    except ValueError as val_err:
        raise HTTPException(status_code=400, detail=str(val_err))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"AI generation failed: {exc}")

    parsed = _extract_json(raw_output)
    if not parsed:
        return GenerateTestCasesResponse(
            status="success",
            summary=raw_output.strip(),
            testCases=[],
            model=used_model,
            prompt_tokens=pt,
            completion_tokens=ct,
            total_tokens=tt,
        )

    raw_cases = parsed.get("testCases") or parsed.get("test_cases") or []
    normalized_cases: List[GeneratedTestCase] = []
    if isinstance(raw_cases, list):
        for item in raw_cases:
            if not isinstance(item, dict):
                continue
            title = str(item.get("title") or "").strip()
            if not title:
                continue
            steps_val = item.get("steps")
            if isinstance(steps_val, list):
                steps_str = "\n".join(str(s).strip() for s in steps_val if str(s).strip())
            else:
                steps_str = str(steps_val or "").strip()

            normalized_cases.append(
                GeneratedTestCase(
                    module=str(item.get("module") or "General").strip(),
                    title=title,
                    steps=steps_str or "1. Execute feature workflow",
                    expectedResult=str(
                        item.get("expectedResult") or item.get("expected_result") or "System behaves as specified in PRD"
                    ).strip(),
                    priority=_normalize_priority(item.get("priority")),
                )
            )

    summary = str(parsed.get("summary") or "").strip()
    if not summary:
        summary = f"Generated {len(normalized_cases)} test cases."

    return GenerateTestCasesResponse(
        status="success",
        summary=summary,
        testCases=normalized_cases,
        model=used_model,
        prompt_tokens=pt,
        completion_tokens=ct,
        total_tokens=tt,
    )
