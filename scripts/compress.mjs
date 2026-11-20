import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";

const directory = process.argv[2] ?? fileURLToPath(new URL("../dist/", import.meta.url));
const worthIt = /\.(html|js|css|svg|json)$/;
const sizes = { raw: 0, br: 0, gz: 0 };

for (const entry of readdirSync(directory, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile() || !worthIt.test(entry.name)) continue;
  const path = join(entry.parentPath, entry.name);
  const raw = readFileSync(path);
  const br = brotliCompressSync(raw, {
    params: {
      [constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY,
      [constants.BROTLI_PARAM_SIZE_HINT]: raw.length,
    },
  });
  const gz = gzipSync(raw, { level: 9 });
  writeFileSync(path + ".br", br);
  writeFileSync(path + ".gz", gz);
  sizes.raw += raw.length;
  sizes.br += br.length;
  sizes.gz += gz.length;
}

const kb = (bytes) => (bytes / 1024).toFixed(0) + " KB";
console.log(`압축본 저장: 원본 ${kb(sizes.raw)}, br ${kb(sizes.br)}, gzip ${kb(sizes.gz)}`);
