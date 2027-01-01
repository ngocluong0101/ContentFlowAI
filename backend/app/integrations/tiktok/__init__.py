"""TikTok: not implemented. Direct Post requires an audited app under the Content Posting API.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from app.integrations.base import PlatformInfo
from app.integrations.manual import MANUAL_ONLY

INFO = PlatformInfo(
    id="tiktok",
    name="TikTok",
    available=False,
    note="Direct Post chỉ dành cho ứng dụng đã được TikTok kiểm duyệt. Hiện dùng Xuất thủ công.",
    docs_url="https://developers.tiktok.com/doc/content-posting-api-get-started",
    capabilities=MANUAL_ONLY,
)
