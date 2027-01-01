#!/usr/bin/env python3
"""전후 화면을 나란히 붙이고, 얼마나 달라졌는지 숫자로 알려 준다.

  python3 before_after.py 전.png 후.png 나란히.png [--where 표시.png] [--crop x0,y0,x1,y1]

--where: 효과 자리를 새파랗게 칠해 찍은 장면. 주면 그 자리(파란 화소)만 잰다.
--crop : 이 범위만 잘라 붙이고 잰다 (화면 표시·글자처럼 상관없는 곳을 빼고 싶을 때).
Pillow가 필요하다 (pip install pillow).
"""
import argparse
import sys

from PIL import Image


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('before')
    p.add_argument('after')
    p.add_argument('out')
    p.add_argument('--where')
    p.add_argument('--crop')
    a = p.parse_args()

    before = Image.open(a.before).convert('RGB')
    after = Image.open(a.after).convert('RGB')
    if before.size != after.size:
        sys.exit(f'크기가 다르다: {before.size} / {after.size} (같은 화면 크기로 찍어야 비교가 된다)')
    where = Image.open(a.where).convert('RGB') if a.where else None
    if where and where.size != before.size:
        sys.exit('--where 장면의 크기가 다르다')
    if a.crop:
        box = tuple(int(v) for v in a.crop.split(','))
        before, after = before.crop(box), after.crop(box)
        where = where.crop(box) if where else None

    w, h = before.size
    gap = 6
    sheet = Image.new('RGB', (w * 2 + gap, h), (255, 0, 0))
    sheet.paste(before, (0, 0))
    sheet.paste(after, (w + gap, 0))
    sheet.save(a.out)

    lum = lambda c: 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
    pb, pa = before.load(), after.load()
    pw = where.load() if where else None
    step = max(1, min(w, h) // 360)  # 큰 그림은 건너뛰며 잰다
    n = changed = 0
    sum_b = sum_a = 0.0
    for y in range(0, h, step):
        for x in range(0, w, step):
            if pw:
                r, g, b = pw[x, y]
                if not (b > 150 and r < 100 and g < 100):
                    continue
            lb, la = lum(pb[x, y]), lum(pa[x, y])
            n += 1
            sum_b += lb
            sum_a += la
            if abs(la - lb) > 6:
                changed += 1
    if not n:
        sys.exit('잴 화소가 없다 (--where 장면에 파란 곳이 없다)')
    mb, ma = sum_b / n, sum_a / n
    pct = (ma - mb) / max(mb, 1e-6) * 100
    print(f'잰 곳: {"효과 자리" if pw else "전체"} ({n}곳)')
    print(f'달라진 화소: {changed / n * 100:.1f}%')
    print(f'밝기: 전 {mb:.1f} → 후 {ma:.1f} ({pct:+.1f}%)')
    if abs(pct) < 8 and changed / n < 0.05:
        print('판정: 눈에 거의 안 보인다. 세기를 올리거나, 다른 것이 덮고 있지 않은지 본다.')
    else:
        print('판정: 눈에 보이는 차이다.')
    print(f'나란히 붙인 그림: {a.out}')


if __name__ == '__main__':
    main()
