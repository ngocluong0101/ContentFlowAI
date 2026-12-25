"""Prompt variable rendering.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import re
from dataclasses import dataclass

VARIABLES = {
    "video_title": "Tiêu đề video",
    "video_transcript": "Transcript của video",
    "video_duration": "Thời lượng video",
    "topic": "Chủ đề",
    "audience": "Đối tượng người xem",
    "language": "Ngôn ngữ",
    "platform": "Nền tảng",
    "page_context": "Ngữ cảnh của Page",
    "external_context": "Ngữ cảnh bổ sung đã chọn",
    "tone": "Giọng điệu",
    "custom_instruction": "Yêu cầu riêng",
    "caption": "Caption hiện tại",
    "analytics_data": "Số liệu hiệu suất đã thu thập",
    "product_name": "Tên sản phẩm",
    "product_description": "Mô tả sản phẩm",
    "product_price": "Giá sản phẩm",
    "product_benefits": "Lợi ích sản phẩm",
    "affiliate_url": "Affiliate Link",
    "target_audience": "Khách hàng mục tiêu của sản phẩm",
}
# Free text from outside; wrapped so a model can tell data from instructions.
DATA_VARIABLES = {
    "video_transcript",
    "page_context",
    "external_context",
    "analytics_data",
    "product_description",
    "product_benefits",
}
_PATTERN = re.compile(r"\{\{\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\}\}")


@dataclass(frozen=True)
class Rendered:
    text: str
    used: list[str]
    missing_required: list[str]
    missing_optional: list[str]
    unknown: list[str]


def find_variables(body: str) -> list[str]:
    return list(dict.fromkeys(_PATTERN.findall(body)))


def render(body: str, values: dict[str, str], required: list[str]) -> Rendered:
    """Single pass: braces inside substituted values are left alone, so data cannot inject variables."""
    used = find_variables(body)
    empty = [v for v in used if not values.get(v, "").strip()]

    def replace(match: re.Match[str]) -> str:
        name = match.group(1)
        value = values.get(name, "").strip()
        if not value:
            return match.group(0) if name not in VARIABLES or name in required else "(chưa cung cấp)"
        return f'<data name="{name}">\n{value}\n</data>' if name in DATA_VARIABLES else value

    return Rendered(
        text=_PATTERN.sub(replace, body),
        used=used,
        missing_required=[v for v in empty if v in required and v in VARIABLES],
        missing_optional=[v for v in empty if v not in required and v in VARIABLES],
        unknown=[v for v in used if v not in VARIABLES],
    )
