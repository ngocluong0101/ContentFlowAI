"""Instagram Reels: not implemented. To add it, implement PublisherAdapter with the content publishing API.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from app.integrations.base import PlatformInfo
from app.integrations.manual import MANUAL_ONLY

INFO = PlatformInfo(
    id="instagram",
    name="Instagram Reels",
    available=False,
    note="Cần tài khoản Instagram chuyên nghiệp và quyền đăng nội dung của Meta. Hiện dùng Xuất thủ công.",
    docs_url="https://developers.facebook.com/docs/instagram-platform/content-publishing/",
    capabilities=MANUAL_ONLY,
)
