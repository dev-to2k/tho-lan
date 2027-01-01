set -e
for r in ${1:-hang boulder rock_3 hang2 rock_0}; do export ROCK=$r
 case $r in hang*) python3 shape.py .0062|tail -1; python3 low.py 12000|tail -2; python3 bake.py 2048 tang low|grep -E "alb|NaN";; *) python3 shape.py .006|tail -1; python3 low.py 4000|tail -2; python3 bake.py 1024 tang low|grep -E "alb|NaN";; esac
 echo XONG $r; done; echo HET
