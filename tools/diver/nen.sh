#!/bin/sh
# Nén thợ lặn vừa dựng thành file dùng trong game: bớt tam giác thừa, UV 16 bit, trọng số 8 bit, góc quay 16 bit,
# ảnh vừa đủ nét ở 1 m, thêm LOD1 và LOD2 ngoài cảnh (extras.lod). Cần bpy, numpy, scipy, pillow. Cả lệnh 1 tới 3 phút.
# tools/diver/nen.sh [nguồn, mặc định /tmp/d1.glb] [ra, mặc định public/assets/diver/diver.glb]
# Giới hạn 2,2 triệu byte và 42 MB bộ nhớ GPU (không kể gear-pro.glb). Mỗi ảnh dưới 90 KB để shrink.ts không thu đôi trên điện thoại:
# hai máy dùng đúng một cỡ ảnh. Thử từ mức giữ kỹ nhất: lệch bề mặt 0,9 mm, WebP 82; nới dần tới 1,3 mm, WebP 76
# (ở 1 m trên màn 1080p, 1,25 mm là một điểm ảnh). Mặt, tóc, da, bàn tay, găng giữ nguyên lưới: bớt thêm thì shrink.ts trên điện thoại
# làm hở cổ tay. Vẫn vượt thì thoát mã 1 và KHÔNG thay file ra. Nguồn phải là bản vừa dựng, đừng nén lại file đã nén.
set -e
nha=$(cd "$(dirname "$0")/../.." && pwd)
nguon=${1:-/tmp/d1.glb}
ra=${2:-$nha/public/assets/diver/diver.glb}
tam=$(mktemp -d)
trap 'rm -rf "$tam"' EXIT
for muc in 0.9/82 1.0/82 1.1/82 1.1/76 1.2/76 1.3/76; do
  sai=${muc%/*} nen=${muc#*/}
  rm -f "$tam/diver.glb"
  # xuat.py thoát mã 1 vì mức chung của nhân vật là 600 KB; giới hạn riêng của thợ lặn xét ngay dưới
  python3 "$nha/tools/blender/xuat.py" "$nguon" "$tam/diver.glb" --loai nhan-vat --kb 2148 \
    --chi body,suit,mask,snorkel,fins,belt,tank --sai $sai,body=0,skin=0,hands=0,gloves=0,tank=1.1 --lod 0,4600,1400 --giu tank=2,belt=2,mask=1.5 \
    --co-anh body=1024/1152/512,suit=1280/1024/512,shorts=768/512/256,tank=896/512/512,mask_old=512/256/256,mask_old_kinh=512/256/256,mask_kinh=512/256/256 --kb-anh 88 --chat-luong $nen > "$tam/log" 2>&1 || true
  if [ ! -f "$tam/diver.glb" ]; then cat "$tam/log"; exit 1; fi
  if python3 - "$nha" "$tam/diver.glb" <<'PY'
import os, sys
sys.path.insert(0, sys.argv[1] + '/tools/blender')
import kiem
loi, _, _, hinh = kiem.kiem(sys.argv[2])
nang, gpu = os.path.getsize(sys.argv[2]), sum(w * h * 16 / 3 for _, (w, h), _ in hinh) / 2 ** 20
if nang > 2_200_000:
    loi.append('quá 2.200.000 byte')
if gpu > 42:
    loi.append('quá 42 MB GPU')
print(f'{nang} byte, GPU {gpu:.1f} MB', *loi, sep='\n  LỖI ')
sys.exit(bool(loi))
PY
  then
    grep -E -- '->|tam giác:|đổi LOD|khoá' "$tam/log" | tail -n +2
    mkdir -p "$(dirname "$ra")"
    mv "$tam/diver.glb" "$ra"
    echo "Đạt ở mức lệch $sai mm, WebP $nen: $ra"
    exit 0
  fi
done
echo "Không mức nào đạt, giữ nguyên $ra"
exit 1
