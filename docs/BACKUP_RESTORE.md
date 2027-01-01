<!-- @author: Ngoc Luong <ngocluongg0101@gmail.com> -->
# Sao lưu và khôi phục

| | Chỉ cơ sở dữ liệu | Đầy đủ |
| --- | --- | --- |
| Tên tệp | `contentflow-....db` | `contentflow-full-....zip` |
| Gồm | Nội dung, lịch, prompt, cài đặt, báo cáo | Như bên trái, cộng mọi video, ảnh bìa, phụ đề, logo |
| Khi nào tạo | Tự động hằng ngày, và trước mỗi lần nâng cấp | Khi bạn bấm, hoặc chạy lệnh |
| Chuyển sang máy khác | Không đủ, thiếu video | Được |

Cả hai **không** có token, OAuth client, số liệu YouTube, `.env`, tệp tạm, gói đã xuất và mô hình Whisper. Bản đầy đủ chiếm gần bằng tổng dung lượng video.

## Sao lưu

**Cài đặt > Sao lưu và dọn dẹp > Sao lưu đầy đủ**, hoặc:

```bash
cd backend
.venv/bin/python -m app.cli backup        # Windows: .venv\Scripts\python.exe -m app.cli backup
```

Ứng dụng đọc lại và kiểm tra SHA-256 của từng tệp trước khi công nhận bản mới. Bản cũ chỉ bị xóa sau đó, theo số bản giữ lại trong Cài đặt. Nên chép thêm một bản sang ổ khác: `backups/` nằm cùng ổ với dữ liệu gốc.

## Khôi phục

1. **Chạy thử.** Lệnh này kiểm tra toàn bộ và không thay đổi gì:

   ```bash
   .venv/bin/python -m app.cli restore ../backups/contentflow-full-20270101-080000.zip
   ```

   Muốn xem nội dung trước, thêm `--to thu-muc-trong` để giải nén ra chỗ riêng (chỉ với bản đầy đủ).
2. **Tắt ứng dụng**, rồi chạy lại với `--apply`. Lệnh từ chối nếu ứng dụng còn chạy.
3. **Mở ứng dụng.** Việc đăng bài đang tạm dừng. Kết nối lại Page và kênh, xem hàng đợi: bài đã đăng **sau** thời điểm sao lưu có thể vẫn nằm trong lịch, hãy hủy chúng. Sau đó bấm **Tiếp tục đăng bài**.

Khôi phục từ tệp `.db` dùng cùng lệnh, chỉ thay cơ sở dữ liệu và giữ nguyên video hiện có.

## Quay lại như trước khi khôi phục

Dữ liệu cũ được chuyển vào `backups/before-restore-<thời điểm>/`, không bị xóa. Tắt ứng dụng rồi chép ngược lại:

- `database/contentflow.db` (và tệp `-wal`, `-shm` nếu có) về `backend/data/`, sau khi xóa các tệp cùng tên ở đó;
- các thư mục trong `storage/` về `storage/` của dự án.

Số liệu YouTube bị xóa khỏi bản dữ liệu cũ này, giống như trong mọi bản sao lưu. Khi kênh còn kết nối, ứng dụng lấy lại được.

Khi chắc chắn không cần nữa, tự xóa thư mục `before-restore-...`.

## Quay lại trước khi có quy trình tự động

Dừng các quy trình đang chạy. Dùng mã của commit `7a1726f` và khôi phục bản `.db` tạo trước khi nâng cấp, hoặc chạy `.venv/bin/alembic downgrade 0006` trong `backend` trước khi đổi mã. Bạn mất nhật ký quy trình và các thử nghiệm. Clip, ý tưởng, video, nội dung và lịch đăng được giữ nguyên. Nếu đã bật tự chạy khi đăng nhập, hãy tắt trước.

## Quay lại trước khi có trung tâm nền tảng và kế hoạch

Dùng mã của commit `25edac4` và khôi phục bản `.db` tạo trước khi nâng cấp, hoặc chạy `.venv/bin/alembic downgrade 0005` trong `backend` trước khi đổi mã. Bạn mất ngách, tài liệu tham khảo, ý tưởng, danh sách bài đọc từ nền tảng và các trường mới của sản phẩm. Video, nội dung và lịch đăng được giữ nguyên.

## Quay lại phiên bản 2.0

Dùng mã của commit `1c81554` và khôi phục bản `.db` tạo trước khi nâng cấp. Hoặc, trước khi đổi mã, chạy `.venv/bin/alembic downgrade 0003` trong `backend`: bạn mất bộ đếm hạn mức, nhãn đăng tay và chế độ hiển thị. Ngắt kết nối YouTube và hủy các bài YouTube đang chờ trước, vì bản 2.0 không biết xử lý chúng. Lịch đã nằm trên YouTube vẫn chạy.

## Quay lại phiên bản 1

Trước khi nâng cấp, `migrate` tự lưu một bản `.db`. Cách an toàn nhất là dùng mã cũ và khôi phục bản đó. Cũng có thể chạy `alembic downgrade 0002` trong `backend`, nhưng link theo dõi, lịch sử các lần nhập báo cáo và các lần xác định tay sẽ mất.

## Lỗi thường gặp

| Thông báo | Cách xử lý |
| --- | --- |
| Tệp trong bản sao lưu bị hỏng | Chép lại tệp zip, hoặc dùng bản khác |
| Bản sao lưu được tạo bởi phiên bản mới hơn | Cập nhật ứng dụng trước |
| Hãy tắt ContentFlow trước | Nhấn Ctrl+C ở cửa sổ đang chạy, đợi 20 giây rồi thử lại |
| Không đủ dung lượng | Dọn ổ đĩa, hoặc đặt `CONTENTFLOW_BACKUP_DIR` trong `.env` sang ổ khác |
