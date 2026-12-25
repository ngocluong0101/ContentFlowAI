"""Starter prompts, inserted once into an empty library.

@author: Ngoc Luong <ngocluongg0101@gmail.com>
"""

from sqlalchemy.orm import Session

from app.models import AppSetting
from app.services.prompts import create_template

_CONTEXT = """
Thông tin video:
- Tiêu đề hiện tại: {{video_title}}
- Thời lượng: {{video_duration}}
- Chủ đề: {{topic}}
- Đối tượng: {{audience}}
- Giọng điệu: {{tone}}
- Nền tảng: {{platform}}

Transcript:
{{video_transcript}}

Ngữ cảnh Page:
{{page_context}}

Ngữ cảnh bổ sung:
{{external_context}}

Yêu cầu riêng: {{custom_instruction}}
"""
_RULES = """
Ràng buộc:
- Viết bằng {{language}}, tự nhiên, đúng chính tả.
- Chỉ dùng thông tin có trong dữ liệu trên. Không bịa số liệu, không hứa hẹn kết quả.
"""

STARTERS: list[tuple[str, str, str, str, list[str]]] = [
    (
        "Bộ nội dung Facebook đầy đủ",
        "caption",
        "Tạo tiêu đề, caption, hashtag, hook và CTA dưới dạng JSON để dán lại vào ứng dụng.",
        "Bạn là người viết nội dung cho Facebook Reels. Hãy viết bộ nội dung cho video dưới đây.\n"
        + _CONTEXT
        + _RULES
        + """- Tiêu đề dưới 80 ký tự. Caption 2 đến 4 câu. 3 đến 6 hashtag sát nội dung.

Chỉ trả về một đối tượng JSON, không thêm lời giải thích:
{"title": "", "caption": "", "hashtags": ["#..."], "hook": "", "cta": "", "language": "vi", "keywords": [""]}""",
        ["topic"],
    ),
    (
        "5 tiêu đề video",
        "title",
        "Năm phương án tiêu đề ngắn, khác góc nhìn.",
        "Hãy viết 5 tiêu đề cho video dưới đây, mỗi tiêu đề một góc nhìn khác nhau, dưới 80 ký tự.\n"
        + _CONTEXT
        + _RULES
        + "- Không giật gân sai sự thật.\n\nTrả về danh sách đánh số.",
        ["topic"],
    ),
    (
        "Hashtag theo chủ đề",
        "hashtag",
        "Hashtag phổ biến và hashtag ngách.",
        "Đề xuất 8 hashtag cho video về {{topic}} trên {{platform}}, dành cho {{audience}}.\n"
        "Trộn hashtag rộng và hashtag ngách, không dùng hashtag không liên quan.\n\n"
        'Chỉ trả về JSON: {"hashtags": ["#..."]}',
        ["topic"],
    ),
    (
        "Phân tích nội dung video",
        "video_analysis",
        "Tóm tắt thông điệp, điểm mạnh, điểm cần sửa từ transcript.",
        "Phân tích nội dung video dựa trên transcript.\n"
        + _CONTEXT
        + _RULES
        + "\nTrả lời theo các mục: Thông điệp chính, Điểm giữ chân người xem, "
        "Đoạn nên cắt bớt, Gợi ý chỉnh sửa.",
        ["video_transcript"],
    ),
    (
        "Kịch bản video ngắn",
        "script",
        "Kịch bản dưới 60 giây chia theo cảnh.",
        "Viết kịch bản video ngắn dưới 60 giây về {{topic}} cho {{audience}}, giọng điệu {{tone}}.\n\n"
        "Ngữ cảnh:\n{{external_context}}\n\nYêu cầu riêng: {{custom_instruction}}\n"
        + _RULES
        + "\nTrình bày thành bảng: Thời gian, Hình ảnh, Lời thoại, Chữ trên màn hình.",
        ["topic"],
    ),
    (
        "Hook 3 giây đầu",
        "hook",
        "Câu mở đầu giữ người xem.",
        "Viết 6 câu mở đầu cho 3 giây đầu của video về {{topic}}, dành cho {{audience}}.\n"
        "Mỗi câu dưới 15 từ, dùng các kiểu khác nhau: câu hỏi, con số có thật, tình huống, điều ít biết.\n"
        + _RULES
        + "\nTranscript:\n{{video_transcript}}",
        ["topic"],
    ),
    (
        "Lời kêu gọi hành động",
        "cta",
        "CTA nhẹ nhàng, không gây khó chịu.",
        "Viết 5 lời kêu gọi hành động cho video về {{topic}}. Mỗi câu dưới 20 từ, giọng {{tone}}, "
        "không ép buộc và không câu tương tác giả tạo.\n" + _RULES,
        ["topic"],
    ),
    (
        "Dịch caption",
        "translate",
        "Dịch caption hiện tại, giữ giọng điệu.",
        "Dịch nội dung sau sang ngôn ngữ được nêu ở phần yêu cầu riêng. Giữ giọng điệu, "
        "tên riêng và hashtag.\n\nNội dung:\n{{caption}}\n\nYêu cầu riêng: {{custom_instruction}}",
        ["caption", "custom_instruction"],
    ),
    (
        "Chân dung người xem",
        "audience",
        "Mô tả nhóm người xem phù hợp.",
        "Dựa vào ngữ cảnh Page và chủ đề {{topic}}, mô tả 2 đến 3 nhóm người xem phù hợp.\n\n"
        "Ngữ cảnh Page:\n{{page_context}}\n\nNgữ cảnh bổ sung:\n{{external_context}}\n"
        + _RULES
        + "\nVới mỗi nhóm nêu: nhu cầu, băn khoăn, kiểu nội dung nên thử. Ghi rõ đâu là suy đoán.",
        ["topic"],
    ),
    (
        "Gợi ý chủ đề tiếp theo",
        "topic",
        "10 ý tưởng video cho Page.",
        "Đề xuất 10 chủ đề video ngắn cho Page dựa trên ngữ cảnh sau.\n\nNgữ cảnh Page:\n{{page_context}}\n\n"
        "Ngữ cảnh bổ sung:\n{{external_context}}\n\nYêu cầu riêng: {{custom_instruction}}\n" + _RULES,
        [],
    ),
    (
        "Đọc số liệu hiệu suất",
        "performance",
        "Phân tích số liệu đã thu thập, không hứa hẹn tăng view.",
        "Phân tích số liệu các video đã đăng dưới đây.\n\n{{analytics_data}}\n\n"
        "Trả lời: video nào hiệu quả, chủ đề nào có tương tác tốt, khung giờ nào có kết quả tốt, "
        "nên thử nghiệm gì tiếp theo.\n"
        "Ràng buộc: chỉ dựa vào số liệu trên, nêu rõ cỡ mẫu nhỏ nếu có, "
        "không kết luận nhân quả, không cam kết tăng view.",
        ["analytics_data"],
    ),
]


_PRODUCT = """
Sản phẩm: {{product_name}}
Giá: {{product_price}}
Khách hàng mục tiêu: {{target_audience}}

Mô tả:
{{product_description}}

Lợi ích:
{{product_benefits}}
"""
_HONEST = """
Ràng buộc:
- Viết bằng {{language}}, tự nhiên như người dùng thật chia sẻ.
- Chỉ dùng thông tin sản phẩm ở trên. Thiếu thông tin nào thì bỏ qua, không tự thêm công dụng, số liệu hay đánh giá.
- Không khẳng định đã dùng sản phẩm nếu yêu cầu riêng không nói vậy. Không hứa hẹn quá mức.
- Không viết liên kết: ứng dụng tự chèn Affiliate Link và dòng thông báo tiếp thị liên kết.
"""
_AFFILIATE_REQUIRED = ["product_name"]
AFFILIATE_STARTERS: list[tuple[str, str, str, str, list[str]]] = [
    (
        "Affiliate: bộ nội dung quảng bá",
        "affiliate",
        "Tiêu đề, caption, hook, hashtag và CTA từ thông tin sản phẩm thật, dạng JSON.",
        "Viết bộ nội dung Facebook Reels giới thiệu sản phẩm dưới đây.\n"
        + _PRODUCT
        + "\nVề video: {{video_title}}. Giọng điệu: {{tone}}. Yêu cầu riêng: {{custom_instruction}}\n"
        + _HONEST
        + """
Chỉ trả về một đối tượng JSON, không thêm lời giải thích:
{"title": "", "caption": "", "hashtags": ["#..."], "hook": "", "cta": "", "language": "vi", "keywords": [""]}""",
        _AFFILIATE_REQUIRED,
    ),
    (
        "Affiliate: kịch bản review",
        "affiliate",
        "Kịch bản review dưới 60 giây, có cả điểm chưa phù hợp.",
        "Viết kịch bản video review dưới 60 giây cho sản phẩm dưới đây.\n"
        + _PRODUCT
        + "\nYêu cầu riêng: {{custom_instruction}}\n"
        + _HONEST
        + "\nCấu trúc: hook 3 giây, vấn đề, sản phẩm giải quyết thế nào, ai không nên mua, lời kết. "
        "Trình bày thành bảng: Thời gian, Hình ảnh, Lời thoại, Chữ trên màn hình.",
        _AFFILIATE_REQUIRED,
    ),
    (
        "Affiliate: hook, hashtag và CTA",
        "affiliate",
        "Nhiều phương án mở đầu và kêu gọi cho một sản phẩm.",
        "Cho sản phẩm dưới đây, viết 6 hook dưới 15 từ, 8 hashtag liên quan và 5 CTA nhẹ nhàng dưới 20 từ.\n"
        + _PRODUCT
        + _HONEST,
        _AFFILIATE_REQUIRED,
    ),
]


def seed_prompts(session: Session) -> int:
    """Each pack is added once. The marker keeps deleted starters deleted."""
    return _seed_pack(session, "seeded_prompts", STARTERS) + _seed_pack(
        session, "seeded_affiliate_prompts", AFFILIATE_STARTERS
    )


def _seed_pack(session: Session, marker: str, pack: list[tuple[str, str, str, str, list[str]]]) -> int:
    if session.get(AppSetting, marker):
        return 0
    for name, category, description, body, required in pack:
        create_template(
            session,
            name=name,
            category=category,
            description=description,
            body=body,
            required_variables=required,
            is_builtin=True,
            commit=False,
        )
    session.add(AppSetting(key=marker, value=True))
    session.commit()
    return len(pack)
