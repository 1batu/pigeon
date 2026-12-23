// Cihaz görselini gövde ve gölge diye ikiye ayırır, cihaz kalkınca gölge ayrı hareket eder.
// Tarayıcıda yapılır ki görsel yenilenince katmanlar kendiliğinden yenilensin.
const N = 1024;
type Plane = Float32Array<ArrayBuffer>;

/** Kayan pencereyle kutu toplamı, iki eksende. Ortalama isteyen alana böler. */
function box(src: Plane, r: number): Plane {
  let a = src;
  for (const [step, line] of [[1, N], [N, 1]]) {
    const out = new Float32Array(N * N);
    for (let j = 0; j < N; j++) {
      const o = j * line;
      let sum = 0;
      for (let i = 0; i <= r; i++) sum += a[o + i * step];
      for (let i = 0; i < N; i++) {
        out[o + i * step] = sum;
        if (i + r + 1 < N) sum += a[o + (i + r + 1) * step];
        if (i - r >= 0) sum -= a[o + (i - r) * step];
      }
    }
    a = out;
  }
  return a;
}

/** Art arda iki kutu ortalaması, yumuşak bulanıklık verir. */
const soften = (src: Plane, r: number): Plane => box(box(src, r), r).map((v) => v / (2 * r + 1) ** 4);

self.onmessage = async ({ data: { key, url } }: MessageEvent<{ key: string; url: string }>) => {
  const image = await createImageBitmap(await (await fetch(url)).blob());
  const canvas = new OffscreenCanvas(N, N);
  const c = canvas.getContext("2d", { willReadFrequently: true })!;
  c.drawImage(image, 0, 0, N, N);
  const whole = c.getImageData(0, 0, N, N);
  const px = whole.data;
  const core = new Float32Array(N * N);
  for (let i = 0; i < core.length; i++) core[i] = px[i * 4 + 3] > 247 ? 1 : 0;
  const pure = box(core, 2).map((v) => (v > 0.5 ? 0 : 1));
  const shade = pure.map((v, i) => (v * px[i * 4 + 3]) / 255);
  // Gövdenin altında kalan gölge, kenardaki gölgenin içeri yayılmasıyla dolar.
  const spread = [4, 16, 64, 200].map((r) => [box(shade, r), box(pure, r)]);
  const under = new Float32Array(N * N);
  for (let i = 0; i < core.length; i++) {
    let v = shade[i];
    if (pure[i]) px[i * 4 + 3] = 0;
    else {
      const [sum, n] = spread.find(([, n]) => n[i] > 5) ?? spread[3];
      v = n[i] > 0.5 ? sum[i] / n[i] : 0.3;
      const a = px[i * 4 + 3] / 255;
      const b = Math.max(0, (a - v) / (1 - v));
      for (let k = 0; k < 3; k++) px[i * 4 + k] = b ? (px[i * 4 + k] * a) / b : 0;
      px[i * 4 + 3] = b * 255;
    }
    under[i] = v;
  }
  c.putImageData(whole, 0, 0);
  const body = await canvas.convertToBlob();
  const small = async (plane: Plane, size: number) => {
    const dark = new ImageData(N, N);
    for (let i = 0; i < plane.length; i++) dark.data[i * 4 + 3] = plane[i] * 255;
    const out = new OffscreenCanvas(size, size);
    out.getContext("2d")!.drawImage(await createImageBitmap(dark), 0, 0, size, size);
    return out.convertToBlob();
  };
  self.postMessage({ key, body, sharp: await small(under, 512), soft: await small(soften(under, 22), 256) });
};
