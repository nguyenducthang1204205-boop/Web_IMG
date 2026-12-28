import type { NumKey } from './engine/edit'

export interface Pan { name: string; hex: string }
const pans = (s: string): Pan[] => s.split(',').map(x => { const [name, hex] = x.split('#'); return { name: name.trim(), hex: '#' + hex.trim() } })

export const LIPS = pans('Đỏ thuần#b80f2a,Đỏ rượu#7d1530,Đỏ cam#cf3a22,Đỏ gạch#9c3a2a,Hồng sen#c93468,Hồng đất#b5606a,Hồng baby#de8797,San hô#e2694f,Cam cháy#b5512c,Đào#e88d78,Nude#b97a68,Nâu tây#7c4034,Mận chín#6a2140,Hồng khô#a4545f')
export const BLUSHES = pans('Đào chín#f29079,Hồng phấn#f0788c,San hô#ef7a63,Hồng lạnh#e5789f,Mơ#eea070,Mận nhạt#c96a86,Đất nung#c9745a')
export const SHADOWS = pans('Nâu đất#8d5a48,Cam đào#d68560,Hồng khói#b27480,Đồng#a86a3c,Mận#74405a,Nâu lạnh#6d5550,Khói#4a4648,Xanh rêu#6b7050,Lam đêm#46587c,Vàng cát#cfa66e')
export const LENSES = pans('Nâu hạt dẻ#7a5234,Nâu mật#a8763e,Xám khói#8a8f96,Xanh lam#5f8fc0,Xanh ngọc#4f9c96,Xanh lục#6d8f58,Tím khói#8674a6')
export const HAIRS = pans('Đen tuyền#17151a,Nâu socola#4a2a1c,Nâu tây#6b3a24,Nâu trà sữa#a07a5c,Đỏ rượu#6e1f2c,Cam đồng#a84c24,Vàng mật#c69a5a,Bạch kim#d9ccb8,Xám khói#85868c,Hồng khói#b77c8b,Xanh rêu#4c5a45,Xanh đen#26344f,Tím khói#6f5c82')
/** Màu lụa ở trang mở đầu. */
export const CHAMPAGNE = '#b98a55'
export const CLOTHES = pans('Trắng#f2f0ec,Đen#1b1a1e,Xám#8b8d92,Xanh navy#1f2f52,Xanh dương#2f6fb0,Xanh ngọc#2b8c86,Xanh rêu#55633f,Đỏ rượu#7d1530,Đỏ tươi#c22a2e,Hồng phấn#e8a9b6,Cam đất#c0673a,Vàng bò#d9a441,Be#d2bfa3,Nâu#6a4632,Tím#6b4c93')
export const TONES = pans('Trắng sứ#f8e4da,Trắng hồng#f6d5ca,Ngà#f1d3b8,Tự nhiên#e6bd9e,Mật ong#d3a077,Bánh mật#b67f58,Nâu bóng#8f5c3e')
export const BG_SOLID = pans('Trắng#ffffff,Xanh ảnh thẻ#1f78c8,Xanh nhạt#a9cdea,Xám studio#c9cbce,Hồng phấn#f3d0d6,Kem#efe3cf,Xanh bạc hà#c4dfd2,Tím oải hương#d6cdea,Vàng nắng#f5d267,Đỏ Tết#b8161f,Xanh rêu#4b5a45,Đen#16161a')
export const BG_GRADS: { name: string; a: string; b: string }[] = [
  { name: 'Studio xám', a: '#eceded', b: '#a9acb1' }, { name: 'Bình minh', a: '#fbd9c0', b: '#ec9aa7' }, { name: 'Trời quang', a: '#8fc2ea', b: '#e8f3fa' },
  { name: 'Hoàng hôn', a: '#46467c', b: '#f0936c' }, { name: 'Sen hồng', a: '#f9e3e8', b: '#d56a8e' }, { name: 'Rừng sương', a: '#dce6dc', b: '#64806c' }, { name: 'Đêm', a: '#10142a', b: '#43375f' },
]
export const TEXT_COLORS = pans('Trắng#ffffff,Đen#16161a,Hồng sen#b3164f,Đỏ#c62828,Vàng#f3c74a,Kem#f4e6cd,Xanh lam#2f6fb0,Xanh lá#3f7d55')

export type Recipe = { id: string; name: string; note: string; v: Partial<Record<NumKey, number>>; color?: Record<string, string>; look?: string }
export const RECIPES: Recipe[] = [
  { id: 'natural', name: 'Tự nhiên', note: 'Mịn nhẹ, giữ nét da thật', v: { smooth: 42, pores: 62, acne: 25, even: 25, whiten: 12, darkCircle: 40, eyeBright: 18, teeth: 25 } },
  { id: 'clear', name: 'Trong veo', note: 'Trắng sáng, da căng', v: { smooth: 62, pores: 45, acne: 40, even: 45, whiten: 42, rosy: 16, shine: 25, darkCircle: 55, eyeBright: 30, teeth: 40, lip: 22, highlight: 25 }, color: { lip: '#de8797' } },
  { id: 'korea', name: 'Hàn Quốc', note: 'Da sương, môi hồng, mắt to nhẹ', v: { smooth: 60, pores: 48, acne: 40, even: 50, whiten: 36, rosy: 14, darkCircle: 55, eyeBright: 28, teeth: 30, lip: 48, lipGloss: 45, blush: 34, shadowEye: 22, highlight: 28, slim: 22, jaw: 18, eyeSize: 18, noseSlim: 14 }, color: { lip: '#c93468', blush: '#f0788c', shadowEye: '#d68560' }, look: 'seoul' },
  { id: 'bride', name: 'Cô dâu', note: 'Rạng rỡ, son hồng đất', v: { smooth: 58, pores: 50, acne: 45, even: 50, whiten: 30, rosy: 20, shine: 40, darkCircle: 60, eyeBright: 32, eyeDetail: 25, teeth: 45, lip: 58, blush: 38, shadowEye: 42, liner: 40, brow: 25, contour: 24, highlight: 42, slim: 18, eyeSize: 12 }, color: { lip: '#b5606a', blush: '#f29079', shadowEye: '#8d5a48' }, look: 'lua' },
  { id: 'party', name: 'Dự tiệc', note: 'Môi đỏ, mắt khói, khối rõ', v: { smooth: 55, pores: 52, acne: 40, even: 45, whiten: 15, darkCircle: 55, eyeBright: 35, eyeDetail: 35, teeth: 40, lip: 78, lipGloss: 35, blush: 26, shadowEye: 62, liner: 72, brow: 38, contour: 46, highlight: 48 }, color: { lip: '#b80f2a', blush: '#c96a86', shadowEye: '#4a4648' }, look: 'studio' },
  { id: 'man', name: 'Nam', note: 'Sạch da, giữ kết cấu, nét hàm', v: { smooth: 34, pores: 82, acne: 40, even: 30, whiten: 6, shine: 45, darkCircle: 45, eyeBright: 14, eyeDetail: 20, teeth: 25, brow: 18, contour: 26 } },
]

export const FONTS = [
  { name: 'Lụa', css: '"Bricolage Grotesque Variable"', weight: 700 },
  { name: 'Gọn', css: '"Be Vietnam Pro"', weight: 600 },
  { name: 'Tạp chí', css: '"Playfair Display"', weight: 600 },
  { name: 'Viết tay', css: '"Dancing Script"', weight: 700 },
  { name: 'Tròn', css: '"Pacifico"', weight: 400 },
]
