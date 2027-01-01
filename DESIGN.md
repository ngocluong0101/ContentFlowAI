# ContentFlow AI · Thiết kế giao diện

## Nguyên tắc

Người dùng làm việc với video trên máy, từ lúc nhập tệp đến khi Facebook xác nhận bài đăng. Mỗi màn hình cần cho biết người dùng đang ở bước nào, có thể làm gì tiếp theo và thao tác có ảnh hưởng đến dữ liệu hay lịch đăng hay không. Giữ nguyên tên trạng thái từ thư viện nhãn. Không suy diễn việc đăng thành công từ tiến độ tải lên.

## Nhận diện

Dùng nền sáng hơi ngả xanh và bề mặt trắng để tách công cụ khỏi video. Màu xanh ngọc đánh dấu thao tác chính, liên kết và lựa chọn. Hình phong cảnh chia thành khung phim trong StudioArt chỉ xuất hiện khi thiết lập. Hình này không đại diện cho nội dung của người dùng.

Dùng token RGB trong `frontend/src/index.css` qua Tailwind. Đồng bộ cả hai bảng màu khi chỉnh sửa. Giao diện sáng là mặc định, lựa chọn được lưu trong trình duyệt.

| Vai trò | Token | Màu sáng |
| --- | --- | --- |
| Nền và vùng làm việc | canvas, panel, sidebar, raised | #f5f7f6, #fff, #fff, #e9f0ee |
| Nội dung và chú thích | ink, muted, faint | #142423, #4a5e5c, #5a6e6c |
| Viền và trường nhập | line, line-strong | #dbe3e0, #abbdb8 |
| Hành động | accent, accent-hover, accent-ink, accent-soft | #00705e, #00594d, #fff, #006656 |
| Thành công, cảnh báo, lỗi, thông tin | good, warn, bad, info | #047352, #8f5200, #be2438, #0369a1 |

## Chữ và bố cục

Inter Variable lưu cục bộ hỗ trợ tiếng Việt. Dùng text-title 28/34 cho tiêu đề trang, 24 trên điện thoại. Tiêu đề vùng 16 đậm vừa, nội dung 14/20, điều khiển phụ 13, chú thích 12. Giữ dấu tiếng Việt đủ khoảng cách theo chiều dọc. Dùng tabular-nums cho thời gian, tiền và số liệu.

Lưới dựa trên 4 px. Khoảng cách trong nhóm 8–12 px, đệm vùng 16–20 px, giữa các vùng 20–24 px. Sidebar rộng 240 px hoặc 68 px khi thu gọn. Dưới 1024 px mở điều hướng bằng hộp thoại. Nội dung tối đa 1680 px. Studio có thanh thời gian và vùng xem riêng. Dưới 640 px cho phép nhóm hành động xuống dòng. Chỉ cuộn ngang trong bảng, bộ chọn và nhóm tab. Kiểm tra 360, 430, 768, 1024, 1280, 1440 và 1920 px.

## Thành phần và hành vi

- Dùng PageHeader, Panel, Metric và Table trong components/ui/display. Dùng một Panel cho một nhóm công việc. Dải chỉ số Tổng quan dẫn đến bộ lọc tương ứng.
- Dùng Button và IconButton với nhãn tiếng Việt. Ưu tiên một thao tác chính trong mỗi vùng. Đặt thao tác hủy hoặc xóa cách xa thao tác thường dùng và xác nhận trước khi xóa.
- Dùng Field, SearchInput, Select và Segmented. Nhóm tìm kiếm và bộ lọc bằng filter-bar. Hiển thị lỗi cạnh trường và giữ nguyên dữ liệu đang nhập.
- Dùng các primitive Radix trong ui/overlay cho hộp thoại, menu và popover. Giới hạn chiều cao theo khung nhìn, hỗ trợ Escape, giữ tiêu điểm và trả về nút mở khi đóng.
- Phân biệt đang tải, không có dữ liệu, bộ lọc không khớp và lỗi API. Dùng Skeleton, EmptyState và ErrorState có hành động phù hợp. Không thay dữ liệu chưa tải bằng số 0.
- Biểu đồ dùng trục có đơn vị, nhãn dễ đọc, tooltip có giá trị đầy đủ và bảng dữ liệu thay thế. Không thêm xu hướng giả khi chưa có dữ liệu.

## Kiểm tra trước khi giao

Giới hạn chuyển động ở phản hồi tương tác khoảng 150–200 ms. Tôn trọng prefers-reduced-motion qua CSS và MotionConfig. Kiểm tra Tab, Shift+Tab, Escape, Ctrl+K, phím /, vòng focus, tên truy cập, tương phản chữ thường tối thiểu 4.5:1, trạng thái có chữ hoặc biểu tượng và cả hai giao diện. Thử tên dài, lỗi mạng, phóng to và màn hình cảm ứng. Kiểm tra ảnh chụp sau khi chạy build, lint, typecheck và test trong frontend. Không chạy worker hay gửi bài thật để kiểm thử giao diện.

## Quy ước khi tinh chỉnh giao diện

- Giữ một nút chính cho mỗi thao tác ở trạng thái trống. Khi chưa có nội dung, đặt hướng dẫn và nút bắt đầu cùng nhau. Khi bộ lọc không khớp, cho phép xóa bộ lọc tại chỗ.
- Chọn bộ lọc theo số lượng lựa chọn. Dùng Chip cho các trạng thái ngắn và độc lập như Yêu thích. Dùng Select cho danh mục dài hoặc loại trừ nhau. Hiển thị số lượng trong lựa chọn khi có dữ liệu. Trên lịch, mặc định loại bài đã hủy nên nhãn phải thể hiện điều này.
- SearchInput hỗ trợ phím Escape và nút xóa. Sau khi xóa, giữ tiêu điểm trong ô để người dùng nhập truy vấn tiếp theo.
- Dưới 640 px, thao tác tạm dừng đăng và đổi giao diện nằm trong Trạng thái hệ thống. Dưới 1024 px, điều hướng giữa các mục Cài đặt bằng danh sách chọn. Chừa khoảng cuộn cho cả tiêu đề và điều hướng cố định.
- So sánh ảnh ở cùng kích thước với dữ liệu giống nhau. Kiểm tra cả vị trí kết quả đầu tiên, trạng thái sau khi xóa tìm kiếm và tiêu điểm sau khi đóng hộp thoại.
