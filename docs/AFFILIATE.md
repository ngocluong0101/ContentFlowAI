<!-- @author: Ngoc Luong <ngocluongg0101@gmail.com> -->
# Affiliate Manager

## Quy trình

1. **Tạo link** trên trang Affiliate chính thức (Shopee, Lazada, TikTok Shop...). Ứng dụng không tạo link thay bạn.
2. **Thêm sản phẩm** trong Affiliate Manager, hoặc nhập danh sách từ CSV, Excel, JSON.
3. **Gắn vào video:** trong Studio, thẻ **Affiliate**; hoặc từ menu của sản phẩm, chọn nhiều video một lúc.
4. **Chọn nơi đặt link:** caption, bình luận đầu tiên, hoặc cả hai.
5. **Viết nội dung** bằng các prompt "Affiliate". Prompt chỉ dùng thông tin bạn đã nhập, nên hãy ghi đúng thực tế.
6. **Xem trước, duyệt, đăng.** Đổi tên sản phẩm hoặc link sau khi duyệt sẽ rút lại duyệt.

## Những điều ứng dụng bảo đảm

- Affiliate Link được lưu và đăng nguyên từng ký tự. Không rút gọn, không thêm hay bớt tham số.
- Bài có link hoặc thẻ sản phẩm luôn kèm dòng thông báo tiếp thị liên kết.
- Mỗi bài chỉ có tối đa một bình luận Affiliate, gửi sau khi Facebook xác nhận đã đăng. Nếu không rõ bình luận đã đăng hay chưa, ứng dụng dừng và hỏi bạn thay vì gửi lại.
- Không đăng nhập, không lấy cookie, không gọi API không chính thức.

## Việc phải làm tay trên Facebook

Tài liệu Reels Publishing API không có tham số để gắn thẻ sản phẩm hay bật nhãn Hợp tác trả phí (Paid Partnership). Bài cần các bước này xuất hiện ở thẻ **Việc làm tay** sau khi đăng, kèm liên kết để sao chép.

Khi nào cần nhãn Hợp tác trả phí? Khi có trao đổi giá trị với thương hiệu, ví dụ được trả tiền hoặc tặng sản phẩm. Chúng tôi chưa tìm được tài liệu chính thức khẳng định riêng trường hợp chỉ nhận hoa hồng theo đơn, nên ứng dụng để bạn tự quyết định. Hãy đọc chính sách hiện hành của Meta và của mạng Affiliate.

## Nhập báo cáo

1. Tải báo cáo đơn hàng hoặc lượt nhấp từ trang Affiliate chính thức (CSV hoặc .xlsx).
2. Thẻ **Báo cáo**, chọn tệp, xác nhận cột nào là mã đơn, trạng thái, hoa hồng... Ứng dụng gợi ý sẵn nhưng tên cột có thể khác nhau giữa các lần xuất, nên hãy kiểm tra.
3. Nhập lại cùng đơn hàng sẽ cập nhật trạng thái, không cộng trùng.

## Đọc số liệu

- Dấu "—" nghĩa là chưa có dữ liệu, không phải bằng 0.
- Hoa hồng được tách theo trạng thái đơn. Chỉ đơn hoàn tất được gọi là "Hoa hồng đơn hoàn tất", và vẫn là số trong báo cáo; số thực nhận do mạng Affiliate quyết toán.
- Trạng thái mà ứng dụng không hiểu được xếp vào "Chưa rõ trạng thái".
- Tỷ lệ chuyển đổi = đơn không bị hủy chia cho lượt nhấp, chỉ tính khi có đủ hai loại báo cáo.
- Báo cáo không cho biết đơn đến từ video nào. Đặt Sub ID khác nhau cho từng video khi tạo link để so sánh hiệu quả ở mục Theo Sub ID.

## Chiến dịch

Thẻ **Chiến dịch** gom sản phẩm theo đợt quảng bá, có thời gian và ghi chú. Nhập cùng Sub ID bạn đã dùng khi tạo link, rồi bấm **Xem hiệu quả** để lọc báo cáo theo Sub ID đó. Chiến dịch được lưu trong cài đặt của ứng dụng và có trong bản sao lưu.
