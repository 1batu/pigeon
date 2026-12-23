# Gölge işleme: cihazın kendi piksellerine dokunmadan yalnız altındaki gölgeyi yumuşatır.
# Cihaz örtüsü (maske) gölgesiz ayrı bir kareden gelir, gölge alfası ondan çözülür.
import subprocess
import numpy as np

SPREAD, CONTACT = 0.34, 0.62  # yayılan gölgenin ve dipteki temas karanlığının en yüksek koyuluğu


def read(path):
    w, h = map(int, subprocess.check_output(["magick", "identify", "-format", "%w %h", path]).split())
    raw = subprocess.check_output(["magick", path, "-depth", "8", "RGBA:-"])
    return np.frombuffer(raw, np.uint8).reshape(h, w, 4).astype(np.float32) / 255


def write(path, img):
    h, w = img.shape[:2]
    data = (np.clip(img, 0, 1) * 255 + 0.5).astype(np.uint8).tobytes()
    subprocess.run(["magick", "-size", f"{w}x{h}", "-depth", "8", "RGBA:-", "PNG32:" + path], input=data, check=True)


def blur(a, sigma):
    """Üç geçişli kutu bulanıklığı, Gauss'a yakın."""
    r = max(1, round(sigma))
    for axis in (0, 1):
        for _ in range(3):
            p = np.concatenate([np.repeat(a.take([0], axis), r + 1, axis), a, np.repeat(a.take([-1], axis), r, axis)], axis)
            c = np.cumsum(p, axis, dtype=np.float64)
            n = c.shape[axis]
            a = ((c.take(range(2 * r + 1, n), axis) - c.take(range(0, n - 2 * r - 1), axis)) / (2 * r + 1)).astype(np.float32)
    return a


def smooth(x, lo, hi):
    t = np.clip((x - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def soften(raw, mask, out):
    img, c = read(raw), read(mask)[..., 3]
    px, a = c.shape[0], img[..., 3]
    c = np.minimum(c, a)
    free = 1 - c
    s = np.where(free > 0.02, (a - c) / np.maximum(free, 0.02), 0)
    s = np.clip((s - 0.05) / 0.95, 0, 1)
    # Yayılan kısım: cihazın altına bakmadan bulanıklaşır, sonra açılır.
    w = px * 0.011
    wide = blur(s * free, w) / np.maximum(blur(free, w), 1e-3)
    # Temas: yalnız cihaza yapışık dar bantta, ilk gölgenin derin olduğu yerde.
    near = smooth(blur(c, px * 0.0022), 0.02, 0.5)
    s2 = 1 - (1 - SPREAD * smooth(wide, 0, 1.05)) * (1 - CONTACT * near * s ** 2)
    # Kare kenarına varmadan söner.
    y, x = np.ogrid[:px, :px]
    edge = np.minimum(np.minimum(x, px - 1 - x), np.minimum(y, px - 1 - y)) / px
    s2 = s2 * smooth(edge, 0.005, 0.1)
    a2 = c + free * s2
    solid = c > 0.999
    rgb = np.where(a2[..., None] > 1e-4, img[..., :3] * (a / np.maximum(a2, 1e-4))[..., None], 0)
    img[..., :3] = np.where(solid[..., None], img[..., :3], np.clip(rgb, 0, 1))
    img[..., 3] = np.where(solid, a, a2)
    write(out, img)
