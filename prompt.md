
# VAI TRÒ

Bạn là Senior Full-stack Engineer, AI Engineer, Software Architect và UI/UX Designer có kinh nghiệm xây dựng ứng dụng quản lý nội dung, xử lý video và tích hợp Social Media API.

Nhiệm vụ của bạn là trực tiếp xây dựng một ứng dụng hoàn chỉnh có tên **ContentFlow AI – Personal Content Automation Studio**.

Không chỉ đưa ra hướng dẫn, kiến trúc hoặc code mẫu. Hãy trực tiếp tạo thư mục, source code, database, frontend, backend, cấu hình, tài liệu và kiểm thử trong workspace hiện tại.

# 1. MỤC TIÊU DỰ ÁN

Xây dựng công cụ cá nhân hỗ trợ quản lý, sản xuất, chỉnh sửa, lên lịch và tự động đăng video lên các nền tảng mạng xã hội.

Ứng dụng phục vụ duy nhất một người dùng cá nhân. Không xây dựng SaaS thương mại, không cần hệ thống thanh toán, không cần kiến trúc multi-tenant.

Thứ tự ưu tiên tích hợp:

1. Facebook Page và Facebook Reels.
2. YouTube Shorts.
3. Instagram Reels.
4. TikTok.

Trong phiên bản đầu tiên, ưu tiên hoàn thiện toàn bộ quy trình Facebook. Những nền tảng còn lại cần có kiến trúc adapter để dễ mở rộng nhưng không được giả lập rằng đã tích hợp thật.

Ứng dụng cần kết hợp giữa:

- Tự động hóa.
- Thao tác thủ công.
- AI chạy cục bộ.
- Nội dung do người dùng cung cấp.
- Prompt tùy chỉnh.
- Kết quả từ ChatGPT, Claude, Gemini và các công cụ AI bên ngoài.

Nguyên tắc quan trọng: người dùng luôn có thể can thiệp, sửa đổi và duyệt nội dung trước khi xuất bản.

# 2. YÊU CẦU CHUNG

- Local-first, ưu tiên hoạt động trên máy tính cá nhân.
- Ưu tiên công nghệ miễn phí và mã nguồn mở.
- Không bắt buộc bất kỳ API AI trả phí nào.
- Không sử dụng Streamlit hoặc Gradio làm giao diện chính.
- Không yêu cầu VPS trong phiên bản đầu tiên.
- Không yêu cầu GPU bắt buộc.
- Hỗ trợ Windows, ưu tiên trải nghiệm phát triển bằng VS Code.
- Giao diện mặc định bằng tiếng Việt, kiến trúc sẵn sàng hỗ trợ tiếng Anh.
- Code sạch, dễ bảo trì, dễ mở rộng.
- Không over-engineering.
- Không sử dụng microservices, Kafka hoặc Kubernetes.

# 3. TECH STACK

## Frontend

- React.
- TypeScript.
- Vite.
- Tailwind CSS.
- shadcn/ui.
- Lucide React.
- React Router.
- TanStack Query.
- React Hook Form.
- Zod.
- Recharts.
- FullCalendar hoặc thư viện lịch mã nguồn mở tương đương.
- Framer Motion hoặc Motion cho hiệu ứng giao diện nhẹ.

## Backend

- Python 3.11 trở lên.
- FastAPI.
- Pydantic.
- SQLAlchemy.
- Alembic.
- SQLite với WAL mode.
- HTTPX.
- APScheduler hoặc cơ chế lập lịch tương đương.
- Worker độc lập để xử lý các tác vụ nền.
- Pytest.

## Video Processing

- FFmpeg.
- FFprobe.
- Faster Whisper.
- OpenCV nếu cần.
- PySceneDetect nếu cần phân tích cảnh.

## AI Local

- Ollama.
- Qwen hoặc model mã nguồn mở phù hợp với cấu hình máy.
- Faster Whisper hỗ trợ CPU INT8.
- AI Provider Interface để có thể bổ sung model và API khác trong tương lai.

Mọi tính năng AI phải có phương án sử dụng thủ công nếu Ollama không được cài đặt hoặc không hoạt động.

# 4. THIẾT KẾ UI/UX

Thiết kế giao diện hiện đại, chuyên nghiệp như một ứng dụng quản lý nội dung thực tế nhưng phải có bản sắc riêng, không sao chép giao diện của một sản phẩm có sẵn.

Phong cách:

- Dark mode mặc định.
- Có Light mode.
- Sử dụng tông màu slate, zinc và indigo.
- Typography rõ ràng, sử dụng Inter hoặc font sans-serif phù hợp.
- Sidebar có thể thu gọn.
- Responsive.
- Hiệu ứng chuyển động nhẹ nhàng.
- Bố cục thông thoáng.
- Có skeleton loading.
- Toast notification.
- Tooltip.
- Empty state.
- Confirmation dialog.
- Error state.
- Progress indicator.
- Keyboard shortcuts cho thao tác thường dùng.

Không sử dụng emoji thay thế cho icon giao diện.

Không thêm nội dung giả, các biểu đồ trang trí không có ý nghĩa hoặc các nút không hoạt động.

## Sidebar

1. Tổng quan.
2. Thư viện video.
3. Studio nội dung.
4. AI Assistant.
5. Prompt Library.
6. Lịch đăng bài.
7. Hàng đợi xuất bản.
8. Tài khoản kết nối.
9. Lịch sử đăng bài.
10. Phân tích hiệu suất.
11. Nhật ký hệ thống.
12. Cài đặt.

# 5. DASHBOARD

Xây dựng Dashboard hiển thị:

- Tổng số video.
- Video đang xử lý.
- Video chờ duyệt.
- Video đã lên lịch.
- Video đã đăng thành công.
- Video đăng thất bại.
- Số Page Facebook đã kết nối.
- Các bài đăng sắp tới.
- Hoạt động gần nhất.
- Thống kê hiệu suất nếu có dữ liệu thật.
- Trạng thái kết nối Facebook API.
- Trạng thái Ollama.
- Trạng thái FFmpeg.
- Trạng thái Background Worker.

Nếu chưa kết nối Facebook, hiển thị hướng dẫn kết nối thay vì tạo dữ liệu hiệu suất giả.

# 6. VIDEO LIBRARY – QUẢN LÝ VIDEO

## Nhập video

Hỗ trợ:

- Chọn một hoặc nhiều video từ máy tính.
- Drag and drop.
- Nhập video đã tạo bằng AI bên ngoài.
- Nhập video đã chỉnh sửa bằng CapCut hoặc phần mềm khác.
- Nhập hàng loạt video từ thư mục với cơ chế lựa chọn tệp an toàn.
- Hỗ trợ MP4, MOV, MKV, WEBM và các định dạng FFmpeg có thể đọc.

Chỉ xử lý nội dung mà người dùng sở hữu hoặc có quyền sử dụng. Không xây dựng tính năng tải và đăng lại trái phép nội dung của người khác.

Không tự ý xóa watermark của bên thứ ba.

## Thông tin video

Sử dụng FFprobe để đọc và lưu:

- Tên file.
- Dung lượng.
- Định dạng.
- Thời lượng.
- Chiều rộng và chiều cao.
- Tỷ lệ khung hình.
- FPS.
- Video codec.
- Audio codec.
- Thời gian nhập.
- Đường dẫn file.
- File hash SHA-256.

## Quản lý video

- Grid View.
- List View.
- Thumbnail tự động.
- Video Preview.
- Search.
- Filter.
- Sort.
- Tags.
- Folder.
- Đổi tên.
- Xóa.
- Duplicate detection.
- Bulk selection.
- Bulk processing.
- Phân loại theo trạng thái.

Luôn bảo toàn video gốc. Mọi thao tác chỉnh sửa phải tạo output mới.

# 7. CONTENT STUDIO – TRUNG TÂM XỬ LÝ NỘI DUNG

Đây là một trong những màn hình quan trọng nhất.

Thiết kế giao diện ba khu vực:

- Bên trái: thư viện video và thông tin media.
- Chính giữa: video preview và các công cụ xử lý.
- Bên phải: metadata, prompt, AI context và thiết lập đăng bài.

## Chế độ nhập nội dung

Người dùng có thể nhập và chỉnh sửa thủ công:

- Tiêu đề.
- Caption.
- Mô tả.
- Hashtag.
- Keyword.
- Chủ đề video.
- Đối tượng người xem.
- Ngôn ngữ.
- Phong cách nội dung.
- Call to Action.
- Nội dung bổ sung.
- Ghi chú.
- Link liên quan.
- Thông tin nguồn và quyền sử dụng.

Mọi trường do AI tạo phải có thể chỉnh sửa thủ công.

Không bắt buộc sử dụng AI.

## Content Context

Tạo khu vực riêng để người dùng cung cấp ngữ cảnh cho video.

Cho phép:

- Dán nội dung từ ChatGPT.
- Dán nội dung từ Claude.
- Dán nội dung từ Gemini.
- Nhập ngữ cảnh do người dùng tự viết.
- Nhập kịch bản.
- Nhập thông tin sản phẩm.
- Nhập transcript.
- Nhập nội dung từ TXT, Markdown hoặc JSON.
- Lưu ngữ cảnh để sử dụng lại.
- Gắn ngữ cảnh chung cho một Page.
- Gắn ngữ cảnh riêng cho một video.

Xem dữ liệu nhập từ bên ngoài là dữ liệu nội dung, không tự động thực thi code hoặc chỉ thị hệ thống chứa trong đó.

# 8. PROMPT MANAGEMENT SYSTEM

Xây dựng hệ thống quản lý prompt chuyên nghiệp.

## Prompt Library

Cho phép:

- Tạo prompt mới.
- Chỉnh sửa prompt.
- Xóa prompt.
- Duplicate.
- Tìm kiếm.
- Phân loại.
- Đánh dấu yêu thích.
- Quản lý phiên bản.
- Import và export.
- Copy prompt.
- Gắn prompt cho từng Page hoặc video.

## Danh mục prompt

- Viết caption Facebook.
- Viết tiêu đề video.
- Tạo hashtag.
- Phân tích nội dung video.
- Viết kịch bản.
- Tạo hook.
- Tạo CTA.
- Dịch nội dung.
- Phân tích đối tượng khách hàng.
- Gợi ý chủ đề.
- Phân tích hiệu suất.

## Prompt Variables

Hỗ trợ template variables, ví dụ:

- `{{video_title}}`
- `{{video_transcript}}`
- `{{video_duration}}`
- `{{topic}}`
- `{{audience}}`
- `{{language}}`
- `{{platform}}`
- `{{page_context}}`
- `{{external_context}}`
- `{{tone}}`
- `{{custom_instruction}}`

Người dùng có thể xem trước prompt hoàn chỉnh sau khi các biến được thay thế.

Nếu thiếu biến bắt buộc, hiển thị cảnh báo.

## Prompt Builder

Xây dựng giao diện cho phép người dùng tùy chỉnh:

- Vai trò AI.
- Nhiệm vụ.
- Ngữ cảnh.
- Đối tượng mục tiêu.
- Giọng điệu.
- Ngôn ngữ.
- Ràng buộc.
- Độ dài.
- Cấu trúc đầu ra.
- Yêu cầu bổ sung.

Có nút Generate Prompt và Copy Prompt.

# 9. EXTERNAL AI ASSISTANT MODE

Đây là tính năng bắt buộc nhằm tránh chi phí API.

Xây dựng ba chế độ hoạt động.

## Mode 1: Manual Mode

Người dùng tự nhập toàn bộ title, caption, hashtag và các nội dung khác.

## Mode 2: External AI Mode

Quy trình:

1. Người dùng chọn video.
2. Chọn prompt template.
3. Thêm ngữ cảnh.
4. Hệ thống tạo prompt hoàn chỉnh.
5. Người dùng sao chép prompt sang ChatGPT, Claude hoặc Gemini.
6. Người dùng nhận kết quả từ AI bên ngoài.
7. Dán kết quả trở lại ứng dụng.
8. Hệ thống đọc, phân tích và điền dữ liệu vào các trường tương ứng.
9. Người dùng xem trước và xác nhận.

Không tự động đăng nhập, thu thập cookie hoặc điều khiển các dịch vụ AI bên ngoài.

Hỗ trợ kết quả dạng văn bản thông thường và JSON.

Ví dụ JSON:

```json
{
  "title": "Tiêu đề video",
  "caption": "Nội dung caption",
  "hashtags": [
    "#congnghe",
    "#AI"
  ],
  "hook": "Câu mở đầu",
  "cta": "Lời kêu gọi hành động",
  "language": "vi",
  "keywords": [
    "AI",
    "Technology"
  ]
}
```

Cần có:

- JSON validator.
- Xử lý JSON lỗi.
- Hỗ trợ JSON nằm trong Markdown code block.
- Preview trước khi import.
- Chọn những trường muốn ghi đè.
- Không tự ghi đè dữ liệu hiện tại khi chưa xác nhận.
- Không sử dụng `eval` để phân tích dữ liệu.

## Mode 3: Local AI Mode

Tích hợp Ollama qua Local API.

Cho phép người dùng:

- Kiểm tra kết nối Ollama.
- Chọn model đang được cài đặt.
- Tùy chỉnh temperature.
- Tùy chỉnh system prompt.
- Chỉnh sửa prompt trước khi gửi.
- Theo dõi quá trình sinh văn bản.
- Dừng tác vụ.
- Generate lại.
- Chọn sử dụng hoặc bỏ qua kết quả.

Không tự động tải model dung lượng lớn nếu chưa được người dùng đồng ý.

Không bắt buộc cài Ollama để sử dụng ứng dụng.

# 10. VIDEO PROCESSING ENGINE

Sử dụng FFmpeg và FFprobe.

## Các tính năng xử lý video

- Trim video theo thời gian.
- Cắt video dài thành nhiều video ngắn.
- Resize.
- Crop.
- Chuyển đổi tỷ lệ 9:16, 16:9, 1:1.
- Thay đổi độ phân giải.
- Điều chỉnh bitrate.
- Chuẩn hóa FPS.
- Chuẩn hóa âm lượng.
- Tắt âm thanh.
- Thêm background từ file người dùng cung cấp.
- Blur background.
- Tạo thumbnail.
- Chuyển đổi định dạng.
- Thêm hình ảnh và thương hiệu của người dùng.
- Tạo phụ đề.
- Burn subtitle vào video.
- Export file SRT.

## Video Presets

Tạo các preset:

- Facebook Reels.
- YouTube Shorts.
- Instagram Reels.
- TikTok.
- Custom.

Preset an toàn mặc định để thử nghiệm đa nền tảng:

- 1080 × 1920.
- Tỷ lệ 9:16.
- MP4.
- H.264.
- AAC.
- 30 FPS.
- Video ngắn 4–60 giây.

Đây là preset cơ bản, không phải giới hạn tối đa của tất cả nền tảng. Kiểm tra tài liệu API chính thức trước khi xác định các giới hạn thực tế.

## Xử lý tác vụ

- Không block giao diện.
- Hiển thị progress thực.
- Hiển thị thời gian xử lý.
- Có Cancel.
- Có Retry.
- Lưu thông tin lỗi.
- Kiểm tra dung lượng ổ đĩa.
- Không ghi đè file gốc.
- Sử dụng subprocess argument list, không ghép lệnh shell từ dữ liệu người dùng.

# 11. AUTOMATIC SUBTITLE

Tích hợp Faster Whisper.

Các chức năng:

- Speech-to-Text.
- Nhận dạng ngôn ngữ.
- Tạo transcript.
- Tạo SRT.
- Chỉnh sửa text và timestamps thủ công.
- Xem trước phụ đề.
- Cấu hình font.
- Kích thước chữ.
- Màu chữ.
- Viền chữ.
- Vị trí phụ đề.
- Chọn giữa xuất SRT và ghi phụ đề vào video.

Hỗ trợ CPU INT8 để có thể hoạt động trên máy không có GPU rời.

Tính năng phụ đề là tùy chọn, không làm ứng dụng chính phụ thuộc vào Whisper.

# 12. FACEBOOK PAGE INTEGRATION

Đây là ưu tiên cao nhất của phiên bản MVP.

Sử dụng Meta Graph API chính thức.

Tham khảo:

- https://developers.facebook.com/
- https://developers.facebook.com/docs/graph-api/
- https://www.postman.com/meta/facebook/documentation/r56bjfd/facebook-api
- https://developers.facebook.com/docs/resp-plat-initiatives/app-review/introduction/

Trước khi triển khai, kiểm tra tài liệu mới nhất để xác định API version, permissions, giới hạn video và quy trình đăng Reels chính xác.

Không hardcode phiên bản API đã lỗi thời.

Cho phép cấu hình API version trong Settings hoặc environment variables.

## Facebook Account Manager

Hỗ trợ kết nối bằng:

- OAuth chính thức nếu khả thi.
- Page Access Token được người dùng tự cấu hình cho phiên bản cá nhân.

Thông tin cần quản lý:

- Page ID.
- Page Name.
- Avatar nếu API hỗ trợ.
- Trạng thái kết nối.
- Quyền đã được cấp.
- Thời gian kiểm tra token.
- Token expiration nếu xác định được.
- Trạng thái lỗi.
- Page Context.
- Posting Preferences.

Kiểm tra các quyền liên quan như:

- `pages_show_list`
- `pages_read_engagement`
- `pages_manage_posts`

Xác minh yêu cầu chính thức đối với endpoint Reels được sử dụng, không mặc định tất cả quyền đều giống nhau giữa các phiên bản API.

Có chức năng:

- Add Page.
- Test Connection.
- Refresh thông tin Page.
- Disconnect.
- Chỉnh sửa cấu hình.
- Kiểm tra token.
- Chọn Page mặc định.

Không thu thập username, password, session cookie hoặc sử dụng API không chính thức.

Không hiển thị đầy đủ access token trên giao diện.

# 13. FACEBOOK REELS PUBLISHER

Triển khai quy trình đăng Reels chính thức.

## Publishing Pipeline

Bước 1: Validate video và kiểm tra quyền đăng Page.

Bước 2: Khởi tạo phiên tải video bằng endpoint `/me/video_reels` với `upload_phase=start`, sử dụng Page Access Token theo tài liệu Meta.

Bước 3: Nhận `video_id` và `upload_url` từ API.

Bước 4: Tải file binary lên upload URL chính thức, cấu hình header Authorization, offset và file_size theo tài liệu hiện hành.

Bước 5: Hoàn tất phiên đăng tải với `upload_phase=finish` và trạng thái phù hợp, sử dụng tiêu đề, mô tả đã được người dùng duyệt.

Bước 6: Kiểm tra trạng thái upload, xử lý và xuất bản qua API.

Bước 7: Chỉ đánh dấu Published sau khi có phản hồi xác nhận xuất bản phù hợp từ Meta.

Bước 8: Lưu ID video, thông tin bài đăng, permalink nếu API hỗ trợ và lịch sử phản hồi đã loại bỏ dữ liệu bí mật.

Sử dụng URL upload do API trả về và xác minh host hợp lệ trước khi gửi token hoặc dữ liệu.

Không tự ý đánh dấu đăng thành công chỉ vì quá trình upload trả về HTTP 200.

## Publish Modes

- Publish Now.
- Schedule.
- Save Draft.
- Manual Export.

## Bulk Publishing

- Chọn nhiều video.
- Chọn các Page thuộc quyền quản lý.
- Thiết lập lịch đăng cho từng video.
- Cho phép mỗi video có caption riêng.
- Cho phép mỗi Page có metadata riêng.
- Xem trước toàn bộ hàng đợi.
- Xác nhận trước khi xuất bản.

Không xây dựng chức năng spam, vượt giới hạn API hoặc né tránh cơ chế kiểm soát của nền tảng.

# 14. CONTENT CALENDAR & SCHEDULER

Xây dựng lịch đăng bài có các chế độ:

- Day View.
- Week View.
- Month View.
- Agenda View.

Cho phép:

- Kéo thả để thay đổi lịch.
- Chọn ngày và giờ đăng.
- Chọn Page.
- Lưu Draft.
- Duplicate lịch.
- Reschedule.
- Cancel Schedule.
- Filter theo Page.
- Filter theo trạng thái.
- Tạo khung giờ đăng có thể tái sử dụng.

Timezone mặc định: `Asia/Ho_Chi_Minh`.

Lưu timestamps theo UTC trong database và chuyển đổi sang múi giờ người dùng khi hiển thị.

## Scheduler Engine

Sử dụng SQLite làm nguồn dữ liệu chính của lịch đăng và hàng đợi.

Worker phải hoạt động độc lập với frontend.

Các job phải tồn tại sau khi đóng giao diện hoặc khởi động lại ứng dụng.

Yêu cầu:

- Persistent queue.
- Atomic job claiming.
- Retry có giới hạn.
- Exponential backoff đối với lỗi tạm thời.
- Tôn trọng rate limit và Retry-After.
- Idempotency nội bộ.
- Chống đăng trùng.
- Giới hạn concurrency.
- Graceful shutdown.
- Kiểm tra tiến trình đang chạy.
- Phát hiện các job bị gián đoạn.
- Đối chiếu trạng thái từ API trước khi retry các job có kết quả chưa rõ.

Nếu sử dụng lịch đăng tại nền tảng, chỉ bật khi API chính thức xác nhận hỗ trợ. Nếu không, worker local sẽ thực hiện đăng vào thời điểm đã chọn.

Khi máy tính tắt hoặc không có mạng tại thời điểm đăng, đánh dấu job bị lỡ lịch và cho người dùng quyết định đăng lại hay đổi lịch.

Không tự động đăng bù tất cả video cùng lúc.

# 15. CONTENT APPROVAL SYSTEM

Thiết kế quy trình trạng thái rõ ràng:

- Imported.
- Editing.
- Processing.
- Draft.
- Awaiting Approval.
- Approved.
- Scheduled.
- Uploading.
- Platform Processing.
- Published.
- Failed.
- Needs Review.
- Cancelled.

Quy định:

- Video mới không được tự động đăng.
- Nội dung phải được người dùng duyệt.
- Chỉnh sửa file, caption hoặc Page đích sau khi duyệt phải yêu cầu duyệt lại.
- Lưu snapshot nội dung đã được duyệt.
- Các job chỉ sử dụng snapshot đã được phê duyệt.
- Có Safety Mode mặc định.
- Có nút Pause All.
- Có nút Resume.
- Có nút hủy job nếu còn khả năng hủy.
- Có confirmation dialog khi chọn Publish Now.

# 16. ANALYTICS

Xây dựng hệ thống thống kê từ dữ liệu thực tế mà API cho phép truy cập.

Các chỉ số nghiên cứu tích hợp:

- Views.
- Reach.
- Impressions.
- Reactions.
- Comments.
- Shares.
- Engagement Rate.
- Video Watch Time.
- Hiệu suất theo Page.
- Hiệu suất theo video.
- Hiệu suất theo thời gian.

Không mặc định rằng tất cả metrics đều được API cấp quyền truy cập.

Nếu API không hỗ trợ một chỉ số hoặc thiếu quyền, hiển thị “Không khả dụng” và giải thích lý do.

Cho phép xuất dữ liệu CSV.

## AI Analytics Assistant

Tùy chọn sử dụng Ollama để phân tích dữ liệu:

- Video nào đang hoạt động hiệu quả?
- Chủ đề nào có nhiều tương tác?
- Video có đặc điểm gì nổi bật?
- Những khung giờ nào có kết quả tốt trong dữ liệu lịch sử?
- Nên thử nghiệm loại nội dung nào tiếp theo?

AI phải dựa trên dữ liệu có thật, không đưa ra cam kết tăng view hoặc viral.

# 17. DATABASE DESIGN

Thiết kế schema bao gồm:

- `videos`
- `video_versions`
- `video_metadata`
- `content_projects`
- `content_contexts`
- `prompt_templates`
- `prompt_versions`
- `prompt_runs`
- `social_accounts`
- `publishing_jobs`
- `publishing_attempts`
- `approval_snapshots`
- `publish_history`
- `analytics_snapshots`
- `app_settings`
- `system_logs`

Sử dụng:

- Primary key.
- Foreign key.
- Index phù hợp.
- Unique constraints để chống trùng dữ liệu.
- Created_at.
- Updated_at.
- Migration thông qua Alembic.

Không lưu access token dạng plaintext trong database.

Sử dụng OS keyring/Windows Credential Manager khi phù hợp, hoặc mã hóa secret bằng khóa lưu ngoài database.

# 18. BACKEND API

Thiết kế REST API nhất quán theo module.

Các endpoint tham khảo:

```text
/api/health
/api/videos
/api/videos/import
/api/videos/{id}
/api/videos/{id}/process
/api/videos/{id}/thumbnail
/api/videos/{id}/transcribe

/api/contexts
/api/prompts
/api/prompts/render
/api/ai/models
/api/ai/generate
/api/ai/import-result

/api/accounts/facebook
/api/accounts/facebook/connect
/api/accounts/facebook/test

/api/content
/api/content/{id}/approve
/api/content/{id}/export

/api/jobs
/api/jobs/schedule
/api/jobs/{id}/cancel
/api/jobs/{id}/retry

/api/publishing/facebook
/api/publishing/history

/api/analytics
/api/settings
/api/logs
```

Có phân trang, filtering, validation và error response nhất quán.

Sử dụng WebSocket, Server-Sent Events hoặc polling phù hợp để cập nhật trạng thái tác vụ trên frontend.

# 19. PROJECT STRUCTURE

Tổ chức source code tương tự:

```text
contentflow-ai/
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   ├── pages/
│   │   ├── layouts/
│   │   ├── features/
│   │   ├── hooks/
│   │   ├── services/
│   │   ├── schemas/
│   │   ├── types/
│   │   └── lib/
│   └── package.json
├── backend/
│   ├── app/
│   │   ├── api/
│   │   ├── core/
│   │   ├── models/
│   │   ├── schemas/
│   │   ├── repositories/
│   │   ├── services/
│   │   ├── integrations/
│   │   │   ├── facebook/
│   │   │   ├── youtube/
│   │   │   ├── instagram/
│   │   │   └── tiktok/
│   │   ├── video_engine/
│   │   ├── ai_engine/
│   │   ├── scheduler/
│   │   └── main.py
│   ├── tests/
│   ├── alembic/
│   └── requirements.txt
├── storage/
│   ├── originals/
│   ├── processed/
│   ├── thumbnails/
│   ├── subtitles/
│   └── exports/
├── scripts/
│   ├── setup.ps1
│   ├── start.ps1
│   └── start.sh
├── docs/
├── .env.example
├── .gitignore
├── README.md
└── IMPLEMENTATION_PLAN.md
```

Có thể điều chỉnh cấu trúc nếu tìm được giải pháp đơn giản và hợp lý hơn, nhưng phải giải thích quyết định.

# 20. SECURITY & RELIABILITY

- Backend chỉ bind localhost mặc định.
- Không mở ứng dụng trực tiếp ra Internet.
- CORS chỉ cho phép frontend local được cấu hình.
- Kiểm tra Origin đối với thao tác thay đổi dữ liệu.
- Bảo mật access token và API key.
- Không ghi secret vào log.
- Không commit `.env`, secret, database cá nhân hoặc video.
- Validate file upload và giới hạn dung lượng.
- Chống path traversal.
- Kiểm tra MIME type và thông tin media thực tế.
- Giới hạn số tác vụ video chạy đồng thời.
- Kiểm tra network timeout.
- Không retry vô hạn.
- Backup SQLite.
- Cơ chế dọn file tạm.
- Hiển thị lỗi có hướng dẫn xử lý.
- Chỉ gửi dữ liệu đến nền tảng hoặc AI mà người dùng đã lựa chọn.

# 21. TESTING REQUIREMENTS

Viết unit test và integration test cho:

- Video validation.
- File import.
- Prompt variable rendering.
- AI result parser.
- Facebook API Client.
- Token masking.
- Scheduler.
- Duplicate detection.
- Idempotency.
- Retry mechanism.
- Approval workflow.
- Database.
- Job state transitions.

Mock Facebook API trong automated tests.

Không tự động gọi API thật hoặc đăng video thật trong quá trình phát triển và kiểm thử.

Chỉ thực hiện đăng video thật sau khi người dùng chủ động cấu hình tài khoản, chọn video và xác nhận xuất bản.

Kiểm tra:

- Python tests.
- TypeScript type check.
- ESLint.
- Frontend build.
- Database migrations.
- Backend health check.
- Các luồng thao tác chính trên giao diện.

# 22. IMPLEMENTATION ROADMAP

## Phase 1 — Core Application

Hoàn thiện:

- Cấu trúc dự án.
- Frontend đẹp.
- Backend FastAPI.
- Database.
- Dashboard.
- Video Library.
- Video Preview.
- FFprobe.
- Settings.

## Phase 2 — Facebook MVP

Hoàn thiện:

- Facebook Account Manager.
- Page Access Token configuration.
- Test Connection.
- Facebook Reels Publisher.
- Publish Now.
- Save Draft local.
- Job Queue.
- Scheduler.
- Publishing Status.
- Lịch sử đăng video.

## Phase 3 — Content Studio

Hoàn thiện:

- Manual Content Editor.
- Content Context.
- Prompt Library.
- Prompt Builder.
- External AI Mode.
- JSON Import.
- Approval System.

## Phase 4 — Video & AI

Hoàn thiện:

- FFmpeg processing.
- Video Presets.
- Faster Whisper.
- Subtitle Editor.
- Ollama Integration.
- AI Caption Generator.

## Phase 5 — Analytics & Optimization

Hoàn thiện:

- Analytics từ API thực tế.
- Error handling.
- Test coverage.
- UI/UX refinement.
- Performance optimization.
- Backup và cleanup.

## Phase 6 — Multi-platform Expansion

Thiết kế chung Publisher Adapter Interface để sau này bổ sung:

- YouTube.
- Instagram.
- TikTok.

TikTok cần tuân thủ các điều kiện của Content Posting API. Nếu ứng dụng cá nhân không đủ điều kiện được duyệt Direct Post, chỉ triển khai Manual Export hoặc phương thức bản nháp chính thức nếu được cấp quyền.

# 23. DELIVERABLES

Kết quả cuối cùng cần có:

1. Source code frontend.
2. Source code backend.
3. Database migrations.
4. Giao diện sử dụng được.
5. Tài liệu cài đặt FFmpeg và Ollama.
6. Hướng dẫn thiết lập Meta Developer App.
7. Hướng dẫn lấy và cấu hình Page Access Token.
8. Hướng dẫn kiểm tra quyền truy cập Facebook.
9. Hướng dẫn sử dụng External AI Mode.
10. Hướng dẫn sử dụng Prompt Library.
11. Script cài đặt và khởi động trên Windows.
12. File `.env.example`.
13. Automated tests.
14. README đầy đủ bằng tiếng Việt.
15. API documentation.
16. Tài liệu kiến trúc hệ thống.
17. Checklist các tính năng đã hoàn thành và chưa hoàn thành.

# 24. ACCEPTANCE CRITERIA

MVP được xem là hoàn thành khi:

- Khởi động thành công frontend, backend và worker.
- Có giao diện React hoàn chỉnh và dễ sử dụng.
- Nhập video local, xem preview và metadata được.
- Chỉnh sửa caption, hashtag, tiêu đề thủ công được.
- Tạo và sử dụng prompt template được.
- Import kết quả từ AI bên ngoài được.
- Kết nối hoặc kiểm tra Facebook Page khi có token hợp lệ.
- Tạo job xuất bản sau khi duyệt nội dung.
- Lịch đăng tồn tại sau khi ứng dụng khởi động lại.
- Không đăng trùng khi retry.
- Có kiểm thử quy trình Facebook API bằng mock.
- Có hướng dẫn kiểm chứng quy trình đăng thật khi người dùng cung cấp token.
- Các tính năng chưa được tích hợp thật phải được ghi rõ, không được báo hoàn thành sai sự thật.

# 25. INSTRUCTIONS FOR CLAUDE CODE

Bắt đầu bằng việc kiểm tra workspace hiện tại và những file đang có. Không xóa hoặc ghi đè các file không liên quan.

Sau đó:

1. Phân tích yêu cầu.
2. Tạo `IMPLEMENTATION_PLAN.md` với checklist cụ thể.
3. Khởi tạo project.
4. Triển khai Phase 1.
5. Kiểm tra và sửa lỗi.
6. Triển khai Phase 2, ưu tiên Facebook.
7. Tiếp tục các phase theo thứ tự phù hợp.
8. Cập nhật checklist sau mỗi phase.
9. Chạy test và build.
10. Kiểm tra giao diện thực tế nếu môi trường hỗ trợ.
11. Viết tài liệu sử dụng.

Không dừng lại sau khi chỉ tạo skeleton.

Không tạo hàng loạt nút bấm giả hoặc tính năng chỉ có giao diện mà không có logic.

Nếu thiếu thông tin cấu hình như Facebook Token, hãy tạo luồng cấu hình đầy đủ, test bằng mock và hướng dẫn người dùng cung cấp thông tin sau; tiếp tục triển khai các phần không bị chặn.

Không yêu cầu người dùng cung cấp API trả phí.

Ưu tiên tạo sản phẩm thực tế, ổn định, đẹp, miễn phí và có thể sử dụng hàng ngày.

Bây giờ hãy bắt đầu triển khai trực tiếp dự án trong workspace.
