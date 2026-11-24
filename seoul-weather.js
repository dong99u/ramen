const GIMPO_METAR = "https://aviationweather.gov/api/data/metar?ids=RKSS&format=json";
const CHECK_EVERY_MS = 30 * 60_000;
const MAX_AGE_MS = 90 * 60_000;

const snowCode = /^[+-]?(?:SH|TS)?(?:RA|DZ|PL|PE|GS|GR|UP)*(?:SN|SG)/;

const fresh = (report, now) => report && report.at <= now && now - report.at <= MAX_AGE_MS;

function newestReport(rows, now) {
  let report = null;
  if (!Array.isArray(rows)) return report;
  for (const row of rows) {
    if (row?.icaoId !== "RKSS" || !Number.isFinite(row.obsTime)) continue;
    const at = row.obsTime * 1000;
    if (!fresh({ at }, now) || (report && at < report.at)) continue;
    if (row.wxString != null && typeof row.wxString !== "string") continue;
    const snow = row.wxString?.split(/\s+/).some((code) => snowCode.test(code));
    report = { at, kind: snow ? "snow" : "rain" };
  }
  return report;
}

/** Share one Gimpo METAR observation across all carts, refreshed at server startup and every half hour. */
export function startSeoulWeather(onWeather, { request = fetch, now = Date.now } = {}) {
  const stopped = new AbortController();
  let report = null;
  let checking = false;

  async function check() {
    if (checking) return;
    checking = true;
    try {
      const response = await request(GIMPO_METAR, {
        headers: { "User-Agent": "bambi-ramen (https://bambiramen.com)" },
        signal: AbortSignal.any([stopped.signal, AbortSignal.timeout(8000)]),
      });
      if (response.ok && response.status !== 204) {
        const latest = newestReport(await response.json(), now());
        if (latest && (!report || latest.at >= report.at)) report = latest;
      }
    } catch {
      // A missed check can still use the last fresh observation.
    } finally {
      checking = false;
    }
    if (!stopped.signal.aborted) onWeather(fresh(report, now()) ? report.kind : "rain");
  }

  const timer = setInterval(check, CHECK_EVERY_MS);
  timer.unref();
  check();
  return () => {
    clearInterval(timer);
    stopped.abort();
  };
}
