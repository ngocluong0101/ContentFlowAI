<!-- @author: Ngoc Luong <ngocluongg0101@gmail.com> -->
# API cục bộ

Tài liệu tương tác, luôn khớp với mã: <http://127.0.0.1:8790/api/docs> (OpenAPI: `/openapi.json`).

- Mọi đường dẫn bắt đầu bằng `/api`. Thời gian là ISO 8601 UTC.
- Danh sách phân trang trả về `{items, total, page, page_size}`.
- Tham số `search` không phân biệt hoa thường và dấu: `may xay` tìm ra "Máy xay".
- Tiền là số nguyên ở đơn vị nhỏ nhất của loại tiền: `1250` với `USD` là 12,50 USD.
- Lỗi luôn có dạng `{"error": {"code", "message", "hint", "details"}}`.
- API không có đăng nhập, chỉ lắng nghe trên 127.0.0.1. Yêu cầu ghi từ trang web khác bị chặn bằng kiểm tra `Origin` và `Host`.

| Nhóm | Đường dẫn chính |
| --- | --- |
| Video | `GET /videos`, `POST /videos/import?filename=` (thân là tệp), `GET/PATCH/DELETE /videos/{id}`, `POST /videos/{id}/process`, `/transcribe`, `/thumbnail`, `PUT /videos/{id}/subtitles` |
| Clip | `GET/POST /videos/{id}/clips`, `PATCH/DELETE /clips/{id}`, `POST /clips/{id}/split`, `POST /clips/render` (danh sách `ids`), `POST /videos/{id}/analyse`, `GET /videos/{id}/clip-suggestions?target=`, `GET /videos/{id}/clip-prompt`, `POST /videos/{id}/clip-answer` (chỉ đọc, không lưu) |
| Brand Kit, tệp phụ | `/brand-kits`, `/assets`, `GET /presets`, `GET /videos/{id}/frame?at=`, `/subtitles.srt`, `/subtitles.vtt` |
| Tác vụ | `GET /tasks`, `POST /tasks/{id}/cancel`, `/retry` |
| Nội dung | `POST /videos/{id}/content`, `PATCH /content/{id}`, `POST /content/{id}/status`, `/approve`, `/export` |
| Prompt và AI | `/prompts`, `/prompts/render`, `/contexts`, `POST /ai/import-result`, `GET /ai/models`, `POST /ai/generate` (SSE; `conversation` để nối hội thoại, `keep: false` để không lưu), `GET /ai/conversations`, `DELETE /ai/conversations/{id}` |
| Tác vụ AI | `GET /ai/tasks`, `POST /ai/tasks/{id}/prompt`, `/answer` (chỉ kiểm tra, không lưu) |
| Nghiên cứu, ý tưởng | `/niches`, `/references`, `GET/POST /ideas`, `PATCH/DELETE /ideas/{id}`, `POST /ideas/{id}/video`, `POST /ideas/plan` (chỉ đề xuất), `/ideas/plan/apply` |
| Tài khoản | `GET /accounts`, `PATCH /accounts/{id}`, `POST /accounts/{id}/test`, `/disconnect`; riêng Facebook: `/accounts/facebook/discover`, `/connect`; `GET /platforms` (bảng khả năng) |
| YouTube | `PUT/DELETE /youtube/client`, `POST /youtube/connect`, `GET/DELETE /youtube/connect/{id}`, `POST /youtube/connect/{id}/confirm`, `GET /youtube/quota` |
| Đăng bài | `POST /publishing/now` (tên cũ `/publishing/facebook` vẫn dùng được), `POST /jobs/schedule`, `/jobs/schedule-bulk`, `POST /jobs/preflight` (chạy thử), `POST /jobs/{id}/pause`, `/resume`, `/reschedule`, `/cancel`, `/retry`, `/duplicate`, `GET /publishing/history` |
| Video trên YouTube | `POST /jobs/{id}/remote/refresh`, `/remote/schedule`, `/remote/unschedule` (cần `confirm`), `/remote/link` |
| Trung tâm Page, kênh | `GET /channels/posts`, `PATCH /channels/posts/{id}`, và dưới `/channels/{account_id}`: `GET capabilities`, `POST posts/sync`, `GET comments`, `PUT comments/mark`, `POST comments/reply-prompt`, `comments/reply`, `GET/POST playlists`, `POST playlists/add`, `GET/POST captions`, `POST thumbnail`, `GET actions`, `reports`, `insights` |
| Kiểm tra trước | `POST /channels/seo/check`, `/channels/captions/check` |
| Đăng tay | `POST /publishing/history/manual`, `DELETE /publishing/history/{id}` |
| Affiliate | `/affiliate/products`, `/affiliate/import/preview`, `/affiliate/products/import`, `/affiliate/reports`, `/affiliate/analytics`, `/affiliate/manual-tasks`, `POST /affiliate/reports/{id}/revert`, `/restore` (`DELETE` tương đương `revert`) |
| Chiến dịch | `GET /affiliate/campaigns/{id}`, `/affiliate/products/{id}/links` |
| Link theo dõi | `GET/POST /affiliate/links`, `PUT/DELETE /affiliate/links/{id}` |
| Doanh thu | `GET /affiliate/revenue`, `/affiliate/revenue/rows`, `/affiliate/revenue/rows/{row_key}`, `/affiliate/revenue/export`, `POST /affiliate/revenue/attributions` |
| Số liệu | `GET /analytics?platform=facebook\|youtube` (Facebook có `trend` theo ngày và `at_age` theo mốc 24 giờ, 72 giờ, 7 ngày), `POST /analytics/sync?before_id=` (mỗi lượt 50 bài, lặp tới khi `next_id` rỗng), `/affiliate/analytics?sub_id=` |
| Quy trình | `GET /automation/templates`, `GET/POST /automation/runs`, `GET/DELETE /automation/runs/{id}`, `GET /automation/runs/{id}/prompt?item=`, `POST /automation/runs/{id}/{continue\|skip\|retry\|cancel\|answer\|ask_again}` (gửi kèm `step` đang xem; bước đã đổi thì trả về `run_changed`) |
| Vận hành | `GET /workbench`, `/operations/report?until=&days=`, `/operations/report.csv`, `/experiments`, `GET /content/{id}/quality` |
| Máy này | `GET /system/doctor`, `/system/storage`, `POST /system/network`, `GET/PUT /system/autostart`, `POST /system/stop` |
| Hệ thống | `GET /health`, `/dashboard`, `/settings`, `/logs`, `/backups`, `POST /backups/full`, `POST /backups/{name}/verify` |

Mọi thao tác ghi lên Page hoặc kênh bắt buộc có `"confirm": true`. Nếu lần trước chưa rõ kết quả, API trả về `outcome_unknown` cho tới khi gửi kèm `"checked": true`.

Đăng ngay và lên lịch hàng loạt bắt buộc có `"confirm": true`. Duyệt bắt buộc gửi `revision` mà người dùng đã xem; nếu nội dung đã đổi, API trả về `stale_revision`.

`mode` của một bài: `schedule` (máy này đăng), `native` (YouTube tự đăng), `draft`. `GET /jobs`, `/publishing/history` lọc được theo `platform`.
