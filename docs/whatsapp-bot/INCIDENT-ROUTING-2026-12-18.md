# WhatsApp incident routing

On 18 December 2026, the bot began distinguishing a report of an accident from an insurance enquiry or a statement that no accident occurred. A question about an unspecified refund can prompt a request to clarify which charge the customer means.

The webhook and reply generator check the full message for an incident. A genuine report can still take priority while a representative is handling the chat. A question about a deposit should leave the representative in control and preserve the alert for a later report.

Synthetic checks cover Hebrew and English policy questions, mixed messages, real incidents, and a signed webhook with a simulated human takeover. These checks send no messages to customers. No migration or configuration change is needed.
