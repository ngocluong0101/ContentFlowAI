"""YouTube through the official Data API v3 and Google OAuth 2.0 for desktop apps.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from app.integrations.base import PlatformInfo

INFO = PlatformInfo(
    id="youtube",
    name="YouTube",
    available=True,
    docs_url="https://developers.google.com/youtube/v3/docs/videos/insert",
    capabilities={
        "oauth": "yes",
        "token_refresh": "yes",
        "validation": "yes",
        "resumable_upload": "yes",
        "native_schedule": "yes",
        "local_schedule": "yes",
        "analytics": "yes",
        "comment": "no",
        "affiliate_link": "manual",
        "manual_export": "yes",
    },
)
