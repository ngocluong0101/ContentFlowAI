"""Request and response models.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from datetime import date, datetime
from typing import Annotated, Any, Generic, Literal, TypeVar

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator

from app.core.time import UtcInput
from app.video_engine.spec import LogoOptions, ProcessSpec, Segment
from app.video_engine.subtitles import SubtitleSegment, SubtitleStyle

T = TypeVar("T")
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
Token = Annotated[str, StringConstraints(strip_whitespace=True, min_length=20, max_length=2000)]


class Out(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Page(BaseModel, Generic[T]):
    items: list[T]
    total: int
    page: int
    page_size: int


# Videos


class MediaOut(Out):
    id: int
    size: int
    container: str
    duration: float
    width: int
    height: int
    aspect_ratio: str
    fps: float
    video_codec: str
    audio_codec: str
    sha256: str
    path: str
    created_at: datetime


class VersionOut(MediaOut):
    video_id: int
    kind: str
    label: str


class VideoOut(MediaOut):
    name: str
    original_filename: str
    folder: str
    tags: list[str]
    status: str
    has_thumbnail: bool
    parent_video_id: int | None
    version_count: int
    updated_at: datetime


class VideoDetail(VideoOut):
    versions: list[VersionOut]
    segments: list[SubtitleSegment]
    subtitle_style: SubtitleStyle
    transcript_language: str


class VideoUpdate(Input):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)] | None = None
    folder: Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)] | None = None
    tags: list[Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=50)]] | None = Field(
        default=None, max_length=30
    )


class BulkVideoUpdate(Input):
    ids: list[int] = Field(min_length=1, max_length=200)
    folder: Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)] | None = None
    add_tags: list[Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=50)]] = []


class Ids(Input):
    ids: list[int] = Field(min_length=1, max_length=200)


class ThumbnailIn(Input):
    at: float = Field(ge=0)


class SubtitlesIn(Input):
    segments: list[SubtitleSegment] = Field(max_length=5000)
    style: SubtitleStyle | None = None


class SrtIn(Input):
    text: str = Field(max_length=2_000_000)


class TranscribeIn(Input):
    language: str = Field(default="", pattern=r"^[a-z]{0,3}$")


class TaskOut(Out):
    id: int
    kind: str
    video_id: int | None
    status: str
    progress: float
    message: str
    error: str
    result: dict[str, Any]
    cancel_requested: bool
    attempts: int
    created_at: datetime
    started_at: datetime | None
    finished_at: datetime | None


class AssetOut(Out):
    id: int
    name: str
    kind: str
    size: int
    created_at: datetime


# Clips


ClipKind = Literal["", "intro", "tutorial", "comparison", "pros", "cons", "review"]


class ClipDraft(Input):
    title: str = Field(default="", max_length=300)
    hook: str = Field(default="", max_length=2000)
    caption: str = Field(default="", max_length=20_000)
    cta: str = Field(default="", max_length=2000)


class ClipIn(Input):
    name: Name
    kind: ClipKind = ""
    ranges: list[Segment] = Field(min_length=1, max_length=50)
    # None uses the recipe of a vertical Reels clip.
    recipe: ProcessSpec | None = None
    brand_kit_id: int | None = None
    draft: ClipDraft = Field(default_factory=ClipDraft)
    product_ids: list[int] = Field(default=[], max_length=20)
    source: Literal["manual", "detected", "ai"] = "manual"
    reason: str = Field(default="", max_length=2000)


class ClipsIn(Input):
    clips: list[ClipIn] = Field(min_length=1, max_length=50)


class ClipUpdate(Input):
    name: Name | None = None
    kind: ClipKind | None = None
    ranges: list[Segment] | None = Field(default=None, min_length=1, max_length=50)
    recipe: ProcessSpec | None = None
    brand_kit_id: int | None = None
    draft: ClipDraft | None = None
    product_ids: list[int] | None = Field(default=None, max_length=20)


class ClipOut(Out):
    id: int
    video_id: int
    name: str
    kind: str
    ranges: list[Segment]
    recipe: dict[str, Any]
    brand_kit_id: int | None
    draft: ClipDraft
    product_ids: list[int]
    source: str
    reason: str
    revision: int
    # draft, queued, running, failed, cancelled, outdated or succeeded
    status: str
    progress: float
    error: str
    task_id: int | None
    output_video_id: int | None


class SplitIn(Input):
    # Seconds of the source video.
    at: float = Field(gt=0)


class ClipAnswerIn(Input):
    text: str = Field(min_length=1, max_length=200_000)


class BrandKitIn(Input):
    name: Name
    color: str = Field(default="#FFFFFF", pattern=r"^#[0-9a-fA-F]{6}$")
    logo_asset_id: int | None = None
    logo_options: LogoOptions = Field(default_factory=LogoOptions)
    subtitle_style: SubtitleStyle = Field(default_factory=SubtitleStyle)
    intro_asset_id: int | None = None
    outro_asset_id: int | None = None
    cta: str = Field(default="", max_length=2000)
    language: str = Field(default="", max_length=20)
    tone: str = Field(default="", max_length=300)
    account_ids: list[int] = Field(default=[], max_length=50)


class BrandKitOut(BrandKitIn):
    model_config = ConfigDict(from_attributes=True)

    id: int


# Content


class YouTubeOptions(Input):
    """Only fields documented for videos.insert. `made_for_kids` stays null until the user answers."""

    tags: list[Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]] = Field(
        default=[], max_length=100
    )
    category_id: str = Field(default="22", pattern=r"^\d{1,4}$")
    language: str = Field(default="vi", pattern=r"^([A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*)?$")
    privacy: Literal["private", "unlisted", "public"] = "private"
    made_for_kids: bool | None = None
    paid_promotion: bool = False
    synthetic_media: bool = False
    notify_subscribers: bool = False
    links_in_description: bool = False


class PageOverride(Input):
    title: str = Field(default="", max_length=300)
    caption: str = Field(default="", max_length=20000)
    hashtags: list[str] = Field(default=[], max_length=60)
    # A rendered version for this account only. None uses the version chosen for the content.
    version_id: int | None = None
    youtube: YouTubeOptions | None = None


class Chapter(Input):
    at: float = Field(ge=0)
    title: str = Field(default="", max_length=200)


class SeoIn(Input):
    """Search preparation. Nothing here is published unless the user copies it into the post."""

    main_keyword: str = Field(default="", max_length=200)
    secondary_keywords: list[Annotated[str, StringConstraints(max_length=200)]] = Field(default=[], max_length=30)
    chapters: list[Chapter] = Field(default=[], max_length=100)


class SeoPlan(SeoIn):
    title_variants: list[Annotated[str, StringConstraints(max_length=300)]] = Field(default=[], max_length=20)
    thumbnail_text: str = Field(default="", max_length=200)


class ContentUpdate(Input):
    seo: SeoPlan | None = None
    version_id: int | None = None
    title: str | None = Field(default=None, max_length=300)
    caption: str | None = Field(default=None, max_length=20000)
    description: str | None = Field(default=None, max_length=20000)
    hashtags: list[str] | None = Field(default=None, max_length=60)
    keywords: list[str] | None = Field(default=None, max_length=100)
    hook: str | None = Field(default=None, max_length=2000)
    cta: str | None = Field(default=None, max_length=2000)
    link: str | None = Field(default=None, max_length=1000)
    topic: str | None = Field(default=None, max_length=500)
    audience: str | None = Field(default=None, max_length=500)
    language: str | None = Field(default=None, max_length=20)
    tone: str | None = Field(default=None, max_length=300)
    extra_content: str | None = Field(default=None, max_length=50000)
    custom_instruction: str | None = Field(default=None, max_length=10000)
    notes: str | None = Field(default=None, max_length=50000)
    rights_info: str | None = Field(default=None, max_length=5000)
    is_ai_generated: bool | None = None
    target_account_ids: list[int] | None = Field(default=None, max_length=50)
    page_overrides: dict[Annotated[str, StringConstraints(pattern=r"^\d+$")], PageOverride] | None = None
    prompt_template_id: int | None = None
    product_ids: list[int] | None = Field(default=None, max_length=20)
    affiliate_placement: Literal["none", "caption", "comment", "both"] | None = None
    disclosure_text: str | None = Field(default=None, max_length=1000)
    needs_product_tag: bool | None = None
    needs_paid_partnership: bool | None = None

    @field_validator("link")
    @classmethod
    def _link(cls, value: str | None) -> str | None:
        if value and not value.strip().lower().startswith(("http://", "https://")):
            raise ValueError("Liên kết phải bắt đầu bằng http:// hoặc https://.")
        return value.strip() if value else value


class SnapshotOut(Out):
    id: int
    revision: int
    version_id: int
    created_at: datetime


class PostPreview(BaseModel):
    account_id: int | None
    page_name: str
    platform: str = "facebook"
    title: str
    text: str
    issues: list[dict[str, str]] = []


class ContentOut(Out):
    id: int
    video_id: int
    version_id: int
    status: str
    revision: int
    title: str
    caption: str
    description: str
    hashtags: list[str]
    keywords: list[str]
    hook: str
    cta: str
    link: str
    topic: str
    audience: str
    language: str
    tone: str
    extra_content: str
    custom_instruction: str
    notes: str
    rights_info: str
    is_ai_generated: bool
    target_account_ids: list[int]
    page_overrides: dict[str, PageOverride]
    seo: SeoPlan
    prompt_template_id: int | None
    affiliate_placement: str
    disclosure_text: str
    needs_product_tag: bool
    needs_paid_partnership: bool
    updated_at: datetime
    # Filled by the API layer.
    snapshot: SnapshotOut | None = None
    previews: list[PostPreview] = []
    product_ids: list[int] = []
    comment_preview: str = ""
    issues: list[dict[str, str]] = []


class ContentStatusIn(Input):
    status: Literal["editing", "draft", "awaiting_approval"]


class ApproveIn(Input):
    revision: int


class ContextIn(Input):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)]
    kind: Literal["manual", "chatgpt", "claude", "gemini", "script", "product", "transcript", "file"] = "manual"
    content: str = Field(min_length=1, max_length=500_000)
    scope: Literal["library", "video", "page"] = "library"
    video_id: int | None = None
    account_id: int | None = None


class ContextOut(Out):
    id: int
    name: str
    kind: str
    content: str
    scope: str
    video_id: int | None
    account_id: int | None
    updated_at: datetime


# Prompts and AI


class PromptIn(Input):
    name: Name
    category: str
    description: str = Field(default="", max_length=500)
    body: str = Field(min_length=1, max_length=50_000)
    required_variables: list[str] = []


class PromptUpdate(Input):
    name: Name | None = None
    category: str | None = None
    description: str | None = Field(default=None, max_length=500)
    body: str | None = Field(default=None, min_length=1, max_length=50_000)
    required_variables: list[str] | None = None
    note: str = Field(default="", max_length=300)
    is_favorite: bool | None = None
    account_id: int | None = None
    video_id: int | None = None


class PromptVersionOut(Out):
    version: int
    body: str
    required_variables: list[str]
    note: str
    created_at: datetime


class PromptOut(Out):
    id: int
    name: str
    category: str
    description: str
    is_favorite: bool
    is_builtin: bool
    current_version: int
    account_id: int | None
    video_id: int | None
    body: str
    required_variables: list[str]
    variables: list[str]
    updated_at: datetime


class PromptImport(Input):
    format: Literal["contentflow-prompts/1"]
    prompts: list[PromptIn] = Field(min_length=1, max_length=500)


class RenderIn(Input):
    template_id: int | None = None
    body: str | None = Field(default=None, max_length=50_000)
    video_id: int | None = None
    account_id: int | None = None
    context_ids: list[int] = Field(default=[], max_length=50)
    product_ids: list[int] = Field(default=[], max_length=20)
    variables: dict[str, str] = {}


class RenderOut(Out):
    text: str
    used: list[str]
    missing_required: list[str]
    missing_optional: list[str]
    unknown: list[str]


class ChatTurn(Input):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=200_000)


class GenerateIn(Input):
    prompt: str = Field(min_length=1, max_length=200_000)
    model: str = Field(default="", max_length=200)
    system: str | None = Field(default=None, max_length=20_000)
    temperature: float | None = Field(default=None, ge=0, le=2)
    json_output: bool = False
    history: list[ChatTurn] = Field(default=[], max_length=40)
    conversation: str = Field(default="", pattern=r"^[\w-]{0,40}$")
    video_id: int | None = None
    template_id: int | None = None
    # Off for prompts that hold viewers' comments, which must not stay on disk.
    keep: bool = True


class ParseIn(Input):
    text: str = Field(min_length=1, max_length=200_000)


class ParseOut(Out):
    format: str
    fields: dict[str, Any]
    warnings: list[str]
    json_error: str


class RunOut(Out):
    id: int
    template_id: int | None
    template_version: int | None
    video_id: int | None
    mode: str
    conversation: str
    model: str
    temperature: float | None
    prompt: str
    result: str
    status: str
    error: str
    created_at: datetime


class RunIn(Input):
    """Records what the user did in External AI Mode."""

    prompt: str = Field(min_length=1, max_length=200_000)
    result: str = Field(default="", max_length=200_000)
    video_id: int | None = None
    template_id: int | None = None


# Accounts and publishing


class ConnectIn(Input):
    token: Token
    token_type: Literal["page", "user"] = "page"
    page_ids: list[str] = Field(default=[], max_length=50)


class DiscoverIn(Input):
    token: Token


class DiscoveredPage(Out):
    id: str
    name: str
    avatar_url: str
    tasks: list[str]
    has_token: bool


class ChannelDefaults(Input):
    """Starting values for a new YouTube post. The question about children is never answered in advance."""

    privacy: Literal["private", "unlisted", "public"] = "private"
    category_id: str = Field(default="22", pattern=r"^\d{1,4}$")
    language: str = Field(default="vi", pattern=r"^([A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*)?$")


class PostingPreferences(Input):
    caption_style: str = Field(default="", max_length=2000)
    default_playlist_id: str = Field(default="", max_length=100)
    youtube: ChannelDefaults = ChannelDefaults()
    default_hashtags: list[str] = Field(default=[], max_length=30)
    default_cta: str = Field(default="", max_length=2000)


class AccountUpdate(Input):
    page_context: str | None = Field(default=None, max_length=50_000)
    preferences: PostingPreferences | None = None
    is_default: bool | None = None


class AccountOut(Out):
    id: int
    platform: str
    external_id: str
    name: str
    handle: str
    avatar_url: str
    status: str
    token_hint: str
    token_expires_at: datetime | None
    token_checked_at: datetime | None
    permissions: list[str] | None
    missing_permissions: list[str]
    last_error: str
    page_context: str
    preferences: PostingPreferences
    is_default: bool


class JobIn(Input):
    content_id: int
    account_id: int
    mode: Literal["schedule", "native", "draft"] = "schedule"
    scheduled_at: UtcInput | None = None
    allow_repost: bool = False


class BulkJobsIn(Input):
    items: list[JobIn] = Field(min_length=1, max_length=100)
    confirm: Literal[True]


class PreflightIn(Input):
    content_id: int
    account_id: int
    scheduled_at: UtcInput | None = None
    allow_repost: bool = False
    native: bool = False


class ClientConfigIn(Input):
    """Content of the JSON file downloaded from Google Cloud."""

    config: str = Field(min_length=10, max_length=20_000)


class FlowIn(Input):
    # Also ask for the permission to change or remove a schedule that is already on YouTube.
    manage: bool = False
    extras: list[Literal["manage", "engage", "analytics", "revenue"]] = Field(default=[], max_length=4)
    account_id: int | None = None


class FlowConfirmIn(Input):
    channel_id: str = Field(max_length=100)


class RemoteScheduleIn(Input):
    scheduled_at: UtcInput
    confirm: Literal[True]


class ConfirmIn(Input):
    confirm: Literal[True]


class LinkVideoIn(Input):
    url: str = Field(min_length=10, max_length=500)


class ManualPostIn(Input):
    platform: Literal["facebook", "youtube", "instagram", "tiktok"]
    url: str = Field(min_length=10, max_length=1000)
    page_name: str = Field(default="", max_length=300)
    title: str = Field(default="", max_length=300)
    video_id: int | None = None
    published_at: UtcInput


class PublishNowIn(Input):
    content_id: int
    account_ids: list[int] = Field(min_length=1, max_length=50)
    # The UI sends this only from the confirmation dialog.
    confirm: Literal[True]
    allow_repost: bool = False


class RescheduleIn(Input):
    scheduled_at: UtcInput
    allow_repost: bool = False


class DuplicateIn(Input):
    scheduled_at: UtcInput | None = None


class JobOut(Out):
    id: int
    platform: str
    account_id: int
    content_id: int
    snapshot_id: int | None
    status: str
    stage: str
    mode: str
    scheduled_at: datetime | None
    next_attempt_at: datetime | None
    attempts: int
    progress: float
    cancel_requested: bool
    paused: bool
    error_code: str
    error: str
    published_at: datetime | None
    permalink: str
    visibility: str
    remote_video_id: str | None
    comment_status: str
    comment_error: str
    manual_status: str
    created_at: datetime
    updated_at: datetime
    # Filled by the API layer.
    page_name: str = ""
    video_id: int = 0
    title: str = ""


class AttemptOut(Out):
    id: int
    number: int
    outcome: str
    stage: str
    error_code: str
    error: str
    responses: list[Any]
    created_at: datetime
    finished_at: datetime | None


class HistoryOut(Out):
    id: int
    job_id: int | None
    account_id: int | None
    video_id: int | None
    platform: str
    page_name: str
    title: str
    text: str
    remote_video_id: str
    post_id: str
    permalink: str
    published_at: datetime
    source: str
    visibility: str
    response: dict[str, Any]


class CommentRetryIn(Input):
    # True after the user looked at the post and saw no comment.
    checked: bool = False


class DoneIn(Input):
    done: bool


# Affiliate

Network = Literal["shopee", "lazada", "tiktok_shop", "other"]


class ProductIn(Input):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]
    category: Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)] = ""
    network: Network = "shopee"
    external_id: Annotated[str, StringConstraints(strip_whitespace=True, max_length=100)] = ""
    price_vnd: int | None = Field(default=None, ge=0, le=10**12)
    commission_rate: float | None = Field(default=None, ge=0, le=100)
    description: str = Field(default="", max_length=20_000)
    benefits: str = Field(default="", max_length=20_000)
    target_audience: str = Field(default="", max_length=500)
    image_url: str = Field(default="", max_length=4000)
    image_asset_id: int | None = None
    product_url: str = Field(default="", max_length=4000)
    affiliate_url: str = Field(default="", max_length=4000)
    notes: str = Field(default="", max_length=20_000)
    price_checked_at: UtcInput | None = None
    commission_source: str = Field(default="", max_length=300)
    market: Literal["", "vn", "global"] = ""
    selling_points: str = Field(default="", max_length=20_000)
    verified_claims: str = Field(default="", max_length=20_000)
    is_active: bool = True


class ProductOut(Out):
    id: int
    name: str
    category: str
    network: str
    external_id: str
    price_vnd: int | None
    commission_rate: float | None
    description: str
    benefits: str
    target_audience: str
    image_url: str
    image_asset_id: int | None
    product_url: str
    affiliate_url: str
    notes: str
    price_checked_at: datetime | None
    commission_source: str
    market: str
    selling_points: str
    verified_claims: str
    is_active: bool
    updated_at: datetime
    video_count: int = 0


class ProductImportIn(Input):
    upload_id: str
    mapping: dict[str, str]
    network: Network = "shopee"
    update_existing: bool = False


Currency = Literal["VND", "USD", "EUR", "GBP", "SGD", "MYR", "THB", "PHP", "IDR", "JPY"]
RecordStatus = Literal["pending", "completed", "paid", "cancelled", "unknown"]


class ReportImportIn(Input):
    upload_id: str
    filename: str = Field(max_length=300)
    kind: Literal["orders", "clicks"]
    network: Network = "shopee"
    mapping: dict[str, str]
    currency: Currency = "VND"
    status_map: dict[Annotated[str, StringConstraints(max_length=100)], RecordStatus] = Field(
        default_factory=dict, max_length=50
    )


class ReportOut(Out):
    id: int
    kind: str
    network: str
    filename: str
    row_count: int
    skipped: int
    rejected: list[dict[str, Any]]
    currency: str
    reverted_at: datetime | None
    created_at: datetime
    # Rows of this batch that still count, i.e. no newer file replaced them. Filled by the API layer.
    current_rows: int = 0


class LogOut(Out):
    id: int
    level: str
    source: str
    message: str
    details: dict[str, Any]
    created_at: datetime


class WhisperDownloadIn(Input):
    model: Literal["tiny", "base", "small", "medium", "large-v3"]
    confirm: Literal[True]


# Tracking links and revenue


class TrackingLinkIn(Input):
    network: Network = "shopee"
    label: Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)] = ""
    url: str = Field(min_length=1, max_length=4000)
    sub_id: str = Field(default="", max_length=300)
    product_id: int | None = None
    video_id: int | None = None
    account_id: int | None = None
    campaign_id: str = Field(default="", max_length=40)
    status: Literal["active", "archived"] = "active"
    starts_at: UtcInput | None = None
    ends_at: UtcInput | None = None


class TrackingLinkOut(Out):
    id: int
    network: str
    label: str
    url: str
    sub_id: str
    product_id: int | None
    video_id: int | None
    account_id: int | None
    campaign_id: str
    status: str
    starts_at: datetime | None
    ends_at: datetime | None
    created_at: datetime
    # Filled by the API layer.
    product_name: str = ""
    video_name: str = ""
    page_name: str = ""
    published: int = 0
    warnings: list[str] = []


class AttributionIn(Input):
    row_key: Annotated[str, StringConstraints(pattern=r"^[0-9a-f]{64}$")]
    link_id: int | None
    note: str = Field(default="", max_length=1000)


# Management centers

RemoteId = Annotated[str, StringConstraints(pattern=r"^[\w.-]{1,200}$")]


class PostCampaignIn(Input):
    campaign_id: str = Field(default="", max_length=40)


class SeoCheckIn(SeoIn):
    title: str = Field(default="", max_length=300)
    description: str = Field(default="", max_length=20_000)
    tags: list[str] = Field(default=[], max_length=100)
    duration: float | None = Field(default=None, ge=0)


class TrackIn(Input):
    """SRT or VTT text, or the subtitles of a library video when `text` is empty."""

    video_id: int | None = None
    text: str = Field(default="", max_length=2_000_000)


class CommentMarkIn(Input):
    comment_id: RemoteId
    state: Literal["open", "handled", "replied"]


class ReplyPromptIn(Input):
    text: str = Field(min_length=1, max_length=10_000)
    video_id: int | None = None


class ReplyIn(Input):
    comment_id: RemoteId
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=5000)]
    confirm: Literal[True]
    # The user looked at the platform after an earlier attempt with an unknown result.
    checked: bool = False


class PlaylistIn(Input):
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=150)]
    description: str = Field(default="", max_length=5000)
    privacy: Literal["private", "unlisted", "public"] = "private"
    confirm: Literal[True]
    checked: bool = False


class PlaylistAddIn(Input):
    video_id: RemoteId
    playlist_id: RemoteId
    playlist_title: str = Field(default="", max_length=300)
    confirm: Literal[True]


class CaptionIn(TrackIn):
    remote_id: RemoteId
    language: str = Field(pattern=r"^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$")
    name: str = Field(default="", max_length=150)
    confirm: Literal[True]
    checked: bool = False


class RemoteThumbnailIn(Input):
    remote_id: RemoteId
    asset_id: int
    confirm: Literal[True]


class ActionOut(Out):
    id: int
    account_id: int
    kind: str
    target_id: str
    params: dict[str, Any]
    status: str
    remote_id: str
    error: str
    created_at: datetime


# Research and planning

Ids50 = Annotated[list[int], Field(max_length=50)]
Language = Annotated[str, StringConstraints(strip_whitespace=True, max_length=20)]


class NicheIn(Input):
    name: Name
    market: Literal["vn", "global"] = "vn"
    language: Language = "vi"
    audience: str = Field(default="", max_length=5000)
    pillars: list[Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)]] = Field(
        default=[], max_length=20
    )
    goal: str = Field(default="", max_length=5000)
    needs: str = Field(default="", max_length=5000)
    product_ids: Ids50 = []
    account_ids: Ids50 = []
    notes: str = Field(default="", max_length=50_000)


class NicheOut(NicheIn):
    model_config = ConfigDict(from_attributes=True)

    id: int
    updated_at: datetime


class ReferenceIn(Input):
    niche_id: int | None = None
    kind: Literal["page", "channel", "video", "other"] = "video"
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)]
    url: str = Field(default="", max_length=2000)
    hook: str = Field(default="", max_length=5000)
    format: str = Field(default="", max_length=300)
    topic: str = Field(default="", max_length=500)
    cta: str = Field(default="", max_length=2000)
    lesson: str = Field(default="", max_length=20_000)
    notes: str = Field(default="", max_length=50_000)
    tags: list[Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=50)]] = Field(
        default=[], max_length=30
    )
    source: Annotated[str, StringConstraints(strip_whitespace=True, max_length=50)] = "manual"

    @field_validator("url")
    @classmethod
    def _url(cls, value: str) -> str:
        value = value.strip()
        if value and not value.lower().startswith(("http://", "https://")):
            raise ValueError("Liên kết phải bắt đầu bằng http:// hoặc https://.")
        return value


class ReferenceOut(ReferenceIn):
    model_config = ConfigDict(from_attributes=True)

    id: int
    created_at: datetime


class IdeaFields(Input):
    topic: str = Field(default="", max_length=500)
    hook: str = Field(default="", max_length=2000)
    format: str = Field(default="", max_length=300)
    script: str = Field(default="", max_length=50_000)
    notes: str = Field(default="", max_length=50_000)
    source: Annotated[str, StringConstraints(strip_whitespace=True, max_length=50)] = "manual"
    platform: Literal["", "facebook", "youtube_shorts", "youtube_long"] = ""
    account_id: int | None = None
    niche_id: int | None = None
    product_ids: Ids50 = []
    campaign_id: str = Field(default="", max_length=40)
    series: Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)] = ""
    episode: int | None = Field(default=None, ge=1, le=1000)
    priority: Literal["low", "normal", "high"] = "normal"
    stage: Literal["idea", "research", "script", "media_ready", "editing"] = "idea"
    planned_on: date | None = None
    deadline: date | None = None


class IdeaIn(IdeaFields):
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)]


class IdeasIn(Input):
    items: list[IdeaIn] = Field(min_length=1, max_length=100)


class IdeaUpdate(IdeaFields):
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)] | None = None
    archived: bool | None = None


class IdeaVideoIn(Input):
    video_id: int | None = None
    copy_text: bool = False


class PlanIn(Input):
    start: date
    days: Literal[7, 14, 30] = 7
    # 0 is Monday.
    weekdays: list[Annotated[int, Field(ge=0, le=6)]] = Field(default=[0, 1, 2, 3, 4, 5, 6], min_length=1, max_length=7)
    per_day: int = Field(default=1, ge=1, le=10)
    idea_ids: list[int] = Field(default=[], max_length=500)


class PlanItem(Input):
    idea_id: int
    planned_on: date


class PlanApplyIn(Input):
    items: list[PlanItem] = Field(min_length=1, max_length=500)


class TaskPromptIn(Input):
    video_id: int | None = None
    account_id: int | None = None
    niche_id: int | None = None
    idea_id: int | None = None
    product_ids: Ids50 = []
    wish: str = Field(default="", max_length=10_000)
    language: Language = "vi"
    count: int = Field(default=5, ge=1, le=30)


class TaskAnswerIn(Input):
    text: str = Field(min_length=1, max_length=200_000)
    video_id: int | None = None


# Automation, experiments and this computer

AutomationAction = Literal["continue", "skip", "retry", "cancel", "answer", "ask_again"]


class AutomationIn(Input):
    template: str = Field(max_length=30)
    name: str = Field(default="", max_length=200)
    # Steps switched off for this run. Gates cannot be.
    off: list[Annotated[str, Field(max_length=30)]] = Field(default=[], max_length=20)
    video_id: int | None = None
    product_ids: Ids50 = []
    account_ids: Ids50 = []
    niche_id: int | None = None
    brand_kit_id: int | None = None
    youtube_preset: Literal["youtube_shorts", "youtube_long"] = "youtube_shorts"
    seconds: int = Field(default=30, ge=5, le=600)
    count: int = Field(default=5, ge=1, le=20)
    # Ask the AI for the cuts instead of using pauses and scene changes.
    ai_clips: bool = False
    language: Language = "vi"
    spoken_language: str = Field(default="", pattern=r"^[a-z]{0,3}$")
    wish: str = Field(default="", max_length=2000)
    retries: int = Field(default=1, ge=0, le=3)


class AutomationActIn(Input):
    # The step the user was looking at, so a late click cannot decide about another one.
    step: str = Field(default="", max_length=30)
    picks: list[int] = Field(default=[], max_length=100)
    item: str = Field(default="", max_length=100)
    text: str = Field(default="", max_length=200_000)


class ExperimentArm(Input):
    label: str = Field(min_length=1, max_length=200)
    note: str = Field(default="", max_length=2000)
    history_ids: list[int] = Field(default=[], max_length=100)
    value: float | None = None


class ExperimentIn(Input):
    name: str = Field(min_length=1, max_length=200)
    hypothesis: str = Field(default="", max_length=5000)
    variable: Literal["hook", "format", "duration", "time", "audience", "other"] = "hook"
    audience: str = Field(default="", max_length=500)
    campaign_id: str = Field(default="", max_length=40)
    platform: Literal["facebook", "youtube"] = "facebook"
    metric: str = Field(default="views", max_length=40)
    window: Literal["24h", "72h", "7d"] = "72h"
    success: str = Field(default="", max_length=2000)
    review_on: date | None = None
    arms: list[ExperimentArm] = Field(min_length=2, max_length=6)
    status: Literal["planned", "running", "done"] = "planned"
    conclusion: str = Field(default="", max_length=10_000)


class AutostartIn(Input):
    enabled: bool
