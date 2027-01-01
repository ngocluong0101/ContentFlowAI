"""Affiliate products and their use in content.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import re
from typing import Any
from urllib.parse import urlsplit

from sqlalchemy import delete, func, or_, select
from sqlalchemy.orm import Session

from app.core.db import matches
from app.core.errors import AppError, Conflict, Invalid, NotFound
from app.models import AffiliateProduct, ContentProject, Video, VideoProduct
from app.services.tabular import Table, parse_money, parse_percent, text_value

NETWORKS = {"shopee": "Shopee", "lazada": "Lazada", "tiktok_shop": "TikTok Shop", "other": "Khác"}

PRODUCT_FIELDS = {
    "name": "Tên sản phẩm",
    "category": "Danh mục",
    "price_vnd": "Giá bán",
    "commission_rate": "Tỷ lệ hoa hồng (%)",
    "affiliate_url": "Affiliate Link",
    "product_url": "URL sản phẩm",
    "image_url": "URL hình ảnh",
    "external_id": "Mã sản phẩm",
    "description": "Mô tả",
    "benefits": "Lợi ích",
    "target_audience": "Đối tượng",
    "selling_points": "Điểm bán hàng",
    "commission_source": "Nguồn tỷ lệ hoa hồng",
}
PRODUCT_ALIASES = {
    "name": ["name", "product name", "ten san pham", "item name", "ten", "title"],
    "category": ["category", "danh muc", "nganh hang"],
    "price_vnd": ["price vnd", "price", "gia ban", "gia", "sale price"],
    "commission_rate": ["commission rate", "ti le hoa hong", "ty le hoa hong", "hoa hong", "commission"],
    "affiliate_url": [
        "affiliate url",
        "affiliate link",
        "link affiliate",
        "link uu dai",
        "offer link",
        "link tiep thi lien ket",
        "short link",
    ],
    "product_url": ["product url", "product link", "link san pham", "url san pham", "url", "link"],
    "image_url": ["image url", "image", "hinh anh", "anh", "image link"],
    "external_id": ["external id", "item id", "product id", "ma san pham", "sku", "id"],
    "description": ["description", "mo ta"],
    "benefits": ["benefits", "loi ich", "uu diem", "diem noi bat"],
    "target_audience": ["target audience", "doi tuong", "khach hang muc tieu"],
    "selling_points": ["selling points", "diem ban hang"],
    "commission_source": ["commission source", "nguon hoa hong"],
}
_SHOPEE_ITEM = [re.compile(r"-i\.\d+\.(\d+)"), re.compile(r"/product/\d+/(\d+)")]


def check_url(value: str, label: str) -> str:
    """Validate without normalising: the returned text is the input, minus surrounding spaces."""
    value = value.strip()
    if not value:
        return ""
    if re.search(r"\s", value):
        raise Invalid(f"{label} không được chứa khoảng trắng.")
    try:
        parts = urlsplit(value)
        valid = parts.scheme in {"http", "https"} and bool(parts.hostname)
    except ValueError:
        valid = False
    if not valid:
        raise Invalid(f"{label} phải bắt đầu bằng http:// hoặc https://.")
    return value


def item_id_from_url(url: str) -> str:
    for pattern in _SHOPEE_ITEM:
        if match := pattern.search(url):
            return match.group(1)
    return ""


def _clean(values: dict[str, Any]) -> dict[str, Any]:
    for key in ("affiliate_url", "product_url", "image_url"):
        if key in values:
            values[key] = check_url(values[key], PRODUCT_FIELDS[key])
    if values.get("product_url") and not values.get("external_id"):
        if found := item_id_from_url(values["product_url"]):
            values["external_id"] = found
    return values


def get_product(session: Session, product_id: int) -> AffiliateProduct:
    product = session.get(AffiliateProduct, product_id)
    if product is None:
        raise NotFound("Không tìm thấy sản phẩm.")
    return product


def list_products(
    session: Session, *, search: str, category: str, network: str, active: bool | None, page: int, page_size: int
) -> tuple[list[AffiliateProduct], int]:
    query = select(AffiliateProduct)
    if search:
        query = query.where(matches(search, AffiliateProduct.name))
    if category:
        query = query.where(AffiliateProduct.category == category)
    if network:
        query = query.where(AffiliateProduct.network == network)
    if active is not None:
        query = query.where(AffiliateProduct.is_active == active)
    total = session.scalar(select(func.count()).select_from(query.subquery())) or 0
    query = query.order_by(AffiliateProduct.id.desc()).offset((page - 1) * page_size).limit(page_size)
    return list(session.scalars(query)), total


def find_existing(session: Session, values: dict[str, Any]) -> AffiliateProduct | None:
    """Same network and same item id, affiliate link or product URL."""
    tests = [
        getattr(AffiliateProduct, key) == values[key]
        for key in ("external_id", "affiliate_url", "product_url")
        if values.get(key)
    ]
    if not tests:
        return None
    network = values.get("network", "shopee")
    query = select(AffiliateProduct).where(AffiliateProduct.network == network, or_(*tests))
    return session.scalars(query.order_by(AffiliateProduct.id)).first()


def create_product(session: Session, values: dict[str, Any], commit: bool = True) -> AffiliateProduct:
    values = _clean(values)
    if existing := find_existing(session, values):
        raise Conflict(
            f"Sản phẩm này đã có với tên “{existing.name}”.",
            code="duplicate_product",
            details={"product_id": existing.id},
        )
    product = AffiliateProduct(**values)
    session.add(product)
    session.flush()
    if commit:
        session.commit()
    return product


def update_product(
    session: Session, product: AffiliateProduct, values: dict[str, Any], commit: bool = True
) -> AffiliateProduct:
    from app.services.content import reopen_for_edit

    values = _clean(values)
    published_text_changes = any(k in values and values[k] != getattr(product, k) for k in ("name", "affiliate_url"))
    for key, value in values.items():
        setattr(product, key, value)
    if published_text_changes:
        # The approved text quotes this name and link, so the approval no longer describes the product.
        for content in session.scalars(
            select(ContentProject)
            .join(VideoProduct, VideoProduct.video_id == ContentProject.video_id)
            .where(VideoProduct.product_id == product.id, ContentProject.affiliate_placement != "none")
        ):
            reopen_for_edit(session, content)
    if commit:
        session.commit()
    return product


def delete_product(session: Session, product_id: int) -> None:
    get_product(session, product_id)
    if session.scalar(select(VideoProduct.video_id).where(VideoProduct.product_id == product_id).limit(1)):
        raise Conflict(
            "Sản phẩm đang được gắn với video.",
            code="product_in_use",
            hint="Bỏ sản phẩm khỏi video, hoặc chuyển sản phẩm sang trạng thái ngừng dùng.",
        )
    session.execute(delete(AffiliateProduct).where(AffiliateProduct.id == product_id))
    session.commit()


def import_products(
    session: Session, table: Table, mapping: dict[str, str], network: str, update_existing: bool
) -> dict[str, Any]:
    """Each row stands alone: a bad row is reported and skipped, the others are saved."""
    if "name" not in mapping:
        raise Invalid("Hãy chọn cột chứa tên sản phẩm.")
    created = updated = 0
    skipped: list[dict[str, Any]] = []
    for number, row in enumerate(table.rows, 1):
        values: dict[str, Any] = {"network": network}
        for field, header in mapping.items():
            raw = row.get(header)
            if field == "price_vnd":
                values[field] = parse_money(raw)
            elif field == "commission_rate":
                values[field] = parse_percent(raw)
            else:
                values[field] = text_value(raw, 20_000 if field in {"description", "benefits"} else 4000)
        values = {k: v for k, v in values.items() if v not in (None, "")}
        try:
            if not values.get("name"):
                raise Invalid("Thiếu tên sản phẩm.")
            values["name"] = values["name"][:500]
            if values.get("price_vnd", 0) < 0 or not 0 <= values.get("commission_rate", 0) <= 100:
                raise Invalid("Giá hoặc tỷ lệ hoa hồng nằm ngoài khoảng hợp lệ.")
            with session.begin_nested():
                existing = find_existing(session, _clean(values))
                if existing is None:
                    create_product(session, values, commit=False)
                    created += 1
                elif update_existing:
                    update_product(session, existing, values, commit=False)
                    updated += 1
                else:
                    raise Conflict(f"Đã có sản phẩm “{existing.name}”.")
        except AppError as exc:
            skipped.append({"row": number, "reason": exc.message})
    session.commit()
    return {"created": created, "updated": updated, "skipped_count": len(skipped), "skipped": skipped[:50]}


# Products inside content


def products_of(session: Session, video_id: int) -> list[AffiliateProduct]:
    query = (
        select(AffiliateProduct)
        .join(VideoProduct, VideoProduct.product_id == AffiliateProduct.id)
        .where(VideoProduct.video_id == video_id)
        .order_by(VideoProduct.position)
    )
    return list(session.scalars(query))


def set_products(session: Session, video_id: int, product_ids: list[int]) -> bool:
    """Replace the linked products, keeping the given order. Returns whether anything changed."""
    wanted = list(dict.fromkeys(product_ids))
    if wanted == [p.id for p in products_of(session, video_id)]:
        return False
    found = set(session.scalars(select(AffiliateProduct.id).where(AffiliateProduct.id.in_(wanted))))
    if found != set(wanted):
        raise Invalid("Có sản phẩm không tồn tại.")
    session.execute(delete(VideoProduct).where(VideoProduct.video_id == video_id))
    session.add_all(VideoProduct(video_id=video_id, product_id=p, position=i) for i, p in enumerate(wanted))
    session.flush()
    return True


def product_videos(session: Session, product_id: int) -> list[Video]:
    query = select(Video).join(VideoProduct, VideoProduct.video_id == Video.id)
    return list(session.scalars(query.where(VideoProduct.product_id == product_id).order_by(Video.id.desc())))


def urls_in(text: str) -> list[str]:
    """Links written in free text, without trailing punctuation."""
    return [u.rstrip(".,;:!?)”’") for u in re.findall(r"https?://[^\s<>\"']+", text)]


def link_issues(text: str, links: list[dict[str, Any]]) -> list[str]:
    """Links in the text that look like a stored affiliate link but differ from it, e.g. rewritten by an AI."""
    stored = {link["url"] for link in links}
    hosts = {urlsplit(u).hostname for u in stored}
    issues = []
    for found in urls_in(text):
        if found in stored:
            continue
        try:
            host = urlsplit(found).hostname
        except ValueError:
            continue
        if host in hosts:
            issues.append(f"Liên kết trong bài khác với Affiliate Link đã lưu, có thể mất mã giới thiệu: {found}")
    return issues


def _price(value: int | None) -> str:
    return "" if value is None else f"{value:,}".replace(",", ".") + " đồng"


def product_facts(product: AffiliateProduct) -> str:
    """What an AI may say about a product. A price without the day it was seen is left out."""
    checked = product.price_checked_at
    rows = [
        ("Sản phẩm", product.name),
        ("Mô tả", product.description),
        ("Điểm bán hàng (người dùng ghi)", product.selling_points or product.benefits),
        ("Điều đã kiểm chứng", product.verified_claims),
        ("Khách hàng", product.target_audience),
        ("Giá", f"{_price(product.price_vnd)}, xem ngày {checked:%d/%m/%Y}" if checked and product.price_vnd else ""),
    ]
    return "\n".join(f"{label}: {value}" for label, value in rows if value)


def prompt_values(session: Session, product_ids: list[int], video_id: int | None) -> dict[str, str]:
    """Values for the product variables. Facts the user did not enter stay empty."""
    if product_ids:
        rows = {p.id: p for p in session.scalars(select(AffiliateProduct).where(AffiliateProduct.id.in_(product_ids)))}
        products = [rows[i] for i in product_ids if i in rows]
    else:
        products = products_of(session, video_id) if video_id is not None else []
    if not products:
        return {}

    from app.services.tracking import affiliate_links

    tracked = {x["product_id"]: x["url"] for x in affiliate_links(session, video_id)} if video_id else {}

    def join(values: list[tuple[str, str]]) -> str:
        filled = [(name, value) for name, value in values if value]
        if len(products) == 1:
            return filled[0][1] if filled else ""
        return "\n".join(f"- {name}: {value}" for name, value in filled)

    return {
        "product_name": products[0].name if len(products) == 1 else "; ".join(p.name for p in products),
        "product_description": join([(p.name, p.description) for p in products]),
        "product_price": join([(p.name, _price(p.price_vnd)) for p in products]),
        "product_benefits": join([(p.name, p.benefits or p.selling_points) for p in products]),
        "affiliate_url": join([(p.name, tracked.get(p.id) or p.affiliate_url) for p in products]),
        "target_audience": join([(p.name, p.target_audience) for p in products]),
    }
