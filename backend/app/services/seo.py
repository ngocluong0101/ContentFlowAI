"""Checks a YouTube title, description, keywords and chapters. Rule-based advice, never a ranking promise.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import re
from typing import Any

from app.core.db import fold
from app.integrations.youtube.publisher import DESCRIPTION_MAX, TAGS_MAX, TITLE_MAX, tags_length

MIN_CHAPTERS, MIN_CHAPTER_SECONDS = 3, 10
# Repeating a phrase more often than this reads as stuffing.
MAX_REPEATS = 4


def stamp(seconds: float) -> str:
    whole = int(seconds)
    hours, rest = divmod(whole, 3600)
    minutes, left = divmod(rest, 60)
    return f"{hours}:{minutes:02}:{left:02}" if hours else f"{minutes:02}:{left:02}"


def chapters_text(chapters: list[dict[str, Any]]) -> str:
    return "\n".join(f"{stamp(c['at'])} {c['title'].strip()}" for c in chapters)


def _count(phrase: str, text: str) -> int:
    return len(re.findall(rf"(?<!\w){re.escape(fold(phrase))}(?!\w)", fold(text))) if phrase.strip() else 0


def check(
    *,
    title: str,
    description: str,
    tags: list[str],
    main_keyword: str,
    secondary_keywords: list[str],
    chapters: list[dict[str, Any]],
    duration: float | None,
) -> dict[str, Any]:
    issues: list[dict[str, str]] = []

    def add(level: str, message: str) -> None:
        issues.append({"level": level, "message": message})

    if not title.strip():
        add("error", "Chưa có tiêu đề.")
    if len(title) > TITLE_MAX:
        add("error", f"Tiêu đề dài {len(title)} ký tự, tối đa {TITLE_MAX}.")
    elif len(title) > 70:
        add("info", "Tiêu đề trên 70 ký tự có thể bị cắt khi hiển thị trên điện thoại.")
    if len(description) > DESCRIPTION_MAX:
        add("error", f"Mô tả dài {len(description)} ký tự, tối đa {DESCRIPTION_MAX}.")
    if any(c in title + description for c in "<>"):
        add("error", "Tiêu đề và mô tả không được chứa dấu < hoặc >.")
    if (length := tags_length(tags)) > TAGS_MAX:
        add("error", f"Danh sách thẻ dài {length} ký tự, tối đa {TAGS_MAX}.")
    if main_keyword.strip():
        if not _count(main_keyword, title):
            add("warning", "Từ khóa chính chưa có trong tiêu đề.")
        if not _count(main_keyword, description[:300]):
            add("info", "Từ khóa chính chưa có trong phần đầu mô tả.")
    for word in [main_keyword, *secondary_keywords]:
        if _count(word, f"{title}\n{description}") > MAX_REPEATS:
            add("warning", f"“{word}” lặp lại quá nhiều. Hãy viết tự nhiên hơn.")
    if len(re.findall(r"(?<!\w)#\w+", description)) > 60:
        add("error", "YouTube bỏ qua toàn bộ hashtag khi có hơn 60 hashtag.")
    issues += check_chapters(chapters, duration)
    return {"issues": issues, "chapters_text": chapters_text(chapters)}


def check_chapters(chapters: list[dict[str, Any]], duration: float | None) -> list[dict[str, str]]:
    """YouTube's published rules: start at 00:00, at least three, in order, each at least 10 seconds."""
    if not chapters:
        return []
    found = []
    times = [float(c["at"]) for c in chapters]
    if times[0] != 0:
        found.append("Chương đầu tiên phải bắt đầu ở 00:00.")
    if len(chapters) < MIN_CHAPTERS:
        found.append(f"Cần ít nhất {MIN_CHAPTERS} chương.")
    ends = [*times[1:], *([duration] if duration else [])]
    for index, (start, end) in enumerate(zip(times, ends, strict=False), 1):
        if end - start < MIN_CHAPTER_SECONDS:
            found.append(f"Chương {index} ngắn hơn {MIN_CHAPTER_SECONDS} giây hoặc sai thứ tự.")
    if any(not str(c["title"]).strip() for c in chapters):
        found.append("Có chương chưa đặt tên.")
    return [{"level": "error", "message": m} for m in found]
