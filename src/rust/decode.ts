/** File wasm nhúng sẵn trong code dưới dạng data URL, vì trang artifact không tải được file .wasm rời */
export const decode = (dataUrl: string) => Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(',') + 1)), (char) => char.charCodeAt(0))
