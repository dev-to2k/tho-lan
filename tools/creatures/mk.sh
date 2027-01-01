#!/bin/bash
# build + preview: ./mk.sh script name size views
cd "$(dirname "$0")"; python3 $1 $2 $3 2>&1 | grep -E "px/unit|glb:|Error|line|rror" ; python3 preview.py ../../public/assets/creatures/$2.glb previews/$2.png $4 ${5:--} ${6:-0} 2>&1 | grep -E "CLIPS|BBOX|rror"
