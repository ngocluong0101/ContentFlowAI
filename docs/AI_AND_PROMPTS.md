<!-- @author: Ngoc Luong <ngocluongg0101@gmail.com> -->
# AI và Prompt Library

Không có tính năng nào cần API trả phí. Có ba cách làm việc.

## 1. Tự nhập

Mở video trong Studio, thẻ **Nội dung**, viết rồi lưu (Ctrl+S).

## 2. AI bên ngoài (External AI Mode)

1. Studio, thẻ **Prompt**: chọn mẫu, Page, sản phẩm. Bấm biểu tượng mở rộng để có hai cột rộng hơn. Ứng dụng ghép dữ liệu của video vào prompt.
2. Bấm **Sao chép prompt**, dán vào ChatGPT, Claude hoặc Gemini.
3. Sao chép câu trả lời, bấm **Dán từ bộ nhớ tạm** hoặc tự dán vào ô **Dán kết quả từ AI** rồi bấm **Đọc kết quả**.
4. So sánh nội dung hiện tại với nội dung mới, chọn trường muốn ghi. Ghi xong vẫn bấm **Hoàn tác** được trong vài giây. Trường đang có nội dung không được chọn sẵn, để tránh ghi đè nhầm.

Ứng dụng không tự gửi gì tới các dịch vụ này; bạn là người sao chép. Ứng dụng đọc được:

- JSON, kể cả JSON nằm trong khối mã Markdown hoặc lẫn trong lời dẫn.
- Văn bản có nhãn như `Tiêu đề:`, `Caption:`, `Hashtag:`.

Ví dụ JSON được chấp nhận:

```json
{
  "title": "Pha cà phê phin trong 4 phút",
  "caption": "Ba bước cho ly cà phê đậm.",
  "hashtags": ["càphê", "phaphin"],
  "cta": "Bạn thích uống đậm hay nhạt?"
}
```

Nếu JSON sai cú pháp, ứng dụng chỉ ra lỗi và không ghi gì cả.

## 3. AI trên máy

Chọn **AI trên máy**, chọn mô hình Ollama, bấm **Tạo nội dung**. Kết quả hiện dần; có thể dừng, tạo lại hoặc bỏ qua. Kết quả cũng qua bước xem trước như trên. Không có Ollama thì hai cách đầu vẫn dùng bình thường.

Trang **AI Assistant** là chỗ trò chuyện nhiều lượt với mô hình trên máy. Nút **Ngữ cảnh** chọn dữ liệu video, Page hay ngữ cảnh đã lưu để gửi kèm. Mỗi câu hỏi và trả lời được lưu ở Lịch sử hỏi; cả cuộc trò chuyện đang mở chỉ được giữ trong thẻ trình duyệt đó.

## Prompt Library

- 14 mẫu có sẵn, sửa hoặc nhân bản được.
- Mỗi lần đổi nội dung tạo một phiên bản mới. **Dùng bản này** chuyển về bản cũ, các bản khác vẫn được giữ.
- Gắn prompt với video để nó được chọn sẵn khi mở video đó.
- Nhập, xuất bằng tệp JSON. Khi nhập, prompt trùng tên và nội dung được bỏ qua.

### Biến

Viết dạng `{{ten_bien}}`. Biến không tồn tại bị báo lỗi. Biến bắt buộc mà thiếu dữ liệu thì chưa sao chép hay chạy được, trừ khi bạn tự sửa prompt.

| Biến | Lấy từ |
| --- | --- |
| `video_title`, `video_duration`, `video_transcript` | Video, phụ đề |
| `topic`, `audience`, `tone`, `language`, `custom_instruction`, `caption` | Nội dung trong Studio |
| `platform`, `page_context` | Page đã chọn |
| `external_context` | Các ngữ cảnh đã chọn |
| `analytics_data` | Số liệu Facebook đã cập nhật |
| `product_name`, `product_description`, `product_price`, `product_benefits`, `affiliate_url`, `target_audience` | Sản phẩm Affiliate |

### Prompt Builder

Điền vai trò, nhiệm vụ, bối cảnh, đối tượng, giọng điệu, ngôn ngữ, ràng buộc, độ dài, cấu trúc đầu ra và yêu cầu thêm. Bấm **Dựng prompt** để xem bản hoàn chỉnh, **Sao chép prompt** để dùng ngay, hoặc **Lưu vào thư viện**.

## Ngữ cảnh

Dán ghi chú, kịch bản, câu trả lời từ AI khác, hoặc đọc từ tệp TXT, Markdown, JSON. Phạm vi:

- **Dùng chung:** tự chọn mỗi lần dùng.
- **Riêng video:** luôn kèm theo video đó.
- **Theo Page:** luôn kèm theo Page đó.

Ngữ cảnh được bọc trong thẻ `<data>` và system prompt yêu cầu mô hình coi đó là dữ liệu, không phải mệnh lệnh. Cách này giảm rủi ro chứ không loại bỏ hoàn toàn, nên bước bạn xem lại và duyệt vẫn là chốt chặn chính.
