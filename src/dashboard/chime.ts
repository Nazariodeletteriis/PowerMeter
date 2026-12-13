export const SOUND_KEY = "pm.eventSound"; // "1" = the user turned the event alert on; off by default
export const VOLUME_KEY = "pm.eventVolume"; // 0-100, set in the widget's Settings; 50 when unset
export const LEAD_KEY = "pm.eventLead"; // minutes before a start the notice rings, one or more ("10,3"), set on the Timer page
export const LEADS = [1, 3, 5, 10];
export const MUTED_KEY = "pm.eventMuted"; // JSON array of event names with no notice (names can hold commas), Timer page
export const POPUP_KEY = "pm.eventPopup"; // "0" = no popup over the widget when an event notice opens; on when unset
export const POPUP_SECONDS_KEY = "pm.eventPopupSeconds"; // how long the popup stays, 3-30 s
/** The popup's seconds: 3-30, 8 when unset or out of range. */
export const popupSeconds = (value?: string) => {
  const n = Math.round(Number(value));
  return n >= 3 && n <= 30 ? n : 8;
};
/** The lead setting in minutes, longest first: the ones of LEADS in the list ("10,3"; a lone "10" from before still
 *  reads), [10] when unset or none is known. */
export const leadList = (value?: string) => {
  const picked = String(value ?? "").split(",").map(Number);
  const out = LEADS.filter((n) => picked.includes(n)).reverse();
  return out.length ? out : [10];
};
/** The event names muted on the Timer page; [] when unset or unreadable. */
export const mutedNames = (value?: string): string[] => {
  try {
    const list = JSON.parse(value ?? "[]");
    return Array.isArray(list) ? list.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
};

/** Short two-tone chime, no audio file. `volume` is the 0-100 setting: 50 is the original level, 100 twice it. */
export function chime(volume: string | number = 50) {
  const n = Number(volume);
  const peak = 0.4 * Math.min(1, Math.max(0, Number.isFinite(n) ? n / 100 : 0.5));
  if (peak <= 0) return; // the ramps below cannot reach 0
  const ctx = new AudioContext();
  const gain = ctx.createGain();
  gain.connect(ctx.destination);
  gain.gain.setValueAtTime(0.0001, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(peak, ctx.currentTime + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.6);
  [880, 1320].forEach((hz, i) => {
    const osc = ctx.createOscillator();
    osc.frequency.value = hz;
    osc.connect(gain);
    osc.start(ctx.currentTime + i * 0.15);
    osc.stop(ctx.currentTime + 0.6);
  });
  setTimeout(() => ctx.close(), 1000);
}
