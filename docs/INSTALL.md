<!-- @author: Ngoc Luong <ngocluongg0101@gmail.com> -->
# Cài đặt

## Cần có sẵn

| Thành phần | Phiên bản | Bắt buộc | Dùng để |
| --- | --- | --- | --- |
| Python | 3.11 trở lên | Có | Backend và worker |
| Node.js | 18 trở lên | Có, chỉ khi build giao diện | Frontend |
| FFmpeg, ffprobe | Bản mới, có libx264 và libass | Có | Đọc, xử lý video |
| Ollama | Bất kỳ bản nào còn hỗ trợ | Không | AI trên máy |
| Faster Whisper | 1.1 trở lên | Không | Nhận dạng giọng nói |

## Windows

Mở PowerShell trong thư mục dự án (trong VS Code: Terminal > New Terminal).

```powershell
winget install Python.Python.3.12
winget install OpenJS.NodeJS.LTS
winget install Gyan.FFmpeg
```

Đóng rồi mở lại terminal để nhận PATH mới, sau đó:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
powershell -ExecutionPolicy Bypass -File scripts\start.ps1
```

> Hai script Windows đã viết nhưng chưa được chạy thử trên máy Windows thật. Nếu gặp lỗi, dùng các lệnh ở mục Chạy từng phần.

## Linux và macOS

```bash
sudo apt install ffmpeg     # macOS: brew install ffmpeg
scripts/setup.sh
scripts/start.sh
```

Ứng dụng mở tại <http://127.0.0.1:8790>. Nhấn Ctrl+C trong terminal để dừng cả backend lẫn worker.

## Tìm FFmpeg

Ứng dụng tìm theo thứ tự: `CONTENTFLOW_FFMPEG_PATH` và `CONTENTFLOW_FFPROBE_PATH` trong `.env`, thư mục `tools/ffmpeg/bin`, rồi tới PATH. Muốn dùng bản tải tay, đặt hai tệp `ffmpeg` và `ffprobe` (Windows: thêm `.exe`) vào `tools/ffmpeg/bin`.

Kiểm tra: mục FFmpeg ở trang Tổng quan phải ghi "Sẵn sàng".

## Ollama (tùy chọn)

1. Cài từ <https://ollama.com/download>.
2. Tải một mô hình bạn chọn, ví dụ `ollama pull qwen3:4b-instruct`. Ứng dụng không tự tải mô hình.
3. Vào AI Assistant, chọn "AI trên máy".

Mô hình 4B lượng tử hóa cần khoảng 3 đến 4 GB RAM hoặc VRAM. Mô hình loại "thinking" chậm hơn nhiều khi viết caption, nên chọn bản instruct. Địa chỉ Ollama đổi được trong Cài đặt.

## Nhận dạng giọng nói (tùy chọn)

```bash
scripts/setup.sh --whisper                                                  # Linux, macOS
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1 -Whisper         # Windows
```

Khởi động lại ứng dụng, vào Cài đặt > Nhận dạng giọng nói, chọn mô hình rồi bấm Tải mô hình. Ứng dụng luôn hỏi trước khi tải và ghi rõ dung lượng (75 MB đến 3,1 GB). Sau khi tải, nhận dạng chạy hoàn toàn trên máy.

## Chạy từng phần

```bash
cd backend
python -m venv .venv
.venv/bin/python -m pip install -r requirements.txt     # Windows: .venv\Scripts\python.exe
.venv/bin/python -m app.cli migrate
.venv/bin/python -m app.cli serve                       # cửa sổ 1
.venv/bin/python -m app.worker                          # cửa sổ 2, cần cho xử lý video và đăng bài
cd ../frontend && npm ci && npm run build
```

Khi sửa giao diện, chạy `npm run dev` rồi mở <http://127.0.0.1:5290>.

## Lỗi thường gặp

| Hiện tượng | Cách xử lý |
| --- | --- |
| "Cổng đang được dùng" | Ứng dụng đã chạy ở cửa sổ khác, hoặc đặt `CONTENTFLOW_PORT` khác trong `.env` |
| Worker ghi "Đã dừng" | Chạy lại script khởi động; đừng chỉ chạy `serve` |
| Video nhập được nhưng không phát trong trình duyệt | Trình duyệt không hỗ trợ codec đó. Tạo phiên bản MP4 trong Studio |
| Phụ đề gắn cứng sai phông | Phông chữ phải được cài trên máy |
| "Ổ đĩa sắp đầy" | Dọn ổ đĩa hoặc dùng Dọn tệp tạm trong Cài đặt |

## Kiểm tra môi trường

```bash
cd backend
.venv/bin/python -m app.cli doctor        # Windows: .venv\Scripts\python.exe -m app.cli doctor
```

Lệnh chỉ đọc, cho biết Python, FFmpeg, ổ đĩa, cơ sở dữ liệu, worker, Whisper và Ollama có sẵn sàng không.

## Máy ngủ, tắt máy và tự khởi động

Lịch đăng do worker trên máy bạn thực hiện. Khi máy ngủ hoặc tắt, không bài nào được đăng. Bài trễ quá mức cho phép chuyển sang **Lỡ lịch** và chờ bạn quyết định, không đăng bù hàng loạt.

- Trên Windows: Settings > System > Power, đặt Sleep là Never khi cắm sạc trong thời gian có lịch.
- Muốn tự chạy khi đăng nhập: bật ở trang **Theo dõi hệ thống**, hoặc chạy `.venv/bin/python -m app.cli autostart on` trong `backend` (Windows: `.venv\Scripts\python`; `off` để tắt, `status` để xem). Không cần quyền quản trị. Tệp được tạo nằm trong thư mục Startup của Windows hoặc `~/.config/autostart` trên Linux. macOS chưa hỗ trợ. **Chưa chạy thử trên máy Windows thật.**
- Tắt ứng dụng đang chạy nền: nút **Tắt ứng dụng** ở trang đó, hoặc `scripts/stop.sh`, `scripts\stop.ps1`.
- Đổi chỗ thư mục dự án thì tắt rồi bật lại tự chạy, vì tệp ghi đường dẫn cũ.

## Sao lưu và chuyển máy

Xem [BACKUP_RESTORE.md](BACKUP_RESTORE.md).
