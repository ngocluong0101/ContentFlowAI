<!-- @author: Ngoc Luong <ngocluongg0101@gmail.com> -->
# Hướng dẫn sử dụng ContentFlow AI

ContentFlow AI giúp bạn đưa một video từ tệp thô thành bài Facebook Reels hoặc YouTube Shorts: nhập, xử lý, viết nội dung, duyệt, lên lịch, đăng và xem số liệu. Ứng dụng chạy trên máy của bạn.

> Luồng đăng bài mới được thử với Meta và Google giả lập, chưa thử với Page hay kênh thật. Trước khi lên lịch cho người xem thật, hãy làm theo [REAL_PUBLISH_CHECK.md](REAL_PUBLISH_CHECK.md).

**Mục lục**

1. [Mở và tắt ứng dụng](#1-mở-và-tắt-ứng-dụng)
2. [Bài đầu tiên của bạn](#2-bài-đầu-tiên-của-bạn)
3. [Làm quen giao diện](#3-làm-quen-giao-diện)
4. [Thư viện video](#4-thư-viện-video)
5. [Studio nội dung](#5-studio-nội-dung)
6. [Viết nội dung với AI](#6-viết-nội-dung-với-ai)
7. [Prompt Library](#7-prompt-library)
8. [Kết nối Facebook và YouTube](#8-kết-nối-facebook-và-youtube)
9. [Duyệt, đăng và lên lịch](#9-duyệt-đăng-và-lên-lịch)
10. [Theo dõi và xử lý sự cố khi đăng](#10-theo-dõi-và-xử-lý-sự-cố-khi-đăng)
11. [Affiliate Manager](#11-affiliate-manager)
12. [Phân tích hiệu suất](#12-phân-tích-hiệu-suất)
13. [Cài đặt, sao lưu, nhật ký](#13-cài-đặt-sao-lưu-nhật-ký)
14. [Câu hỏi thường gặp](#14-câu-hỏi-thường-gặp)
15. [Nghiên cứu, ý tưởng và kế hoạch](#15-nghiên-cứu-ý-tưởng-và-kế-hoạch)
16. [Quản lý Page và kênh](#16-quản-lý-page-và-kênh)
17. [Quy trình tự động](#17-quy-trình-tự-động)
18. [Báo cáo và thử nghiệm](#18-báo-cáo-và-thử-nghiệm)
19. [Theo dõi hệ thống](#19-theo-dõi-hệ-thống)

## 1. Mở và tắt ứng dụng

Lần đầu, cài đặt theo [INSTALL.md](INSTALL.md). Những lần sau, mở terminal trong thư mục dự án:

```bash
scripts/start.sh                                             # Linux, macOS
powershell -ExecutionPolicy Bypass -File scripts\start.ps1   # Windows (chưa chạy thử trên máy Windows thật)
```

Mở <http://127.0.0.1:8790>. Để tắt, nhấn `Ctrl+C` trong terminal đó, bấm **Tắt ứng dụng** ở trang Theo dõi hệ thống, hoặc chạy `scripts/stop.sh` (Windows: `scripts\stop.ps1`). Bài đang tải lên được gửi nốt.

Bạn có thể đóng trình duyệt mà lịch đăng vẫn chạy. Nhưng nếu tắt ứng dụng, tắt máy hoặc để máy ngủ, bài lên lịch trên máy sẽ **không** được đăng. Bài ghi **Đã hẹn trên YouTube** vẫn lên đúng giờ.

## 2. Bài đầu tiên của bạn

1. **Kết nối Page:** Tài khoản kết nối > **Kết nối Page** hoặc **Kết nối YouTube** ([mục 8](#8-kết-nối-facebook-và-youtube)).
2. **Nhập video:** Thư viện video > **Nhập video**, kéo tệp vào.
3. **Tạo bản video dọc:** mở video trong Studio, thẻ **Video**, chọn preset **Facebook Reels** hoặc **YouTube Shorts**, bấm **Tạo phiên bản mới** và chờ hoàn tất.
4. **Viết nội dung:** thẻ **Nội dung**, điền tiêu đề, caption, hashtag, nhấn `Ctrl+S`.
5. **Chọn bản và nơi đăng:** thẻ **Xuất bản**, chọn phiên bản vừa tạo ở **Phiên bản dùng chung**, đánh dấu Page và kênh. Với kênh YouTube, trả lời câu hỏi về trẻ em.
6. **Duyệt:** xem **Xem trước bài đăng**, bấm **Duyệt nội dung**.
7. **Đăng:** bấm **Đăng ngay** hoặc **Lên lịch**, rồi xác nhận.
8. **Theo dõi** ở Hàng đợi xuất bản.

Trang Tổng quan có danh sách **Thiết lập ban đầu**, tự đánh dấu các bước bạn đã làm xong.

## 3. Làm quen giao diện

| Nhóm | Trang | Dùng để |
| --- | --- | --- |
| Không gian làm việc | Tổng quan | Số lượng, lịch 7 ngày tới, việc cần làm hôm nay, hiệu suất, tình trạng hệ thống |
| | Thư viện video | Nhập, tìm, sắp xếp video |
| | Studio nội dung | Xử lý video, soạn, duyệt và đăng |
| | Nghiên cứu nội dung | Ngách và tài liệu tham khảo |
| | Ý tưởng và kế hoạch | Kho ý tưởng, kịch bản, ngày dự kiến |
| | Quy trình tự động | Chạy nhiều bước liền nhau, dừng ở chỗ cần bạn |
| Công cụ AI | AI Assistant | Trò chuyện với AI trên máy, hoặc làm việc với AI bên ngoài |
| | Prompt Library | Quản lý mẫu prompt |
| Xuất bản | Lịch đăng bài | Xem và kéo đổi giờ đăng |
| | Hàng đợi xuất bản | Theo dõi bài đang gửi và video đang xử lý |
| | Tài khoản kết nối | Facebook Page, kênh YouTube, quyền và hạn mức |
| | Lịch sử đăng bài | Bài nền tảng đã xác nhận và bài bạn tự ghi nhận |
| Facebook | Page, Bài đăng, Bình luận, Insights | Quản lý từng Page |
| YouTube | Kênh, Video, SEO, Thumbnail, Playlist, Phụ đề, Bình luận, Analytics | Quản lý từng kênh |
| Kinh doanh và số liệu | Affiliate Manager | Sản phẩm, chiến dịch, link theo dõi, báo cáo |
| | Doanh thu | Hoa hồng theo trạng thái, video, sản phẩm, chiến dịch, Page |
| | Phân tích hiệu suất | Lượt xem, tương tác |
| | Báo cáo và thử nghiệm | Tổng kết theo kỳ, so sánh nhóm bài |
| Hệ thống | Theo dõi hệ thống | Kiểm tra máy, dung lượng, tự chạy, tắt ứng dụng |
| | Nhật ký hệ thống | Các sự kiện và lỗi |
| | Cài đặt | Giờ giấc, an toàn, AI, sao lưu |

Bấm tên nhóm để gập hoặc mở nhóm đó.

Thanh trên cùng cho biết Worker, Facebook và hệ thống có hoạt động không. Ở đây còn có chuông thông báo, nút tạm dừng toàn bộ, đổi nền sáng/tối (mặc định là nền tối) và nút **Tạo mới**. Số nhỏ cạnh tên trang là số việc đang chờ bạn.

**Phím tắt**

| Phím | Tác dụng |
| --- | --- |
| `Ctrl+K` | Tìm video, sản phẩm, prompt, trang và lệnh |
| `/` | Nhảy tới ô tìm kiếm của trang |
| `[` | Thu gọn hoặc mở thanh bên |
| `Ctrl+S` | Lưu nội dung trong Studio |
| `Space` | Phát hoặc dừng video trong Studio |
| `←` `→` | Tua 1 giây khi đang chọn thanh thời gian |
| `?` | Mở bảng phím tắt |

Tìm kiếm không cần gõ dấu: "may xay" vẫn ra "Máy xay".

## 4. Thư viện video

- **Nhập:** kéo tệp vào bất kỳ đâu trên trang, hoặc bấm **Nhập video**. Nhận MP4, MOV, MKV, WEBM và các định dạng FFmpeg đọc được. Tệp gốc không bị thay đổi, tệp trùng được báo và không nhập lại.
- **Tìm và lọc:** theo tên, trạng thái, khung hình, thư mục, thẻ. Xem dạng lưới hoặc danh sách.
- **Xem nhanh:** bấm biểu tượng con mắt trên ảnh bìa.
- **Làm hàng loạt:** đánh dấu nhiều video, rồi chọn **Xử lý hàng loạt**, **Thư mục và thẻ** hoặc **Xóa**.

Không xóa được video đang có bài chờ đăng; hãy hủy bài trước.

## 5. Studio nội dung

Bên trái là danh sách video, giữa là phần xem trước với thanh thời gian, bên phải là bảng thuộc tính. Kéo vạch giữa các vùng để đổi bề rộng; bấm biểu tượng mở rộng ở góc bảng thuộc tính khi cần chỗ rộng hơn.

| Thẻ | Dùng để |
| --- | --- |
| Nội dung | Tiêu đề, caption, hashtag, kêu gọi hành động, liên kết, ghi chú |
| AI Context | Tài liệu tham khảo cho AI |
| Prompt | Dựng prompt và đưa kết quả AI vào bài |
| Video | Cắt, đổi khung hình, logo, âm thanh |
| Clip | Tạo nhiều video ngắn từ một video |
| Phụ đề | Soạn, nhập, xuất phụ đề |
| Affiliate | Gắn sản phẩm và chọn nơi đặt link |
| Xuất bản | Chọn Page, xem trước, duyệt, đăng |

### Xử lý video

1. Chọn **Preset**: Facebook Reels, YouTube Shorts, Instagram Reels, TikTok, YouTube video dài 16:9, Tùy chỉnh hoặc cỡ bạn tự thêm trong Cài đặt.
2. Ở **Khi khác tỷ lệ**, chọn cách đưa video vào khung mới, ví dụ giữ trọn hình trên nền mờ.
3. Muốn cắt thời lượng, bấm **Thêm đoạn** rồi kéo hai đầu trên thanh thời gian. Nhiều đoạn tạo ra nhiều video riêng.
4. Nếu cần, chọn **Cắt vùng hình**, **Tắt tiếng**, **Chuẩn hóa âm lượng**, **Gắn cứng phụ đề vào hình** hoặc thêm logo.
5. Bấm **Tạo phiên bản mới**. Theo dõi ở mục **Tác vụ**, xem kết quả ở mục **Phiên bản**.

Mỗi lần xử lý tạo một phiên bản mới, bản gốc luôn được giữ. Reels cần dài 3 đến 90 giây, tối thiểu 540×960.

### Nhiều clip từ một video

Mở video dài, chọn thẻ **Clip**. Có ba cách tạo clip:

- **Bằng tay:** dừng video ở chỗ muốn bắt đầu, bấm **Thêm clip tại vị trí phát**.
- **Gợi ý đoạn:** chọn độ dài, bấm **Phân tích video**. Mỗi đoạn có lý do, ví dụ bắt đầu sau khoảng lặng. Có phụ đề thì đoạn sẽ cắt đúng câu. Đây không phải dự đoán lượt xem.
- **Hỏi AI** (cần có phụ đề): bấm **Sao chép prompt**, dán vào ChatGPT, Claude hoặc Gemini, mang câu trả lời về và bấm **Đọc câu trả lời**. Bỏ chọn đoạn không thích rồi thêm phần còn lại.

Bấm vào tên clip để sửa: kéo hai đầu trên thanh thời gian, thêm đoạn để ghép, đổi tốc độ, âm lượng, thêm chữ, chọn Brand Kit, sản phẩm và nội dung nháp. `Ctrl+Z` hoàn tác, `Ctrl+Y` làm lại khi con trỏ không nằm trong ô nhập.

Đánh dấu các clip rồi bấm **Dựng**. Mỗi clip thành một video riêng trong thư viện; bấm **Mở video đã dựng** để sửa nội dung, duyệt và đăng. Sửa clip sau khi dựng thì clip báo **Cần dựng lại**; dựng lại thêm một phiên bản, bài đã duyệt vẫn dùng tệp cũ cho tới khi bạn đổi.

Chữ trên hình chỉ thấy trong video đã dựng. Nút khung vuông dưới video bật **vùng an toàn**, là ước lượng chỗ ứng dụng xem video thường che.

### Brand Kit

Vào **Cài đặt > Brand Kit** để lưu logo, kiểu phụ đề, video mở đầu, kết thúc và lời kêu gọi cho từng Page hoặc kênh. Chọn Brand Kit khi sửa clip.

### Phụ đề

Dừng video ở chỗ cần chữ, bấm **Thêm dòng tại vị trí phát**, gõ chữ rồi **Lưu phụ đề**. Bạn cũng có thể **Nhập SRT, VTT**, **Xuất SRT** hoặc **Xuất VTT**. Muốn chữ nằm hẳn trong video, bật **Gắn cứng phụ đề vào hình** khi tạo phiên bản.

Nhận dạng giọng nói tự động cần cài thêm Faster Whisper, xem [INSTALL.md](INSTALL.md). Phần này chưa được thử với mô hình thật.

## 6. Viết nội dung với AI

### Dùng ChatGPT, Claude hoặc Gemini

Ứng dụng không tự gửi gì tới các dịch vụ này. Bạn là người sao chép qua lại.

1. Trong Studio, mở thẻ **Prompt**, chọn **Mẫu prompt**. Điền các biến còn trống; biến ghi "bắt buộc" phải có giá trị.
2. Bấm **Sao chép prompt**, dán vào AI bạn dùng.
3. Sao chép câu trả lời, quay lại bấm **Dán từ bộ nhớ tạm**. Nếu dán bằng tay thì bấm **Đọc kết quả**.
4. So sánh **Hiện tại** với **Mới**, đánh dấu các trường muốn ghi rồi bấm nút **Ghi**. Trường đã có nội dung không được chọn sẵn để tránh ghi đè nhầm.
5. Đổi ý thì bấm **Hoàn tác** trên thông báo vừa hiện.

### Dùng AI trên máy (Ollama)

Cần cài Ollama và tải sẵn một mô hình ([INSTALL.md](INSTALL.md)). Mở **AI Assistant**, chọn video và **AI trên máy**, rồi viết yêu cầu hoặc bấm một mẫu gợi ý.

- **Ngữ cảnh:** chọn dữ liệu gửi kèm câu hỏi.
- **Dừng**, **Tạo lại**, **Sao chép**, **Ghi vào nội dung video:** nằm ngay ở câu trả lời.
- **Hội thoại mới:** bắt đầu lại. Hội thoại cũ nằm ở khung lịch sử, mở lại hoặc xóa được. **Xuất** tải cuộc trò chuyện về máy.
- **Tác vụ:** các việc dựng sẵn như ý tưởng, kịch bản, nội dung YouTube, dịch phụ đề. Dùng được với cả AI bên ngoài.

Mô hình nhỏ có thể viết sai hoặc bịa. Hãy đọc lại trước khi dùng.

### Ngữ cảnh

Thẻ **AI Context** lưu ghi chú, kịch bản, tài liệu để dùng lại. Ngữ cảnh **Riêng video này** và ngữ cảnh của một Page tự kèm vào prompt; **Dùng chung** thì bạn chọn mỗi lần.

## 7. Prompt Library

- Có 14 mẫu sẵn. Bấm một thẻ để xem **Mẫu**, **Kết quả sau khi điền** và **Phiên bản**.
- **Tạo prompt:** viết nội dung và chèn biến dạng `{{video_title}}`. Biến không tồn tại bị báo ngay.
- **Phiên bản:** mỗi lần sửa nội dung lưu thành một bản mới. **Dùng bản này** chuyển về bản cũ mà không xóa bản nào.
- **Prompt Builder:** điền vai trò, nhiệm vụ, giọng điệu... để ghép thành prompt.
- **Nhập**, **Xuất tất cả:** chia sẻ hoặc sao lưu bằng tệp JSON.

Danh sách biến: [AI_AND_PROMPTS.md](AI_AND_PROMPTS.md).

## 8. Kết nối Facebook và YouTube

### Facebook

Chỉ đăng được lên **Page**, không đăng lên trang cá nhân hay nhóm. Bạn cần một ứng dụng Meta và token; các bước chi tiết ở [FACEBOOK_SETUP.md](FACEBOOK_SETUP.md).

1. Tài khoản kết nối > **Kết nối Page**, dán token, chọn Page.
2. Bấm **Kiểm tra**. Cần thấy "Đã kết nối" và không có "Thiếu quyền để đăng bài".
3. Bấm **Thiết lập** để ghi ngữ cảnh, hashtag và câu kêu gọi thường dùng của Page.

Hai điều hay bị bỏ sót:

- **Dùng token dài hạn.** Token mặc định hết hạn sau vài giờ, không đủ cho bài lên lịch.
- **Chuyển ứng dụng Meta sang Live.** Ở chế độ Development, người xem bình thường không thấy bài.

Token được cất trong kho bí mật của máy và không hiện lại đầy đủ. **Ngắt kết nối** xóa token khỏi máy.

### YouTube

Bạn cần một OAuth client miễn phí của Google; các bước ở [YOUTUBE_SETUP.md](YOUTUBE_SETUP.md). Sau đó bấm **Kết nối YouTube**, cấp quyền trên trang của Google, rồi xác nhận đúng kênh. Thẻ **Hạn mức YouTube API hôm nay** cho biết còn đăng được khoảng bao nhiêu video.

## 9. Duyệt, đăng và lên lịch

### Duyệt

Trong thẻ **Xuất bản**, lưu thay đổi, xem trước rồi bấm **Duyệt nội dung**. Bài được đăng đúng theo bản đã duyệt. Nếu sau đó bạn sửa nội dung, sản phẩm hoặc link, bạn phải duyệt lại.

Phần **Kiểm tra trước khi đăng** chia làm ba mức:

- **Lỗi:** nút đăng bị khóa cho tới khi sửa xong, ví dụ token hết hạn hoặc mất tệp video.
- **Cần xem:** khi bấm duyệt, ứng dụng hiện lại danh sách và chờ bạn xác nhận đã xem.
- **Thông tin:** để tham khảo.

Bấm **Sửa** hoặc **Mở** để tới đúng chỗ. Kiểm tra này không xác nhận được quyền sử dụng video thay bạn.

Mỗi nơi đăng là một khung riêng. Với Page, mở **Nội dung riêng cho Page này** để viết lời khác. Nếu video có nhiều phiên bản, mỗi nơi chọn được một phiên bản.

Với kênh YouTube, khung có thêm:

- **Hiển thị:** Riêng tư (mặc định), Không công khai hoặc Công khai.
- **Video có dành cho trẻ em không?** Bắt buộc trả lời.
- Khai báo quảng cáo trả phí và nội dung tổng hợp trông như thật.
- Thẻ, danh mục, ngôn ngữ và báo cho người đăng ký, trong phần tùy chọn khác.

### Đăng ngay

Bấm **Đăng ngay**, kiểm tra nơi đăng và nội dung, rồi xác nhận. Bài Facebook luôn công khai; bài YouTube theo chế độ hiển thị bạn chọn. Ứng dụng không thu hồi được bài đã đăng; muốn xóa phải vào Facebook hoặc YouTube Studio.

### Lên lịch

- **Một video:** Studio > thẻ Xuất bản > **Lên lịch**, chọn giờ hoặc bấm một khung giờ có sẵn. Chọn **Chỉ lưu lịch nháp** nếu chưa muốn bài tự đăng; sau đó bấm **Kích hoạt lịch** khi sẵn sàng.
- **Nhiều video:** bấm **Lên lịch đăng** ở Tổng quan, Lịch hoặc Hàng đợi. Chọn các nội dung đã duyệt, giờ bắt đầu và khoảng cách, xem lại từng giờ rồi xác nhận.
- **Đổi giờ:** kéo bài sang ô khác trên Lịch đăng bài, hoặc mở bài và bấm **Đổi giờ**.

**Ai giữ lịch cho kênh YouTube:**

| | YouTube tự đăng | Máy này đăng |
| --- | --- | --- |
| Khi nào tải lên | Ngay sau khi xác nhận, ở chế độ Riêng tư | Khi tới giờ |
| Máy cần bật vào giờ đăng | Không, sau khi bài ghi **Đã hẹn trên YouTube** | Có |
| Hiển thị | Phải là Công khai | Tùy bạn |
| Đổi hoặc hủy | Trong chi tiết bài, cần quyền quản lý kênh; hoặc trong YouTube Studio | Như bài Facebook |
| Nút Tạm dừng đăng bài | Không dừng được lịch đã nằm trên YouTube | Có tác dụng |

### Chế độ an toàn

Mặc định bật: các bài trên một Page hoặc kênh cách nhau ít nhất 15 phút, tối đa 5 bài trong 24 giờ, không đăng lại cùng một video. Chỉnh trong Cài đặt > Đăng bài.

### Instagram, TikTok

Chưa đăng tự động được. Tạo phiên bản bằng preset tương ứng, rồi bấm **Xuất gói để đăng tay** ở thẻ Xuất bản. Đăng xong, vào Lịch sử đăng bài > **Ghi nhận bài đăng tay** và dán liên kết.

## 10. Theo dõi và xử lý sự cố khi đăng

Hàng đợi xuất bản có hai phần: **Bài đăng** và **Xử lý video**. Bấm vào một bài để xem lỗi, các lần gửi và phản hồi từ nền tảng.

| Trạng thái | Nghĩa là | Bạn nên làm |
| --- | --- | --- |
| Bản nháp | Có trên lịch nhưng sẽ không tự đăng | **Kích hoạt lịch** khi sẵn sàng |
| Đã lên lịch | Đang chờ tới giờ | Giữ máy và ứng dụng chạy |
| Đang tải lên, Nền tảng đang xử lý | Đang gửi | Chờ |
| Đã hẹn trên YouTube | YouTube giữ lịch và sẽ tự công khai | Có thể tắt máy |
| Đã tải lên, riêng tư | Video đã ở trên kênh, chỉ bạn xem được | **Đặt giờ công khai**, hoặc đổi hiển thị trong YouTube Studio |
| Đã đăng | Nền tảng đã xác nhận | Mở bài để kiểm tra |
| Thất bại | Không gửi được | Đọc lỗi, sửa nguyên nhân, bấm **Thử lại** |
| Lỡ lịch | Trễ quá mức cho phép (mặc định 10 phút) nên không tự đăng bù | **Đổi giờ**, **Thử lại** hoặc **Hủy bài** |
| Cần kiểm tra | Chưa rõ nền tảng đã nhận bài chưa | **Mở Page hoặc YouTube Studio xem trước.** Với YouTube, nếu đã có video, dán liên kết vào chi tiết bài |

**Dừng khẩn cấp:** bấm nút tạm dừng ở thanh trên cùng, hoặc **Tạm dừng tất cả** ở Hàng đợi. Bài đến giờ được giữ lại cho tới khi bạn tiếp tục. Để giữ lại **một** bài, mở menu của bài trong Hàng đợi, chọn **Tạm dừng bài này**. Nếu đã qua giờ đăng khi bạn bấm Tiếp tục, ứng dụng yêu cầu chọn giờ mới.

**Chạy thử:** hộp thoại Đăng ngay và Lên lịch tự kiểm tra tài khoản, quyền, hạn token, bản duyệt, tệp video, bài trùng, giờ và khoảng cách. Bước này không gửi gì ra ngoài.

## 11. Affiliate Manager

1. Tạo Affiliate Link trên trang chính thức của Shopee, Lazada, TikTok Shop... Nên đặt Sub ID riêng cho từng video.
2. **Thêm sản phẩm** và dán đúng link, hoặc **Nhập từ tệp** CSV, Excel, JSON. Ứng dụng giữ nguyên link từng ký tự.
3. Gắn sản phẩm trong Studio, thẻ **Affiliate**; hoặc dùng **Gắn vào video** trong menu của sản phẩm.
4. Chọn nơi đặt link: caption, bình luận đầu tiên hoặc cả hai. Dòng thông báo tiếp thị liên kết luôn được thêm vào.
5. Duyệt và đăng như bình thường.
6. Mở thẻ **Việc làm tay** để xem bài nào cần gắn thẻ sản phẩm hoặc bật nhãn Hợp tác trả phí. Hai việc này phải làm trên Facebook. Với YouTube Shorts, thẻ này nhắc bạn đặt link ở trang kênh, vì link trong mô tả không bấm được.

**Chiến dịch** gom sản phẩm theo đợt quảng bá và ghép với báo cáo theo Sub ID.

**Báo cáo:** tải tệp đơn hàng hoặc lượt nhấp từ trang Affiliate, nhập vào thẻ **Báo cáo** và xác nhận từng cột. Kiểm tra cả ý nghĩa của từng trạng thái và loại tiền. Nhập lại cùng đơn hàng không cộng trùng. Nhập nhầm thì bấm **Hoàn tác** ở thẻ Báo cáo. Kết quả nằm ở thẻ **Hiệu quả** và trang **Doanh thu**.

**Link theo dõi:** muốn biết đơn đến từ video nào, tạo link có Sub ID riêng cho video đó trên trang Affiliate, rồi thêm ở thẻ **Link theo dõi** hoặc ngay trong Studio, thẻ Affiliate. Bài đăng sẽ dùng link này thay link chung. Chi tiết: [AFFILIATE.md](AFFILIATE.md).

## 12. Phân tích hiệu suất

Bấm **Cập nhật số liệu** để lấy số mới từ Facebook (cần quyền `read_insights`). Chọn khoảng ngày và Page, bấm một ô chỉ số để đổi biểu đồ, hoặc chọn vài video để so sánh.

- "—" hoặc "Không khả dụng" nghĩa là Facebook không trả về số đó, không phải bằng 0.
- Biểu đồ theo thời gian chỉ có điểm ở những ngày bạn đã cập nhật.
- Chọn **YouTube** ở ô Nền tảng để xem số gốc của từng video. Hai nền tảng đếm lượt xem khác nhau nên không cộng chung. Thời lượng xem, nguồn lưu lượng và người đăng ký nằm ở **YouTube > Analytics**.
- **Phân tích bằng AI** (chỉ Facebook) đưa bảng số liệu này vào prompt. Hãy kiểm tra lại nhận định của AI.

## 13. Cài đặt, sao lưu, nhật ký

| Mục | Nội dung |
| --- | --- |
| Đăng bài | Múi giờ, Chế độ an toàn, mức trễ cho phép, số lần gửi tối đa, hạn mức YouTube |
| Khung giờ dùng lại | Giờ đăng quen thuộc để chọn nhanh khi lên lịch |
| Affiliate | Câu thông báo tiếp thị liên kết mặc định |
| AI trên máy | Địa chỉ Ollama, mô hình mặc định, system prompt, thời gian chờ, giới hạn ngữ cảnh |
| Nhận dạng giọng nói | Chọn và tải mô hình Whisper |
| Xử lý và lưu trữ | Số video xử lý cùng lúc, mức ổ đĩa tối thiểu, mã hóa bằng CPU hoặc card NVIDIA |
| Cỡ video của bạn | Cỡ khung hình riêng để chọn khi xử lý |
| Brand Kit | Nhận diện cho từng Page hoặc kênh |
| Sao lưu và dọn dẹp | **Sao lưu đầy đủ**, kiểm tra bản sao lưu, tự sao lưu dữ liệu hằng ngày, **Dọn tệp tạm** |

Nhớ bấm **Lưu thay đổi**.

Bản sao lưu nằm trong thư mục `backups/`. Bản hằng ngày chỉ có cơ sở dữ liệu; **Sao lưu đầy đủ** gồm cả video. Token không nằm trong bản nào, nên khi chuyển máy bạn phải kết nối lại Page và kênh. Cách khôi phục: [BACKUP_RESTORE.md](BACKUP_RESTORE.md).

Khi có lỗi lạ, mở **Nhật ký hệ thống** và lọc mức **Lỗi**. Token luôn được che trong nhật ký.

## 14. Câu hỏi thường gặp

**Bài không đăng đúng giờ?** Kiểm tra theo thứ tự: máy và ứng dụng có đang chạy, Worker trên thanh trên cùng có báo hoạt động, có đang tạm dừng không, token còn hạn không, bài có phải bản nháp không.

**Người khác không thấy bài đã đăng?** Ứng dụng Meta có thể còn ở chế độ Development. Chuyển sang Live.

**Không thấy nút Đăng ngay, Lên lịch, hoặc nút bị khóa?** Hai nút chỉ hiện sau khi duyệt. Xem danh sách điều kiện ngay phía trên nút: đã lưu, đã chọn nơi đăng, không có lỗi, đã duyệt.

**Facebook không nhận video?** Tạo phiên bản bằng preset Facebook Reels, rồi chọn phiên bản đó ở thẻ Xuất bản.

**Video không phát trong trình duyệt?** Trình duyệt không hỗ trợ định dạng đó. Tạo phiên bản MP4 trong Studio.

**Không sao chép được prompt?** Bấm vào trang rồi thử lại, hoặc chọn văn bản và nhấn `Ctrl+C`.

**Dùng từ điện thoại hay máy khác được không?** Không. Ứng dụng không có đăng nhập nên chỉ mở được trên chính máy đang chạy. Đừng mở nó ra Internet.

## 15. Nghiên cứu, ý tưởng và kế hoạch

**Nghiên cứu nội dung**

- **Ngách:** ghi người xem, nhu cầu, trụ cột nội dung một lần. AI dùng lại khi gợi ý.
- **Tài liệu tham khảo:** lưu Page, kênh, video bạn học hỏi kèm điều rút ra. Ứng dụng không tự mở hay tải nội dung của họ.

**Ý tưởng và kế hoạch**

1. Bấm **Thêm ý tưởng**, hoặc **Thêm từ AI** rồi chọn những ý muốn giữ.
2. Kéo thẻ sang giai đoạn tiếp theo. Mở thẻ để viết kịch bản; **Viết với AI** chèn kết quả vào cuối.
3. **Xếp kế hoạch** chia các ý tưởng chưa có ngày vào 7, 14 hoặc 30 ngày. Sửa từng ngày rồi mới lưu.
4. Khi đã có video, chọn video trong thẻ và bấm **Gắn video**. Tiêu đề, hook và sản phẩm được điền vào chỗ còn trống.

Từ lúc gắn video, giai đoạn chạy theo trạng thái thật của video. Trên Lịch đăng bài, ý tưởng có viền nét đứt: đó chỉ là ngày dự kiến, chưa phải bài đã hẹn giờ.

## 16. Quản lý Page và kênh

Mở nhóm **Facebook** hoặc **YouTube** ở thanh bên, chọn Page hoặc kênh ở góc phải. Trang đầu có bảng cho biết chức năng nào dùng được và chức năng nào thiếu quyền.

- **Bài đăng, Video:** bấm **Đọc từ Facebook** hoặc **Đọc từ YouTube** để lấy danh sách. Mỗi bài ghi rõ đăng bằng ứng dụng, đăng tay hay có sẵn. Meta không trả về Reels đăng ngoài ứng dụng.
- **Bình luận:** lọc **Câu hỏi**, bấm **Soạn trả lời**, sửa lại gợi ý rồi gửi hoặc sao chép. Mỗi câu đều phải xác nhận.
- **SEO** (YouTube): soạn tiêu đề, mô tả, thẻ, chương cho một video trong thư viện. Lưu xong, nội dung nằm trong bài YouTube của video đó và vẫn phải duyệt.
- **Thumbnail** (YouTube): lấy khung hình, thêm chữ và logo, tải về hoặc đặt lên video.
- **Playlist, Phụ đề** (YouTube): thêm video vào playlist, kiểm tra và tải phụ đề lên.
- **Insights, Analytics:** số lấy trực tiếp từ nền tảng. Chỉ số không có thì ghi lý do.

Nếu ứng dụng báo **Lần gửi trước chưa rõ kết quả**, hãy mở nền tảng xem thao tác đã có chưa rồi mới gửi lại, nếu không sẽ bị trùng.

Thiếu quyền thì bấm **Cấp thêm quyền** (YouTube), hoặc tạo token mới có đủ quyền theo [FACEBOOK_SETUP.md](FACEBOOK_SETUP.md).

## 17. Quy trình tự động

Chọn một mẫu, chọn video hoặc sản phẩm, tắt những bước bạn không cần, rồi bấm **Bắt đầu**.

| Mẫu | Ứng dụng làm | Bạn làm |
| --- | --- | --- |
| Video dài thành nhiều clip | Lấy lời thoại, tìm đoạn, dựng, viết nội dung nháp | Chọn đoạn, duyệt, lên lịch |
| Sản phẩm thành ý tưởng video | Nghĩ ý tưởng, viết kịch bản nháp, viết nội dung | Chọn ý tưởng, quay và gắn video, duyệt |
| Một video cho Facebook và YouTube | Dựng bản đúng khổ, viết nội dung riêng từng nơi | Duyệt, lên lịch |
| Tổng kết tuần | Cập nhật số liệu, lập báo cáo và danh sách việc | Nhập báo cáo Affiliate |

- Bước có hình bàn tay chờ bạn và không tắt được. Bạn đóng trang cũng không sao, quy trình vẫn nhớ chỗ đang dừng.
- Không có Ollama: ở bước viết, bấm **Dán câu trả lời**, sao chép prompt sang AI khác rồi dán kết quả về.
- AI chỉ điền ô còn trống. Hãy đọc lại trước khi duyệt, nhất là giá và thông số sản phẩm.
- Bước lỗi có nút **Thử lại**. **Dừng** sẽ hủy tác vụ đang chạy; clip, ý tưởng và video đã tạo vẫn còn.

## 18. Báo cáo và thử nghiệm

**Báo cáo vận hành** đếm bài đã đăng, bài có vấn đề, việc dựng video, ý tưởng và hoa hồng trong 1 đến 90 ngày. Bấm **Xuất CSV** để mở bằng Excel.

**Thử nghiệm nội dung** so sánh các nhóm bài ở cùng độ tuổi (24 giờ, 72 giờ hoặc 7 ngày sau khi đăng):

1. Ghi giả thuyết, chọn điều khác nhau và chỉ số.
2. Gắn bài đã đăng vào từng nhóm. Một thử nghiệm chỉ gồm bài của một nền tảng.
3. Đặt ngày xem kết quả. Tới ngày, việc này hiện ở Tổng quan.
4. Ghi kết luận của bạn rồi chuyển sang **Đã kết thúc**.

Ứng dụng không chọn nhóm thắng. Với ít bài, khác biệt thường chỉ là ngẫu nhiên. Nên dùng các video khác nhau, đừng đăng nhiều bản gần giống một video.

## 19. Theo dõi hệ thống

- **Kiểm tra cài đặt:** FFmpeg, cơ sở dữ liệu, kho token, Whisper, Ollama.
- **Thử kết nối:** xem máy có tới được Facebook và YouTube không. Không gửi dữ liệu nào.
- **Dung lượng:** mỗi loại tệp chiếm bao nhiêu. **Dọn tệp tạm** không xóa video hay bản sao lưu.
- **Tự chạy khi đăng nhập vào máy:** mặc định tắt. Trang này hiện đường dẫn tệp được tạo; tắt đi thì tệp được xóa.
- **Sau khi máy ngủ hoặc mất mạng:** mở Tổng quan. Bài lỡ giờ và bài cần kiểm tra nằm trên đầu, bạn chọn giờ mới cho từng bài.
