<!-- @author: Ngoc Luong <ngocluongg0101@gmail.com> -->
# Kiểm tra đăng bài thật

Đến nay luồng đăng mới chạy với máy chủ Meta giả lập trong test. Hãy tự làm các bước sau trước khi tin dùng ứng dụng cho lịch đăng thật. Nên dùng một Page thử nghiệm và giữ ứng dụng Meta ở chế độ Development cho tới bước 5.

1. **Chuẩn bị.** Trang Tổng quan: Worker, FFmpeg, Facebook API đều sẵn sàng. Bấm Kiểm tra ở Tài khoản kết nối. Dùng video bạn có quyền sử dụng.
2. **Một bài đăng ngay.** Nhập video ngắn của bạn, tạo phiên bản Facebook Reels, chọn phiên bản đó ở thẻ Xuất bản, viết caption ghi rõ là bài thử, lưu, duyệt, Đăng ngay.
   - Hộp thoại đăng phải báo đạt mọi mục kiểm tra, và **ID Page** đúng là Page thử nghiệm.
   - Hàng đợi phải đi qua Đang tải lên, Nền tảng đang xử lý, rồi Đã đăng.
   - Bấm Xem trên Facebook. So caption, hashtag với bản xem trước.
   - Chỉ có **một** bài trên Page.
3. **Một bài lên lịch.** Hẹn 20 phút sau, đóng trình duyệt nhưng để script chạy. Bài phải lên đúng giờ, sai lệch dưới một phút trước khi bắt đầu tải.
4. **Mất mạng.** Lên lịch một bài, ngắt mạng trước giờ đăng, nối lại sau vài phút. Bài phải tự thử lại và chỉ xuất hiện một lần.
5. **Hiển thị công khai.** Chuyển ứng dụng Meta sang Live, mở liên kết bằng cửa sổ ẩn danh.
6. **Bình luận Affiliate (nếu dùng).** Đăng một bài có sản phẩm và chọn đặt link ở bình luận. Kiểm tra link giống hệt link gốc và chỉ có một bình luận. Tài liệu Meta không nhất quán về quyền bình luận trên Reels, nên đây là phần cần kiểm tra kỹ nhất.
7. **Tạm dừng một bài.** Lên lịch hai bài, tạm dừng một bài. Chỉ bài còn lại được đăng.
8. **Token hết hạn.** Gỡ quyền của ứng dụng trong cài đặt Facebook, rồi để một bài tới giờ. Bài phải dừng ở Thất bại, báo token, và không có gì xuất hiện trên Page. Kết nối lại rồi Thử lại: chỉ có một bài.
9. **Số liệu.** Sau vài giờ, bấm Cập nhật số liệu ở trang Phân tích hiệu suất. Chỉ số nào Meta không trả về phải ghi "Không khả dụng" kèm lý do.

10. **Bình luận.** Dùng tài khoản khác bình luận vào bài thử. Mở Facebook > Bình luận: nội dung và giờ phải đúng. Trả lời một câu: trên Page chỉ có **một** câu trả lời. Đây là phần tài liệu Meta mô tả chưa đủ, nên cần kiểm tra kỹ.
11. **Insights.** So số trong Facebook > Insights với Meta Business Suite cùng khoảng ngày.

Xong thì xóa bài thử trực tiếp trên Facebook. Nếu một bước sai, mở chi tiết bài trong Hàng đợi, xem mục "Phản hồi từ Facebook" (token đã được che).

## YouTube

Làm phần này sau khi đã [kết nối kênh](YOUTUBE_SETUP.md). Dùng video do bạn sở hữu và giữ **Riêng tư** cho tới bước 4.

1. **Một video riêng tư.** Tạo phiên bản YouTube Shorts, chọn kênh ở thẻ Xuất bản, trả lời câu hỏi về trẻ em, để Hiển thị là Riêng tư, duyệt, Đăng ngay. Bài phải dừng ở **Đã tải lên, riêng tư**. Trong YouTube Studio có đúng **một** video, đúng tiêu đề, mô tả và các khai báo.
2. **Mất mạng giữa lúc tải.** Dùng video vài trăm MB, ngắt mạng khi thanh tiến độ đang chạy rồi nối lại. Tiến độ phải đi tiếp, không về 0, và chỉ có một video.
3. **Khởi động lại.** Tắt ứng dụng giữa lúc tải rồi mở lại. Kết quả như bước 2.
4. **Lịch trên YouTube.** Chọn Hiển thị là Công khai, lên lịch sau 30 phút với **YouTube tự đăng**. Chờ trạng thái **Đã hẹn trên YouTube**, kiểm tra giờ trong YouTube Studio, rồi tắt ứng dụng. Video phải tự công khai đúng giờ.
5. **Đổi và hủy lịch** (nếu đã cấp quyền quản lý). Đổi giờ rồi hủy từ Hàng đợi, so lại với YouTube Studio sau mỗi lần.
6. **Shorts.** Xem YouTube có xếp video vào thẻ Shorts của kênh không. Ứng dụng không quyết định được việc này.
7. **Số liệu và hạn mức.** Cập nhật số liệu, rồi so thẻ hạn mức với Cloud Console.
8. **Trung tâm YouTube** (nếu đã cấp quyền thêm). Trên video riêng tư: thêm vào một playlist thử, tải một phụ đề, đặt thumbnail, trả lời một bình luận của chính bạn. Mỗi thao tác chỉ được xuất hiện một lần trong YouTube Studio. So trang Analytics với YouTube Studio.
9. **Ngắt kết nối.** Ứng dụng phải biến mất khỏi trang quyền của tài khoản Google.

Xong thì xóa video thử trong YouTube Studio.

## Khi bài ở trạng thái "Cần kiểm tra"

Ứng dụng không chắc Facebook đã nhận lệnh đăng hay chưa. Bấm **Thử lại**: ứng dụng hỏi Facebook về video đã gửi trước, không tạo bài mới khi chưa rõ kết quả. Với YouTube, nếu phiên tải đã hết hạn, hãy tìm video trong YouTube Studio và dán liên kết vào chi tiết bài.
