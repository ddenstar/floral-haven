// Today's date in the visitor's time zone as YYYY-MM-DD (for <input type="date" min>).
export function todayLocal(now = new Date()) {
  const offsetMs = now.getTimezoneOffset() * 60 * 1000;
  return new Date(now.getTime() - offsetMs).toISOString().slice(0, 10);
}
