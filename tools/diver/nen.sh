#!/bin/sh
# Nén thợ lặn vừa dựng thành file dùng trong game: bớt tam giác thừa, UV 16 bit, trọng số 8 bit, góc quay 16 bit,
# ảnh vừa đủ nét ở 1 m, thêm LOD1 và LOD2 ngoài cảnh (extras.lod). Cần bpy, numpy, scipy, pillow. Khoảng 30 giây mỗi mức.
# tools/diver/nen.sh [nguồn, mặc định /tmp/d1.glb] [ra, mặc định public/assets/diver/diver.glb]
# Giới hạn 2,2 triệu byte và 60 MB bộ nhớ GPU. Thử từ mức giữ kỹ nhất: bề mặt lệch tối đa 0,9 mm, rồi nới dần tới 1,3 mm
# (ở 1 m trên màn 1080p, 1,25 mm là một điểm ảnh). Mặt và tóc (body) giữ nguyên lưới, da trần tối đa 0,8 mm. Vẫn vượt thì thoát mã 1 và KHÔNG thay file ra.
set -e
nha=$(cd "$(dirname "$0")/../.." && pwd)
nguon=${1:-/tmp/d1.glb}
ra=${2:-$nha/public/assets/diver/diver.glb}
tam=$(mktemp -d)
trap 'rm -rf "$tam"' EXIT
for sai in 0.9 1.0 1.1 1.2 1.3; do
  rm -f "$tam/diver.glb"
  # xuat.py thoát mã 1 vì mức chung của nhân vật là 600 KB; giới hạn riêng của thợ lặn xét ngay dưới
  python3 "$nha/tools/blender/xuat.py" "$nguon" "$tam/diver.glb" --loai nhan-vat --kb 2148 \
    --chi body,suit,mask,snorkel,fins,belt,tank --sai $sai,body=0,skin=0.8,hands=0.8,tank=1.1 --lod 0,5200,1600 --giu tank=2,belt=2,mask=1.5 \
    --co-anh body=1280,suit=1280,shorts=768 --chat-luong 82 > "$tam/log" 2>&1 || true
  if [ ! -f "$tam/diver.glb" ]; then cat "$tam/log"; exit 1; fi
  if python3 - "$nha" "$tam/diver.glb" <<'PY'
import os, sys
sys.path.insert(0, sys.argv[1] + '/tools/blender')
import kiem
loi, _, _, hinh = kiem.kiem(sys.argv[2])
nang, gpu = os.path.getsize(sys.argv[2]), sum(w * h * 16 / 3 for _, (w, h), _ in hinh) / 2 ** 20
if nang > 2_200_000:
    loi.append('quá 2.200.000 byte')
if gpu > 60:
    loi.append('quá 60 MB GPU')
print(f'{nang} byte, GPU {gpu:.1f} MB', *loi, sep='\n  LỖI ')
sys.exit(bool(loi))
PY
  then
    grep -E -- '->|tam giác:|đổi LOD' "$tam/log" | tail -n +2
    mkdir -p "$(dirname "$ra")"
    mv "$tam/diver.glb" "$ra"
    echo "Đạt ở mức lệch $sai mm: $ra"
    exit 0
  fi
done
echo "Không mức nào đạt, giữ nguyên $ra"
exit 1
