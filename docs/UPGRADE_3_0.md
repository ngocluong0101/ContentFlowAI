<!-- @author: Ngoc Luong <ngocluongg0101@gmail.com> -->
# Kế hoạch nâng cấp 3.0

Ký hiệu: ✅ đã kiểm chứng bằng test tự động và Chrome, với Meta và Google giả lập · 🔶 một phần · ⬜ chưa làm · ⛔ cần tài khoản thật hoặc thao tác của chủ dự án

**Trạng thái: P0 xong phần làm được trên máy, P1 xong phần chính. P2 đến P5 chưa bắt đầu.**

## Mốc ban đầu (01/01/2027, commit `4dabf87`)

311 test backend, 8 test frontend, 15 test trình duyệt đạt trên Linux; lint, kiểu dữ liệu và build sạch. Lượt CI gần nhất trên GitHub (`53093808694`) còn đỏ vì một test trên Windows. Bản sửa đã commit nhưng chưa push, nên **chưa biết CI đã xanh trên Windows hay chưa**.

## Checklist tính năng

| Ưu tiên | Nội dung | Trạng thái | Đã có | Còn thiếu |
| --- | --- | --- | --- | --- |
| P0 | CI Linux, Windows | 🔶 | Workflow, bản sửa test Windows | Kết quả lượt chạy sau khi push |
| P0 | Rà soát Facebook, YouTube | ✅ giả lập | Đợt rà soát ở [2.1](UPGRADE_2_1.md#rà-soát-youtube); mọi test đăng bài cũ vẫn đạt | |
| P0 | Kiểm tra đăng thật | ⛔ | [Danh sách từng bước](REAL_PUBLISH_CHECK.md) | Chạy với Page và kênh thật |
| P1 | Gợi ý đoạn cắt | ✅ | Khoảng lặng, chuyển cảnh, câu nói; kèm lý do | |
| P1 | AI chọn đoạn | ✅ dán tay, 🔶 Ollama | AI chỉ trả số dòng phụ đề; câu trả lời sai hoặc cũ bị từ chối | Chạy thử với mô hình Ollama thật |
| P1 | Nhiều clip từ một video | ✅ | Clip, cách cắt, nháp nội dung, sản phẩm, video đầu ra riêng | |
| P1 | Công cụ dựng | ✅ | Ghép, tách, cắt hình, tốc độ, âm lượng, hiện và mờ dần, chữ, logo, nền, hoàn tác | Nhạc nền |
| P1 | Cắt theo chủ thể | 🔶 | Cắt tay, tỷ lệ có sẵn, vùng an toàn ước lượng | Tự nhận ra khuôn mặt, người |
| P1 | Phụ đề | 🔶 | SRT, VTT, kiểu chữ, hộp nền, gắn cứng | Tô sáng từng từ; Whisper chưa chạy với mô hình thật |
| P1 | Brand Kit | ✅ | Logo, kiểu phụ đề, mở đầu, kết thúc, lời kêu gọi, giọng điệu, Page và kênh | |
| P1 | Hàng dựng | ✅ | Hàng loạt, tiến độ, hủy, chạy lại, kiểm tra ổ đĩa | Tạm dừng giữa chừng |
| P1 | Dùng card NVIDIA | 🔶 | Tự quay về CPU khi lỗi | Chưa chạy được trên máy này, xem [Rủi ro](#rủi-ro) |
| P1 | Kho media | 🔶 | Thư mục, thẻ, tìm, phát hiện trùng, ghi chú quyền sử dụng ở nội dung | Kho riêng cho ảnh, âm thanh; kiểm tra lại tệp định kỳ |
| P1 | Soạn bài nhiều nền tảng | ✅ từ 2.1 | Thẻ Xuất bản của Studio | |
| P2 | Trung tâm Facebook, YouTube | ⬜ | Trang Tài khoản kết nối, số liệu từng nền tảng | Nhập bài đã có, bình luận, playlist, phụ đề YouTube, thumbnail, SEO |
| P3 | Nghiên cứu, kho ý tưởng, kế hoạch | ⬜ | Lịch đăng, Prompt Library | Toàn bộ phần còn lại |
| P4 | Chiến dịch, doanh thu, số liệu | ⬜ | Affiliate Manager, Doanh thu, số liệu cơ bản | YouTube Analytics API, Insights mở rộng |
| P5 | Quy trình tự động, bàn làm việc hằng ngày | ⬜ | Trang Tổng quan, kiểm tra môi trường | Toàn bộ phần còn lại |

## Cách hoạt động của clip

- **Clip là một cách cắt**, lưu trên bản gốc của video nguồn. Tệp nguồn không bao giờ bị ghi.
- Lần dựng đầu tạo **một video mới** trong thư viện, nên clip có nội dung, lượt duyệt và lịch đăng riêng. Dựng lại chỉ thêm phiên bản; bài đã duyệt vẫn dùng đúng tệp cũ.
- Dựng xong không tự duyệt và không tự đăng.
- AI nhận lời thoại có đánh số và chỉ được trả số dòng. Thời gian luôn lấy từ phụ đề đã lưu, nên AI không thể bịa. Mỗi prompt mang dấu vân tay của phụ đề; phụ đề đổi thì câu trả lời cũ bị từ chối.
- Không có điểm "khả năng viral".

## Migration

`0005`: thêm bảng `clips`, `brand_kits` và cột lưu kết quả phân tích. Không đổi hay xóa dữ liệu cũ. Đã thử nâng, hạ, nâng lại trên cơ sở dữ liệu trống, và nâng trên **bản sao** dữ liệu thật: giữ đủ số dòng, không lỗi khóa ngoại. Ứng dụng tự sao lưu trước khi nâng cấp. Hạ về `0004` sẽ mất clip và Brand Kit, không mất video đã dựng.

## Tệp thay đổi

| Phần | Tệp chính |
| --- | --- |
| Dựng video | `video_engine/command.py`, `spec.py`, `subtitles.py`, `analyse.py`, `probe.py` |
| Nghiệp vụ | `services/clips.py`, `services/videos.py`, `services/settings.py`, `ai_engine/result_parser.py` |
| Worker, API | `scheduler/media.py`, `api/clips.py`, `api/videos.py`, `schemas/` |
| Dữ liệu | `models/clip.py`, `models/video.py`, migration `0005` |
| Giao diện | `features/studio/ClipPanel.tsx`, `ClipForm.tsx`, `clipEditor.ts`, `features/settings/BrandKits.tsx`, `pages/StudioPage.tsx`, `pages/SettingsPage.tsx` |
| Test | `tests/test_clips.py`, `e2e/flow_clips.spec.ts`, `lib/history.test.ts` |

Không thêm thư viện nào. PySceneDetect và OpenCV không cần, vì FFmpeg đã tìm được chuyển cảnh và khoảng lặng.

## Tiêu chí nghiệm thu P1

- ✅ Hai clip dọc 1080×1920 từ một nguồn, đúng đoạn; mã băm của tệp nguồn không đổi
- ✅ Ghép theo thứ tự tự chọn; phụ đề khớp sau khi ghép, đổi tốc độ và thêm mở đầu
- ✅ Hủy, lỗi hoặc mất điện giữa chừng không làm mất clip và không tạo video trùng
- ✅ Thời gian sai, dòng phụ đề không tồn tại, câu trả lời cũ đều bị từ chối
- ✅ Làm được bằng tay khi không có Whisper và Ollama

## Kết quả kiểm tra (Linux)

| Kiểm tra | Trước | Sau |
| --- | --- | --- |
| Backend | 311 | 352 đạt |
| Frontend | 8 | 10 đạt |
| Trình duyệt | 15 | 22 đạt |
| Ruff, MyPy, ESLint, TypeScript, build | Sạch | Sạch |

Không test nào bị xóa hay bỏ qua. Lỗi chỉ lộ ra khi chạy trình duyệt: phân tích thất bại với mọi video chỉ có một cảnh; đã sửa và có test riêng.

## Rủi ro

- **Chưa thử thật:** Page Facebook, kênh YouTube, Whisper, AI chọn đoạn bằng Ollama, script Windows.
- **Card NVIDIA:** FFmpeg đi kèm cần driver 610 trở lên. Máy phát triển có 595, nên việc mã hóa bằng card thất bại và ứng dụng chuyển về CPU.
- **Vùng an toàn** (14% trên, 35% dưới, 6% mỗi bên) là ước lượng. Các nguồn không thống nhất về mép dưới và chưa đối chiếu được với trang chính thức của Meta.
- **Chữ trên hình** chỉ thấy trong video đã dựng, chưa có ở khung xem trước.
- **Ổ đĩa:** mỗi clip là một tệp mới. Ứng dụng từ chối dựng khi ổ đĩa gần đầy.

## Giai đoạn tiếp theo: P2

1. Trang quản lý bài đã đăng cho từng Page và kênh, gồm nhập danh sách bài có sẵn.
2. Bình luận: đọc, lọc câu hỏi, gợi ý trả lời, chỉ gửi sau khi xác nhận.
3. YouTube: playlist, phụ đề, thumbnail, bảng soạn tiêu đề và mô tả.

Trước khi viết, đọc lại tài liệu chính thức về quyền, và chỉ xin thêm quyền khi người dùng bật tính năng. Nên đăng thử thật trước khi bắt đầu P2.
