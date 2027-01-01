<!-- @author: Ngoc Luong <ngocluongg0101@gmail.com> -->
# ContentFlow AI · Rà soát giao diện 3.0

Mốc đối chiếu `68a17cd`. Chỉ thay đổi lớp hiển thị và kiểm thử frontend.

## Checklist bảo toàn

| Phạm vi | Điều cần giữ | Kiểm chứng |
| --- | --- | --- |
| Khung ứng dụng | URL, tham số, phím tắt Ctrl+K, /, [, Ctrl+S, Space, ?, focus khi đóng | layout, kiểm tra bàn phím |
| Thư viện và Studio | Nhập, nguồn, phiên bản, cắt tách ghép, phụ đề, Brand Kit, lưu | flow, flow_clips |
| AI, nghiên cứu, ý tưởng | Kiểm tra phản hồi, dữ liệu thủ công, ngày dự kiến và hạn chế chuyển cột | growth |
| Tự động hóa | Bốn mẫu, chờ người dùng, không bỏ qua duyệt, dừng, thử lại | growth_operations |
| Chất lượng | Lỗi chặn, cảnh báo, quyền sử dụng, xác nhận trước khi duyệt | growth_operations |
| Lịch và hàng đợi | Múi giờ, ID, đối chiếu, thử lại, lịch từ xa, hủy | flow, flow_youtube, pytest |
| Facebook, YouTube | Quyền, OAuth, bình luận, video, SEO, playlist, phụ đề, thumbnail, số liệu | growth, flow_youtube |
| Affiliate, doanh thu | Liên kết, chiến dịch, nhập báo cáo, hoàn tác | flow, growth |
| Báo cáo | Khoảng ngày, CSV, thử nghiệm, giới hạn kết luận | growth_operations |
| Hệ thống | Nhật ký, sao lưu, khôi phục, xác nhận hành động nhạy cảm | flow, growth_operations, pytest |

Các bộ kiểm thử trên bao phủ từng nhóm ở mức khác nhau. Không suy ra rằng mọi tổ hợp trong bảng đều đã được kiểm tra trên trình duyệt.

## Trước và sau

Ảnh chụp từ máy chủ thử với Meta và Google giả lập, khổ 1280×720. Bên trái là bản cũ ở nền sáng mặc định, bên phải là bản mới ở nền tối mặc định. Số lượng video và tài khoản khác nhau vì hai ảnh chụp ở hai lượt test.

| Trang | Ảnh | Khác biệt chính |
| --- | --- | --- |
| Tổng quan | [dashboard.jpg](images/redesign/dashboard.jpg) | Bảy thẻ số riêng, lịch 7 ngày, hiệu suất tách Facebook và YouTube |
| Quy trình tự động | [automation.jpg](images/redesign/automation.jpg) | Các bước nối thành đường, bước hiện tại nổi bật |
| Kiểm tra trước khi đăng | [quality-check.jpg](images/redesign/quality-check.jpg) | Đếm và gom theo lỗi chặn, cần xem, thông tin |
| Facebook | [facebook.jpg](images/redesign/facebook.jpg) | Thông tin Page và trạng thái kết nối ở đầu mọi thẻ |

## Các trang đã nâng cấp

**Sửa bố cục riêng:** Tổng quan, Thư viện video, Ý tưởng và kế hoạch, Quy trình tự động (danh sách và chi tiết), Kiểm tra trước khi đăng trong Studio, Lịch đăng bài, Hàng đợi xuất bản, Tài khoản kết nối, Facebook (4 thẻ), YouTube (8 thẻ), Phân tích hiệu suất, Nhật ký.

**Giữ bố cục, đổi theo thành phần dùng chung:** các phần còn lại của Studio, Nghiên cứu nội dung, AI Assistant, Prompt Library, Affiliate Manager, Doanh thu, Lịch sử đăng bài, Báo cáo và thử nghiệm, Theo dõi hệ thống, Cài đặt. Các trang này đã có bố cục hợp với thiết kế mới, nên chỉ đổi màu, thẻ, nút, bảng, hộp thoại và bộ lọc.

Khung ứng dụng: menu chia lại thành 7 nhóm, nhóm nào cũng gập được. Mọi địa chỉ trang và phím tắt giữ nguyên.

## Hệ thống thiết kế

Màu, bo góc, chữ và quy tắc dùng nằm ở [DESIGN.md](../DESIGN.md). Mã nguồn: `frontend/src/index.css` (giá trị), `frontend/tailwind.config.js` (tên), `frontend/src/components/ui` (thành phần). Không thêm thư viện.

Mọi màu chữ đạt tương phản ít nhất 4,5:1 trên từng bề mặt ở cả hai nền, tính từ giá trị token.

## Kết quả kiểm tra

Chạy trên Linux ngày 2027-01-01. Chưa chạy trên Windows và chưa chạy trên GitHub.

| Kiểm tra | Mốc `68a17cd` | Bản mới |
| --- | --- | --- |
| Backend (pytest) | 429 | 429 đạt |
| Frontend (npm test) | 10 | 10 đạt |
| Trình duyệt (Playwright) | 36 | 42 đạt, gồm 36 test cũ không sửa |
| ESLint, TypeScript, Ruff, MyPy, build | Sạch | Sạch |

Không tệp nào trong `backend/` thay đổi. Sáu test mới nằm ở `frontend/e2e/redesign.spec.ts`: tương phản của mục menu đang chọn ở hai nền, nhóm menu gập, liên kết của thẻ số, bước chờ người dùng, và lịch 7 ngày khi máy chủ lỗi.

### Xem bằng mắt

- Tất cả trang ở nền tối 1440 px. Các trang chính ở nền sáng 1440 px, và ở 1920, 1280, 1024, 390 px.
- Test tự động xác nhận không trang nào tràn ngang ở 1440, 1280, 768 và 390 px.
- Trạng thái đã xem: chưa có dữ liệu, có dữ liệu, máy chủ lỗi, chưa kết nối tài khoản, tên tiếng Việt dài, hộp thoại.

Lỗi tìm thấy khi xem ảnh và đã sửa: chữ của mục menu đang chọn khó đọc ở nền sáng, nhãn trong thư viện bị cắt, bộ lọc Doanh thu bị bóp hẹp trên điện thoại, lịch 7 ngày hiện khung chờ mãi khi máy chủ lỗi, đường dẫn trong Studio xuống hai dòng ở 1280 px.

## Dung lượng

Tổng các tệp đã nén gzip: 676,6 kB thành 682,1 kB (tăng 0,8%). Phần tăng chủ yếu ở Tổng quan (6,0 thành 8,3 kB), CSS và Quy trình tự động. Không tải gì từ Internet. Lịch 7 ngày ở Tổng quan hỏi lại danh sách bài mỗi 30 giây.

## Giới hạn

- Thẻ số ở Tổng quan không có đường xu hướng, vì API không trả về lịch sử của các số này.
- Ứng dụng chỉ nhắc kiểm tra bình luận, không biết có bình luận mới.
- Meta không trả về Reels đăng ngoài ứng dụng, nên trang Facebook không liệt kê chúng.
- Tương phản và bàn phím đã kiểm tra, nhưng chưa thử với trình đọc màn hình. Chưa thể nói là đạt trọn vẹn WCAG 2.2 AA.

Không phát hiện lỗi backend nào trong lần nâng cấp này.
