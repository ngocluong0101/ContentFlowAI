<!-- @author: Ngoc Luong <ngocluongg0101@gmail.com> -->
# Nhật ký thay đổi

## 3.0 (đang phát triển)

### Thêm mới
- Thẻ **Clip** trong Studio: tạo nhiều clip từ một video, mỗi clip thành video riêng có nội dung, lượt duyệt và lịch riêng. Dựng hàng loạt, hủy, chạy lại, tách, hoàn tác.
- Gợi ý đoạn cắt theo khoảng lặng, chuyển cảnh và lời thoại, kèm lý do. Nhờ AI chọn đoạn theo số dòng phụ đề.
- Ghép đoạn, tốc độ, âm lượng, hiện và mờ dần, chữ trên hình, mở đầu và kết thúc.
- Brand Kit cho từng Page hoặc kênh; cỡ video riêng; preset YouTube 16:9.
- Nhập, xuất phụ đề VTT; hộp nền sau chữ; vùng an toàn ước lượng; lưu khung hình thành ảnh.
- Tùy chọn mã hóa bằng card NVIDIA, tự quay về CPU khi lỗi.
- Mục **Facebook**: thông tin và quyền của Page, bài đã đăng, bình luận, Insights.
- Mục **YouTube**: kênh, video, SEO, Thumbnail Studio, playlist, phụ đề, bình luận, YouTube Analytics. Quyền thêm chỉ xin khi bạn chọn.
- **Nghiên cứu nội dung** và **Ý tưởng và kế hoạch**: ngách, tài liệu tham khảo, bảng cột, xếp kế hoạch 7, 14, 30 ngày, hiện trên lịch.
- 13 **Tác vụ** AI cho cả AI bên ngoài và Ollama; hội thoại được lưu, mở lại, xuất và xóa.
- Sản phẩm có ngày xem giá, nguồn hoa hồng, thông tin đã kiểm chứng. Chiến dịch gồm Page, kênh, bài đăng, hoa hồng và việc đặt link từng nơi.
- **Quy trình tự động**: bốn mẫu nối các bước có sẵn, luôn dừng để bạn chọn và duyệt. Không tự đăng.
- **Việc cần làm hôm nay** ở Tổng quan; **Báo cáo và thử nghiệm**; **Theo dõi hệ thống**.
- **Kiểm tra trước khi đăng** trong thẻ Xuất bản, có cảnh báo video gần giống trong thư viện.
- Tắt ứng dụng từ giao diện hoặc `scripts/stop`; tự chạy khi đăng nhập (mặc định tắt).

- Giao diện mới trên toàn bộ trang: nền tối xanh đen làm mặc định, nền sáng có bảng màu riêng. Chi tiết ở [docs/FRONTEND_REDESIGN.md](docs/FRONTEND_REDESIGN.md).
- Tổng quan có lịch 7 ngày gồm bài đăng và ý tưởng dự kiến, và hiệu suất tách riêng Facebook, YouTube.
- Kiểm tra trước khi đăng gom theo ba mức và đếm số mục mỗi mức.

### Sửa lỗi
- Chiến dịch tạo trên giao diện không gắn được vào link theo dõi.

### Thay đổi khác
- Rời Studio khi phụ đề hoặc clip chưa lưu giờ cũng được hỏi lại.
- Duyệt nội dung còn cảnh báo phải xem danh sách cảnh báo trước. Còn lỗi thì không đăng được.
- CI ghi tên test trình duyệt bị hỏng ra trang kết quả.
- Migration `0005`, `0006`, `0007`. Cơ sở dữ liệu được sao lưu tự động trước khi nâng cấp.

## 2.1

### Thêm mới
- Kết nối kênh YouTube bằng OAuth 2.0; bạn xác nhận đúng kênh trước khi lưu.
- Đăng YouTube: tải tiếp sau khi mất mạng hoặc khởi động lại, tiêu đề, mô tả, thẻ, hiển thị và các khai báo riêng cho từng kênh.
- Hai kiểu lịch cho YouTube: YouTube tự đăng, hoặc máy này đăng. Đổi và hủy lịch trên YouTube từ Hàng đợi.
- Một video đăng lên nhiều Page và kênh, mỗi nơi có nội dung, phiên bản video và lịch riêng. Một nơi lỗi không làm đăng lại nơi khác.
- Theo dõi hạn mức YouTube API; ghi nhận bài đăng tay; lọc theo nền tảng; cảnh báo hai bài quá sát nhau trên lịch.
- Số liệu gốc của từng video YouTube, tách khỏi Facebook.

### Sửa lỗi
- Test trình duyệt trên CI tìm giao diện sai thư mục nên hỏng toàn bộ. Máy chủ thử giờ dừng ngay và in đường dẫn bị thiếu.
- Kết nối im lặng của trình duyệt có thể chặn bước trả quyền từ Google.
- Địa chỉ phiên tải YouTube còn sót lại sau khi ngắt kết nối, xóa video hoặc bỏ dở bài.
- Số liệu YouTube không được xác nhận lại trong 30 ngày giờ bị xóa; trước đó ứng dụng lấy lại từ ngày thứ 25.
- Khôi phục dữ liệu không còn để lại số liệu YouTube trong bản dữ liệu cũ.

### Thay đổi khác
- CI chạy trên cả Linux và Windows, và lưu ảnh, trace, ngữ cảnh lỗi khi test trình duyệt hỏng.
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
