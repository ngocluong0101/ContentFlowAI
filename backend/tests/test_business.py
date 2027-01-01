"""YouTube Analytics, Page insights, campaigns and product research.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

import sqlite3
from contextlib import closing
from datetime import timedelta
from typing import Any
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app.core import db
from app.core.time import utcnow
from app.models import AnalyticsSnapshot, PublishHistory
from app.services import reports
from tests.conftest import FakeMeta
from tests.fake_youtube import ALL_SCOPES, ANALYTICS, REVENUE, FakeYouTube
from tests.test_youtube import connect_channel

Json = dict[str, Any]
RANGE = {"since": "2026-12-01", "until": "2026-12-28"}


@pytest.fixture(autouse=True)
def fresh_reports() -> None:
    reports.forget_reports()


@pytest.fixture
def channel(client: TestClient, youtube: FakeYouTube) -> Json:
    youtube.scopes = [*ALL_SCOPES, ANALYTICS]
    return connect_channel(client)


class TestYouTubeAnalytics:
    def test_reports_are_live_cached_and_never_stored(
        self, client: TestClient, env: Any, youtube: FakeYouTube, channel: Json
    ) -> None:
        url = f"/api/channels/{channel['id']}/reports"
        data = client.get(url, params=RANGE).json()
        assert data["reports"]["daily"]["rows"][0][0] == "2026-12-01"
        assert data["reports"]["retention"]["reason"] and "quyền" in data["reports"]["revenue"]["reason"]
        asked = len(youtube.reports)
        client.get(url, params=RANGE)
        assert len(youtube.reports) == asked
        client.get(url, params={**RANGE, "refresh": True})
        assert len(youtube.reports) == asked * 2
        with closing(sqlite3.connect(env / "data" / "contentflow.db")) as raw:
            dump = "\n".join(raw.iterdump())
        assert "YT_SEARCH" not in dump and "engagedViews" not in dump

    def test_one_video(self, client: TestClient, youtube: FakeYouTube, channel: Json) -> None:
        video = youtube.add_old_video("V")
        data = client.get(f"/api/channels/{channel['id']}/reports", params={**RANGE, "video_id": video}).json()
        assert data["reports"]["retention"]["rows"]
        assert {r["filters"] for r in youtube.reports} == {f"video=={video}"}

    def test_a_refused_report_keeps_the_others(self, client: TestClient, youtube: FakeYouTube, channel: Json) -> None:
        youtube.fail("report", 400, "badRequest", "The query is not supported")
        data = client.get(f"/api/channels/{channel['id']}/reports", params=RANGE).json()["reports"]
        assert "not supported" in data["summary"]["reason"] and data["daily"]["rows"]

    def test_permission_api_switch_and_disconnect(self, client: TestClient, youtube: FakeYouTube) -> None:
        youtube.scopes = ALL_SCOPES[:2]
        plain = connect_channel(client)
        url = f"/api/channels/{plain['id']}/reports"
        assert client.get(url, params=RANGE).json()["error"]["code"] == "permission_required"
        youtube.scopes = [*ALL_SCOPES, ANALYTICS, REVENUE]
        connect_channel(client)
        youtube.fail("report", 403, "accessNotConfigured")
        assert client.get(url, params=RANGE).json()["error"]["code"] == "yt_analytics_disabled"
        assert client.get(url, params=RANGE).json()["reports"]["revenue"]["rows"] == [[7]]
        client.post(f"/api/accounts/{plain['id']}/disconnect")
        assert reports._cache == {}


class TestPageInsights:
    def test_each_metric_has_its_own_reason(self, client: TestClient, meta: FakeMeta, page: Json) -> None:
        url = f"/api/channels/{page['id']}/insights"
        assert client.get(url, params=RANGE).json()["error"]["code"] == "permission_required"
        meta.scopes.append("read_insights")
        client.post(f"/api/accounts/{page['id']}/test")
        data = client.get(url, params=RANGE).json()
        assert data["metrics"]["views"]["days"] == [
            {"date": "2026-12-01", "value": 10},
            {"date": "2026-12-02", "value": 20},
        ]
        assert "valid insights metric" in data["metrics"]["viewers"]["reason"]
        assert client.get(url, params={"since": "2026-01-01", "until": "2026-12-01"}).status_code == 422

    def test_resync_skips_fresh_posts(self, client: TestClient, meta: FakeMeta, page: Json) -> None:
        with db.session_scope() as session:
            for name, hours in (("mới", 1), ("cũ", 100)):
                history = PublishHistory(
                    platform="facebook",
                    account_id=page["id"],
                    page_name="Trang",
                    remote_video_id=name,
                    title=name,
                    published_at=utcnow() - timedelta(days=40),
                )
                session.add(history)
                session.flush()
                at = utcnow() - timedelta(hours=hours)
                session.add(AnalyticsSnapshot(history_id=history.id, metrics={}, unavailable={}, created_at=at))
        assert client.post("/api/analytics/sync", params={"stale_hours": 24}).json()["total"] == 1
        assert client.post("/api/analytics/sync").json()["total"] == 2


class TestCampaigns:
    def test_overview(self, client: TestClient, page: Json, approved: Any) -> None:
        product = client.post(
            "/api/affiliate/products",
            json={"name": "Máy xay", "commission_source": "Trang sản phẩm", "price_checked_at": "2026-12-30T00:00:00Z"},
        ).json()
        assert product["commission_source"] == "Trang sản phẩm"
        campaign = {"id": "c1", "name": "Tết", "product_ids": [product["id"]], "account_ids": [page["id"]]}
        campaign |= {"market": "vn", "series": "Bếp Tết"}
        client.patch("/api/settings", json={"affiliate_campaigns": [campaign]})
        content = approved()
        client.patch(f"/api/content/{content['id']}", json={"product_ids": [product["id"]]})
        ideas = {"items": [{"title": "Ý", "campaign_id": "c1", "product_ids": [product["id"]]}]}
        client.post("/api/ideas", json=ideas)
        data = client.get("/api/affiliate/campaigns/c1").json()
        assert [p["name"] for p in data["products"]] == ["Máy xay"] and len(data["ideas"]) == 1
        assert list(data["funnel"]) == ["facebook"], "only the chosen Page's platform"
        assert data["revenue"]["orders"] in (None, 0)
        assert client.get("/api/affiliate/campaigns/zz").status_code == 404
        links = client.get(f"/api/affiliate/products/{product['id']}/links").json()
        assert (len(links["videos"]), len(links["campaigns"]), len(links["ideas"])) == (1, 1, 1)


def test_a_campaign_made_in_the_browser_can_be_linked(client: TestClient) -> None:
    """The interface names campaigns with a full UUID, which used to be too long for links."""
    campaign = str(uuid4())
    saved = client.patch("/api/settings", json={"affiliate_campaigns": [{"id": campaign, "name": "Tết"}]})
    assert saved.status_code == 200, saved.text
    link = {"network": "shopee", "url": "https://s.shopee.vn/abc", "sub_id": "tet", "campaign_id": campaign}
    assert client.post("/api/affiliate/links", json=link).status_code == 201
    idea = {"title": "Quà Tết", "campaign_id": campaign}
    assert client.post("/api/ideas", json={"items": [idea]}).status_code == 201
    data = client.get(f"/api/affiliate/campaigns/{campaign}").json()
    assert (len(data["links"]), len(data["ideas"])) == (1, 1)
