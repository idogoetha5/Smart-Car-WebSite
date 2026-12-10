/** Parse a local Israeli or explicitly international number; never accept arbitrary text. */
export function normalizeNewChatNumber(input: string): string | null {
  const raw = input.trim();
  if (!/^\+?[\d ()-]+$/.test(raw)) return null;
  const digits = raw.replace(/\D/g, '');
  const normalized = digits.startsWith('00') ? digits.slice(2) : !raw.startsWith('+') && digits.startsWith('0') ? '972' + digits.slice(1) : digits;
  return /^[1-9]\d{9,14}$/.test(normalized) ? normalized : null;
}
export interface InboxTemplate {
  name: string; language: string; body: string; header?: string; footer?: string; parameterCount: number;
}
export function renderInboxTemplate(template: InboxTemplate, values: string[]): string {
  return [template.header, template.body.replace(/\{\{(\d+)\}\}/g, (match, position) => values[Number(position) - 1] || match), template.footer].filter(Boolean).join('\n\n');
}
