<!-- @author: Ngoc Luong <ngocluongg0101@gmail.com> -->
# Khả năng của từng nền tảng

Chỉ ghi điều có trong mã hiện tại. Trang **Tài khoản kết nối** hiển thị cùng bảng này, lấy từ `GET /api/platforms`.

| | Facebook Reels | YouTube | Instagram Reels | TikTok |
| --- | --- | --- | --- | --- |
| Kết nối | Token dán tay | OAuth 2.0, PKCE | Chưa hỗ trợ | Chưa hỗ trợ |
| Kiểm tra video trước khi gửi | Có | Có | Không | Không |
| Tải tiếp khi mất mạng | Có | Có, từng khối 8 MB | Không | Không |
| Máy này đăng đúng giờ | Có | Có | Không | Không |
| Nền tảng tự đăng đúng giờ | Chưa dùng | Có | Không | Không |
| Số liệu | Từng bài, Page Insights | Từng video, YouTube Analytics | Không | Không |
| Danh sách bài có sẵn | Có, trừ Reels đăng ngoài ứng dụng | Có | Không | Không |
| Đọc, trả lời bình luận | Có, cần thêm quyền | Có, cần thêm quyền | Không | Không |
| Playlist, phụ đề, thumbnail | Không | Có, cần thêm quyền | Không | Không |
| Link Affiliate bấm được | Caption, một bình luận | Không, trong Shorts phải đặt tay | Không | Không |
| Đã kiểm chứng | Với Meta giả lập | Với Google giả lập | | |
| Cách thay thế | | | Xuất gói, ghi nhận bài đăng tay | Xuất gói, ghi nhận bài đăng tay |

**Chưa nền tảng nào được xác minh bằng tài khoản thật.** Xem [REAL_PUBLISH_CHECK.md](REAL_PUBLISH_CHECK.md).

## YouTube

- **Shorts:** không có API riêng cho Shorts. Ứng dụng dùng `videos.insert`; YouTube tự xếp loại video vuông hoặc dọc, dài tối đa 3 phút. #Shorts không quyết định việc này.
- **Hiển thị** mặc định là Riêng tư và luôn được gửi rõ ràng, vì YouTube coi thiếu trường này là Công khai.
- **Khai báo** dành cho trẻ em, quảng cáo trả phí, nội dung tổng hợp được gửi theo đúng lựa chọn của bạn. Câu hỏi về trẻ em bắt buộc trả lời trước khi duyệt.
- **Liên kết** trong mô tả và bình luận của Shorts [không bấm được](https://support.google.com/youtube/answer/13748639). Ứng dụng nhắc bạn đặt link ở trang kênh hoặc video liên quan.
- **Số liệu** hiển thị nguyên như YouTube trả về. [Chính sách](https://developers.google.com/youtube/terms/developer-policies) không cho gộp hoặc tự tạo chỉ số mới, nên không có tổng, tỷ lệ tương tác hay phân tích AI cho YouTube. Dữ liệu không được xác nhận lại trong 30 ngày sẽ bị xóa.
- **YouTube Analytics** được đọc trực tiếp khi mở trang và không lưu vào máy. Doanh thu quảng cáo chỉ có khi kênh đã bật kiếm tiền và luôn tách khỏi hoa hồng Affiliate.
- **Thumbnail** có thể bị từ chối nếu kênh chưa xác minh số điện thoại. Khi đó hãy tải ảnh về rồi đặt trong YouTube Studio.
- **Phải làm tay:** video liên quan, YouTube Shopping. API không có thao tác này.

## Facebook

- Meta không trả về Reels trong danh sách bài của Page. Reels đăng ngoài ứng dụng phải ghi nhận bằng tay.
- Page Insights cần quyền `read_insights`, Page từ 100 lượt thích, mỗi lần tối đa 90 ngày, và không gồm tương tác trên Reels.
- Ứng dụng không nhắn tin và không trả lời hàng loạt.

## Ghi nhận bài đăng tay

**Xuất gói để đăng tay** (Studio, thẻ Xuất bản) tạo tệp zip gồm video và nội dung. Sau khi đăng, vào **Lịch sử đăng bài > Ghi nhận bài đăng tay** và dán liên kết. Bài có nhãn "Đăng tay" và không tự lấy số liệu.
