"""What the user can ask the video engine to do, plus platform presets.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from typing import Any, Literal, Self

from pydantic import BaseModel, Field, model_validator


class Crop(BaseModel):
    """Crop rectangle in source pixels."""

    x: int = Field(ge=0)
    y: int = Field(ge=0)
    width: int = Field(ge=16)
    height: int = Field(ge=16)


class Segment(BaseModel):
    start: float = Field(ge=0)
    end: float = Field(gt=0)

    @model_validator(mode="after")
    def _ordered(self) -> Self:
        if self.end - self.start < 0.2:
            raise ValueError("Mỗi đoạn phải dài ít nhất 0,2 giây.")
        return self


class Logo(BaseModel):
    asset_id: int
    position: Literal["top_left", "top_right", "bottom_left", "bottom_right"] = "top_right"
    width_percent: float = Field(default=18, ge=2, le=100)
    opacity: float = Field(default=1, ge=0.05, le=1)
    margin: int = Field(default=40, ge=0, le=1000)


class ProcessSpec(BaseModel):
    preset: str = "custom"
    label: str = Field(default="", max_length=200)
    segments: list[Segment] = Field(default_factory=list, max_length=50)
    crop: Crop | None = None
    width: int | None = Field(default=None, ge=64, le=3840)
    height: int | None = Field(default=None, ge=64, le=3840)
    fit: Literal["blur", "crop", "pad", "background"] = "blur"
    pad_color: str = Field(default="#000000", pattern=r"^#[0-9a-fA-F]{6}$")
    background_asset_id: int | None = None
    logo: Logo | None = None
    fps: float | None = Field(default=None, ge=1, le=120)
    video_bitrate_kbps: int | None = Field(default=None, ge=100, le=100_000)
    audio: Literal["keep", "mute"] = "keep"
    normalize_loudness: bool = False
    burn_subtitles: bool = False
    container: Literal["mp4", "mov", "mkv", "webm"] = "mp4"
    # "version" keeps the result under the same video; "video" adds separate library items.
    output: Literal["version", "video"] = "version"

    @model_validator(mode="after")
    def _consistent(self) -> Self:
        if (self.width is None) != (self.height is None):
            raise ValueError("Cần nhập cả chiều rộng và chiều cao.")
        if self.width and self.height and (self.width % 2 or self.height % 2):
            raise ValueError("Chiều rộng và chiều cao phải là số chẵn.")
        if self.fit == "background" and self.width and self.background_asset_id is None:
            raise ValueError("Hãy chọn tệp nền.")
        if len(self.segments) > 1:
            self.output = "video"
        return self


_VERTICAL: dict[str, Any] = {
    "width": 1080,
    "height": 1920,
    "fps": 30,
    "container": "mp4",
    "fit": "blur",
    "min_seconds": 4,
    "max_seconds": 60,
}
PRESETS: list[dict[str, Any]] = [
    {"id": "facebook_reels", "name": "Facebook Reels", **_VERTICAL},
    {"id": "youtube_shorts", "name": "YouTube Shorts", **_VERTICAL},
    {"id": "instagram_reels", "name": "Instagram Reels", **_VERTICAL},
    {"id": "tiktok", "name": "TikTok", **_VERTICAL},
    {"id": "custom", "name": "Tùy chỉnh"},
]
