export function cycleYearForEnrollment(enrolledAt, cutoffDate) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cutoffDate || '')) return null;
  const rawDate = String(enrolledAt || '');
  let enrollmentDay = rawDate;
  if (rawDate.length > 10) {
    const instant = new Date(rawDate);
    if (Number.isNaN(instant.getTime())) return null;
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(instant).map(({ type, value }) => [type, value]));
    enrollmentDay = `${parts.year}-${parts.month}-${parts.day}`;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(enrollmentDay)) return null;
  const currentCycleYear = Number(cutoffDate.slice(0, 4)) + 1;
  return enrollmentDay <= cutoffDate ? currentCycleYear : currentCycleYear + 1;
}

export function isValidCycleDates(cutoffDate, confirmationDate, nextCutoffDate) {
  if (cutoffDate && confirmationDate && confirmationDate <= cutoffDate) return false;
  if (cutoffDate && nextCutoffDate && nextCutoffDate <= cutoffDate) return false;
  return true;
}
