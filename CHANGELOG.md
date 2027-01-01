<!-- @author: Ngoc Luong <ngocluongg0101@gmail.com> -->
# Nhật ký thay đổi

## 2.0 (đang phát triển)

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
