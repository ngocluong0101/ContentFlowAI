Hãy nâng cấp dự án ContentFlow AI bằng cách bổ sung module Affiliate Marketing & Product Management.

**Mục tiêu:** Hỗ trợ người dùng kiếm tiền thông qua việc quảng bá sản phẩm Affiliate trên Facebook Reels, ưu tiên Shopee Affiliate tại thị trường Việt Nam.

### Các yêu cầu chức năng

1. Xây dựng trang Affiliate Manager với giao diện thống nhất với thiết kế React hiện tại.
2. Quản lý danh sách sản phẩm, danh mục, giá bán, hình ảnh, mô tả, tỷ lệ hoa hồng, URL sản phẩm và Affiliate Link.
3. Hỗ trợ nhập sản phẩm thủ công và import CSV, Excel hoặc JSON.
4. Cho phép liên kết một hoặc nhiều sản phẩm với video.
5. Tích hợp thông tin sản phẩm vào Content Studio, Prompt Builder và External AI Mode.
6. Bổ sung các biến prompt: `product_name`, `product_description`, `product_price`, `affiliate_url`, `target_audience` và `product_benefits`.
7. Hỗ trợ AI tạo kịch bản review, caption quảng bá, hook, hashtag và CTA dựa trên thông tin sản phẩm thật.
8. Cho phép thêm Affiliate Link vào caption trước khi xuất bản Facebook Reels.
9. Nghiên cứu khả năng đăng bình luận chứa Affiliate Link qua Meta Graph API chính thức. Chỉ triển khai nếu endpoint và quyền truy cập hỗ trợ.
10. Bổ sung chế độ Manual Product Tagging để người dùng hoàn thành việc gắn banner sản phẩm bằng Facebook khi API không hỗ trợ.
11. Giữ nguyên tham số tracking trong Affiliate Link, không tự ý thay đổi hoặc làm mất mã giới thiệu.
12. Cho phép xem trước, chỉnh sửa và duyệt nội dung trước khi đăng.
13. Bổ sung thông báo minh bạch rằng nội dung chứa liên kết tiếp thị liên kết và nhắc người dùng sử dụng nhãn Paid Partnership khi chính sách yêu cầu.
14. Xây dựng Affiliate Analytics Dashboard cho lượt nhấp, đơn hàng, tỷ lệ chuyển đổi và hoa hồng khi có dữ liệu thực tế.
15. Hỗ trợ nhập báo cáo doanh thu Affiliate từ CSV hoặc Excel nếu không có API chính thức.
16. Không tạo dữ liệu doanh thu giả hoặc tự nhận định rằng đơn hàng đã phát sinh hoa hồng.
17. Không sử dụng API không chính thức, cookie Facebook, bot spam bình luận hoặc thao tác vượt qua giới hạn nền tảng.
18. Ưu tiên công nghệ miễn phí, chạy local và tích hợp trực tiếp với kiến trúc React + FastAPI + SQLite hiện tại.

Hãy kiểm tra source code hiện tại, lập kế hoạch nâng cấp, bổ sung database migrations, triển khai frontend, backend, kiểm thử và cập nhật README. Không làm ảnh hưởng tới các tính năng đã hoàn thành.