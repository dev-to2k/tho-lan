import { requestLook } from '../../input/input.ts'

/** Nút quay lại bến phải khóa chuột ngay trong thao tác bấm. */
export const thenLook = (action: () => void) => () => {
  action()
  void requestLook()
}
