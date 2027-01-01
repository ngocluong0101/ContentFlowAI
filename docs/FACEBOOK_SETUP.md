<!-- @author: Ngoc Luong <ngocluongg0101@gmail.com> -->
# Kết nối Facebook Page

Ứng dụng dùng Graph API chính thức (mặc định v27.0) và chỉ đăng lên **Page**, không đăng lên trang cá nhân hay nhóm. Giao diện của Meta hay thay đổi; nếu tên nút khác, hãy theo tài liệu được dẫn ở cuối trang.

## 1. Tạo ứng dụng Meta

1. Vào <https://developers.facebook.com/apps>, tạo ứng dụng có thể quản lý Page.
2. Tài khoản Facebook của bạn phải có vai trò trong ứng dụng (người tạo là quản trị viên) và có quyền quản lý Page.

Theo tài liệu của Meta, ứng dụng chỉ phục vụ người có vai trò trong đó thì cần **Standard Access**, không cần App Review. Quyền dùng cho người ngoài mới cần Advanced Access.

### Development hay Live?

> Theo Meta, dữ liệu tạo ra khi ứng dụng ở chế độ **Development** chỉ người có vai trò trong ứng dụng nhìn thấy.

- Để thử nghiệm: giữ chế độ Development.
- Để người xem thật thấy bài: chuyển ứng dụng sang **Live** trước khi đăng. Bài đã đăng lúc Development cũng sẽ hiển thị sau khi chuyển.

Ứng dụng này không đọc được chế độ của ứng dụng Meta, nên trạng thái "Đã đăng" không chứng minh rằng công chúng nhìn thấy bài.

## 2. Các quyền

| Quyền | Cần cho | Bắt buộc |
| --- | --- | --- |
| `pages_show_list` | Tìm Page bạn quản lý | Có |
| `pages_read_engagement` | Đọc trạng thái Page | Có |
| `pages_manage_posts` | Đăng Reels | Có |
| `read_insights` | Xem số liệu bài và Page | Không |
| `pages_read_user_content` | Đọc bình luận của người xem | Không |
| `pages_manage_engagement` | Bình luận kèm Affiliate Link, trả lời bình luận | Không |

## 3. Lấy token

1. Mở <https://developers.facebook.com/tools/explorer>, chọn ứng dụng của bạn.
2. Thêm các quyền ở trên, tạo User Access Token và chọn đúng Page.
3. Trong ContentFlow: Tài khoản kết nối > Kết nối Page, rồi chọn một trong hai:
   - **User Access Token:** dán token, bấm Tìm Page, chọn Page.
   - **Page Access Token:** gọi `GET /me/accounts` trong Explorer, sao chép `access_token` của Page rồi dán.

### Token dài hạn

Token mặc định hết hạn sau vài giờ, nên không dùng được cho bài lên lịch. Cách lấy token dài hạn ngay trong ứng dụng:

1. Sao chép App ID và App Secret từ phần cài đặt của ứng dụng Meta.
2. Tạo tệp `.env` từ `.env.example`, điền `CONTENTFLOW_FACEBOOK_APP_ID` và `CONTENTFLOW_FACEBOOK_APP_SECRET`, rồi khởi động lại.
3. Kết nối bằng **User Access Token**. Ứng dụng đổi sang User token dài hạn (khoảng 60 ngày) rồi lấy Page token từ đó. Theo Meta, Page token dài hạn không có ngày hết hạn, nhưng vẫn có thể bị vô hiệu, ví dụ khi quyền bị thu hồi.

Không gửi App Secret hay token cho ai, không đưa `.env` lên git.

## 4. Kiểm tra

Bấm **Kiểm tra** ở trang Tài khoản kết nối. Cần thấy "Đã kết nối", không có mục "Thiếu quyền để đăng bài", và ngày hết hạn phù hợp. Không khai báo App ID và Secret thì có thể không đọc được danh sách quyền; khi đó ứng dụng ghi rõ "Chưa đọc được danh sách quyền".

Token nằm trong kho bí mật của hệ điều hành, hoặc tệp mã hóa nếu máy không có kho. Với tệp mã hóa, khóa nằm trên cùng máy, nên cách này không chống được người đã có quyền đọc tài khoản máy tính của bạn.

## 5. Lỗi thường gặp

| Lỗi | Nguyên nhân thường gặp |
| --- | --- |
| Token hết hạn hoặc không hợp lệ | Dùng token ngắn hạn. Kết nối lại theo mục Token dài hạn |
| Thiếu quyền | Chưa thêm quyền, hoặc chưa chọn Page khi cấp quyền |
| Video không đạt yêu cầu | Tạo phiên bản bằng preset Facebook Reels. Cần 3 đến 90 giây, tối thiểu 540×960, 24 đến 60 fps |
| Quá giới hạn | Meta cho tối đa 30 Reels mỗi Page trong 24 giờ |
| Người khác không thấy bài | Ứng dụng Meta còn ở chế độ Development |

## Tài liệu chính thức

- [Reels Publishing](https://developers.facebook.com/docs/video-api/guides/reels-publishing/)
- [Long-lived tokens](https://developers.facebook.com/docs/facebook-login/guides/access-tokens/get-long-lived/)
- [Access levels](https://developers.facebook.com/docs/graph-api/overview/access-levels/)
- [App modes](https://developers.facebook.com/docs/development/build-and-test/app-modes/)
- [Permissions](https://developers.facebook.com/docs/permissions/)
