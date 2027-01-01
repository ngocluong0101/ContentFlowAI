"""Turns text pasted from any AI tool into content fields. Only `json` parsing, never evaluation.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import json
import re
import unicodedata
from dataclasses import dataclass, field
from typing import Any

MAX_INPUT = 200_000
MAX_OBJECT_STARTS = 20
_CLOSING = re.compile(r"\s*[}\]]")
TEXT_FIELDS = {"title", "caption", "description", "hook", "cta", "language", "topic", "audience", "tone"}
LIST_FIELDS = {"hashtags", "keywords"}

_ALIASES = {
    "title": ["title", "tieu de", "tieu de video", "video title", "headline"],
    "caption": ["caption", "noi dung", "noi dung caption", "bai viet", "post"],
    "description": ["description", "mo ta", "mo ta video"],
    "hook": ["hook", "cau mo dau", "mo dau"],
    "cta": ["cta", "call to action", "loi keu goi", "loi keu goi hanh dong", "keu goi hanh dong"],
    "language": ["language", "ngon ngu"],
    "topic": ["topic", "chu de"],
    "audience": ["audience", "doi tuong", "doi tuong nguoi xem"],
    "tone": ["tone", "giong dieu", "phong cach"],
    "hashtags": ["hashtags", "hashtag", "tags", "the hashtag"],
    "keywords": ["keywords", "keyword", "tu khoa"],
}


@dataclass
class ParsedResult:
    format: str
    fields: dict[str, Any] = field(default_factory=dict)
    warnings: list[str] = field(default_factory=list)
    json_error: str = ""


def _plain(text: str) -> str:
    text = unicodedata.normalize("NFD", text.lower().replace("đ", "d"))
    text = "".join(c for c in text if not unicodedata.combining(c))
    return re.sub(r"[\s_\-]+", " ", text).strip()


_LOOKUP = {alias: name for name, aliases in _ALIASES.items() for alias in aliases}


def normalize_hashtags(value: Any) -> list[str]:
    items = value if isinstance(value, list) else re.split(r"[\s,;]+", str(value))
    result: list[str] = []
    for item in items:
        tag = re.sub(r"[^\w]", "", str(item).strip().lstrip("#"), flags=re.UNICODE)
        if tag and f"#{tag}".lower() not in [t.lower() for t in result]:
            result.append(f"#{tag}")
    return result


def _keywords(value: Any) -> list[str]:
    items = value if isinstance(value, list) else re.split(r"[,;\n]+", str(value))
    return list(dict.fromkeys(str(i).strip() for i in items if str(i).strip()))


def _balanced_object(text: str) -> str | None:
    """The first complete {...}, ignoring braces inside strings."""
    start = text.find("{")
    # Each failed start costs a full scan, so bound them: broken input must not hang the app.
    for _ in range(MAX_OBJECT_STARTS):
        if start == -1:
            break
        depth, in_string, escaped = 0, False, False
        for i in range(start, len(text)):
            char = text[i]
            if in_string:
                if escaped:
                    escaped = False
                elif char == "\\":
                    escaped = True
                elif char == '"':
                    in_string = False
            elif char == '"':
                in_string = True
            elif char == "{":
                depth += 1
            elif char == "}":
                depth -= 1
                if depth == 0:
                    return text[start : i + 1]
        start = text.find("{", start + 1) if depth else -1
    return None


def _map_outside_strings(text: str, replace_newlines: bool = True) -> str:
    """Drop trailing commas outside strings and escape raw line breaks inside them."""
    out: list[str] = []
    in_string = escaped = False
    for i, char in enumerate(text):
        if in_string:
            if escaped:
                escaped = False
            elif char == "\\":
                escaped = True
            elif char == '"':
                in_string = False
            elif char == "\n" and replace_newlines:
                out.append("\\n")
                continue
            elif char in "\r\t":
                out.append("\\t" if char == "\t" else "")
                continue
        elif char == '"':
            in_string = True
        elif char == "," and _CLOSING.match(text, i + 1):
            continue
        out.append(char)
    return "".join(out)


def _load_json(text: str) -> tuple[dict[str, Any] | None, bool, str]:
    """Returns (data, was_repaired, error)."""
    fenced = re.findall(r"```[a-zA-Z]*\s*\n?(.*?)```", text, re.S)
    candidates = [c.strip() for c in [text, *fenced] if c.strip().startswith("{")]
    if balanced := _balanced_object(text):
        candidates.append(balanced)
    if not candidates and "{" in text and '"' in text:
        candidates.append(text[text.find("{") :])
    error = ""
    for candidate in candidates:
        curly = candidate.replace("“", '"').replace("”", '"')
        for attempt, repaired in (
            (candidate, False),
            (_map_outside_strings(candidate), True),
            (_map_outside_strings(curly), True),
        ):
            try:
                data = json.loads(attempt)
            except (json.JSONDecodeError, RecursionError) as exc:
                if not error and isinstance(exc, json.JSONDecodeError):
                    error = f"JSON lỗi ở dòng {exc.lineno}, cột {exc.colno}: {exc.msg}"
                continue
            if isinstance(data, dict):
                return data, repaired, ""
    return None, False, error


def load_object(text: str) -> tuple[dict[str, Any] | None, str]:
    """The JSON object inside an AI answer, with small mistakes repaired. Returns (data, error)."""
    data, _, error = _load_json(text.strip().lstrip("\ufeff")[:MAX_INPUT])
    return data, error


def _from_mapping(data: dict[str, Any]) -> tuple[dict[str, Any], list[str]]:
    fields: dict[str, Any] = {}
    ignored = []
    for key, value in data.items():
        name = _LOOKUP.get(_plain(str(key)))
        if name is None or value is None:
            ignored.append(str(key))
        elif name in LIST_FIELDS:
            fields[name] = normalize_hashtags(value) if name == "hashtags" else _keywords(value)
        elif isinstance(value, str | int | float):
            fields[name] = str(value).strip()
        elif isinstance(value, list) and all(isinstance(v, str) for v in value):
            fields[name] = "\n".join(value).strip()
        else:
            ignored.append(str(key))
    return {k: v for k, v in fields.items() if v}, ignored


def _from_text(text: str) -> dict[str, Any]:
    """Reads `Label: value` sections; text without labels becomes the caption."""
    sections: dict[str, list[str]] = {}
    current: str | None = None
    for line in text.splitlines():
        match = re.match(
            r"^\s*(?:[-*•]\s+|\d+[.)]\s+|#{1,6}\s+)?[*_]*([^:*_#]{2,40}?)[*_]*\s*(?::[*_]*\s*(.*))?$", line
        )
        name = _LOOKUP.get(_plain(match.group(1))) if match else None
        is_heading = line.lstrip().startswith(("#", "**"))
        if match and name and (match.group(2) is not None or is_heading):
            current = name
            sections[name] = [match.group(2) or ""]
        elif current:
            sections[current].append(line)
    if not sections:
        body = text.strip()
        tags = re.findall(r"(?<!\w)#\w+", body)
        without_tag_lines = re.sub(r"(?m)^\s*(?:#\w+[\s,]*)+$", "", body).strip()
        fields: dict[str, Any] = {"caption": without_tag_lines}
        if tags:
            fields["hashtags"] = normalize_hashtags(tags)
        return {k: v for k, v in fields.items() if v}
    fields, _ = _from_mapping({k: "\n".join(v).strip() for k, v in sections.items()})
    return fields


def parse_result(text: str) -> ParsedResult:
    text = text.strip().lstrip("\ufeff")[:MAX_INPUT]
    data, repaired, error = _load_json(text)
    if data is not None:
        fields, ignored = _from_mapping(data)
        warnings = ["JSON có lỗi nhỏ và đã được tự sửa; hãy kiểm tra kỹ nội dung."] if repaired else []
        if ignored:
            warnings.append("Bỏ qua các trường không nhận ra: " + ", ".join(ignored[:10]))
        if not fields:
            warnings.append("JSON hợp lệ nhưng không có trường nào dùng được.")
        return ParsedResult("json", fields, warnings)
    if error:
        return ParsedResult("invalid_json", {}, [], error)
    return ParsedResult("text", _from_text(text))
