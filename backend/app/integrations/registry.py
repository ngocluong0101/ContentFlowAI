"""Known platforms. Facebook and YouTube can publish; the others are declared, not simulated.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from app.core.config import get_settings
from app.core.errors import Unavailable
from app.integrations.base import BaseAdapter, PlatformInfo
from app.integrations.facebook.client import GraphClient
from app.integrations.facebook.publisher import INFO as FACEBOOK
from app.integrations.facebook.publisher import FacebookReelsPublisher
from app.integrations.instagram import INFO as INSTAGRAM
from app.integrations.tiktok import INFO as TIKTOK
from app.integrations.youtube import INFO as YOUTUBE
from app.integrations.youtube.client import YouTubeClient
from app.integrations.youtube.oauth import GoogleOAuth, OAuthClient
from app.integrations.youtube.publisher import YouTubePublisher

PLATFORMS: list[PlatformInfo] = [FACEBOOK, YOUTUBE, INSTAGRAM, TIKTOK]


def make_graph_client(version: str) -> GraphClient:
    settings = get_settings()
    return GraphClient(
        version=version,
        base_url=settings.graph_base_url,
        app_id=settings.facebook_app_id,
        app_secret=settings.facebook_app_secret.get_secret_value(),
    )


def make_youtube_client() -> YouTubeClient:
    from app.services import quota

    return YouTubeClient(meter=quota.record)


def make_google_oauth(client: OAuthClient) -> GoogleOAuth:
    return GoogleOAuth(client)


def supports(platform: str, capability: str) -> bool:
    info = next((p for p in PLATFORMS if p.id == platform), None)
    return info is not None and info.capabilities.get(capability) in {"yes", "optional"}


def get_publisher(platform: str, graph_api_version: str) -> BaseAdapter:
    if platform == "facebook":
        return FacebookReelsPublisher(make_graph_client(graph_api_version))
    if platform == "youtube":
        from app.services import quota

        return YouTubePublisher(make_youtube_client(), before_upload=quota.require_upload)
    info = next((p for p in PLATFORMS if p.id == platform), None)
    raise Unavailable(
        f"Chưa tích hợp đăng bài lên {info.name if info else platform}.",
        code="platform_not_implemented",
        hint=info.note if info else "",
    )
