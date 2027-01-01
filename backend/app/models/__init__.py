"""Database schema.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from app.models.affiliate import (
    AffiliateProduct,
    AffiliateRecord,
    AffiliateReport,
    AttributionDecision,
    PublicationLink,
    TrackingLink,
    VideoProduct,
)
from app.models.base import Base
from app.models.channel import HandledComment, PlatformAction, PlatformPost
from app.models.clip import BrandKit, Clip
from app.models.content import ApprovalSnapshot, ContentContext, ContentProject
from app.models.operations import AutomationRun, Experiment
from app.models.prompt import PromptRun, PromptTemplate, PromptVersion
from app.models.publishing import (
    AnalyticsSnapshot,
    ApiUsage,
    PublishHistory,
    PublishingAttempt,
    PublishingJob,
    SocialAccount,
)
from app.models.research import Idea, Niche, Reference
from app.models.system import AppSetting, SystemLog, WorkerHeartbeat
from app.models.video import MediaAsset, ProcessingTask, Video, VideoMetadata, VideoVersion

__all__ = [
    "AffiliateProduct",
    "AffiliateRecord",
    "AffiliateReport",
    "AnalyticsSnapshot",
    "ApiUsage",
    "AppSetting",
    "ApprovalSnapshot",
    "AttributionDecision",
    "AutomationRun",
    "Base",
    "BrandKit",
    "Clip",
    "ContentContext",
    "ContentProject",
    "Experiment",
    "HandledComment",
    "Idea",
    "MediaAsset",
    "Niche",
    "PlatformAction",
    "PlatformPost",
    "ProcessingTask",
    "PromptRun",
    "PromptTemplate",
    "PromptVersion",
    "PublicationLink",
    "PublishHistory",
    "PublishingAttempt",
    "PublishingJob",
    "Reference",
    "SocialAccount",
    "SystemLog",
    "TrackingLink",
    "Video",
    "VideoMetadata",
    "VideoProduct",
    "VideoVersion",
    "WorkerHeartbeat",
]
