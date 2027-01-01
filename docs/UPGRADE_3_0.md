<!-- @author: Ngoc Luong <ngocluongg0101@gmail.com> -->
# Kế hoạch nâng cấp 3.0

Ký hiệu: ✅ đã kiểm chứng bằng test tự động và Chrome, với Meta và Google giả lập · 🔶 một phần · ⬜ chưa làm · ⛔ cần tài khoản thật hoặc thao tác của chủ dự án

**Trạng thái: P0 xong phần làm được trên máy, P1 đến P5 xong phần chính với nền tảng giả lập. Chưa phần nào được thử với tài khoản thật.**

## Mốc ban đầu (01/01/2027, commit `4dabf87`)

311 test backend, 8 test frontend, 15 test trình duyệt đạt trên Linux; lint, kiểu dữ liệu và build sạch. Lượt CI gần nhất trên GitHub (`53093808694`) còn đỏ vì một test trên Windows. Sau khi push, lượt `53099044670` (commit `25edac4`) xanh trên cả Linux và Windows. Lượt `53103738524` (commit `7a1726f`, P2 đến P4) đỏ ở **một** job: test trình duyệt trên Windows; ba job còn lại xanh. Xem [Lỗi CI trên Windows](#lỗi-ci-trên-windows).

## Checklist tính năng

| Ưu tiên | Nội dung | Trạng thái | Đã có | Còn thiếu |
| --- | --- | --- | --- | --- |
| P0 | CI Linux, Windows | 🔶 | Xanh tới hết P1; P2 đến P4 xanh trừ test trình duyệt trên Windows | Kết quả lượt mới sau khi push |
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
| P2 | Quản lý Page, kênh | ✅ | Thông tin, quyền, bảng chức năng dùng được, Brand Kit, mặc định cho bài mới, bài sắp đăng | |
| P2 | Bài đã đăng | 🔶 | Đọc danh sách từ nền tảng; phân biệt đăng bằng ứng dụng, đăng tay, có sẵn; gắn chiến dịch | Meta không trả về Reels đăng ngoài ứng dụng |
| P2 | Bình luận | ✅ | Đọc, lọc câu hỏi, gợi ý trả lời, gửi từng câu sau khi xác nhận, đánh dấu đã xử lý | |
| P2 | SEO, thumbnail, playlist, phụ đề YouTube | ✅ | Kiểm tra theo giới hạn của YouTube; mỗi lần gửi đều hỏi lại | |
| P3 | Ngách, tài liệu tham khảo | ✅ | Nhập tay hoặc dán kết quả từ AI, thẻ, tìm kiếm | |
| P3 | Ý tưởng, kế hoạch | ✅ | Bảng cột 10 giai đoạn, danh sách, xếp 7, 14, 30 ngày, hiện trên lịch, gắn video | |
| P3 | AI Content Engine | ✅ AI ngoài, 🔶 Ollama | 13 tác vụ, kiểm tra từng trường, hội thoại lưu lại, giới hạn ngữ cảnh và thời gian chờ | Chưa chạy 13 tác vụ với mô hình Ollama thật |
| P4 | Nghiên cứu sản phẩm | ✅ | Ngày xem giá, nguồn hoa hồng, điểm bán hàng, thông tin đã kiểm chứng, nơi đang dùng | |
| P4 | Chiến dịch nhiều nền tảng | ✅ | Page, kênh, loạt bài, link, bài đăng, hoa hồng, việc đặt link từng nền tảng | |
| P4 | YouTube Analytics, Facebook Insights | ✅ | Theo ngày, nguồn, quốc gia, video; lý do khi thiếu số | |
| P5 | Quy trình tự động | ✅ AI ngoài, 🔶 Ollama | 4 mẫu, bật tắt từng bước, tiến độ, nhật ký, thử lại, bỏ qua, dừng; luôn chờ bạn duyệt | Tự vẽ quy trình riêng; chạy với mô hình Ollama thật |
| P5 | Việc cần làm hôm nay | ✅ | Tổng quan, sắp theo mức gấp, mỗi dòng mở đúng chỗ xử lý | Ứng dụng không biết có bình luận mới, chỉ nhắc |
| P5 | Báo cáo vận hành | ✅ | 1 đến 90 ngày, xuất CSV | |
| P5 | Thử nghiệm nội dung | ✅ | So nhóm bài ở cùng độ tuổi, nhắc ngày xem kết quả, cảnh báo mẫu nhỏ | |
| P5 | Kiểm tra trước khi đăng | ✅ | Lỗi chặn đăng, cảnh báo phải xem, thông tin; phát hiện video gần giống | Không kiểm tra được bản quyền |
| P5 | Vận hành trên máy | ✅ Linux, ⛔ Windows | Trang Theo dõi hệ thống, tắt từ giao diện, `scripts/stop`, tự chạy khi đăng nhập, dung lượng, thử mạng | Chạy trên máy Windows thật |

## Cách hoạt động của clip

- **Clip là một cách cắt**, lưu trên bản gốc của video nguồn. Tệp nguồn không bao giờ bị ghi.
- Lần dựng đầu tạo **một video mới** trong thư viện, nên clip có nội dung, lượt duyệt và lịch đăng riêng. Dựng lại chỉ thêm phiên bản; bài đã duyệt vẫn dùng đúng tệp cũ.
- Dựng xong không tự duyệt và không tự đăng.
- AI nhận lời thoại có đánh số và chỉ được trả số dòng. Thời gian luôn lấy từ phụ đề đã lưu, nên AI không thể bịa. Mỗi prompt mang dấu vân tay của phụ đề; phụ đề đổi thì câu trả lời cũ bị từ chối.
- Không có điểm "khả năng viral".

## Cách hoạt động của P2 đến P4

- **Thao tác lên nền tảng** (trả lời, playlist, phụ đề, thumbnail) chỉ gửi sau khi bạn xác nhận từng lần. Mất kết nối giữa chừng thì ghi "Chưa rõ kết quả" và yêu cầu bạn kiểm tra trước khi gửi lại. Lỗi ở đây không bao giờ làm tải lại video.
- **Bình luận** không được lưu và không hiện tên người viết. Chỉ mã bình luận và trạng thái xử lý nằm trên máy. Prompt gợi ý trả lời cũng không được lưu vào lịch sử AI.
- **Báo cáo YouTube Analytics** chỉ giữ trong bộ nhớ 15 phút, không ghi vào cơ sở dữ liệu và không đưa vào AI, theo [chính sách của YouTube](https://developers.google.com/youtube/terms/developer-policies). Danh sách video của kênh được lưu, bị xóa khi ngắt kết nối hoặc không được xác nhận lại.
- **Giai đoạn của ý tưởng** từ "Chờ duyệt" trở đi lấy theo trạng thái thật của video, nên không tự kéo sang "Đã đăng" được.
- **Ngày dự kiến** của ý tưởng không phải lịch đăng. Lịch đăng vẫn chỉ có một, tạo sau khi duyệt.
- **AI** nhận dữ liệu bạn chọn. Giá chưa có ngày xem thì prompt không cho nhắc tới giá.

## Cách hoạt động của P5

- **Quy trình chỉ nối các bước đã có.** Không quy trình nào tự duyệt, tự đăng hay ghi lên Page và kênh. Bước "Bạn duyệt" không tắt và không bỏ qua được.
- **Chạy tiếp sau khi khởi động lại.** Trạng thái nằm trong cơ sở dữ liệu. Mỗi bước tìm lại việc đã làm trước khi bắt đầu việc mới, nên không dựng trùng clip.
- **Viết bằng AI** chỉ điền ô còn trống của nội dung chưa duyệt. Không có Ollama thì quy trình dừng lại để bạn dán câu trả lời từ AI khác.
- **Duyệt khi còn cảnh báo** phải xem danh sách cảnh báo trước. Còn lỗi thì các nút đăng bị khóa.
- **Video gần giống** được so bằng dấu vân tay của 6 khung hình, chỉ trong thư viện của bạn. Kết quả là cảnh báo, không phải kết luận.
- **Thử nghiệm** chỉ tính trung bình cho Facebook. Với YouTube, ứng dụng hiện số của từng video và không tính thêm, theo chính sách của họ. Nhóm dưới 10 bài luôn kèm cảnh báo.
- **Tự chạy khi đăng nhập** mặc định tắt, không cần quyền quản trị; tắt đi thì tệp được xóa.

## Lỗi CI trên Windows

Lượt `53103738524` hỏng ở `npm run test:e2e` trên Windows. Nhật ký chỉ đọc được khi đăng nhập, nên **chưa biết chắc test nào hỏng**. Trên Linux cả 30 test đạt. Khi ép bốn bộ test dùng chung một nhân CPU, chỉ một test vượt giới hạn 50 giây: test nhập ý tưởng từ AI trong `growth.spec.ts`, vì nó gộp quá nhiều việc. Đã làm:

- Tách test đó thành hai, không bỏ kiểm tra nào và không tăng thời gian chờ.
- CI ghi tên test hỏng ra trang kết quả công khai (`github` reporter), nên lần sau biết ngay.

## Migration

`0005`: thêm bảng `clips`, `brand_kits` và cột lưu kết quả phân tích. Không đổi hay xóa dữ liệu cũ. Đã thử nâng, hạ, nâng lại trên cơ sở dữ liệu trống, và nâng trên **bản sao** dữ liệu thật: giữ đủ số dòng, không lỗi khóa ngoại. Ứng dụng tự sao lưu trước khi nâng cấp. Hạ về `0004` sẽ mất clip và Brand Kit, không mất video đã dựng.

`0006`: thêm bảng ngách, tài liệu tham khảo, ý tưởng, bài trên nền tảng, bình luận đã xử lý, thao tác đã gửi; thêm cột cho nội dung, sản phẩm và lịch sử AI. Đã thử nâng, hạ, nâng lại trên cơ sở dữ liệu trống và nâng trên bản sao dữ liệu thật: giữ đủ số dòng, không lỗi khóa ngoại. Hạ về `0005` sẽ mất các bảng này.

`0007`: thêm bảng quy trình và thử nghiệm, thêm cột dấu vân tay hình ảnh. Đã thử nâng, hạ, nâng lại trên cơ sở dữ liệu trống và trên bản sao dữ liệu thật. Hạ về `0006` sẽ mất quy trình và thử nghiệm; clip, ý tưởng, video do quy trình tạo vẫn còn.

## Tệp thay đổi

| Phần | Tệp chính |
| --- | --- |
| Dựng video | `video_engine/command.py`, `spec.py`, `subtitles.py`, `analyse.py`, `probe.py` |
| Nghiệp vụ | `services/clips.py`, `services/videos.py`, `services/settings.py`, `ai_engine/result_parser.py` |
| Worker, API | `scheduler/media.py`, `api/clips.py`, `api/videos.py`, `schemas/` |
| Dữ liệu | `models/clip.py`, `models/video.py`, migration `0005` |
| Giao diện | `features/studio/ClipPanel.tsx`, `ClipForm.tsx`, `clipEditor.ts`, `features/settings/BrandKits.tsx`, `pages/StudioPage.tsx`, `pages/SettingsPage.tsx` |
| Test P1 | `tests/test_clips.py`, `e2e/flow_clips.spec.ts`, `lib/history.test.ts` |
| P2 | `integrations/channel.py`, `facebook/page.py`, `youtube/channel.py`, `services/channels.py`, `services/seo.py`, `api/channels.py`, `features/channels/` |
| P3 | `services/research.py`, `services/ai_tasks.py`, `ai_engine/tasks.py`, `api/research.py`, `features/research/`, `features/ai/TaskRunner.tsx`, `Tasks.tsx` |
| P4 | `services/reports.py`, `services/campaigns.py`, `features/affiliate/CampaignDetail.tsx` |
| Test P2 đến P4 | `tests/test_channels.py`, `test_research.py`, `test_business.py`, `e2e/growth.spec.ts` |
| P5 | `services/automation.py`, `operations.py`, `quality.py`, `desktop.py`, `generate.py`, `core/lifecycle.py`, `video_engine/fingerprint.py`, `models/operations.py`, `api/operations.py`, migration `0007`, `features/automation/`, `features/operations/`, `features/studio/QualityCheck.tsx`, `pages/AutomationPage.tsx`, `OperationsPage.tsx`, `SystemPage.tsx`, `scripts/stop.sh`, `stop.ps1` |
| Test P5 | `tests/test_automation.py`, `test_growth_operations.py`, `e2e/growth_operations.spec.ts` |

Không thêm thư viện nào. PySceneDetect và OpenCV không cần, vì FFmpeg đã tìm được chuyển cảnh và khoảng lặng.

## Tiêu chí nghiệm thu P1

- ✅ Hai clip dọc 1080×1920 từ một nguồn, đúng đoạn; mã băm của tệp nguồn không đổi
- ✅ Ghép theo thứ tự tự chọn; phụ đề khớp sau khi ghép, đổi tốc độ và thêm mở đầu
- ✅ Hủy, lỗi hoặc mất điện giữa chừng không làm mất clip và không tạo video trùng
- ✅ Thời gian sai, dòng phụ đề không tồn tại, câu trả lời cũ đều bị từ chối
- ✅ Làm được bằng tay khi không có Whisper và Ollama

## Tiêu chí nghiệm thu P2 đến P4

- ✅ Một câu trả lời chỉ gửi một lần; gửi lại khi chưa rõ kết quả phải xác nhận đã kiểm tra
- ✅ Thiếu quyền thì vẫn soạn và sao chép được, không báo thành công giả
- ✅ Ngắt kết nối kênh xóa bài, trạng thái bình luận và nhật ký thao tác của kênh
- ✅ Nhập 3 ý tưởng từ AI ngoài, bỏ 1, xếp ngày, gắn video, thấy trên lịch; câu trả lời hỏng không được lưu
- ✅ Mọi trang dùng được khi Ollama tắt
- ✅ Báo cáo YouTube không xuất hiện trong tệp cơ sở dữ liệu
- ⛔ Đối chiếu với Page và kênh thật

## Tiêu chí nghiệm thu P5

- ✅ Từ một video ra một clip đã duyệt trong trình duyệt thật, dừng ở từng bước cần quyết định
- ✅ Không quy trình nào duyệt, lên lịch hoặc đăng thay người dùng
- ✅ Dừng, lỗi, thử lại và bấm hai lần không tạo clip hay ý tưởng trùng
- ✅ Câu trả lời hỏng của AI bị từ chối kèm lý do; chữ đã viết không bị ghi đè
- ✅ Quay lại từ danh sách cảnh báo thì nội dung chưa được duyệt
- ✅ Tắt từ giao diện và bằng `scripts/stop.sh`: cả hai tiến trình thoát trong 1 đến 2 giây; yêu cầu tắt từ trang web lạ bị chặn
- ⛔ `start.ps1`, `stop.ps1` và tự chạy trên máy Windows thật

## Kết quả kiểm tra (Linux)

| Kiểm tra | 2.1 | Sau P1 | Sau P4 | Sau P5 |
| --- | --- | --- | --- | --- |
| Backend | 311 | 352 | 400 | 429 đạt |
| Frontend | 8 | 10 | 10 | 10 đạt |
| Trình duyệt | 15 | 22 | 30 | 36 đạt |
| Ruff, MyPy, ESLint, TypeScript, build | Sạch | Sạch | Sạch | Sạch |

Không test nào bị xóa hay bỏ qua. Mọi trang không tràn ngang ở 1440, 1280, 768 và 390 px.

Các lỗi chỉ lộ ra khi chạy trong trình duyệt, đều đã sửa:

- Phân tích clip thất bại với video chỉ có một cảnh.
- Chiến dịch tạo trên giao diện không gắn được vào link theo dõi, vì mã dài hơn giới hạn của máy chủ. Lỗi có từ bản 2.0.
- Nút Lưu ở trang SEO báo thành công nhưng bỏ qua tiêu đề, mô tả và thẻ.
- Trang bị sập khi chuyển trang trong Chrome mới, do lệnh cuộn thanh bên.

## Rủi ro

- **Chưa thử thật:** Page Facebook, kênh YouTube, Whisper, AI chọn đoạn bằng Ollama, script Windows.
- **Bình luận trên Page:** tài liệu Meta không ghi rõ các trường nội dung và thời gian của bình luận. Phần đọc bình luận cần được thử trên Page thật đầu tiên.
- **Insights của Page** chỉ có khi Page từ 100 lượt thích và không gồm tương tác trên Reels.
- **Card NVIDIA:** FFmpeg đi kèm cần driver 610 trở lên. Máy phát triển có 595, nên việc mã hóa bằng card thất bại và ứng dụng chuyển về CPU.
- **Vùng an toàn** (14% trên, 35% dưới, 6% mỗi bên) là ước lượng. Các nguồn không thống nhất về mép dưới và chưa đối chiếu được với trang chính thức của Meta.
- **Chữ trên hình** chỉ thấy trong video đã dựng, chưa có ở khung xem trước.
- **Ổ đĩa:** mỗi clip là một tệp mới. Ứng dụng từ chối dựng khi ổ đĩa gần đầy.

## Việc tiếp theo

1. Push và xem CI, nhất là test trình duyệt trên Windows.
2. Thử thật theo [REAL_PUBLISH_CHECK.md](REAL_PUBLISH_CHECK.md): một bài trên Page thử nghiệm, một video Riêng tư trên YouTube.
3. Chạy thử trên Windows, với Ollama và Whisper thật.

Phần chưa làm của bản 3.0: nhạc nền, tự nhận ra khuôn mặt khi cắt hình, tô sáng từng từ, kho riêng cho ảnh và âm thanh, tạm dừng giữa lúc dựng, tự vẽ quy trình.
