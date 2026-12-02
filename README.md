# XSMN – Kết quả xổ số miền Nam

Ứng dụng web tĩnh hiển thị kết quả xổ số miền Nam theo ngày, tối ưu cho di động/tablet. Chạy trực tiếp trên trình duyệt, không cần bước build.

## Tính năng chính

- Chọn ngày để xem kết quả từng tỉnh theo lịch quay (bảng ngang, chữ lớn).
- Tải thêm tự động khi cuộn (về các ngày trước).
- Cập nhật realtime trong khung giờ quay (16:10–16:40).
- Nếu API trực tiếp lỗi/chưa có dữ liệu: giữ kết quả hôm trước đến 16:40, sau đó mới hiện hôm nay.

## Chạy cục bộ

Không cần cài đặt gì, chỉ cần một máy chủ tĩnh (vì dùng ES module và Service Worker, không mở trực tiếp `file://`).

```bash
# Python
python -m http.server 8000

# hoặc Node
npx serve .
```

Mở `http://localhost:8000`.

## Triển khai GitHub Pages

Push lên nhánh `main` — workflow Actions sẽ deploy toàn bộ thư mục gốc lên GitHub Pages. Không có bước build.

## Cấu trúc

- `index.html` — trang chính, nạp CSS, font (Google Fonts) và jQuery (CDN).
- `src/js/` — mã nguồn (ES module, import tương đối).
- `src/styles/` — CSS.
- `manifest.webmanifest`, `service-worker.js`, `icons/` — cấu hình PWA.

## Lưu ý dữ liệu

- Trước 16:40, mặc định xem hôm trước; chọn “hôm nay” cũng chuyển về hôm trước nếu chưa có kết quả chính thức.
- Realtime chạy 16:10–16:40: có dữ liệu live thì hiện hôm nay, không thì giữ hôm trước.
- Sau 16:40 tải kết quả đầy đủ ngày hôm nay định kỳ.
- Chỉ nhận kết quả đúng ngày yêu cầu; nếu nguồn trả ngày cũ (ví dụ tuần trước) thì bỏ, không hiển thị số sai.

## SEO

Đã tối ưu kỹ thuật (title/meta/OG, schema, FAQ, lịch đài, sitemap). Không thể đảm bảo luôn đứng top 1 trên Google vì phụ thuộc cạnh tranh, backlink và hành vi người dùng. Nên gửi lại sitemap trong Google Search Console sau mỗi lần deploy.
