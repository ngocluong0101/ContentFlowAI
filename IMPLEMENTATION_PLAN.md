<!-- @author: Ngoc Luong <ngocluongg0101@gmail.com> -->
# Kế hoạch triển khai ContentFlow AI

> Tệp này ghi lại bản đầu tiên. Trạng thái mới nhất: [docs/UPGRADE_2_1.md](docs/UPGRADE_2_1.md).

Ký hiệu: ✅ đã kiểm chứng · 🟡 đã viết, chưa kiểm chứng bằng dịch vụ/mô hình thật · ⬜ chưa làm

## Quyết định thiết kế

| Chủ đề | Quyết định | Lý do |
| --- | --- | --- |
| Tiến trình | API và worker là hai tiến trình riêng, dùng chung SQLite (WAL) | Lịch đăng chạy tiếp khi đóng trình duyệt; không cần Redis |
| Hàng đợi | Bảng SQLite, nhận job bằng một câu `UPDATE ... RETURNING` | Nguyên tử, bền qua khởi động lại |
| Lập lịch | Worker quét bảng job thay cho APScheduler | SQLite là nguồn sự thật duy nhất, không phải đồng bộ hai nơi |
| Tầng repository | Bỏ, service dùng thẳng SQLAlchemy | Chỉ một loại DB; thêm lớp sẽ chỉ chuyển tiếp lời gọi |
| Cập nhật trạng thái | Polling bằng TanStack Query; SSE cho AI cục bộ | Đơn giản, đủ cho một người dùng |
| Token | OS keyring, dự phòng tệp mã hóa Fernet ngoài DB | Không để token plaintext trong DB |
| Lịch của Facebook | Worker cục bộ đăng đúng giờ, chưa dùng `SCHEDULED` của Meta | Hủy/sửa được đến phút cuối, một luồng duy nhất |

## Checklist

"Đã kiểm chứng" nghĩa là có test tự động hoặc đã thao tác trong Chrome thật (2026-12-25). Meta luôn là máy chủ giả lập.

### 1. Nền tảng
- ✅ FastAPI, SQLite WAL, Alembic (nâng, hạ, nâng lại), cấu hình, nhật ký có che token
- ✅ Worker riêng, heartbeat, khôi phục sau khi tiến trình chết
- ✅ Kho bí mật bằng tệp mã hóa · 🟡 OS keyring, Windows Credential Manager
- ✅ `setup.sh` trên thư mục sạch, `start.sh` chạy và dừng cả hai tiến trình
- 🟡 `setup.ps1`, `start.ps1`

### 2. Video
- ✅ Nhập nhiều tệp, thư mục, kéo thả; phát hiện trùng; ảnh bìa; tìm, lọc, sắp xếp, thẻ, thư mục; thao tác hàng loạt
- ✅ Cắt đoạn, cắt hình, nền mờ, nền ảnh, logo, âm lượng, preset; hủy và chạy lại
- ✅ Phụ đề: soạn, SRT, VTT, gắn cứng · 🟡 Faster Whisper
- ✅ Nhiều clip từ một video, gợi ý đoạn, Brand Kit, dựng hàng loạt. ✅ Quy trình tự động, việc hôm nay, báo cáo, thử nghiệm, kiểm tra trước khi đăng, theo dõi hệ thống. Việc còn lại của bản 3.0: [docs/UPGRADE_3_0.md](docs/UPGRADE_3_0.md)

### 3. Nội dung và AI
- ✅ Studio ba vùng, duyệt theo phiên bản, nội dung riêng từng Page, gói đăng tay
- ✅ Ngữ cảnh, Prompt Library có phiên bản, Prompt Builder, AI bên ngoài
- ✅ Ngách, tài liệu tham khảo, ý tưởng, kế hoạch 7, 14, 30 ngày, tác vụ AI, hội thoại lưu lại
- ✅ Trung tâm Facebook, YouTube với nền tảng giả lập · 🟡 tài khoản thật
- ✅ Ollama: liệt kê mô hình, hiện dần (đã chạy thật với `qwen3:4b-instruct-2507-q4_K_M`)

### 4. Đăng bài
- ✅ Hàng đợi, lịch ngày/tuần/tháng/danh sách, kéo đổi giờ, khung giờ dùng lại, lên lịch hàng loạt có xem lại
- ✅ Chống trùng, thử lại, đối chiếu khi không rõ kết quả, chế độ an toàn, tạm dừng tất cả
- 🟡 Facebook Reels, bình luận, số liệu trên Page thật
- ⬜ OAuth, lịch gốc của Facebook (`SCHEDULED`), YouTube Shorts, Instagram Reels, TikTok

### 5. Affiliate
- ✅ Sản phẩm: thêm tay, CSV, Excel, JSON; gắn một hay nhiều sản phẩm, nhiều video một lúc
- ✅ Biến sản phẩm và ba prompt Affiliate; prompt yêu cầu chỉ dùng thông tin đã nhập
- ✅ Link giữ nguyên từng ký tự; thông báo tiếp thị liên kết bắt buộc; đổi link thì phải duyệt lại
- ✅ Việc làm tay: gắn thẻ sản phẩm, nhắc nhãn Hợp tác trả phí
- ✅ Nhập báo cáo với cột do người dùng xác nhận; phân tích theo trạng thái, sản phẩm, Sub ID, ngày
- 🟡 Tên cột báo cáo Shopee thật (chưa có tệp thật để đối chiếu)
- ⬜ API của mạng Affiliate

### 6. Giao diện
- ✅ Thiết kế lại toàn bộ 13 trang trên một hệ thống thiết kế chung; logo, favicon, thanh bên thu gọn được, bảng lệnh Ctrl+K
- ✅ Nền tối ở 1920, 1440, 1024, 768, 390 px và nền sáng ở 1366 px: không tràn ngang, không có lỗi console ngoài dự kiến
- ✅ Studio: thư viện, xem trước, timeline kéo cắt, bảng thuộc tính 7 thẻ, đổi bề rộng; AI bên ngoài có so sánh, JSON, hoàn tác
- ✅ AI Assistant với Ollama thật: hiện dần, dừng, tạo lại, hỏi tiếp, ghi vào nội dung
- ✅ Chiến dịch Affiliate theo Sub ID; tìm kiếm không phân biệt dấu; chế độ giảm chuyển động
- ✅ Tạm dừng riêng từng bài, chạy thử trước khi đăng (bản 2.0, xem docs/UPGRADE_PLAN.md)
- ⬜ Lưu cả cuộc trò chuyện AI
- 🔶 Tiếng Anh: có khung chuyển ngữ, chưa dịch

## Lỗi chỉ lộ ra khi chạy trình duyệt thật

Khung cắt hình lệch tỷ lệ; lớp tối tràn khỏi video; thông báo che nút trong Studio; trang bị cuộn lệch vì ô chọn ẩn; prompt sửa tay vẫn bị khóa nút tạo; Studio tràn ngang trên điện thoại. Khi làm lại giao diện: thanh bên che khung soạn prompt; phông đơn cách làm vỡ dấu tiếng Việt; tìm "may xay" không ra "Máy xay"; trình duyệt chặn sao chép mà không báo; đường xu hướng sai thứ tự ngày. Tất cả đã sửa và chạy lại.
