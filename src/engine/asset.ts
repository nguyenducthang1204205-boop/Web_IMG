/** Địa chỉ tuyệt đối của tệp trong public/, đúng cả khi web nằm ở thư mục con. */
export const asset = (path: string) => new URL(import.meta.env.BASE_URL + path, location.href).href
