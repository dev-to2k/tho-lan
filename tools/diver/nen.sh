#!/bin/sh
# Nén thợ lặn hoặc đồ lặn đắt tiền vừa dựng thành file dùng trong game: bớt tam giác thừa, UV 16 bit, trọng số 8 bit,
# góc quay 16 bit, ảnh vừa đủ nét ở 1 m. Cần bpy, numpy, scipy, pillow. Khoảng nửa phút.
# tools/diver/nen.sh [nguồn, mặc định /tmp/d1.glb] [ra, mặc định public/assets/diver/diver.glb]
# tools/diver/nen.sh gear-pro <nguồn> [ra, mặc định public/assets/diver/gear-pro.glb]
# Không có LOD1, LOD2: camera cách 2,5 m nên luôn dùng LOD0. Mỗi ảnh dưới 90 KB để shrink.ts không thu đôi trên điện thoại:
# hai máy dùng đúng một cỡ ảnh. Thử từ mức giữ kỹ nhất: lệch bề mặt 0,9 mm, WebP 82; nới dần tới 1,3 mm, WebP 76
# (ở 1 m trên màn 1080p, 1,25 mm là một điểm ảnh). Mặt, tóc, da, bàn tay, găng, chân vịt carbon (cong theo hàng đỉnh) giữ nguyên lưới.
# Vẫn vượt thì thoát mã 1 và KHÔNG thay file ra. Nguồn phải là bản vừa dựng: nén lại file đã nén thì lệnh từ chối.
# Thêm vật liệu mới thì khai cỡ ảnh màu/normal/ORM ở --co-anh.
set -e
nha=$(cd "$(dirname "$0")/../.." && pwd)
mon=diver
case ${1:-} in gear-pro|diver) mon=$1; shift;; esac
if [ $mon = gear-pro ]; then
  nguon=${1:?thiếu file nguồn: nen.sh gear-pro <nguồn> [ra]}
  gioi_byte=1000000 gioi_gpu=25
else
  nguon=${1:-/tmp/d1.glb}
  gioi_byte=2200000 gioi_gpu=48
fi
ra=${2:-$nha/public/assets/diver/$mon.glb}
tam=$(mktemp -d)
trap 'rm -rf "$tam"' EXIT
python3 - "$nha" "$nguon" <<'PY'
import sys
sys.path.insert(0, sys.argv[1] + '/tools/blender')
import kiem
if 'xuat.py' in kiem.doc(sys.argv[2])[0]['asset'].get('generator', ''):
    sys.exit(f'{sys.argv[2]} đã nén rồi, cần bản vừa dựng')
PY
for muc in 0.9/82 1.0/82 1.1/82 1.1/76 1.2/76 1.3/76; do
  sai=${muc%/*} nen=${muc#*/}
  if [ $mon = gear-pro ]; then
    set -- --chi tank_twin,suit_dry --sai "$sai,fins_pro=0" \
      --co-anh fins_pro=1024/1024/512,tank_big=1024/1024/512,tank_twin=1024/1024/512,suit_dry=1024/1024/512
  else
    set -- --chi body,suit,mask,snorkel,fins,belt,tank --sai "$sai,body=0,toc=0,skin=0,hands=0,gloves=0,tank=1.1" \
      --co-anh body=768/1024/384,skin=960/768/256,toc=512/512/512,suit=1280/1024/512,shorts=768/512/256,tank=768/512/256,mask_old=512/256/256,mask_old_kinh=512/256/256,mask_kinh=512/256/256
  fi
  rm -f "$tam/$mon.glb"
  # xuat.py thoát mã 1 vì mức chung của nhân vật là 600 KB; giới hạn riêng xét ngay dưới
  python3 "$nha/tools/blender/xuat.py" "$nguon" "$tam/$mon.glb" --loai nhan-vat --kb 2148 --lod 0 --kb-anh 88 --chat-luong "$nen" "$@" > "$tam/log" 2>&1 || true
  if [ ! -f "$tam/$mon.glb" ]; then cat "$tam/log"; exit 1; fi
  if python3 - "$nha" "$tam/$mon.glb" $gioi_byte $gioi_gpu <<'PY'
import os, sys
sys.path.insert(0, sys.argv[1] + '/tools/blender')
import kiem
loi, _, _, hinh = kiem.kiem(sys.argv[2])
gioi_byte, gioi_gpu = int(sys.argv[3]), int(sys.argv[4])
nang, gpu = os.path.getsize(sys.argv[2]), sum(w * h * 16 / 3 for _, (w, h), _ in hinh) / 2 ** 20
if nang > gioi_byte:
    loi.append(f'quá {gioi_byte} byte')
if gpu > gioi_gpu:
    loi.append(f'quá {gioi_gpu} MB GPU')
print(f'{nang} byte, GPU {gpu:.1f} MB', *loi, sep='\n  LỖI ')
sys.exit(bool(loi))
PY
  then
    grep -E -- '->|tam giác:|khoá' "$tam/log" | tail -n +2
    mkdir -p "$(dirname "$ra")"
    mv "$tam/$mon.glb" "$ra"
    echo "Đạt ở mức lệch $sai mm, WebP $nen: $ra"
    exit 0
  fi
done
echo "Không mức nào đạt, giữ nguyên $ra"
exit 1
