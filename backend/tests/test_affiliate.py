"""Affiliate module: products, imports, content integration, comment, manual steps, reports.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import json
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from io import BytesIO
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

import pytest
from alembic.config import Config
from fastapi.testclient import TestClient
from openpyxl import Workbook
from sqlalchemy import text

from alembic import command
from app.core.config import BACKEND_DIR
from app.core.db import make_engine, session_scope
from app.models import PublishingJob
from app.scheduler import queue
from app.services.affiliate_reports import group_status
from app.services.tabular import parse_date, parse_money, parse_percent
from tests.conftest import Clock, FakeMeta
from tests.test_publishing import publish_now, schedule, set_job

Json = dict[str, Any]
LINK = "https://s.shopee.vn/8AbC?utm_source=an_17&sub_id=reels--a%2Fb&x=%E1%BA%A1&&empty="


@pytest.fixture
def product(client: TestClient) -> Json:
    body = {
        "name": "Bình giữ nhiệt",
        "price_vnd": 189000,
        "benefits": "Giữ lạnh 12 giờ",
        "affiliate_url": f"  {LINK} ",
        "product_url": "https://shopee.vn/Binh-i.123.456789",
        "target_audience": "Dân văn phòng",
    }
    response = client.post("/api/affiliate/products", json=body)
    assert response.status_code == 201, response.text
    data: Json = response.json()
    return data


def approve_with(client: TestClient, content: Json, **changes: Any) -> Json:
    content = client.patch(f"/api/content/{content['id']}", json=changes).json()
    response = client.post(f"/api/content/{content['id']}/approve", json={"revision": content["revision"]})
    assert response.status_code == 200, response.text
    data: Json = response.json()
    return data


def upload(client: TestClient, name: str, data: bytes, target: str) -> Json:
    response = client.post(f"/api/affiliate/import/preview?filename={name}&target={target}", content=data)
    assert response.status_code == 200, response.text
    result: Json = response.json()
    return result


def import_report(client: TestClient, data: bytes, kind: str = "orders", name: str = "r.csv") -> Json:
    preview = upload(client, name, data, kind)
    body = {k: preview[k] for k in ("upload_id", "filename", "mapping")}
    response = client.post("/api/affiliate/reports/import", json={**body, "kind": kind})
    assert response.status_code == 200, response.text
    result: Json = response.json()
    return result


class TestParsing:
    @pytest.mark.parametrize(
        ("value", "expected"),
        [
            ("12.500", 12500),
            ("₫1.234.567", 1234567),
            ("1,234,567 đ", 1234567),
            ("12.500,50", 12500),
            ("99.5", 100),
            (12500.0, 12500),
            ("-5.000", -5000),
            ("miễn phí", None),
            ("", None),
        ],
    )
    def test_money(self, value: Any, expected: int | None) -> None:
        assert parse_money(value) == expected

    def test_percent(self) -> None:
        assert [parse_percent(v) for v in ("12,5%", "8%", 3, "")] == [12.5, 8.0, 3.0, None]

    def test_dates_are_day_first(self) -> None:
        zone = ZoneInfo("Asia/Ho_Chi_Minh")
        expected = datetime(2026, 2, 1, 1, 30, tzinfo=UTC)
        for value in ("2026-02-01 08:30:00", "01/02/2026 08:30", datetime(2026, 2, 1, 8, 30)):
            assert parse_date(value, zone) == expected
        assert parse_date("hôm qua", zone) is None

    @pytest.mark.parametrize(
        ("wording", "status"),
        [
            ("Hoàn thành", "completed"),
            ("Đã hủy", "cancelled"),
            ("Chưa thanh toán", "pending"),
            ("UNPAID", "pending"),
            ("Đang chờ xử lý", "pending"),
            ("Trạng thái lạ", "unknown"),
            ("", "unknown"),
        ],
    )
    def test_status_wording(self, wording: str, status: str) -> None:
        assert group_status(wording) == status


class TestProducts:
    def test_link_is_kept_byte_for_byte(self, client: TestClient, product: Json) -> None:
        assert product["affiliate_url"] == LINK
        assert product["external_id"] == "456789"

    @pytest.mark.parametrize("url", ["javascript:alert(1)", "shopee.vn/x", "https://a b.vn", "https://"])
    def test_bad_links(self, client: TestClient, url: str) -> None:
        assert client.post("/api/affiliate/products", json={"name": "x", "affiliate_url": url}).status_code == 422

    def test_duplicates_and_deletion(self, client: TestClient, product: Json, import_video: Any) -> None:
        again = client.post("/api/affiliate/products", json={"name": "Khác", "affiliate_url": LINK})
        assert again.json()["error"]["code"] == "duplicate_product"
        content = client.post(f"/api/videos/{import_video()['id']}/content").json()
        client.patch(f"/api/content/{content['id']}", json={"product_ids": [product["id"]]})
        url = f"/api/affiliate/products/{product['id']}"
        assert client.get(url).json()["videos"][0]["id"] == content["video_id"]
        assert client.delete(url).json()["error"]["code"] == "product_in_use"
        client.patch(f"/api/content/{content['id']}", json={"product_ids": []})
        assert client.delete(url).status_code == 204

    def test_csv_import_reports_bad_rows(self, client: TestClient, product: Json) -> None:
        rows = [
            "Tên sản phẩm;Giá bán;Tỷ lệ hoa hồng;Link sản phẩm;Affiliate Link",
            "Đèn bàn;250.000;7,5%;https://shopee.vn/Den-i.1.22;https://s.shopee.vn/den?a=1&b=2",
            ";1;1;;",
            "Link hỏng;1;1;;khong-phai-link",
            f"Bình mới;199.000;8%;;{LINK}",
        ]
        preview = upload(client, "sp.csv", "\n".join(rows).encode("utf-8-sig"), "products")
        assert preview["total"] == 4 and preview["mapping"]["commission_rate"] == "Tỷ lệ hoa hồng"
        assert preview["mapping"]["product_url"] == "Link sản phẩm"
        body = {"upload_id": preview["upload_id"], "mapping": preview["mapping"], "update_existing": True}
        result = client.post("/api/affiliate/products/import", json=body).json()
        assert (result["created"], result["updated"]) == (1, 1)
        assert [r["row"] for r in result["skipped"]] == [2, 3]
        items = client.get("/api/affiliate/products").json()["items"]
        lamp = next(p for p in items if p["name"] == "Đèn bàn")
        assert (lamp["price_vnd"], lamp["commission_rate"], lamp["external_id"]) == (250000, 7.5, "22")
        assert lamp["affiliate_url"] == "https://s.shopee.vn/den?a=1&b=2"
        updated = next(p for p in items if p["id"] == product["id"])
        assert updated["price_vnd"] == 199000 and updated["benefits"] == "Giữ lạnh 12 giờ"

    def test_excel_and_json(self, client: TestClient) -> None:
        book = Workbook()
        sheet = book.active
        sheet.append(["Báo cáo sản phẩm"])
        sheet.append(["Item Id", "Item Name", "Price", "Offer Link"])
        sheet.append([24680135791.0, "Tai nghe", 350000, "https://s.shopee.vn/tn"])
        buffer = BytesIO()
        book.save(buffer)
        preview = upload(client, "sp.xlsx", buffer.getvalue(), "products")
        client.post(
            "/api/affiliate/products/import", json={"upload_id": preview["upload_id"], "mapping": preview["mapping"]}
        )
        data = {"products": [{"name": "Ốp lưng", "price": "45.000", "benefits": ["Mỏng", "Bền"]}]}
        preview = upload(client, "sp.json", json.dumps(data).encode(), "products")
        client.post(
            "/api/affiliate/products/import", json={"upload_id": preview["upload_id"], "mapping": preview["mapping"]}
        )
        case, headphones = client.get("/api/affiliate/products").json()["items"]
        assert (headphones["external_id"], headphones["price_vnd"]) == ("24680135791", 350000)
        assert (case["benefits"], case["price_vnd"]) == ("Mỏng\nBền", 45000)

    @pytest.mark.parametrize(
        ("name", "data"), [("a.xlsx", b"PK\x03\x04rac"), ("a.xls", b"x"), ("a.json", b"{"), ("a.csv", b"chi tieu de")]
    )
    def test_unreadable_files(self, client: TestClient, env: Path, name: str, data: bytes) -> None:
        response = client.post(f"/api/affiliate/import/preview?filename={name}&target=products", content=data)
        assert response.status_code == 422 and response.json()["error"]["message"]
        assert not list((env / "storage" / "tmp").iterdir())

    def test_upload_id_cannot_leave_tmp(self, client: TestClient) -> None:
        body = {"upload_id": "../../data/contentflow.db", "mapping": {"name": "x"}}
        assert client.post("/api/affiliate/products/import", json=body).status_code == 422


class TestContent:
    def test_caption_gets_disclosure_and_exact_link(
        self, client: TestClient, approved: Any, product: Json, meta: FakeMeta, clock: Clock
    ) -> None:
        content = approve_with(client, approved(), product_ids=[product["id"]], affiliate_placement="caption")
        assert content["disclosure_text"]
        job = publish_now(client, content)
        assert clock.run_until_idle(client, job["id"])["status"] == "published"
        sent = meta.videos["9000"]["text"]
        assert sent == content["previews"][0]["text"]
        assert sent.split("\n") == [
            "Nội dung",
            "",
            content["disclosure_text"],
            f"Bình giữ nhiệt: {LINK}",
            "",
            "#AI",
        ]
        assert meta.comments == [] and content["comment_preview"] == ""

    def test_link_already_in_caption_is_not_repeated(self, client: TestClient, approved: Any, product: Json) -> None:
        content = approved()
        url = f"/api/content/{content['id']}"
        changes = {"caption": f"Mua ở {LINK}.", "product_ids": [product["id"]], "affiliate_placement": "caption"}
        out = client.patch(url, json=changes).json()
        assert out["previews"][0]["text"].count(LINK) == 1 and not [
            i for i in out["issues"] if "mất mã" in i["message"]
        ]

    def test_altered_link_is_flagged_and_real_one_still_added(
        self, client: TestClient, approved: Any, product: Json
    ) -> None:
        content = approved()
        changes = {"caption": f"Mua ở {LINK}1", "product_ids": [product["id"]], "affiliate_placement": "caption"}
        out = client.patch(f"/api/content/{content['id']}", json=changes).json()
        assert any("mất mã giới thiệu" in i["message"] for i in out["issues"])
        assert f": {LINK}\n" in out["previews"][0]["text"]

    def test_approval_requires_products_links_and_disclosure(self, client: TestClient, approved: Any) -> None:
        content = approved()
        bare = client.post("/api/affiliate/products", json={"name": "Không link"}).json()

        def attempt(**changes: Any) -> str:
            out = client.patch(f"/api/content/{content['id']}", json=changes).json()
            response = client.post(f"/api/content/{content['id']}/approve", json={"revision": out["revision"]})
            return "ok" if response.status_code == 200 else response.json()["error"]["code"]

        assert attempt(affiliate_placement="caption") == "affiliate_incomplete"
        assert attempt(product_ids=[bare["id"]]) == "affiliate_incomplete"
        assert attempt(affiliate_placement="none", needs_product_tag=True) == "ok"

    def test_disclosure_cannot_be_removed(self, client: TestClient, approved: Any, product: Json) -> None:
        content = approve_with(client, approved(), product_ids=[product["id"]], affiliate_placement="comment")
        out = client.patch(f"/api/content/{content['id']}", json={"disclosure_text": " "}).json()
        response = client.post(f"/api/content/{content['id']}/approve", json={"revision": out["revision"]})
        assert response.json()["error"]["code"] == "disclosure_required"

    def test_changing_a_link_withdraws_approval(self, client: TestClient, approved: Any, product: Json) -> None:
        content = approve_with(client, approved(), product_ids=[product["id"]], affiliate_placement="caption")
        job = schedule(client, content)
        url = f"/api/affiliate/products/{product['id']}"
        editable = {k: v for k, v in product.items() if k not in {"id", "updated_at", "video_count"}}
        client.put(url, json={**editable, "price_vnd": 1})
        assert client.get(f"/api/jobs/{job['id']}").json()["job"]["status"] == "scheduled"
        client.put(url, json={**editable, "affiliate_url": "https://s.shopee.vn/moi"})
        assert client.get(f"/api/jobs/{job['id']}").json()["job"]["status"] == "needs_review"
        assert client.get(f"/api/content/{content['id']}").json()["status"] == "editing"

    def test_prompt_variables(self, client: TestClient, approved: Any, product: Json) -> None:
        content = approved()
        client.patch(f"/api/content/{content['id']}", json={"product_ids": [product["id"]], "audience": "Sinh viên"})
        body = "{{product_name}}|{{product_price}}|{{affiliate_url}}|{{target_audience}}|{{product_benefits}}"
        body += "|{{product_description}}"
        out = client.post("/api/prompts/render", json={"body": body, "video_id": content["video_id"]}).json()
        assert out["text"].startswith(f"Bình giữ nhiệt|189.000 đồng|{LINK}|Dân văn phòng|<data")
        assert "Giữ lạnh 12 giờ" in out["text"] and out["text"].endswith("(chưa cung cấp)")
        assert out["missing_optional"] == ["product_description"]
        starters = client.get("/api/prompts?category=affiliate").json()
        assert len(starters) == 3 and all(p["required_variables"] == ["product_name"] for p in starters)


class TestCommentAndManualSteps:
    @pytest.fixture
    def published(
        self, client: TestClient, approved: Any, product: Json, meta: FakeMeta, clock: Clock
    ) -> Callable[..., Json]:
        def run(**changes: Any) -> Json:
            content = approve_with(client, approved(), product_ids=[product["id"]], **changes)
            job = publish_now(client, content)
            return clock.run_until_idle(client, job["id"])

        return run

    def step(self, clock: Clock, job: Json) -> None:
        set_job(job["id"], comment_next_at=datetime.now(UTC) - timedelta(seconds=1))
        with session_scope() as session:
            claimed = queue.claim_comment(session)
        if claimed is not None:
            clock.runner.comment(claimed)

    def state(self, client: TestClient, job: Json) -> Json:
        data: Json = client.get(f"/api/jobs/{job['id']}").json()["job"]
        return data

    def test_one_comment_with_disclosure(
        self, client: TestClient, published: Any, meta: FakeMeta, clock: Clock
    ) -> None:
        job = published(affiliate_placement="comment")
        assert job["status"] == "published" and job["comment_status"] == "pending"
        assert LINK not in meta.videos["9000"]["text"] and "hoa hồng" in meta.videos["9000"]["text"]
        for _ in range(3):
            self.step(clock, job)
        assert len(meta.comments) == 1
        assert meta.comments[0].endswith(f"Bình giữ nhiệt: {LINK}") and "hoa hồng" in meta.comments[0]
        assert self.state(client, job)["comment_status"] == "posted"

    def test_lost_reply_is_never_repeated_automatically(
        self, client: TestClient, published: Any, meta: FakeMeta, clock: Clock
    ) -> None:
        job = published(affiliate_placement="comment")
        meta.drop("comments", after=True)
        for _ in range(3):
            self.step(clock, job)
        assert len(meta.comments) == 1 and self.state(client, job)["comment_status"] == "unknown"
        url = f"/api/jobs/{job['id']}/comment"
        assert client.post(f"{url}/retry", json={}).json()["error"]["code"] == "unknown_outcome"
        assert client.get("/api/affiliate/manual-tasks").json()[0]["comment"].endswith(LINK)
        assert client.post(f"{url}/close").json()["comment_status"] == "manual"
        assert client.get("/api/affiliate/manual-tasks").json() == []

    def test_rate_limit_retries_are_bounded(
        self, client: TestClient, published: Any, meta: FakeMeta, clock: Clock
    ) -> None:
        job = published(affiliate_placement="both")
        for _ in range(9):
            meta.fail("comments", code=613)
        for _ in range(6):
            self.step(clock, job)
        assert meta.calls.count("comments") == 3 and self.state(client, job)["comment_status"] == "failed"
        assert self.state(client, job)["status"] == "published"

    def test_blocked_by_policy_stops(self, client: TestClient, published: Any, meta: FakeMeta, clock: Clock) -> None:
        job = published(affiliate_placement="comment")
        meta.fail("comments", code=368)
        self.step(clock, job)
        self.step(clock, job)
        assert meta.calls.count("comments") == 1 and self.state(client, job)["comment_status"] == "failed"

    def test_crash_while_commenting(self, client: TestClient, published: Any, clock: Clock, meta: FakeMeta) -> None:
        job = published(affiliate_placement="comment")
        with session_scope() as session:
            session.execute(
                text("UPDATE publishing_jobs SET comment_status='posting', updated_at='2020-01-01 00:00:00'")
            )
        with session_scope() as session:
            queue.recover_interrupted(session)
        assert self.state(client, job)["comment_status"] == "unknown" and meta.comments == []

    def test_missing_comment_permission(self, client: TestClient, approved: Any, product: Json, meta: FakeMeta) -> None:
        content = approve_with(client, approved(), product_ids=[product["id"]], affiliate_placement="comment")
        meta.scopes = ["pages_show_list", "pages_read_engagement", "pages_manage_posts"]
        tested = client.post(f"/api/accounts/facebook/{content['target_account_ids'][0]}/test").json()
        assert tested["status"] == "connected"
        assert schedule(client, content, expect=409)["code"] == "missing_permissions"
        content = approve_with(client, content, affiliate_placement="caption")
        assert schedule(client, content)["status"] == "scheduled"

    def test_manual_checklist(self, client: TestClient, published: Any, meta: FakeMeta) -> None:
        job = published(needs_product_tag=True, needs_paid_partnership=True)
        assert "hoa hồng" in meta.videos["9000"]["text"] and LINK not in meta.videos["9000"]["text"]
        task = client.get("/api/affiliate/manual-tasks").json()[0]
        assert task["needs_product_tag"] and task["needs_paid_partnership"]
        assert task["products"][0]["url"] == LINK and task["job"]["permalink"]
        client.post(f"/api/jobs/{job['id']}/manual", json={"done": True})
        assert client.get("/api/affiliate/manual-tasks").json() == []
        assert len(client.get("/api/affiliate/manual-tasks?done=true").json()) == 1

    def test_no_comment_without_affiliate(
        self, client: TestClient, approved: Any, clock: Clock, meta: FakeMeta
    ) -> None:
        job = clock.run_until_idle(client, publish_now(client, approved())["id"])
        assert job["comment_status"] == "" and job["manual_status"] == ""


ORDERS = """Mã đơn hàng,Thời gian đặt hàng,Trạng thái đơn hàng,ID sản phẩm,Tên sản phẩm,\
Giá trị đơn hàng (₫),Tổng hoa hồng (₫),Sub_id1
A1,2026-12-01 23:30:00,Hoàn thành,456789,Bình,189.000,15.120,reels
A2,2026-12-02 08:00:00,Đang chờ xử lý,456789,Bình,189.000,15.120,reels
A3,2026-12-02 09:00:00,Đã hủy,999,Khác,50.000,4.000,
A4,2026-12-02 10:00:00,Trạng thái lạ,999,Khác,50.000,,
,2026-12-02,Hoàn thành,1,x,1,1,
A5,không rõ,Hoàn thành,1,x,1,1,
"""


class TestReports:
    def test_empty_state_has_no_numbers(self, client: TestClient, product: Json) -> None:
        data = client.get("/api/affiliate/analytics").json()
        assert not data["has_data"]
        assert data["clicks"] is data["orders"] is data["conversion_rate"] is None
        assert data["by_status"]["completed"]["commission"] is None

    def test_orders_are_grouped_as_reported(self, client: TestClient, product: Json) -> None:
        result = import_report(client, ORDERS.encode())
        assert (result["added"], result["updated"], result["skipped_count"]) == (4, 0, 2)
        data = client.get("/api/affiliate/analytics").json()
        assert data["orders"] == 4 and data["clicks"] is None and data["conversion_rate"] is None
        assert "lượt nhấp" in data["conversion_note"]
        status = data["by_status"]
        assert (status["completed"]["orders"], status["completed"]["commission"]) == (1, 15120)
        assert status["pending"]["commission"] == 15120 and status["cancelled"]["commission"] == 4000
        assert status["unknown"] == {
            "orders": 1,
            "commission": None,
            "order_value": 50000,
            "wording": ["Trạng thái lạ"],
        }
        bottle = next(p for p in data["by_product"] if p["name"] == "Bình giữ nhiệt")
        assert (bottle["orders"], bottle["commission_completed"], bottle["commission_pending"]) == (2, 15120, 15120)
        assert [d["name"] for d in data["by_day"]] == ["2026-12-01", "2026-12-02"]

    def test_newer_export_updates_instead_of_adding(self, client: TestClient, product: Json) -> None:
        import_report(client, ORDERS.encode())
        newer = ORDERS.replace("Đang chờ xử lý", "Hoàn thành")
        assert import_report(client, newer.encode())["updated"] == 4
        data = client.get("/api/affiliate/analytics").json()
        assert data["orders"] == 4 and data["by_status"]["completed"]["commission"] == 30240

    def test_conversion_rate_and_filters(self, client: TestClient, product: Json) -> None:
        import_report(client, ORDERS.encode())
        clicks = "Thời gian nhấp,Sub_id\n2026-12-02 08:00:00,reels\n2026-12-02 08:00:00,reels\n2026-12-02 09:00:00,\n"
        assert import_report(client, clicks.encode(), "clicks")["added"] == 3
        assert import_report(client, clicks.encode(), "clicks")["added"] == 0
        daily = "Ngày,Lượt nhấp\n03/12/2026,27\n"
        import_report(client, daily.encode(), "clicks", "ngay.csv")
        data = client.get("/api/affiliate/analytics").json()
        assert data["clicks"] == 30 and data["conversion_rate"] == 0.0667, "unknown orders do not count"
        window = {"since": "2026-12-02T00:00:00+07:00", "until": "2026-12-03T00:00:00+07:00"}
        assert client.get("/api/affiliate/analytics", params=window).json()["clicks"] == 3

    def test_campaigns_match_reports_by_sub_id(self, client: TestClient, product: Json) -> None:
        clicks = "Thời gian nhấp,Sub_id\n2026-12-02 08:00:00,reels\n2026-12-02 09:00:00,story\n"
        import_report(client, clicks.encode(), "clicks")
        campaign = {"name": "Tết", "sub_id": "reels", "product_ids": [product["id"]], "starts_on": "2026-12-01"}
        assert client.patch("/api/settings", json={"affiliate_campaigns": [campaign]}).status_code == 200
        assert client.get("/api/settings").json()["values"]["affiliate_campaigns"][0]["starts_on"] == "2026-12-01"
        assert client.get("/api/affiliate/analytics", params={"sub_id": "reels"}).json()["clicks"] == 1
        campaign["ends_on"] = "2026-11-01"
        assert client.patch("/api/settings", json={"affiliate_campaigns": [campaign]}).status_code == 422

    def test_delete_report(self, client: TestClient) -> None:
        report = import_report(client, ORDERS.encode())
        assert client.delete(f"/api/affiliate/reports/{report['report_id']}").status_code == 204
        assert not client.get("/api/affiliate/analytics").json()["has_data"]

    def test_required_columns(self, client: TestClient) -> None:
        preview = upload(client, "x.csv", b"a,b\n1,2\n", "orders")
        body = {"upload_id": preview["upload_id"], "filename": "x", "kind": "orders", "mapping": {}}
        assert "Mã đơn hàng" in client.post("/api/affiliate/reports/import", json=body).json()["error"]["message"]


class TestMigration:
    def test_existing_data_survives_both_directions(self, tmp_path: Path) -> None:
        url = f"sqlite:///{tmp_path / 'old.db'}"
        config = Config(str(BACKEND_DIR / "alembic.ini"))
        config.attributes["url"] = url
        command.upgrade(config, "0001")
        media = "path, size, container, duration, width, height, aspect_ratio, fps, video_codec, audio_codec"
        values = "'p', 1, '', 1, 1, 1, '', 1, '', ''"
        now = "'2026-01-01', '2026-01-01'"
        text_columns = "title, caption, description, hook, cta, link, topic, audience, language, tone, extra_content"
        text_columns += ", custom_instruction, notes, rights_info"
        statements = [
            f"INSERT INTO videos (id, name, original_filename, sha256, folder, tags, status, created_at, updated_at, "
            f"{media}) VALUES (1, 'v', 'v', 's', '', '[]', 'imported', {now}, {values})",
            f"INSERT INTO video_versions (id, video_id, kind, label, sha256, params, created_at, updated_at, {media}) "
            f"VALUES (1, 1, 'original', '', 's', '{{}}', {now}, {values})",
            f"INSERT INTO content_projects (id, video_id, version_id, status, revision, hashtags, keywords, "
            f"is_ai_generated, target_account_ids, page_overrides, created_at, updated_at, {text_columns}) "
            f"VALUES (1, 1, 1, 'approved', 1, '[]', '[]', 0, '[]', '{{}}', {now}, {', '.join(['?'] * 14)})".replace(
                ", ".join(["?"] * 14), ", ".join(["'t'"] * 14)
            ),
            f"INSERT INTO approval_snapshots (id, content_id, version_id, revision, file_sha256, payload, "
            f"content_hash, created_at, updated_at) VALUES (1, 1, 1, 1, 's', '{{}}', 'h', {now})",
        ]
        engine = make_engine(url)
        with engine.begin() as connection:
            for statement in statements:
                connection.execute(text(statement))
        engine.dispose()

        def counts() -> list[int]:
            engine = make_engine(url)
            with engine.connect() as connection:
                tables = ("videos", "video_versions", "content_projects", "approval_snapshots")
                result = [connection.execute(text(f"SELECT count(*) FROM {t}")).scalar_one() for t in tables]
                assert connection.execute(text("PRAGMA foreign_key_check")).all() == []
            engine.dispose()
            return result

        command.upgrade(config, "head")
        assert counts() == [1, 1, 1, 1]
        command.downgrade(config, "0001")
        assert counts() == [1, 1, 1, 1]

    def test_report_rows_survive_and_batches_collapse(self, tmp_path: Path) -> None:
        url = f"sqlite:///{tmp_path / 'old.db'}"
        config = Config(str(BACKEND_DIR / "alembic.ini"))
        config.attributes["url"] = url
        command.upgrade(config, "0002")
        now = "'2026-01-01', '2026-01-01'"
        report = "INSERT INTO affiliate_reports (id, kind, network, filename, mapping, row_count, skipped, created_at, "
        report += f"updated_at) VALUES ({{}}, 'orders', 'shopee', 'f', '{{{{}}}}', 1, 0, {now})"
        record = (
            "INSERT INTO affiliate_records ({}report_id, row_key, kind, network, order_id, item_id, item_name, sub_id, "
        )
        record += "status_text, status, clicks, commission, created_at, updated_at) VALUES ({}{}, 'k', 'orders', "
        record += f"'shopee', 'D1', '', '', '', '', 'pending', 0, {{}}, {now})"

        def run(*statements: str) -> Any:
            engine = make_engine(url)
            with engine.begin() as connection:
                for statement in statements:
                    result = connection.execute(text(statement))
                rows = result.all() if result.returns_rows else None
            engine.dispose()
            return rows

        run(report.format(1), record.format("", "", 1, 100))
        command.upgrade(config, "head")
        assert run("SELECT report_id, commission, currency, is_current FROM affiliate_records") == [(1, 100, "VND", 1)]
        run(
            "UPDATE affiliate_records SET is_current = 0",
            report.format(2),
            record.format("is_current, ", "1, ", 2, 250),
        )
        command.downgrade(config, "0002")
        assert run("SELECT report_id, commission FROM affiliate_records") == [(2, 250)]

    def test_snapshot_from_before_the_module_stays_valid(self, client: TestClient, approved: Any) -> None:
        from app.models import ApprovalSnapshot
        from app.services.content import _hash, compose_comment, compose_post, snapshot_intact

        approved()
        with session_scope() as session:
            snapshot = session.get_one(ApprovalSnapshot, 1)
            old = {k: v for k, v in snapshot.payload.items() if "affiliate" not in k and "needs" not in k}
            old.pop("disclosure_text")
            snapshot.payload, snapshot.content_hash = old, _hash(old, snapshot.file_sha256)
            session.flush()
            assert snapshot_intact(snapshot)
            assert compose_post(old).text == "Nội dung\n\n#AI" and compose_comment(old) == ""


def test_jobs_expose_comment_state(client: TestClient, approved: Any) -> None:
    job = schedule(client, approved())
    assert job["comment_status"] == "" and job["manual_status"] == ""
    with session_scope() as session:
        assert session.get_one(PublishingJob, job["id"]).comment_attempts == 0
