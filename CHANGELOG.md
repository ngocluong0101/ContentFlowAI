<!-- @author: Ngoc Luong <ngocluongg0101@gmail.com> -->
# Nhật ký thay đổi

## 2.1 (đang phát triển)

### Thêm mới
- Kết nối kênh YouTube bằng OAuth 2.0; bạn xác nhận đúng kênh trước khi lưu.
- Đăng YouTube: tải tiếp sau khi mất mạng hoặc khởi động lại, tiêu đề, mô tả, thẻ, hiển thị và các khai báo riêng cho từng kênh.
- Hai kiểu lịch cho YouTube: YouTube tự đăng, hoặc máy này đăng. Đổi và hủy lịch trên YouTube từ Hàng đợi.
- Một video đăng lên nhiều Page và kênh, mỗi nơi có nội dung, phiên bản video và lịch riêng. Một nơi lỗi không làm đăng lại nơi khác.
- Theo dõi hạn mức YouTube API; ghi nhận bài đăng tay; lọc theo nền tảng; cảnh báo hai bài quá sát nhau trên lịch.
- Số liệu gốc của từng video YouTube, tách khỏi Facebook.

### Thay đổi khác
- `GET /api/accounts` trả về mọi nền tảng. `GET /api/accounts/facebook` chỉ còn Facebook.
- Migration `0004`. Cơ sở dữ liệu được sao lưu tự động trước khi nâng cấp.

## 2.0

### Sửa lỗi
- **Mất dữ liệu Affiliate:** nhập báo cáo mới rồi xóa nó từng xóa luôn đơn của báo cáo cũ. Giờ mỗi lần nhập được giữ riêng và hoàn tác được.
- Đơn có trạng thái lạ không còn được tính là đơn hợp lệ hoặc hoa hồng đang chờ. **Tỷ lệ chuyển đổi có thể thấp hơn trước.**
- Số tiền như `1234.567` hoặc `0.125` không còn bị đọc nhầm dấu thập phân.
- Dòng có số tiền không đọc được bị loại kèm lý do, không còn lặng lẽ để trống.
- Cập nhật số liệu không còn dừng ở 50 bài mới nhất.

### Thêm mới
- Trang Doanh thu, link theo dõi theo video và Page, quy nguồn theo Sub ID, xác định nguồn bằng tay.
- Nhiều loại tiền khi nhập báo cáo; xác nhận ý nghĩa từng trạng thái; trạng thái Đã thanh toán.
- Tạm dừng từng bài; chạy thử trước khi đăng; chặn lên lịch sau ngày token hết hạn.
- Sao lưu đầy đủ, kiểm tra bản sao lưu, lệnh `restore` và `doctor`.
- Tự lấy số liệu khi bài được 24 giờ, 72 giờ, 7 ngày; so sánh lượt xem cùng tuổi bài.
- Kiểm thử trong trình duyệt, GitHub Actions, khóa phiên bản thư viện Python.

### Thay đổi khác
- `DELETE /api/affiliate/reports/{id}` giờ là hoàn tác, không xóa dòng nào.
- Migration `0003`. Cơ sở dữ liệu được sao lưu tự động trước khi nâng cấp.
