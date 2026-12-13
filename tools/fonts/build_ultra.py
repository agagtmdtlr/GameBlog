"""제목 카드 글꼴 `fonts/ultra` 만들기 (docs/lib/titleCard.md, 빌더 tools/assets/builders.mjs).

Google Fonts 저장소의 Ultra(Apache 2.0, Astigmatic)를 받아 내용 해시를 확인하고,
영문(U+0020~007E)만 남겨 woff2로 줄인다. fontTools와 brotli가 필요하다 (python -m pip install fonttools brotli).

    python -I tools/fonts/build_ultra.py <결과.woff2>
"""
import hashlib
import io
import sys
import urllib.request

from fontTools import subset
from fontTools.ttLib import TTFont

URL = "https://raw.githubusercontent.com/google/fonts/main/apache/ultra/Ultra-Regular.ttf"
SHA256 = "9ee63cffbc379e5d4eb5fed6a0b94b770da919497e5cba4a227a6393dae0939e"


def main(out: str) -> None:
    data = urllib.request.urlopen(URL, timeout=60).read()
    digest = hashlib.sha256(data).hexdigest()
    if digest != SHA256:
        sys.exit(f"Ultra 원본이 바뀌었습니다 ({digest}). 확인한 뒤 SHA256을 고칩니다")
    font = TTFont(io.BytesIO(data))
    options = subset.Options()
    options.flavor = "woff2"
    options.layout_features = ["kern", "liga"]
    options.name_IDs = ["*"]
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=range(0x20, 0x7F))
    subsetter.subset(font)
    font.flavor = "woff2"
    font.save(out)


if __name__ == "__main__":
    main(sys.argv[1])
