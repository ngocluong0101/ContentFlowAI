<!-- @author: Ngoc Luong <ngocluongg0101@gmail.com> -->
# Kiểm tra đăng bài thật

Đến nay luồng đăng mới chạy với máy chủ Meta giả lập trong test. Hãy tự làm các bước sau trước khi tin dùng ứng dụng cho lịch đăng thật. Nên dùng một Page thử nghiệm và giữ ứng dụng Meta ở chế độ Development cho tới bước 5.

1. **Chuẩn bị.** Trang Tổng quan: Worker, FFmpeg, Facebook API đều sẵn sàng. Bấm Kiểm tra ở Tài khoản kết nối. Dùng video bạn có quyền sử dụng.
2. **Một bài đăng ngay.** Nhập video ngắn của bạn, tạo phiên bản Facebook Reels, chọn phiên bản đó ở thẻ Xuất bản, viết caption ghi rõ là bài thử, lưu, duyệt, Đăng ngay.
   - Hộp thoại đăng phải báo đạt mọi mục kiểm tra, và **ID Page** đúng là Page thử nghiệm.
   - Hàng đợi phải đi qua Đang tải lên, Facebook đang xử lý, rồi Đã đăng.
   - Bấm Xem trên Facebook. So caption, hashtag với bản xem trước.
   - Chỉ có **một** bài trên Page.
3. **Một bài lên lịch.** Hẹn 20 phút sau, đóng trình duyệt nhưng để script chạy. Bài phải lên đúng giờ, sai lệch dưới một phút trước khi bắt đầu tải.
4. **Mất mạng.** Lên lịch một bài, ngắt mạng trước giờ đăng, nối lại sau vài phút. Bài phải tự thử lại và chỉ xuất hiện một lần.
5. **Hiển thị công khai.** Chuyển ứng dụng Meta sang Live, mở liên kết bằng cửa sổ ẩn danh.
6. **Bình luận Affiliate (nếu dùng).** Đăng một bài có sản phẩm và chọn đặt link ở bình luận. Kiểm tra link giống hệt link gốc và chỉ có một bình luận. Tài liệu Meta không nhất quán về quyền bình luận trên Reels, nên đây là phần cần kiểm tra kỹ nhất.
7. **Tạm dừng một bài.** Lên lịch hai bài, tạm dừng một bài. Chỉ bài còn lại được đăng.
8. **Token hết hạn.** Gỡ quyền của ứng dụng trong cài đặt Facebook, rồi để một bài tới giờ. Bài phải dừng ở Thất bại, báo token, và không có gì xuất hiện trên Page. Kết nối lại rồi Thử lại: chỉ có một bài.
9. **Số liệu.** Sau vài giờ, bấm Cập nhật số liệu ở trang Phân tích hiệu suất. Chỉ số nào Meta không trả về phải ghi "Không khả dụng" kèm lý do.

Xong thì xóa bài thử trực tiếp trên Facebook. Nếu một bước sai, mở chi tiết bài trong Hàng đợi, xem mục "Phản hồi từ Facebook" (token đã được che).

## Khi bài ở trạng thái "Cần kiểm tra"

Ứng dụng không chắc Facebook đã nhận lệnh đăng hay chưa. Bấm **Thử lại**: ứng dụng hỏi Facebook về video đã gửi trước, không tạo bài mới khi chưa rõ kết quả.
