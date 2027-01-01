/** Bản có bến và ngày chơi: #ngay hoặc ?ngay=1. Link artifact không truyền được phần sau dấu hỏi nên nhận cả hash. */
export const isDayMode = /[?#&](ngay|ben)\b/.test((globalThis.location?.search ?? '') + (globalThis.location?.hash ?? ''))
