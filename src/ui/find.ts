import type { NumKey } from '../engine/edit'
/** Mọi thanh trượt tìm được bằng lời: [khoá, tên, giá trị nhỏ nhất, từ gần nghĩa]. */
export const DIALS: [NumKey, string, number, string][] = [
  ['smooth', 'Mịn da', 0, 'làm mịn láng beauty'], ['pores', 'Giữ kết cấu da', 0, 'lỗ chân lông thật'], ['acne', 'Mờ mụn, thâm', 0, 'nám tàn nhang'], ['even', 'Đều màu da', 0, ''], ['shine', 'Bớt bóng dầu', 0, 'nhờn'],
  ['whiten', 'Trắng da', 0, 'làm trắng sáng da'], ['rosy', 'Hồng hào', 0, 'da hồng'], ['darkCircle', 'Mờ quầng thâm', 0, 'bọng mắt'], ['eyeBright', 'Sáng mắt', 0, ''], ['eyeDetail', 'Nét mắt', 0, ''], ['teeth', 'Trắng răng', 0, 'ố vàng'],
  ['lip', 'Độ đậm son', 0, 'môi'], ['lipGloss', 'Độ bóng son', 0, 'môi bóng'], ['blush', 'Độ đậm má hồng', 0, 'phấn má'], ['contour', 'Tạo khối', 0, 'mặt'], ['highlight', 'Bắt sáng', 0, 'highlight'], ['shadowEye', 'Độ đậm phấn mắt', 0, ''], ['liner', 'Kẻ mắt', 0, 'eyeliner'], ['brow', 'Đậm chân mày', 0, 'lông mày'], ['lens', 'Độ đậm màu mắt', 0, 'kính áp tròng lens'], ['hair', 'Độ đậm màu tóc', 0, 'nhuộm'], ['cloth', 'Độ đậm màu vải', 0, 'quần áo'],
  ['slim', 'Thon mặt', -50, 'gọn mặt'], ['jaw', 'Hàm V-line', -50, 'cằm'], ['smallFace', 'Mặt nhỏ', -50, ''], ['chin', 'Độ dài cằm', -100, ''], ['forehead', 'Độ cao trán', -100, ''], ['eyeSize', 'Mắt to', -50, ''], ['eyeGap', 'Khoảng cách hai mắt', -100, ''], ['noseSlim', 'Thon mũi', -50, 'mũi nhỏ'], ['noseLift', 'Nâng đầu mũi', -50, 'mũi cao'], ['mouthSize', 'Cỡ miệng', -100, 'môi'], ['lipPlump', 'Môi dày', -50, ''], ['smile', 'Nhếch khoé cười', -50, 'nụ cười'],
  ['exposure', 'Độ sáng', -100, 'sáng tối'], ['contrast', 'Tương phản', -100, ''], ['highlights', 'Vùng sáng', -100, 'cháy sáng'], ['shadows', 'Vùng tối', -100, 'ngược sáng'], ['whites', 'Điểm trắng', -100, ''], ['blacks', 'Điểm đen', -100, ''], ['temp', 'Lạnh, ấm', -100, 'nhiệt độ màu'], ['tint', 'Lục, hồng', -100, 'ám màu'], ['vibrance', 'Tươi màu', -100, 'rực rỡ'], ['saturation', 'Bão hoà', -100, 'đậm màu'],
  ['sharpen', 'Làm nét', 0, 'sắc nét'], ['clarity', 'Độ trong', -100, 'clarity'], ['texture', 'Kết cấu', -100, ''], ['dehaze', 'Khử mù', -100, 'sương'], ['denoise', 'Khử nhiễu', 0, 'hạt noise'],
  ['bgBlur', 'Xoá phông', 0, 'mờ nền làm mờ hậu cảnh'], ['bgDim', 'Tối nền', 0, ''], ['angle', 'Góc nghiêng', -45, 'xoay thẳng'], ['glow', 'Ánh sáng mơ', 0, 'lung linh'], ['leak', 'Lọt sáng', 0, ''], ['grain', 'Hạt phim', 0, 'film'], ['vignette', 'Tối bốn góc', -100, 'vignette'], ['frame', 'Bề dày viền', 0, 'khung'], ['corner', 'Bo góc', 0, ''],
]
export const TOOL_WORDS: Record<string, string> = { quick: 'làm đẹp tự động một chạm', skin: 'da mụn trắng', makeup: 'son môi má phấn tóc nhuộm áo', shape: 'gầy thon', touch: 'xoá vật thể người lạ dây điện mụn nốt ruồi đẩy eo', looks: 'filter film bộ lọc', adjust: 'ánh sáng đường cong', bg: 'tách nền ảnh thẻ trong suốt xoá phông', crop: 'tỉ lệ lật thẳng', restore: 'phục hồi vết xước làm nét phóng to', effects: 'viền khung hạt', text: 'chèn chữ font' }
/** Gõ không dấu vẫn ra: "trang rang" tìm thấy "Trắng răng". */
export const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd')
export function score(q: string, name: string, more: string) {
  const a = plain(q).split(/\s+/).filter(Boolean), n = plain(name), m = plain(more), raw = q.toLowerCase().normalize('NFC')
  if (!a.length || !a.every(w => n.includes(w) || m.includes(w))) return 0
  return (n.startsWith(plain(q).trim()) ? 4 : 0) + (n.includes(plain(q).trim()) ? 3 : 0) + (name.toLowerCase().normalize('NFC').includes(raw.trim()) ? 2 : 0) + a.filter(w => n.split(/[\s,]+/).some(t => t.startsWith(w))).length / a.length + .1
}
