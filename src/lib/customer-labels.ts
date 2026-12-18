const labels = [
  ['גג פנורמי', 'Panoramic roof'],
  ['תא נוסעים בגוון חום', 'Brown interior'],
  ['מסך קמור', 'Curved display'],
  ['חישוקי סגסוגת', 'Alloy wheels'],
  ['תיבה אוטומטית', 'Automatic transmission'],
  ['מיזוג אוויר', 'Air conditioning'],
  ['מרווח פנים גדול', 'Spacious interior'],
  ['דלת הזזה', 'Sliding door'],
  ['לבן', 'White'], ['שחור', 'Black'], ['כסוף', 'Silver'], ['אפור', 'Grey'],
  ['כחול', 'Blue'], ['אדום', 'Red'], ['ירוק', 'Green'], ['חום', 'Brown'],
  ['בנזין', 'Gasoline'], ['דיזל', 'Diesel'], ['חשמלי', 'Electric'], ['היברידי', 'Hybrid'],
] as const;

export function vehicleLabel(value: string, locale: string) {
  const key = value.trim().toLowerCase();
  const pair = labels.find(([he, en]) => key === he || key === en.toLowerCase());
  return pair ? pair[locale === 'en' ? 1 : 0] : value;
}

export function customerFormError(status: number, error: unknown, isHe: boolean) {
  if (status === 429) return isHe ? 'יותר מדי בקשות. נסו שוב מאוחר יותר.' : 'Too many requests. Please try again later.';
  if (status === 413) return isHe ? 'הקובץ גדול מדי.' : 'The file is too large.';
  const messages = new Map([
    ['אימות אנטי-בוט נכשל. נסה שנית.', 'Verification failed. Please try again.'],
    ['שם וטלפון הם שדות חובה', 'Name and phone number are required.'],
    ['מספר טלפון לא תקין', 'Please enter a valid phone number.'],
    ['כתובת אימייל לא תקינה', 'Please enter a valid email address.'],
    ['שם, טקסט ודירוג הם שדות חובה', 'Please enter your name, review and rating.'],
    ['שם הלקוח הוא שדה חובה', 'Please enter the customer name.'],
    ['ההזמנה המשויכת לקישור לא נמצאה. פנו למשרד.', 'Booking not found. Please contact the office.'],
    ['שמירת הדוח נכשלה. נסה שוב או פנה למשרד.', 'Unable to save the report. Try again or contact the office.'],
  ]);
  if (typeof error === 'string' && messages.has(error)) return isHe ? error : messages.get(error)!;
  return isHe ? 'לא הצלחנו לשלוח את הטופס. נסו שוב או פנו למשרד.' : 'Unable to submit the form. Please try again or contact the office.';
}
