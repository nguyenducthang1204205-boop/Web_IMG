# Lụa – chỉnh ảnh trên trình duyệt

Mọi xử lý chạy trên máy người dùng (WebGL2 và MediaPipe). Không có máy chủ, không tải ảnh lên.

    npm install
    npm run dev      # mở http://localhost:5173
    npm test
    npm run build    # ra thư mục dist/, đưa lên bất kỳ hosting tĩnh nào (cần HTTPS)

- `src/engine`: lõi xử lý ảnh. `renderer.ts` nối các chặng: nắn hình, làm đẹp, nền, màu, khung.
- `src/engine/looks.ts`: thêm bộ màu mới bằng một dòng.
- `src/catalog.ts`: bảng màu son, phấn, tóc, nền và công thức làm đẹp một chạm.
- `src/ui`: giao diện React.
- `public/models`, `public/wasm`: mô hình AI và bộ chạy, để cùng trang nên không gọi ra ngoài.

## Đưa lên mạng, không cần máy chủ

1. `npm run build`
2. Vào Cloudflare, chọn Workers & Pages, tạo dự án Pages, chọn tải tệp lên trực tiếp (Upload assets) rồi kéo cả thư mục `dist` vào.
3. Cloudflare cấp địa chỉ dạng `ten-ban-chon.pages.dev`, gửi cho ai cũng dùng được.

Mọi tệp trong `dist` đều dưới 25 MB (mức tối đa mỗi tệp của Cloudflare Pages). Tệp lớn được chẻ thành `.0`, `.1` và ghép lại khi chạy. Netlify hay GitHub Pages cũng dùng được.

## Mô hình AI kèm theo

- MI-GAN (xoá vật thể), Picsart AI Research, giấy phép MIT
- realesr-general-x4v3 (làm nét), Real-ESRGAN của Xintao Wang, giấy phép BSD-3-Clause
- ONNX Runtime Web, Microsoft, giấy phép MIT

Ảnh mẫu: Unsplash (Roksolana Zasiadko, Alexey Topolyanskiy). MediaPipe: Apache-2.0. Phông chữ: SIL OFL.
