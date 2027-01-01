<!-- @author: Ngoc Luong <ngocluongg0101@gmail.com> -->
# Kế hoạch nâng cấp 2.1

Ký hiệu: ✅ đã kiểm chứng bằng test tự động và Chrome, với Meta và Google giả lập · 🔶 một phần · ⬜ chưa làm · ⛔ cần bạn cung cấp tài khoản thật

## Mốc ban đầu

Bản 2.0 (`1c81554`): 224 test backend, 8 test frontend đạt; Ruff, MyPy, TypeScript sạch. Affiliate, Doanh thu, link theo dõi, sao lưu, chạy thử, tạm dừng từng bài và CI đã có nên không làm lại. YouTube chỉ là khai báo "chưa hỗ trợ".

## Trạng thái từng giai đoạn

| Giai đoạn | Trạng thái | Ghi chú |
| --- | --- | --- |
| 0. Kiểm toán | ✅ | Tệp này |
| 1. Kiến trúc đa nền tảng | ✅ | Bảng khả năng, phiên tải tách khỏi mã video |
| 2. YouTube OAuth | ✅ giả lập, ⛔ thật | [YOUTUBE_SETUP.md](YOUTUBE_SETUP.md) |
| 3. Đăng YouTube Shorts | ✅ giả lập, ⛔ thật | Tải tiếp, hai kiểu lịch, hạn mức |
| 4. Đăng nhiều nền tảng | 🔶 | Nằm trong thẻ Xuất bản của Studio, chưa có trang soạn bài riêng |
| 5. Studio tạo nhiều clip | ⬜ | **Giai đoạn tiếp theo** |
| 6. AI theo nền tảng | ⬜ | Prompt Library của bản cũ vẫn dùng được |
| 7. Affiliate cho YouTube | 🔶 | Link theo kênh, nhắc đặt link bằng tay; chưa có YouTube Shopping |
| 8. YouTube Analytics | 🔶 | Lượt xem, thích, bình luận; chưa dùng YouTube Analytics API |
| 9. Lập kế hoạch nội dung | ⬜ | |
| 10. Giao diện | 🔶 | Các trang xuất bản, lịch, tài khoản, số liệu. Giữ màu theo `DESIGN.md` |
| 11. Bảo mật | ✅ | Xem [ARCHITECTURE.md](ARCHITECTURE.md#bảo-mật) |
| 12. Kiểm thử | ✅ | Cho phần đã làm |

## Phần đã thay đổi

| Phần | Tệp chính |
| --- | --- |
| Giao diện adapter | `integrations/base.py`, `registry.py`, `manual.py` |
| YouTube | `integrations/youtube/`, `services/youtube.py`, `services/quota.py`, `services/remote.py` |
| Hàng đợi | `scheduler/publishing.py`, `scheduler/queue.py`, `services/jobs.py`, `services/workflow.py` |
| Giao diện web | `features/accounts/`, `features/publishing/`, `features/jobs/`, các trang Tài khoản, Hàng đợi, Lịch, Lịch sử, Phân tích |
| Kiểm thử | `tests/test_youtube.py`, `tests/fake_youtube.py`, `e2e/flow_youtube.spec.ts` |

Không thêm thư viện nào. OAuth và lệnh tải lên dùng `httpx` có sẵn.

## Migration

`0004` thêm bảng `api_usage`, cột `source` và `visibility` cho lịch sử, `visibility` cho bài, `handle` cho tài khoản. Đã chạy lên, xuống, lên lại trên dữ liệu trống và trên **bản sao** cơ sở dữ liệu thật; số dòng không đổi. Hạ về `0003` làm mất bốn thứ trên.

## Rủi ro

| Rủi ro | Cách giảm |
| --- | --- |
| API thật khác bản giả lập | Thử một video Riêng tư trước, theo [REAL_PUBLISH_CHECK.md](REAL_PUBLISH_CHECK.md#youtube) |
| Mất phản hồi ở khối cuối, không biết video đã tạo chưa | Hỏi lại phiên cũ; không rõ thì dừng ở Cần kiểm tra, không tự tải lại |
| Lịch trên YouTube vẫn chạy khi ứng dụng tạm dừng | Giao diện nói rõ; muốn dừng phải hủy trên YouTube |
| Chính sách hoặc hạn mức của Google thay đổi | Hạn mức sửa được trong Cài đặt; đọc lại tài liệu trước khi nâng cấp |

## Giai đoạn tiếp theo: Studio tạo nhiều clip

| Việc | Tận dụng | Nghiệm thu |
| --- | --- | --- |
| Gợi ý đoạn cắt từ lời nói, cảnh, khoảng lặng | `video_engine/`, Whisper, SRT | Mốc thời gian sai bị từ chối; dùng được khi không có AI |
| Nhiều clip từ một video, dựng hàng loạt | `ProcessSpec`, `video_versions`, bảng tác vụ | Một video tạo ít nhất hai clip dọc đúng mốc; tệp gốc không đổi |
| Preset tự tạo, bộ nhận diện theo kênh | `PRESETS`, `media_assets` | Ghi đè được cho từng clip |

Sau đó là YouTube Analytics API, rồi kế hoạch nội dung và prompt theo nền tảng.
