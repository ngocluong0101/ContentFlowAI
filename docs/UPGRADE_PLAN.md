<!-- @author: Ngoc Luong <ngocluongg0101@gmail.com> -->
# Kế hoạch nâng cấp 2.0

> Phần tiếp theo nằm ở [UPGRADE_2_1.md](UPGRADE_2_1.md).

Trạng thái: ✅ đã kiểm chứng trên máy · 🔶 một phần · ⬜ chưa làm · ⛔ bị chặn. "Kiểm chứng" nghĩa là test với Meta giả lập hoặc dữ liệu thử, không phải Page thật.

## Mốc ban đầu

Trước khi sửa (commit `250b7a3`): 171 test backend, 8 test frontend, lint, kiểm tra kiểu và build đều đạt. Chưa có CI và kiểm thử trình duyệt.

Kiểm toán cho thấy luồng đăng đã có khóa chống trùng, nhận việc nguyên tử, đối chiếu trước khi gửi lại và bình luận tách riêng. Ba lỗi dữ liệu được tìm thấy ở phần Affiliate, liệt kê trong [CHANGELOG.md](../CHANGELOG.md).

## Tổng quan

| Giai đoạn | Trạng thái | Còn thiếu |
| --- | --- | --- |
| P0 Vận hành và sửa dữ liệu | 🔶 | ⛔ Đăng thử lên Page thật; chạy script trên Windows |
| P1 Affiliate và doanh thu | ✅ | Đối chiếu với báo cáo thật từ mạng Affiliate |
| P2 Video Repurpose Studio | ⬜ | Toàn bộ phần mới |
| P3 Ý tưởng, kế hoạch, kênh | ⬜ | Toàn bộ phần mới |
| P4 Phân tích tăng trưởng | 🔶 | Mức tăng theo kỳ, báo cáo tăng trưởng, thử nghiệm |
| P5 Nhiều nền tảng | ⬜ | Chờ kiểm tra Facebook thật |

## P0

| Hạng mục | Trạng thái | Tệp chính | Bằng chứng |
| --- | --- | --- | --- |
| Gửi thành công, mất phản hồi, trùng, worker chết, giới hạn tần suất, token hỏng, lỡ lịch, lỗi bình luận | ✅ có từ trước | `scheduler/publishing.py`, `scheduler/queue.py` | `test_publishing.py`, `test_affiliate.py` |
| Tạm dừng từng bài | ✅ | `services/jobs.py` | `test_operations.py::TestPauseOneJob`, e2e |
| Chạy thử trước khi đăng | ✅ | `services/jobs.py::preflight` | `TestDryRun`, e2e |
| Lô nhập báo cáo, hoàn tác, loại tiền, trạng thái | ✅ | `services/affiliate_reports.py`, `services/tabular.py` | `test_revenue.py::TestImportHistory` |
| Sao lưu, kiểm tra, khôi phục | ✅ | `services/backup.py`, `cli.py` | `TestBackup`, chạy lệnh thật trên thư mục tạm |
| Kiểm tra môi trường | ✅ | `services/doctor.py` | `test_doctor` |
| Đăng lên Page thật | ⛔ cần token của bạn | | [REAL_PUBLISH_CHECK.md](REAL_PUBLISH_CHECK.md) |
| Windows | 🔶 đã viết, chưa chạy | `scripts/*.ps1` | |

## P1

| Hạng mục | Trạng thái | Tệp chính | Bằng chứng |
| --- | --- | --- | --- |
| Link theo dõi, link riêng từng Page | ✅ | `services/tracking.py` | `TestTracking` |
| Lưu link đã đăng, không sửa được | ✅ | `publication_links` | `test_published_link_is_frozen` |
| Quy nguồn theo Sub ID, xác định tay có lưu vết | ✅ | `services/revenue.py` | `TestAttribution` |
| Trang Doanh thu, lọc, xem từng dòng, xuất CSV | ✅ | `pages/RevenuePage.tsx` | `TestMetrics`, e2e |

CTR luôn để trống vì báo cáo Affiliate không có lượt hiển thị link.

## P4

- ✅ Cập nhật số liệu cho mọi bài, theo từng lượt 50 bài, dừng khi bị giới hạn tần suất.
- ✅ Worker tự lấy số liệu ở mốc 24 giờ, 72 giờ, 7 ngày (chấp nhận trễ tối đa 12 giờ), và so sánh lượt xem cùng tuổi bài.
- ⬜ Mức tăng giữa hai kỳ, phân tích theo hook, định dạng, giờ đăng; báo cáo tăng trưởng; theo dõi thử nghiệm.

## Giai đoạn tiếp theo: P2

| Việc | Tận dụng | Cần thêm | Nghiệm thu |
| --- | --- | --- | --- |
| Gợi ý đoạn cắt | `video_engine/`, transcript Whisper hoặc SRT | Dò cảnh và khoảng lặng bằng FFmpeg, bảng đoạn đề xuất | Mốc thời gian sai bị từ chối; dùng được khi không có AI |
| Dự án nhiều clip | `ProcessSpec`, `video_versions` | Công thức dựng có phiên bản, dựng hàng loạt | Một video tạo ít nhất hai clip dọc đúng mốc; tệp gốc không đổi |
| Bộ nhận diện | `media_assets`, kiểu phụ đề | Logo, phông, màu, CTA dùng lại | Ghi đè được cho từng clip |

Rủi ro: ổ đĩa của máy phát triển còn khoảng 17 GB, nên cần giới hạn số bản dựng thử.

## Migration

| Mã | Nội dung | Kiểm tra |
| --- | --- | --- |
| `0003` | Lô báo cáo, loại tiền, `paused`, ba bảng link và quy nguồn | Lên, xuống, lên lại trên dữ liệu mẫu và trên **bản sao** cơ sở dữ liệu thật |

Hạ về `0002` giữ dòng đang dùng của mỗi đơn và bỏ các bản cũ. Xem [BACKUP_RESTORE.md](BACKUP_RESTORE.md).
