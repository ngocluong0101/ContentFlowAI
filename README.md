<!-- @author: Ngoc Luong <ngocluongg0101@gmail.com> -->
# ContentFlow AI

Studio nội dung cá nhân chạy trên máy của bạn: nhập video, xử lý, viết nội dung với AI, duyệt, lên lịch và đăng lên Facebook Reels và YouTube qua API chính thức. Có sẵn Affiliate Manager. Không cần API AI trả phí, không có máy chủ trung gian.

> **Trạng thái:** luồng đăng bài đã được kiểm thử với Meta và Google giả lập, **chưa** được chạy với Page hay kênh YouTube thật. Làm theo [docs/REAL_PUBLISH_CHECK.md](docs/REAL_PUBLISH_CHECK.md) trước khi dùng cho lịch đăng thật.

## Bắt đầu

Cần Python 3.11+, Node.js 18+ và FFmpeg.

```powershell
# Windows
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
powershell -ExecutionPolicy Bypass -File scripts\start.ps1
```

```bash
# Linux, macOS
scripts/setup.sh
scripts/start.sh
```

Mở <http://127.0.0.1:8790>. Chi tiết và cách xử lý lỗi: [docs/INSTALL.md](docs/INSTALL.md).

## Quy trình dùng

1. **Nhập video** ở Thư viện. Tệp gốc của bạn không bị thay đổi; tệp trùng được phát hiện.
2. **Xử lý** trong Studio: cắt, đổi khung hình 9:16, phụ đề, logo, chuẩn hóa âm lượng. Mỗi lần tạo một phiên bản mới. Với video dài, thẻ **Clip** tạo nhiều video ngắn cùng lúc.
3. **Viết nội dung** bằng tay, bằng ChatGPT/Claude/Gemini qua sao chép và dán, hoặc bằng Ollama trên máy.
4. **Lưu, xem trước, duyệt.** Bài đăng dùng đúng bản đã duyệt.
5. **Đăng ngay hoặc lên lịch.** Máy phải bật và ứng dụng phải chạy vào giờ đăng, trừ bài đã giao cho YouTube giữ lịch.
6. **Theo dõi** ở Hàng đợi xuất bản, Lịch sử đăng bài và Phân tích hiệu suất.

## Tính năng

| Tính năng | Trạng thái |
| --- | --- |
| Thư viện, xử lý video bằng FFmpeg, phụ đề SRT | Đã kiểm chứng |
| Nhiều clip từ một video, gợi ý đoạn cắt, Brand Kit, dựng hàng loạt | Đã kiểm chứng |
| Mã hóa bằng card NVIDIA | Chưa chạy được trên máy phát triển vì driver cũ; tự quay về CPU |
| Prompt Library, Prompt Builder, AI bên ngoài | Đã kiểm chứng |
| AI trên máy bằng Ollama | Đã chạy thử với `qwen3:4b-instruct` |
| Duyệt, lịch, hàng đợi, thử lại, chống đăng trùng, tạm dừng từng bài, chạy thử trước khi đăng | Đã kiểm chứng với Meta giả lập |
| Đăng Facebook Reels, bình luận Affiliate, số liệu | Đã viết theo tài liệu Meta, chưa chạy với Page thật |
| Affiliate Manager, nhập và hoàn tác báo cáo, link theo dõi, trang Doanh thu | Đã kiểm chứng với tệp mẫu tự tạo, chưa thử báo cáo thật từ Shopee |
| Sao lưu đầy đủ, khôi phục, kiểm tra môi trường | Đã kiểm chứng trên Linux với dữ liệu thử |
| Nhận dạng giọng nói bằng Faster Whisper | Đã viết, chưa chạy với mô hình thật |
| Script Windows | Đã viết, chưa chạy trên Windows; test trên CI Windows xanh ở commit `68a17cd`, giao diện mới chưa chạy trên CI |
| Kết nối và đăng YouTube, lịch trên YouTube, số liệu từng video | Đã kiểm chứng với Google giả lập, chưa chạy với kênh thật |
| Một video cho nhiều Page và kênh, nội dung riêng từng nơi | Đã kiểm chứng với Meta và Google giả lập |
| Nghiên cứu, kho ý tưởng, kế hoạch nội dung, 13 tác vụ AI | Đã kiểm chứng với AI bên ngoài; chưa chạy các tác vụ bằng Ollama thật |
| Quản lý Page và kênh: bài đăng, bình luận, playlist, phụ đề, thumbnail, Insights, YouTube Analytics | Đã kiểm chứng với Meta và Google giả lập, chưa chạy với tài khoản thật |
| Quy trình tự động, việc cần làm hôm nay, báo cáo, thử nghiệm, kiểm tra trước khi đăng | Đã kiểm chứng với nền tảng giả lập và câu trả lời dán tay; chưa chạy với Ollama thật |
| Tắt từ giao diện, tự chạy khi đăng nhập | Tắt: đã kiểm chứng trên Linux. Tự chạy: mới kiểm tra tệp được tạo. Chưa thử trên Windows |
| Đăng Instagram Reels, TikTok | **Chưa hỗ trợ.** Xuất gói để đăng tay rồi ghi nhận lại |
| Đăng nhập Facebook bằng OAuth | **Chưa hỗ trợ.** Dán token theo hướng dẫn |
| Gắn thẻ sản phẩm, nhãn Hợp tác trả phí | Tài liệu Reels API không có tham số; ứng dụng nhắc bạn làm tay |

## An toàn

- **Chế độ an toàn** (mặc định bật): các bài trên một Page hoặc kênh cách nhau ít nhất 15 phút, tối đa 5 bài trong 24 giờ, không đăng lại cùng một video.
- Bài lỡ giờ quá 10 phút không tự đăng bù mà chờ bạn quyết định.
- Khi không rõ nền tảng đã nhận bài chưa, ứng dụng đối chiếu trước, không gửi lại ngay.
- Token được cất ngoài cơ sở dữ liệu và che trong nhật ký.
- Ứng dụng không có đăng nhập và chỉ lắng nghe trên 127.0.0.1. Đừng mở ra Internet.

Bạn chịu trách nhiệm về quyền sử dụng video và việc tuân thủ chính sách của nền tảng.

## Tài liệu

- **[Hướng dẫn sử dụng toàn bộ hệ thống](docs/USER_GUIDE.md)**
- [Cài đặt, FFmpeg, Ollama, Whisper](docs/INSTALL.md)
- [Tạo ứng dụng Meta, token, quyền](docs/FACEBOOK_SETUP.md)
- [Tạo OAuth client và kết nối YouTube](docs/YOUTUBE_SETUP.md)
- [Kiểm tra đăng bài thật](docs/REAL_PUBLISH_CHECK.md)
- [AI bên ngoài, Prompt Library, biến](docs/AI_AND_PROMPTS.md)
- [Affiliate Manager](docs/AFFILIATE.md)
- [Sao lưu và khôi phục](docs/BACKUP_RESTORE.md)
- [Khả năng của từng nền tảng](docs/PLATFORMS.md)
- [Giao diện mới: ảnh trước và sau, kết quả kiểm tra](docs/FRONTEND_REDESIGN.md)
- Kế hoạch nâng cấp [3.0](docs/UPGRADE_3_0.md), [2.1](docs/UPGRADE_2_1.md), [2.0](docs/UPGRADE_PLAN.md) và [nhật ký thay đổi](CHANGELOG.md)
- [Kiến trúc](docs/ARCHITECTURE.md) và [API](docs/API.md)
- [Kế hoạch, checklist đã làm và chưa làm](IMPLEMENTATION_PLAN.md)

## Phát triển

```bash
cd backend && .venv/bin/pip install -r requirements-dev.txt
.venv/bin/pytest && .venv/bin/ruff check . && .venv/bin/mypy app
cd ../frontend && npm run typecheck && npm run lint && npm test && npm run build
npm run test:e2e        # chạy `npm run build` trước; cần Google Chrome; chạy với Meta giả lập và dữ liệu tạm
```

Test không gọi mạng thật. Test video cần FFmpeg. Đổi schema: thêm migration mới trong `backend/alembic/versions`, không sửa migration cũ.

Phím tắt: `Ctrl+K` mở bảng lệnh, `/` tìm trong trang, `[` thu gọn thanh bên, `Ctrl+S` lưu trong Studio, `Space` phát hoặc dừng, `?` xem tất cả.
