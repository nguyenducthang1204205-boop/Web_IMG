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

    npm run build
    npx wrangler deploy

Lần đầu cần `npx wrangler login`. Cấu hình nằm trong `wrangler.jsonc`.

Mọi tệp trong `dist` đều dưới 25 MB (mức tối đa mỗi tệp của Cloudflare). Tệp lớn được chẻ thành `.0`, `.1` và ghép lại khi chạy. Netlify hay GitHub Pages cũng dùng được.

## Mô hình AI kèm theo

- MI-GAN (xoá vật thể), Picsart AI Research, giấy phép MIT
- realesr-general-x4v3 (làm nét), Real-ESRGAN của Xintao Wang, giấy phép BSD-3-Clause
- ONNX Runtime Web, Microsoft, giấy phép MIT

Ảnh mẫu: ảnh chân dung do chủ dự án cung cấp; ảnh thuyền của Alexey Topolyanskiy, ảnh phong cảnh của Roberto Nickson (Unsplash). MediaPipe: Apache-2.0. Phông chữ: SIL OFL.
