"""YouTube Shorts: not implemented. To add it, implement PublisherAdapter with the YouTube Data API.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from app.integrations.base import PlatformInfo

INFO = PlatformInfo(
    id="youtube",
    name="YouTube Shorts",
    available=False,
    note="Cần Google Cloud project và OAuth cho YouTube Data API. Hiện dùng Xuất thủ công.",
    docs_url="https://developers.google.com/youtube/v3/docs/videos/insert",
)
