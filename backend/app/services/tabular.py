"""Reads CSV, Excel and JSON tables, and parses Vietnamese-style numbers and dates.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import csv
import io
import json
import re
import unicodedata
import zipfile
from dataclasses import dataclass
from datetime import UTC, date, datetime
from decimal import ROUND_HALF_EVEN, Decimal, InvalidOperation
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

from app.core.errors import Invalid

MAX_BYTES = 20 * 1024 * 1024
MAX_UNZIPPED = 200 * 1024 * 1024
MAX_ROWS = 50_000
MAX_COLUMNS = 200


@dataclass(frozen=True)
class Table:
    headers: list[str]
    rows: list[dict[str, Any]]


def plain(text: str) -> str:
    """Lower case, no accents, single spaces. For comparing headers and statuses."""
    text = unicodedata.normalize("NFD", str(text).lower().replace("đ", "d"))
    text = "".join(c for c in text if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9%]+", " ", text).strip()


def read_table(path: Path) -> Table:
    if path.stat().st_size > MAX_BYTES:
        raise Invalid("Tệp vượt quá 20 MB.", code="file_too_large")
    suffix = path.suffix.lower()
    if suffix == ".xlsx":
        cells = _read_xlsx(path)
    elif suffix in {".csv", ".tsv", ".txt"}:
        cells = _read_csv(path.read_bytes())
    elif suffix == ".json":
        return _read_json(path.read_bytes())
    else:
        raise Invalid("Chỉ hỗ trợ CSV, XLSX và JSON.", hint="Tệp .xls cũ: mở bằng Excel rồi lưu lại dạng .xlsx.")
    return _build(cells)


def _build(cells: list[list[Any]]) -> Table:
    filled = [r for r in cells if any(c not in (None, "") for c in r)]
    if len(filled) < 2:
        raise Invalid("Tệp không có dòng dữ liệu nào.", code="empty_table")
    # Exports often start with a title or date range: take the first row at least half as wide as the widest.
    widths = [sum(c not in (None, "") for c in r) for r in filled]
    start = next(i for i, w in enumerate(widths) if w * 2 >= max(widths))
    headers: list[str] = []
    for index, cell in enumerate(filled[start][:MAX_COLUMNS]):
        name = str(cell).strip() if cell not in (None, "") else f"Cột {index + 1}"
        headers.append(f"{name} ({index + 1})" if name in headers else name)
    rows = [dict(zip(headers, [*r, *[None] * len(headers)], strict=False)) for r in filled[start + 1 :]]
    if not rows:
        raise Invalid("Tệp không có dòng dữ liệu nào.", code="empty_table")
    return Table(headers, rows)


def _limit(count: int) -> None:
    if count > MAX_ROWS:
        raise Invalid(f"Tệp có hơn {MAX_ROWS:,} dòng. Hãy chia nhỏ rồi nhập từng phần.", code="too_many_rows")


def _read_csv(data: bytes) -> list[list[Any]]:
    if data.startswith((b"\xff\xfe", b"\xfe\xff")):
        text = data.decode("utf-16", errors="replace")
    else:
        try:
            text = data.decode("utf-8-sig")
        except UnicodeDecodeError:
            text = data.decode("cp1258", errors="replace")
    sample = "\n".join(text.splitlines()[:10])
    delimiter = max(",;\t|", key=sample.count)
    rows: list[list[Any]] = []
    try:
        for row in csv.reader(io.StringIO(text, newline=""), delimiter=delimiter):
            rows.append(list(row))
            _limit(len(rows))
    except csv.Error as exc:
        raise Invalid("Không đọc được tệp CSV.", details=str(exc)) from exc
    return rows


def _read_xlsx(path: Path) -> list[list[Any]]:
    from openpyxl import load_workbook

    try:
        with zipfile.ZipFile(path) as archive:
            if sum(i.file_size for i in archive.infolist()) > MAX_UNZIPPED:
                raise Invalid("Tệp Excel quá lớn sau khi giải nén.", code="file_too_large")
        book = load_workbook(path, read_only=True, data_only=True, keep_links=False)
        try:
            rows = []
            for row in book.worksheets[0].iter_rows(values_only=True, max_col=MAX_COLUMNS):
                rows.append(list(row))
                _limit(len(rows))
            return rows
        finally:
            book.close()
    except Invalid:
        raise
    except Exception as exc:  # openpyxl raises many types for damaged files
        raise Invalid("Không đọc được tệp Excel. Tệp có thể bị hỏng hoặc đặt mật khẩu.", code="bad_excel") from exc


def _read_json(data: bytes) -> Table:
    try:
        content = json.loads(data.decode("utf-8-sig"))
    except (ValueError, RecursionError) as exc:
        raise Invalid("JSON không hợp lệ.", details=str(exc)[:200]) from exc
    if isinstance(content, dict):
        content = next((v for v in content.values() if isinstance(v, list)), [content])
    items = [i for i in content if isinstance(i, dict)] if isinstance(content, list) else []
    if not items:
        raise Invalid("JSON phải là danh sách các đối tượng.", code="empty_table")
    _limit(len(items))
    headers = list(dict.fromkeys(str(k) for item in items for k in item))[:MAX_COLUMNS]

    def flat(value: Any) -> Any:
        return "\n".join(map(str, value)) if isinstance(value, list) else value

    return Table(headers, [{h: flat(item.get(h)) for h in headers} for item in items])


def suggest_mapping(headers: list[str], aliases: dict[str, list[str]]) -> dict[str, str]:
    """Guess which column feeds each field. Exact names win over partial ones; each column is used once."""
    names = {h: plain(h) for h in headers}
    mapping: dict[str, str] = {}
    for exact in (True, False):
        for field, words in aliases.items():
            if field in mapping:
                continue
            for word in words:
                free = [h for h in headers if h not in mapping.values()]
                match = next((h for h in free if (names[h] == word if exact else f" {word} " in f" {names[h]} ")), None)
                if match:
                    mapping[field] = match
                    break
    return mapping


def text_value(value: Any, limit: int = 500) -> str:
    if value is None:
        return ""
    # Excel stores long ids as floats.
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    return str(value).strip()[:limit]


def _number(text: str) -> Decimal | None:
    text = re.sub(r"[^\d.,\-]", "", text)
    if not re.search(r"\d", text):
        return None
    if "." in text and "," in text:
        decimal = max(".", ",", key=text.rfind)
        text = text.replace("," if decimal == "." else ".", "").replace(decimal, ".")
    else:
        for mark in ".,":
            if mark in text:
                groups = text.split(mark)
                thousands = len(groups) > 2 or (len(groups[-1]) == 3 and groups[0].strip("-") not in {"", "0"})
                thousands = thousands and len(groups[0].strip("-")) <= 3
                text = text.replace(mark, "" if thousands else ".")
    try:
        return Decimal(text)
    except InvalidOperation:
        return None


# Decimal places of each supported currency. Amounts are stored in the smallest unit.
CURRENCIES = {"VND": 0, "USD": 2, "EUR": 2, "GBP": 2, "SGD": 2, "MYR": 2, "THB": 2, "PHP": 2, "IDR": 0, "JPY": 0}
_SYMBOLS = {"đ": "VND", "₫": "VND", "$": "USD", "€": "EUR", "£": "GBP"}


def parse_currency(value: Any) -> str | None:
    """A supported currency code, or None when the text names none."""
    text = str(value or "").strip()
    return text.upper() if text.upper() in CURRENCIES else _SYMBOLS.get(text.lower())


def parse_money(value: Any, currency: str = "VND") -> int | None:
    """Smallest unit of the currency. `12.500` or `₫12,500` means twelve thousand five hundred đồng."""
    if value is None or value == "" or isinstance(value, bool):
        return None
    number = Decimal(str(value)) if isinstance(value, int | float) else _number(str(value))
    if number is None or not number.is_finite():
        return None
    return int((number * 10 ** CURRENCIES[currency]).quantize(Decimal(1), ROUND_HALF_EVEN))


def parse_percent(value: Any) -> float | None:
    if value is None or value == "" or isinstance(value, bool):
        return None
    if isinstance(value, int | float):
        return float(value)
    match = re.search(r"\d+(?:[.,]\d+)?", str(value))
    return float(match.group().replace(",", ".")) if match else None


_DATE_FORMATS = ["%Y-%m-%d", "%Y/%m/%d", "%d/%m/%Y", "%d-%m-%Y", "%d.%m.%Y"]
_TIME_FORMATS = ["", " %H:%M:%S", " %H:%M"]


def parse_date(value: Any, zone: ZoneInfo) -> datetime | None:
    """UTC. Text dates are read day first, as Vietnamese exports write them."""
    if isinstance(value, datetime):
        return (value if value.tzinfo else value.replace(tzinfo=zone)).astimezone(UTC)
    if isinstance(value, date):
        return datetime(value.year, value.month, value.day, tzinfo=zone).astimezone(UTC)
    text = " ".join(str(value or "").replace(",", " ").split())
    if not text:
        return None
    try:
        parsed = datetime.fromisoformat(text)
        return (parsed if parsed.tzinfo else parsed.replace(tzinfo=zone)).astimezone(UTC)
    except ValueError:
        pass
    for day in _DATE_FORMATS:
        for clock in _TIME_FORMATS:
            try:
                return datetime.strptime(text, day + clock).replace(tzinfo=zone).astimezone(UTC)
            except ValueError:
                continue
    return None
