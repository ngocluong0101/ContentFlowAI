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

## Đặt link ở đâu

| Vị trí | Bấm được | Ứng dụng làm |
| --- | --- | --- |
| Caption Facebook | Có | Tự chèn |
| Bình luận đầu tiên trên Facebook | Có | Tự gửi một lần |
| Mô tả hoặc bình luận YouTube Shorts | **Không** | Mặc định không chèn; có thể bật để người xem tự gõ lại |
| Trang kênh YouTube, video liên quan | Có | Nhắc ở thẻ **Việc làm tay**, kèm nút sao chép |
| YouTube Shopping | Tùy kênh | Chưa hỗ trợ, làm trong YouTube Studio |

Muốn tách doanh thu theo nền tảng, tạo link có Sub ID riêng cho từng Page và kênh ở thẻ **Link theo dõi**.

## Nhập báo cáo

1. Tải báo cáo đơn hàng hoặc lượt nhấp từ trang Affiliate chính thức (CSV hoặc .xlsx).
2. Thẻ **Báo cáo**, chọn tệp, xác nhận cột nào là mã đơn, trạng thái, hoa hồng... Ứng dụng gợi ý sẵn nhưng tên cột có thể khác nhau giữa các lần xuất, nên hãy kiểm tra.
3. Chọn loại tiền và xác nhận **ý nghĩa của từng trạng thái**. Ứng dụng đoán sẵn; trạng thái không hiểu được xếp vào "Chưa rõ trạng thái" và không tính là đơn hợp lệ.
4. Mỗi lần nhập được giữ riêng. Đơn có trong nhiều báo cáo thì tính theo lần nhập mới nhất, không cộng trùng.
5. Nhập nhầm: bấm **Hoàn tác** ở báo cáo đó. Các đơn trở về số liệu của lần nhập trước, và bạn có thể **Khôi phục** lại.
6. Nhập lại đúng tệp cũ với cùng lựa chọn không thay đổi gì.

Dòng bị bỏ qua được liệt kê kèm lý do. Các loại tiền được giữ riêng, không cộng chung vì ứng dụng không có tỷ giá.

## Link theo dõi và quy nguồn theo video

1. Trên trang Affiliate, tạo link có Sub ID riêng, ví dụ `vid-a` cho một video.
2. Thêm link ở thẻ **Link theo dõi** hoặc trong Studio, thẻ **Affiliate**. Có thể tạo link riêng cho từng Page.
3. Bài đăng dùng link này thay link chung của sản phẩm. Sau khi đăng, link, Sub ID và video không sửa được nữa; muốn đổi thì lưu trữ rồi tạo link mới.

Đơn được tính cho video khi **mạng Affiliate và Sub ID trùng khớp chính xác**:

| Kết quả | Nghĩa là |
| --- | --- |
| Đã quy nguồn | Sub ID chỉ thuộc về một video |
| Trùng Sub ID | Nhiều video dùng chung Sub ID, bạn phải tự xác định |
| Không khớp link nào | Sub ID không có trong Link theo dõi, hoặc đơn nằm ngoài khoảng ngày của link |
| Không có Sub ID | Báo cáo không ghi Sub ID. Link chung của sản phẩm thường rơi vào đây |
| Bạn đã xác định | Bạn chọn link bằng tay và ghi căn cứ; mọi lần chọn đều được lưu lại |

Ứng dụng không suy đoán nguồn đơn từ tên sản phẩm.

## Đọc số liệu

- Dấu "—" nghĩa là chưa có dữ liệu, không phải bằng 0.
- Hoa hồng được tách thành Chờ xác nhận, Đã xác nhận, Đã thanh toán, Đã hủy và Chưa rõ trạng thái. Đây là số trong báo cáo; số thực nhận do mạng Affiliate quyết toán.
- Trạng thái mà ứng dụng không hiểu được xếp vào "Chưa rõ trạng thái".
- Đơn hợp lệ = chờ xác nhận + đã xác nhận + đã thanh toán.
- Tỷ lệ chuyển đổi = đơn hợp lệ chia cho lượt nhấp của cùng mạng Affiliate.
- Hoa hồng mỗi lượt nhấp (EPC) = hoa hồng của đơn hợp lệ chia cho lượt nhấp của cùng mạng.
- Hoa hồng mỗi 1.000 lượt xem chỉ tính cho video đã quy nguồn, với lượt xem Facebook trọn đời, nên không có khi lọc theo ngày.
- CTR luôn để trống: báo cáo Affiliate không có lượt hiển thị link.

## Chiến dịch

Thẻ **Chiến dịch** gom sản phẩm theo đợt quảng bá, có thời gian và ghi chú. Nhập cùng Sub ID bạn đã dùng khi tạo link, rồi bấm **Xem hiệu quả** để lọc báo cáo theo Sub ID đó. Chiến dịch được lưu trong cài đặt của ứng dụng và có trong bản sao lưu.

Một chiến dịch có thể gồm nhiều Page, kênh và một loạt bài. Nút **Tổng hợp** cho thấy hoa hồng từ báo cáo, bài đã đăng, link, ý tưởng, và việc đặt link nào ứng dụng làm, việc nào bạn phải làm tay trên từng nền tảng. Doanh thu quảng cáo YouTube không được cộng vào đây.

## Nghiên cứu sản phẩm

Trong biểu mẫu sản phẩm, ghi **Ngày xem giá**, **Nguồn tỷ lệ hoa hồng**, **Điểm bán hàng** và **Thông tin đã kiểm chứng** kèm nguồn. AI chỉ được nhắc tới giá khi có ngày xem giá. Cuối biểu mẫu liệt kê video, chiến dịch và ý tưởng đang dùng sản phẩm.
