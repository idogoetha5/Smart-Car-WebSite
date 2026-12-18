# Customer language, 19 December 2026

- Driver tasks use the booking consent locale for customer messages. A missing or unknown locale keeps the Hebrew default. The driver can switch the review language before consent and signing. Change it before drawing the signature.
- The language displayed at signing determines the approved declaration, new inspection PDF and receipt. Existing signed documents are untouched. Internal notifications stay in Hebrew. Both customer email fallbacks receive the locale parameter. EmailJS template content is managed outside this repository.
- Accident reports use the declaration from the corresponding form. Free text, names and unknown equipment are preserved. Leasing emails use the selected quote language.
- The WhatsApp conversation recognises explicit language requests. Contact details alone and common car model names preserve the established language.
- Regression coverage uses synthetic inputs and a mocked mail transport. Check both language directions and mobile driver layout before release.
