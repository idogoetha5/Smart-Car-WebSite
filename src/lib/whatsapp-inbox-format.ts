const zone = 'Asia/Jerusalem';
export function inboxDay(iso: string): string {
  const d = new Date(iso);
  return Number.isFinite(d.getTime()) ? new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d) : '';
}
export function inboxTime(iso: string): string {
  const d = new Date(iso);
  return Number.isFinite(d.getTime()) ? d.toLocaleTimeString('he-IL', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) : '—';
}
export function inboxDate(iso: string): string {
  const d = new Date(iso);
  return Number.isFinite(d.getTime()) ? d.toLocaleDateString('he-IL', { timeZone: zone, year: 'numeric', month: 'numeric', day: 'numeric' }) : 'תאריך לא ידוע';
}
