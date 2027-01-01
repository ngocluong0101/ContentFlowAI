<!-- @author: Ngoc Luong <ngocluongg0101@gmail.com> -->
# Kết nối YouTube

Mỗi người dùng cần một OAuth client riêng của Google, miễn phí. Ứng dụng không dùng mật khẩu, không đọc cookie, và không tự chọn tài khoản Google đang đăng nhập.

> Đến nay phần YouTube mới được thử với Google giả lập. Hãy bắt đầu bằng một video **Riêng tư** do bạn sở hữu, theo [REAL_PUBLISH_CHECK.md](REAL_PUBLISH_CHECK.md#youtube).

## 1. Tạo dự án và bật API

1. Mở [Google Cloud Console](https://console.cloud.google.com/), tạo một dự án mới.
2. Vào **APIs & Services > Library**, tìm **YouTube Data API v3**, bấm **Enable**.

3. Nếu muốn xem thời lượng xem, nguồn lưu lượng hay doanh thu, bật thêm **YouTube Analytics API** theo cách tương tự.

## 2. Màn hình xin quyền (OAuth consent screen)

1. Vào **APIs & Services > OAuth consent screen** (giao diện mới gọi là **Google Auth Platform**).
2. Chọn loại người dùng **External**, điền tên ứng dụng và email của bạn.
3. Ở mục **Test users**, thêm đúng tài khoản Google sở hữu hoặc quản lý kênh.

Ở trạng thái **Testing**, Google cho quyền hết hạn sau 7 ngày, nên bạn phải kết nối lại mỗi tuần. Chuyển sang **In production** để tránh việc này. Khi đó Google có thể hiện cảnh báo "ứng dụng chưa được xác minh" lúc cấp quyền; chỉ tiếp tục với dự án do chính bạn tạo.

## 3. Tạo OAuth client

1. Vào **APIs & Services > Credentials > Create credentials > OAuth client ID**.
2. Chọn loại **Desktop app**. Loại Web application không dùng được.
3. Tải tệp JSON về. Đừng đưa tệp này lên GitHub hay gửi cho người khác.

## 4. Kết nối trong ứng dụng

1. **Tài khoản kết nối > Kết nối YouTube**, chọn tệp JSON vừa tải, bấm **Lưu và tiếp tục**.
2. Ở **Quyền thêm**, chỉ đánh dấu cái bạn cần. Bỏ trống hết vẫn đăng và hẹn giờ được.
3. Bấm **Mở trang cấp quyền của Google**, chọn tài khoản và kênh.
4. Quay lại ứng dụng, xem đúng tên và mã kênh rồi bấm **Đúng kênh này**. Chưa xác nhận thì chưa có gì được lưu.

Có nhiều kênh thì làm lại từ bước 3 và chọn kênh khác.

| Quyền | Dùng để | Bắt buộc |
| --- | --- | --- |
| `youtube.upload` | Tải video lên | Có |
| `youtube.readonly` | Nhận diện kênh, xem trạng thái và số liệu | Có |
| `youtube` | **Quản lý lịch và playlist** | Không |
| `youtube.force-ssl` | **Bình luận và phụ đề** | Không |
| `yt-analytics.readonly` | **Số liệu YouTube Analytics** | Không |
| `yt-analytics-monetary.readonly` | **Doanh thu quảng cáo** | Không |

Thêm quyền sau này: bấm **Kết nối lại** trên thẻ kênh và đánh dấu thêm ô.

Quyền truy cập và OAuth client nằm trong kho bí mật của máy, không vào cơ sở dữ liệu, nhật ký hay bản sao lưu.

## 5. Kiểm tra quyền và hạn mức

- Bấm **Kiểm tra** trên thẻ kênh. Cần thấy "Đã kết nối".
- Thẻ **Hạn mức YouTube API hôm nay** là số ước tính từ các lệnh ứng dụng đã gọi. Số thật nằm trong Cloud Console, bấm **Xem số thật**.
- Mặc định của Google theo [tài liệu hạn mức](https://developers.google.com/youtube/v3/determine_quota_cost) khi bản này được viết: 100 lượt tải video và 10.000 đơn vị cho các lệnh khác mỗi ngày, đặt lại lúc nửa đêm giờ Thái Bình Dương. Dự án của bạn có số khác thì sửa trong **Cài đặt > Đăng bài**.
- Khi hết hạn mức, bài được giữ lại tới lần đặt lại tiếp theo. Ứng dụng không đổi dự án hay tài khoản để né hạn mức.

## 6. Lỗi thường gặp

| Hiện tượng | Cách xử lý |
| --- | --- |
| Google báo `access_denied` | Bạn đã bấm từ chối, hoặc tài khoản chưa nằm trong **Test users** |
| Ứng dụng báo API chưa được bật | Làm lại bước 1, chờ vài phút rồi thử lại |
| Phải kết nối lại mỗi tuần | Màn hình xin quyền còn ở **Testing** (mục 2) |
| Kết nối nhầm kênh | Bấm **Chọn tài khoản khác** trước khi xác nhận. Nếu đã lưu, ngắt kết nối rồi làm lại |
| Báo thiếu quyền khi đổi lịch | **Kết nối lại** và đánh dấu **Quản lý lịch và playlist**, hoặc đổi trong YouTube Studio rồi bấm **Kiểm tra lại** |
| Trang Analytics báo API chưa được bật | Bật YouTube Analytics API ở bước 1, chờ vài phút |
| Tab cấp quyền không mở | Bấm **Mở lại** trong hộp thoại |
| Kênh không có trong danh sách | Tài khoản chưa tạo kênh, hoặc bạn đã chọn nhầm tài khoản thương hiệu |

## 7. Thu hồi quyền

**Ngắt kết nối** trên thẻ kênh: ứng dụng báo Google thu hồi quyền, xóa quyền và số liệu YouTube trên máy. Các kênh khác dùng chung tài khoản Google có thể phải kết nối lại.

Nếu ứng dụng báo không liên lạc được với Google, hãy tự gỡ tại [trang quyền của tài khoản Google](https://security.google.com/settings/security/permissions). Video và lịch đã có trên YouTube không bị ảnh hưởng.
