<!-- @author: Ngoc Luong <ngocluongg0101@gmail.com> -->
# API cục bộ

Tài liệu tương tác, luôn khớp với mã: <http://127.0.0.1:8790/api/docs> (OpenAPI: `/openapi.json`).

- Mọi đường dẫn bắt đầu bằng `/api`. Thời gian là ISO 8601 UTC.
- Danh sách phân trang trả về `{items, total, page, page_size}`.
- Tham số `search` không phân biệt hoa thường và dấu: `may xay` tìm ra "Máy xay".
- Lỗi luôn có dạng `{"error": {"code", "message", "hint", "details"}}`.
- API không có đăng nhập, chỉ lắng nghe trên 127.0.0.1. Yêu cầu ghi từ trang web khác bị chặn bằng kiểm tra `Origin` và `Host`.

| Nhóm | Đường dẫn chính |
| --- | --- |
| Video | `GET /videos`, `POST /videos/import?filename=` (thân là tệp), `GET/PATCH/DELETE /videos/{id}`, `POST /videos/{id}/process`, `/transcribe`, `/thumbnail`, `PUT /videos/{id}/subtitles` |
| Tác vụ | `GET /tasks`, `POST /tasks/{id}/cancel`, `/retry` |
| Nội dung | `POST /videos/{id}/content`, `PATCH /content/{id}`, `POST /content/{id}/status`, `/approve`, `/export` |
| Prompt và AI | `/prompts`, `/prompts/render`, `/contexts`, `POST /ai/import-result`, `GET /ai/models`, `POST /ai/generate` (SSE) |
| Tài khoản | `/accounts/facebook`, `/discover`, `/connect`, `/{id}/test`, `/{id}/disconnect` |
| Đăng bài | `POST /publishing/facebook`, `POST /jobs/schedule`, `/jobs/schedule-bulk`, `POST /jobs/{id}/reschedule`, `/cancel`, `/retry`, `/duplicate`, `GET /publishing/history` |
| Affiliate | `/affiliate/products`, `/affiliate/import/preview`, `/affiliate/products/import`, `/affiliate/reports`, `/affiliate/analytics`, `/affiliate/manual-tasks` |
| Số liệu | `GET /analytics` (có `trend` theo ngày), `/affiliate/analytics?sub_id=` |
| Hệ thống | `GET /health`, `/dashboard`, `/settings`, `/logs`, `/backups` |

Đăng ngay và lên lịch hàng loạt bắt buộc có `"confirm": true`. Duyệt bắt buộc gửi `revision` mà người dùng đã xem; nếu nội dung đã đổi, API trả về `stale_revision`.
