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
| 5. Studio tạo nhiều clip | ✅ | Làm ở [3.0](UPGRADE_3_0.md) |
| 6. AI theo nền tảng | ⬜ | Prompt Library của bản cũ vẫn dùng được |
| 7. Affiliate cho YouTube | 🔶 | Link theo kênh, nhắc đặt link bằng tay; chưa có YouTube Shopping |
| 8. YouTube Analytics | 🔶 | Lượt xem, thích, bình luận; chưa dùng YouTube Analytics API |
| 9. Lập kế hoạch nội dung | ⬜ | |
| 10. Giao diện | 🔶 | Các trang xuất bản, lịch, tài khoản, số liệu. Giữ màu theo `DESIGN.md` |
| 11. Bảo mật | ✅ | Xem [ARCHITECTURE.md](ARCHITECTURE.md#bảo-mật) |
| 12. Kiểm thử | ✅ | Cho phần đã làm |

## Kiểm toán sau khi CI báo lỗi (01/01/2027)

[Lượt chạy 53091373045](https://github.com/ngocluong0101/ContentFlowAI/actions/runs/53091373045): 6 test trình duyệt hỏng, 9 test không chạy.

**Nguyên nhân:** `playwright.config.ts` truyền `../frontend/dist`, tính từ `backend/`. `Settings` lại tính đường dẫn tương đối từ thư mục dự án, nên tìm giao diện bên ngoài repo. API vẫn báo khỏe nên Playwright chạy tiếp và mọi trang trả về 404. Lỗi bị bỏ sót vì trên máy phát triển test luôn được chạy với `E2E_DIST` là đường dẫn tuyệt đối.

**Cách sửa:** Playwright truyền đường dẫn tuyệt đối. Máy chủ thử kiểm tra `index.html` và các tệp `assets` mà nó dùng, thiếu thì dừng trước khi chạy test. Quy tắc của `Settings` giữ nguyên.

### Kết quả chạy lại trên Linux

| Kiểm tra | Kết quả |
| --- | --- |
| Lệnh CI cũ, trước khi sửa | 6 hỏng, 9 không chạy, giống GitHub |
| Test trình duyệt, lệnh giống CI | 15/15 đạt, trong dự án và trong một bản sao sạch |
| Test backend | 310 đạt (trước là 292) |
| Test frontend | 8 đạt |
| Ruff, MyPy, ESLint, TypeScript, build | Sạch |
| Artifact | Một test cố tình hỏng tạo đủ ảnh, `trace.zip` và `error-context.md`; việc tải lên GitHub chưa chạy thử |

### Rà soát YouTube

| Vấn đề | Cách sửa |
| --- | --- |
| Kết nối im lặng chặn cổng nhận quyền | Bỏ qua sau 3 giây |
| Windows có thể cho chương trình khác dùng chung cổng đó | Giữ cổng độc quyền |
| Quyền chưa xác nhận nằm mãi trong bộ nhớ | Xóa sau 10 phút |
| Địa chỉ phiên tải còn sót khi ngắt kết nối, xóa video, bỏ dở bài, hoặc ứng dụng dừng đột ngột | Xóa cùng lúc; bài bỏ dở giữ tối đa 7 ngày |
| Chưa xác nhận lại video mỗi 30 ngày như chính sách yêu cầu | Lấy lại từ ngày 25; không xác nhận được thì xóa số liệu |
| Câu trả lời gốc của YouTube được lưu không thời hạn | Không lưu nữa |
| Dữ liệu cũ sau khi khôi phục vẫn còn số liệu YouTube | Xóa khỏi bản cũ |

Đã có sẵn và đúng: PKCE, `state` dùng một lần, danh sách máy chủ tải lên được phép, không theo chuyển hướng, che bí mật trong nhật ký.

### Windows

CI chạy cả `windows-latest`. [Lượt 53093808694](https://github.com/ngocluong0101/ContentFlowAI/actions/runs/53093808694) (commit `d8e13da`) là lượt đầu trên Windows:

| Job | Kết quả |
| --- | --- |
| Backend Linux | 310/310 đạt |
| Backend Windows | 309/310 đạt |
| Frontend Linux và Windows, gồm 15 test trình duyệt | Đạt |

**Test hỏng:** `test_filename_stays_one_argument` ghi cứng đường dẫn kiểu Linux, còn Windows dùng dấu `\`. Mã tạo lệnh FFmpeg không sai. Test giờ kiểm tra cả đường dẫn Linux lẫn Windows trên mọi hệ điều hành: tên tệp phải nằm ngay sau `-i`, đúng từng ký tự, và không xuất hiện ở đối số nào khác. Khi cố tình làm hỏng mã theo ba cách (bỏ `file:`, tách theo dấu cách, thêm dấu nháy), test đều báo lỗi.

Kết quả chạy lại trên Linux sau khi sửa: 311 test backend, 8 test frontend, 15 test trình duyệt đạt; lint, kiểm tra kiểu và build sạch. **Kết quả trên Windows chờ lượt CI tiếp theo.**

**Cảnh báo `ConnectionResetError: [WinError 10054]`:** không cần sửa. Trình duyệt ngắt kết nối trước, rồi asyncio trên Windows gặp lỗi khi đóng phía còn lại. Lúc đó ứng dụng đã xử lý xong kết nối.

- Theo mô phỏng trên Linux, các yêu cầu vẫn được trả lời đủ. Tác dụng phụ duy nhất là máy chủ API có thể không tự thoát khi tắt ứng dụng.
- `start.ps1` đã dừng hẳn tiến trình sau 20 giây. API không có việc dọn dẹp nào lúc tắt, còn worker là tiến trình riêng nên không bị ảnh hưởng.
- Không ẩn cảnh báo này, vì làm vậy có thể che lỗi kết nối thật.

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

## Giai đoạn tiếp theo: Studio tạo nhiều clip (đã làm ở 3.0)

| Việc | Tận dụng | Nghiệm thu |
| --- | --- | --- |
| Gợi ý đoạn cắt từ lời nói, cảnh, khoảng lặng | `video_engine/`, Whisper, SRT | Mốc thời gian sai bị từ chối; dùng được khi không có AI |
| Nhiều clip từ một video, dựng hàng loạt | `ProcessSpec`, `video_versions`, bảng tác vụ | Một video tạo ít nhất hai clip dọc đúng mốc; tệp gốc không đổi |
| Preset tự tạo, bộ nhận diện theo kênh | `PRESETS`, `media_assets` | Ghi đè được cho từng clip |

Sau đó là YouTube Analytics API, rồi kế hoạch nội dung và prompt theo nền tảng.
