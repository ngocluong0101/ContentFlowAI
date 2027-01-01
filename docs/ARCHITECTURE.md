<!-- @author: Ngoc Luong <ngocluongg0101@gmail.com> -->
# Kiến trúc

```mermaid
flowchart LR
  UI[Trình duyệt<br/>React] -->|HTTP, SSE| API[FastAPI<br/>127.0.0.1:8790]
  API --> DB[(SQLite WAL)]
  API --> FILES[storage/]
  API -->|tùy chọn| OLLAMA[Ollama]
  WORKER[Worker] --> DB
  WORKER --> FILES
  WORKER --> FFMPEG[FFmpeg]
  WORKER -->|tùy chọn| WHISPER[Faster Whisper]
  WORKER -->|đăng bài| META[Graph API]
  API -->|kết nối, số liệu| META
  WORKER -->|đăng bài| YT[YouTube Data API]
  API -->|OAuth, số liệu, đổi lịch| YT
```

API và worker là hai tiến trình độc lập, chỉ trao đổi qua SQLite. Đóng trình duyệt không ảnh hưởng tới lịch đăng.

## Backend (`backend/app`)

| Thư mục | Vai trò |
| --- | --- |
| `api/` | Đường dẫn HTTP, chỉ kiểm tra đầu vào và gọi service |
| `services/` | Nghiệp vụ: video, nội dung, duyệt, lịch, prompt, affiliate, sao lưu |
| `scheduler/` | Nhận việc nguyên tử, đăng bài, chạy tác vụ video |
| `integrations/` | Adapter cho Facebook và YouTube, kèm bảng khả năng; Instagram, TikTok chỉ khai báo là chưa hỗ trợ |
| `video_engine/` | Đọc thông tin, dựng lệnh FFmpeg, phụ đề, Whisper |
| `ai_engine/` | Ollama, ghép biến vào prompt, đọc kết quả AI |
| `core/` | Cấu hình, DB, kho bí mật, che token, chặn yêu cầu chéo trang |

## Frontend (`frontend/src`)

`pages/` là từng trang, `features/` là phần nghiệp vụ dùng lại (Studio, AI, hộp thoại đăng bài, affiliate), `components/ui/` là bộ UI trên nền Radix, `lib/` là API client, thời gian, định dạng. TanStack Query giữ dữ liệu từ máy chủ; React Hook Form và Zod quản lý biểu mẫu Studio.

`layouts/` là khung ứng dụng: thanh bên, thanh trên, bảng lệnh Ctrl+K. Màu, cỡ chữ và chuyển động khai báo một lần trong `index.css` (biến CSS cho nền tối và nền sáng) và `tailwind.config.js`; trang không dùng mã màu riêng. Trạng thái luôn có biểu tượng và chữ, không chỉ dựa vào màu. Chữ `#687487` chỉ dùng cho gợi ý trong ô nhập và biểu tượng phụ vì tương phản khoảng 3,8:1.

## Vòng đời một bài đăng

```mermaid
stateDiagram-v2
  [*] --> draft
  [*] --> scheduled
  draft --> scheduled: kích hoạt
  scheduled --> uploading: đến giờ
  scheduled --> missed: trễ quá mức
  scheduled --> needs_review: nội dung đổi sau duyệt
  uploading --> platform_processing: đã gửi lệnh đăng
  uploading --> scheduled: lỗi tạm thời, thử lại
  uploading --> failed
  platform_processing --> published: nền tảng xác nhận
  platform_processing --> remote_scheduled: YouTube nhận lịch
  platform_processing --> uploaded_private: video ở chế độ riêng tư
  remote_scheduled --> published: YouTube tự công khai
  remote_scheduled --> uploaded_private: bạn hủy lịch
  uploaded_private --> remote_scheduled: bạn đặt giờ
  platform_processing --> failed
  platform_processing --> needs_review: không rõ kết quả
  missed --> scheduled: bạn chọn lại
  failed --> scheduled: thử lại
  needs_review --> platform_processing: đối chiếu
```

### Vì sao không đăng trùng

1. Khóa duy nhất trong DB theo nền tảng, Page và mã băm của tệp.
2. Worker nhận bài bằng một câu `UPDATE ... RETURNING`, nên hai worker không nhận cùng một bài.
3. Bước hiện tại được ghi vào DB **trước** mỗi lời gọi tới Meta. Nếu tiến trình chết giữa chừng, ứng dụng biết lệnh nào có thể đã tới nơi.
4. Khi không rõ kết quả, ứng dụng hỏi trạng thái video cũ. Nó không bao giờ mở phiên tải mới khi chưa rõ kết quả.
5. Chỉ ghi "Đã đăng" khi Meta trả về `publish_status = published`.

### Hai kiểu tải lên

Facebook trả mã video ngay khi mở phiên tải, còn YouTube chỉ trả sau khối cuối cùng. Vì vậy có hai loại adapter trong `integrations/base.py`, và một phiên tải có thể tồn tại mà chưa có mã video.

Với YouTube, chỉ khối cuối mới tạo ra video. Ứng dụng ghi bước `finishing` vào DB trước khi gửi khối đó. Nếu mất phản hồi, nó hỏi lại phiên cũ. Nếu phiên không còn, bài dừng ở Cần kiểm tra; bạn dán liên kết video và ứng dụng kiểm tra video có thuộc đúng kênh không.

### Duyệt nội dung

Duyệt tạo một bản chụp gồm nội dung, link sản phẩm và mã băm video. Worker đăng đúng bản chụp đó. Sửa bất kỳ phần nào ảnh hưởng tới bài sẽ hủy duyệt và dừng các bài đang chờ.

## Doanh thu Affiliate

```mermaid
erDiagram
  AFFILIATE_REPORTS ||--o{ AFFILIATE_RECORDS : "một lần nhập"
  AFFILIATE_PRODUCTS ||--o{ TRACKING_LINKS : ""
  VIDEOS ||--o{ TRACKING_LINKS : ""
  TRACKING_LINKS ||--o{ PUBLICATION_LINKS : ""
  PUBLISH_HISTORY ||--o{ PUBLICATION_LINKS : "link đã đăng, không sửa"
  TRACKING_LINKS ||--o{ ATTRIBUTION_DECISIONS : "bạn xác định tay"
  AFFILIATE_RECORDS }o..o{ TRACKING_LINKS : "trùng mạng và Sub ID"
```

- Mỗi lần nhập là một lô không bị ghi đè. Cùng một đơn có thể nằm trong nhiều lô; `is_current` đánh dấu dòng của lô mới nhất chưa hoàn tác. Hoàn tác chỉ tính lại dấu này, nên không mất dữ liệu.
- Nguồn của đơn không được lưu mà tính lại mỗi lần xem, từ Sub ID và các quyết định tay. Thêm link sau khi nhập báo cáo vẫn có hiệu lực.
- Số tiền là số nguyên ở đơn vị nhỏ nhất, kèm loại tiền.

## Bảo mật

- Lắng nghe trên 127.0.0.1, không có đăng nhập. **Không** mở ra mạng ngoài.
- Yêu cầu ghi từ nguồn lạ bị chặn theo `Origin`; tên miền lạ trỏ về máy bị chặn theo `Host`.
- Token nằm trong kho bí mật của hệ điều hành hoặc tệp Fernet, không nằm trong DB, không trả về giao diện, và được che trong nhật ký.
- Chỉ tải video tới `https://rupload.facebook.com` và địa chỉ tải lên của `https://www.googleapis.com`; không theo chuyển hướng.
- OAuth của Google dùng PKCE, `state` một lần và cổng ngẫu nhiên trên 127.0.0.1. Kênh chỉ được lưu sau khi bạn xác nhận.
- Địa chỉ phiên tải của YouTube được coi là bí mật: nằm trong kho bí mật và bị xóa khi dùng xong, khi ngắt kết nối kênh, khi xóa video, hoặc sau 7 ngày nếu bài dừng lại mà không ai xử lý.
- Cổng nhận kết quả OAuth chỉ mở trên `127.0.0.1`, không chia sẻ với chương trình khác và bỏ qua kết nối im lặng sau 3 giây. Quyền đã nhận nhưng chưa được bạn xác nhận kênh bị xóa khỏi bộ nhớ sau 10 phút.
- Số liệu YouTube không nằm trong bản sao lưu, và bị xóa khi ngắt kết nối hoặc khi không xác nhận lại được quyền.
- Tệp tải lên được đặt tên ngẫu nhiên và kiểm tra bằng ffprobe. FFmpeg được gọi bằng danh sách tham số, không qua shell.
- Tệp bảng có giới hạn kích thước; CSV xuất ra được vô hiệu hóa công thức.
- Bản sao lưu không chứa token. Khi khôi phục, tệp zip được coi là dữ liệu lạ: kiểm tra đường dẫn, liên kết tượng trưng và SHA-256 của từng tệp trước khi dùng.

## Clip và Brand Kit

`Clip` lưu các đoạn và lựa chọn dựng trên bản gốc của video nguồn. Worker dựng xong thì đăng ký một `Video` mới có `parent_video_id`, nên phần nội dung, duyệt và lịch dùng lại nguyên vẹn. Dựng lại thêm `VideoVersion` vào video đó, không đụng tới phiên bản đã duyệt. Trạng thái clip được suy ra từ tác vụ và dấu vân tay của cách cắt, không lưu riêng.

Gợi ý đoạn dùng số đo của FFmpeg và phụ đề đã lưu. AI chỉ trả số dòng phụ đề kèm mã `ref`; máy chủ đổi số dòng thành thời gian và từ chối mã không khớp.

## Trung tâm nền tảng, ý tưởng và báo cáo

`integrations/channel.py` định nghĩa các thao tác ngoài việc đăng bài; `facebook/page.py` và `youtube/channel.py` hiện thực phần mà API có tài liệu. Mỗi lần ghi tạo một `PlatformAction` trước khi gọi API. Lỗi mất kết nối chuyển nó sang `unknown`, và lần gửi giống hệt bị chặn cho tới khi người dùng xác nhận đã kiểm tra.

`services/reports.py` đọc YouTube Analytics và Page Insights trực tiếp, giữ trong bộ nhớ 15 phút và xóa khi ngắt kết nối. Mỗi báo cáo hỏng riêng, kèm lý do.

`Idea` chỉ lưu giai đoạn làm tay. Khi đã gắn video, `services/research.py` suy ra giai đoạn từ nội dung, lịch và lịch sử đăng. `ai_engine/tasks.py` khai báo từng tác vụ AI cùng cấu trúc câu trả lời; một trường sai không làm mất các trường khác.

## Quy trình tự động và vận hành

`services/automation.py` giữ bốn mẫu. Mỗi `AutomationRun` lưu các bước dạng JSON; worker gọi `advance` mỗi 2 giây. Một bước trả về kết quả, báo đang bận, hoặc báo chờ người dùng. Bước nào cũng chạy lại được: nó tìm tác vụ và clip đã có trước khi tạo mới. Cột `revision` chặn hai nơi cùng ghi, nên worker và một lần bấm nút không thể quyết định cùng một bước.

Mã quy trình không gọi phần duyệt hay đăng. Nó chỉ đọc trạng thái mà người dùng đã đặt ở Studio và lịch.

`services/quality.py` gom các kiểm tra đang dùng khi duyệt và đăng thành một danh sách. `services/operations.py` đếm việc cần làm, lập báo cáo và so sánh thử nghiệm từ dữ liệu trên máy.

Yêu cầu tắt là một tệp nhỏ trong thư mục dữ liệu, vì API và worker là hai tiến trình. Tiến trình bỏ qua yêu cầu cũ hơn lúc nó khởi động.

## Kiểm thử

Test dùng DB tạm, video do FFmpeg tạo thật và máy chủ Meta và Google giả có trạng thái. Mọi kết nối mạng thật trong test đều bị chặn. `frontend/e2e` chạy API và worker thật trong Chrome với Meta giả, Google giả và dữ liệu tạm (`backend/tests/e2e_server.py`).
