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


class LogoOptions(BaseModel):
    position: Literal["top_left", "top_right", "bottom_left", "bottom_right"] = "top_right"
    width_percent: float = Field(default=18, ge=2, le=100)
    opacity: float = Field(default=1, ge=0.05, le=1)
    margin: int = Field(default=40, ge=0, le=1000)


class Logo(LogoOptions):
    asset_id: int


class TextOverlay(BaseModel):
    """Words on top of the picture. Times count from the start of the finished clip, without the intro."""

    text: str = Field(min_length=1, max_length=200)
    start: float = Field(default=0, ge=0)
    # Empty keeps the text until the end.
    end: float | None = Field(default=None, gt=0)
    position: Literal["top", "middle", "bottom"] = "top"
    size: int = Field(default=84, ge=10, le=300)
    color: str = Field(default="#FFFFFF", pattern=r"^#[0-9a-fA-F]{6}$")
    background: bool = False

    @model_validator(mode="after")
    def _ordered(self) -> Self:
        if self.end is not None and self.end <= self.start:
            raise ValueError("Chữ trên hình phải kết thúc sau khi bắt đầu.")
        return self


class ProcessSpec(BaseModel):
    preset: str = "custom"
    label: str = Field(default="", max_length=200)
    segments: list[Segment] = Field(default_factory=list, max_length=50)
    # Several segments become one file in the given order, instead of one file each.
    join: bool = False
    speed: float = Field(default=1, ge=0.5, le=2)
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
    volume: float = Field(default=1, ge=0, le=3)
    fade_in: float = Field(default=0, ge=0, le=5)
    fade_out: float = Field(default=0, ge=0, le=5)
    texts: list[TextOverlay] = Field(default_factory=list, max_length=20)
    intro_asset_id: int | None = None
    outro_asset_id: int | None = None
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
        if len(self.segments) > 1 and not self.join:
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
    {
        "id": "youtube_long",
        "name": "YouTube video dài 16:9",
        "width": 1920,
        "height": 1080,
        "fps": 30,
        "container": "mp4",
        "fit": "blur",
    },
    {"id": "custom", "name": "Tùy chỉnh"},
]
