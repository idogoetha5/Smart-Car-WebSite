# Accident-report submission recovery (2026-12-17)

Production logs showed repeated server-side validation failures on the optional driver email. The browser previously used a more permissive regex. Browser and API now use the same trimmed optional email schema. Invalid values are reported at the details step; the customer can correct or leave email blank. A restored signed draft is checked again before sending, preserving existing entries and signature. Failure refreshes the verification widget before another attempt. All challenges remain required and validated by the server.

Coverage: bilingual form tests, old signed drafts, shared validation, optional blank email, and fresh verification on retry. No real reports or emails were sent. No credentials, sensitive documentation, QR codes, deployment config, database schema, or unrelated features changed.
