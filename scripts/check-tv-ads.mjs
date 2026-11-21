import { statSync } from "node:fs";
import { join } from "node:path";

export function requireTvAds(publicDir, files) {
  const missing = files.filter((file) => {
    const stats = statSync(join(publicDir, "ads", file), { throwIfNoEntry: false });
    return !stats?.isFile() || stats.size === 0;
  });
  if (missing.length) {
    throw new Error(
      "The build needs these nonempty TV ad files:\n  " +
        missing.map((file) => `public/ads/${file}`).join("\n  "),
    );
  }
}
