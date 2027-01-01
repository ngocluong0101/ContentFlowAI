"""Import history, currencies, tracking links, attribution and the Revenue Center.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import csv
import io
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.core.db import session_scope
from app.core.time import utcnow
from app.models import AnalyticsSnapshot, PublicationLink, PublishHistory
from app.services.tabular import parse_money
from tests.conftest import Clock, FakeMeta
from tests.test_affiliate import Json, approve_with, product, upload
from tests.test_publishing import publish_now

__all__ = ["product"]
HEADER = "Mã đơn hàng,Trạng thái,Thời gian đặt hàng,Hoa hồng,Sub ID"


def rows(*lines: str, header: str = HEADER) -> bytes:
    return "\n".join([header, *lines]).encode()


def load(client: TestClient, data: bytes, kind: str = "orders", **options: Any) -> Json:
    preview = upload(client, "r.csv", data, kind)
    body = {k: preview[k] for k in ("upload_id", "filename", "mapping")}
    response = client.post("/api/affiliate/reports/import", json={**body, "kind": kind, **options})
    assert response.status_code == 200, response.text
    result: Json = response.json()
    return result


def revenue(client: TestClient, **params: Any) -> Json:
    response = client.get("/api/affiliate/revenue", params=params)
    assert response.status_code == 200, response.text
    result: Json = response.json()
    return result


def commissions(client: TestClient, **params: Any) -> dict[str, int | None]:
    return {k: v["commission"] for k, v in revenue(client, **params)["statuses"].items()}


def reports(client: TestClient) -> list[Json]:
    result: list[Json] = client.get("/api/affiliate/reports").json()
    return result


A = rows("D1,Đang chờ,10/01/2026,10.000,s1", "D2,Hoàn thành,11/01/2026,20.000,s2")
B = rows("D1,Hoàn thành,10/01/2026,12.000,s1", "D3,Đang chờ,12/01/2026,30.000,s3")


class TestImportHistory:
    def test_rollback_brings_back_the_older_report(self, client: TestClient) -> None:
        load(client, A)
        before = commissions(client)
        load(client, B)
        after = commissions(client)
        assert (after["pending"], after["completed"]) == (30000, 32000)
        newest = max(r["id"] for r in reports(client))
        assert client.post(f"/api/affiliate/reports/{newest}/revert").status_code == 200
        assert commissions(client) == before
        assert len(reports(client)) == 2, "the reverted file stays on record"
        assert client.post(f"/api/affiliate/reports/{newest}/restore").status_code == 200
        assert commissions(client) == after

    def test_reverting_the_older_report_keeps_shared_rows(self, client: TestClient) -> None:
        load(client, A)
        load(client, B)
        client.delete(f"/api/affiliate/reports/{min(r['id'] for r in reports(client))}")
        now = commissions(client)
        assert (now["pending"], now["completed"]) == (30000, 12000)

    def test_same_file_again_changes_nothing(self, client: TestClient) -> None:
        load(client, A)
        load(client, B)
        before = commissions(client)
        again = load(client, A)
        assert (again["added"], again["updated"]) == (0, 0)
        assert commissions(client) == before
        assert len(reports(client)) == 2
        assert upload(client, "r.csv", A, "orders")["already_imported"]["id"]

    def test_row_history(self, client: TestClient) -> None:
        load(client, A)
        load(client, B)
        items = client.get("/api/affiliate/revenue/rows").json()["items"]
        row = next(r for r in items if r["order_id"] == "D1")
        history = client.get(f"/api/affiliate/revenue/rows/{row['row_key']}").json()
        assert [(v["status"], v["is_current"]) for v in history["versions"]] == [
            ("completed", True),
            ("pending", False),
        ]
        assert history["versions"][1]["row_number"] == 1

    def test_rejected_rows_are_kept_with_reason(self, client: TestClient) -> None:
        result = load(
            client, rows("D1,Đang chờ,10/01/2026,abc,s1", ",Đang chờ,10/01/2026,5.000,s1", "D3,Đang chờ,,7,s")
        )
        assert result["added"] == 1 and len(reports(client)[0]["rejected"]) == 2

    def test_unknown_status_is_never_income(self, client: TestClient) -> None:
        load(client, rows("D1,Trạng thái lạ,10/01/2026,10.000,s1"))
        data = revenue(client)
        assert data["orders"] == 0
        assert {k: v["commission"] for k, v in data["statuses"].items() if v["commission"]} == {"unknown": 10000}

    def test_user_can_name_a_wording(self, client: TestClient) -> None:
        data = rows("D1,Đã trả đợt 1,10/01/2026,10.000,s1")
        load(client, data, status_map={"Đã trả đợt 1": "paid"})
        assert commissions(client)["paid"] == 10000

    def test_currencies_are_never_added_up(self, client: TestClient) -> None:
        load(client, A)
        load(client, rows("U1,Completed,10/01/2026,1.25,s9", "U2,Completed,10/01/2026,2.50,s9"), currency="USD")
        assert commissions(client, currency="VND")["completed"] == 20000
        usd = revenue(client, currency="USD")
        assert usd["statuses"]["completed"]["commission"] == 375 and usd["decimals"] == 2
        assert usd["currencies"] == ["USD", "VND"]

    @pytest.mark.parametrize(
        ("text", "currency", "units"),
        [("1,234.56", "USD", 123456), ("$0.125", "USD", 12), ("1.234", "VND", 1234), ("-2.5", "USD", -250)],
    )
    def test_smallest_unit(self, text: str, currency: str, units: int) -> None:
        assert parse_money(text, currency) == units


@pytest.fixture
def two_videos(client: TestClient, approved: Any, product: Json) -> tuple[list[Json], list[Json]]:
    contents, links = [approved("a"), approved("b")], []
    for content, sub in zip(contents, ("vid-a", "vid-b"), strict=True):
        response = client.patch(f"/api/content/{content['id']}", json={"product_ids": [product["id"]]})
        assert response.status_code == 200, response.text
        links.append(link(client, content, product, sub))
    return contents, links


def link(client: TestClient, content: Json, product: Json, sub: str, expect: int = 201, **more: Any) -> Json:
    body = {"url": f"https://s.shopee.vn/{sub}", "sub_id": sub, "product_id": product["id"], **more}
    response = client.post("/api/affiliate/links", json={"video_id": content["video_id"], **body})
    assert response.status_code == expect, response.text
    result: Json = response.json()
    return result


class TestTracking:
    def test_same_product_two_videos(self, client: TestClient, two_videos: Any, meta: FakeMeta, clock: Clock) -> None:
        client.patch("/api/settings", json={"safety_min_gap_minutes": 0})
        contents, links = two_videos
        for content, made in zip(contents, links, strict=True):
            ready = approve_with(client, client.get(f"/api/content/{content['id']}").json(), affiliate_placement="both")
            job = publish_now(client, ready)
            assert clock.run_until_idle(client, job["id"])["status"] == "published"
            assert made["url"] in list(meta.videos.values())[-1]["text"]
        load(client, rows("D1,Hoàn thành,10/01/2026,10.000,vid-a", "D2,Hoàn thành,10/01/2026,25.000,vid-b"))
        data = revenue(client)
        assert {r["id"]: r["commission"] for r in data["by_video"]} == {
            contents[0]["video_id"]: 10000,
            contents[1]["video_id"]: 25000,
        }
        assert [r["commission"] for r in data["by_page"]] == [35000]
        with session_scope() as session:
            assert {p.sub_id for p in session.query(PublicationLink)} == {"vid-a", "vid-b"}

    def test_published_link_is_frozen(self, client: TestClient, two_videos: Any, clock: Clock) -> None:
        contents, links = two_videos
        ready = approve_with(
            client, client.get(f"/api/content/{contents[0]['id']}").json(), affiliate_placement="caption"
        )
        clock.run_until_idle(client, publish_now(client, ready)["id"])
        keep = {k: links[0][k] for k in ("network", "url", "sub_id", "product_id", "video_id", "account_id")}
        path = f"/api/affiliate/links/{links[0]['id']}"
        assert client.put(path, json={**keep, "sub_id": "x"}).json()["error"]["code"] == "link_published"
        assert client.delete(path).status_code == 409
        assert client.put(path, json={**keep, "status": "archived"}).status_code == 200

    def test_changing_a_link_reopens_approval(self, client: TestClient, two_videos: Any, product: Json) -> None:
        contents, links = two_videos
        ready = approve_with(
            client, client.get(f"/api/content/{contents[0]['id']}").json(), affiliate_placement="caption"
        )
        body = {
            "product_id": product["id"],
            "video_id": ready["video_id"],
            "url": "https://s.shopee.vn/new",
            "sub_id": "n",
        }
        assert client.put(f"/api/affiliate/links/{links[0]['id']}", json=body).status_code == 200
        assert client.get(f"/api/content/{ready['id']}").json()["status"] != "approved"

    def test_one_active_link_per_target(self, client: TestClient, two_videos: Any, product: Json, page: Json) -> None:
        content = two_videos[0][0]
        assert link(client, content, product, "again", 409)["error"]["code"] == "duplicate_binding"
        link(client, content, product, "page-only", account_id=page["id"])

    def test_page_specific_link_wins(self, client: TestClient, two_videos: Any, product: Json, page: Json) -> None:
        content = client.get(f"/api/content/{two_videos[0][0]['id']}").json()
        link(client, content, product, "page-only", account_id=page["id"])
        ready = approve_with(client, content, affiliate_placement="caption")
        body = {"content_id": ready["id"], "account_id": page["id"]}
        dry = client.post("/api/jobs/preflight", json=body).json()
        assert dry["ok"], dry
        assert "s.shopee.vn/page-only" in dry["text"] and "s.shopee.vn/vid-a" not in dry["text"]

    @pytest.mark.parametrize("url", ["javascript:alert(1)", "ftp://x.y/z", "https://a b"])
    def test_bad_url(self, client: TestClient, url: str) -> None:
        assert client.post("/api/affiliate/links", json={"url": url}).status_code == 422

    def test_warnings(self, client: TestClient) -> None:
        made = client.post("/api/affiliate/links", json={"url": "https://example.com/a", "network": "shopee"}).json()
        assert len(made["warnings"]) == 2


class TestAttribution:
    def test_never_guessed_from_the_product_name(self, client: TestClient, two_videos: Any, product: Json) -> None:
        header = HEADER + ",Tên sản phẩm"
        load(client, rows("D1,Hoàn thành,10/01/2026,10.000,," + product["name"], header=header))
        data = revenue(client)
        assert data["by_video"] == [] and data["attribution"]["no_sub_id"]["orders"] == 1

    def test_shared_sub_id_needs_a_decision(self, client: TestClient, two_videos: Any, product: Json) -> None:
        contents, links = two_videos
        other = client.post(f"/api/affiliate/links/{links[1]['id']}", json={})
        assert other.status_code == 405
        client.put(
            f"/api/affiliate/links/{links[1]['id']}",
            json={
                "url": links[1]["url"],
                "sub_id": "vid-a",
                "product_id": product["id"],
                "video_id": contents[1]["video_id"],
            },
        )
        load(client, rows("D1,Hoàn thành,10/01/2026,10.000,vid-a"))
        assert revenue(client)["attribution"]["ambiguous"]["orders"] == 1
        assert revenue(client)["by_video"] == []
        row = client.get("/api/affiliate/revenue/rows?state=ambiguous").json()["items"][0]
        body = {"row_key": row["row_key"], "link_id": links[1]["id"]}
        assert client.post("/api/affiliate/revenue/attributions", json=body).status_code == 422, "evidence is required"
        assert client.post("/api/affiliate/revenue/attributions", json={**body, "note": "Đã hỏi"}).status_code == 201
        assert revenue(client)["by_video"][0]["id"] == contents[1]["video_id"]
        undo = {"row_key": row["row_key"], "link_id": None}
        history = client.post("/api/affiliate/revenue/attributions", json=undo).json()
        assert len(history["decisions"]) == 2
        assert revenue(client)["attribution"]["ambiguous"]["orders"] == 1

    def test_orders_before_the_link_are_not_credited(self, client: TestClient, two_videos: Any, product: Json) -> None:
        contents, links = two_videos
        body = {
            "url": links[0]["url"],
            "sub_id": "vid-a",
            "product_id": product["id"],
            "video_id": contents[0]["video_id"],
        }
        client.put(f"/api/affiliate/links/{links[0]['id']}", json={**body, "starts_at": "2026-01-15T00:00:00Z"})
        load(client, rows("D1,Hoàn thành,10/01/2026,10.000,vid-a", "D2,Hoàn thành,20/01/2026,5.000,vid-a"))
        assert [r["commission"] for r in revenue(client)["by_video"]] == [5000]


class TestMetrics:
    def test_missing_denominators_stay_empty(self, client: TestClient, two_videos: Any) -> None:
        load(client, rows("D1,Hoàn thành,10/01/2026,10.000,vid-a"))
        data = revenue(client)
        assert data["clicks"] is None
        assert all(m["value"] is None and m["note"] for m in data["metrics"].values())

    def test_rates(self, client: TestClient, two_videos: Any, page: Json) -> None:
        contents, _ = two_videos
        load(client, rows("D1,Hoàn thành,10/01/2026,10.000,vid-a", "D2,Đã hủy,10/01/2026,90.000,vid-a"))
        clicks = rows(
            "c1,10/01/2026,vid-a,40", "c2,10/01/2026,vid-b,10", header="Click ID,Thời gian nhấp,Sub ID,Lượt nhấp"
        )
        load(client, clicks, "clicks")
        with session_scope() as session:
            for video, views in ((contents[0]["video_id"], 2000), (contents[1]["video_id"], None)):
                post = PublishHistory(
                    video_id=video,
                    account_id=page["id"],
                    platform="facebook",
                    remote_video_id=str(video),
                    page_name="",
                    title="",
                    published_at=utcnow(),
                )
                session.add(post)
                session.flush()
                session.add(AnalyticsSnapshot(history_id=post.id, metrics={"views": views}))
        data = revenue(client)
        by = {r["id"]: r for r in data["by_video"]}
        first = by[contents[0]["video_id"]]
        assert (first["conversion_rate"], first["epc"], first["per_1000_views"]) == (0.025, 250, 5000)
        assert by[contents[1]["video_id"]]["views"] is None
        assert data["metrics"]["per_1000_views"]["value"] == 5000
        assert data["metrics"]["ctr"]["value"] is None
        dated = revenue(client, since="2026-01-01T00:00:00Z")
        assert dated["metrics"]["per_1000_views"]["value"] is None

    def test_export(self, client: TestClient) -> None:
        load(client, rows("=1+1,Hoàn thành,10/01/2026,1.50,@x"), currency="USD")
        table = list(csv.reader(io.StringIO(client.get("/api/affiliate/revenue/export").text.lstrip("\ufeff"))))
        assert table[1][0].startswith("'=") and table[1][4].startswith("'@") and table[1][9] == "1.50"

    def test_pagination(self, client: TestClient) -> None:
        load(client, rows(*(f"D{i},Đang chờ,10/01/2026,1.000,s" for i in range(30))))
        page = client.get("/api/affiliate/revenue/rows?page=2&page_size=25").json()
        assert (page["total"], len(page["items"])) == (30, 5)
