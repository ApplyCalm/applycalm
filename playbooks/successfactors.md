---
id: successfactors
name: SAP SuccessFactors
version: 1
status: draft
url_patterns:
  - "*.successfactors.com/*"
  - "*.successfactors.eu/*"
tier: community
requires_login: true
form_shape: single_page
allowed_buttons: []
submit_request_patterns: []
posting_closed: []
---

> **Draft.** Checked on 2026-12-23 on a made-up copy of the form's shape only, with nothing sent. The copy follows the guides of a Texas state agency and a university ([sources](../docs/research/application-systems.md)). Nobody has checked it on a real SuccessFactors form, and the URL patterns are unchecked too. The `.eu` one is a guess. `allowed_buttons` and `submit_request_patterns` are empty until someone does.

## Overview

SuccessFactors asks for an account before its form shows. The form is one long page of parts that open and close: My Documents, Profile Information, Employment History, Formal Education and Job-Specific Information. SAP also offers a newer form in steps, which this playbook does not describe.

## Reading the job description

- The posting shows the full description, with an apply button.
- That press and the sign-in are the person's. Hand over with `ac_handoff(reason: "button_needs_human")` when the description is read.

## Form quirks

- **Closed parts.** A part can be closed, and then its fields are not in your read. A part is closed when it shows its name and neither a field nor an Add button. Fill what is open first. Then click the button with a closed part's name, read the page again and fill that part before you open the next one. Open each part once. ApplyCalm presses the button only where it is the heading of its part, and nobody has checked whether a real form builds it so. "Expand all sections" is the person's. When the tab goes to the person for such a button, ask them to press "Expand all sections" and hand the tab back.
- **Apply sends.** The button named "Apply" at the end of the form sends the application. "Save" keeps a draft. Both are the person's.
- **Lists.** A field that reads "No Selection" is a list. Use `select` on it, never `type`.
- **Dates.** A date is one text field in the order its hint shows, such as MM/DD/YYYY.
- **Jobs and schools.** Each part has an Add button, and shows no field before the first press. Press it once for each entry you have, then read the page again.
- **Equal opportunity questions.** Never guess. If the person chose to leave it blank, leave the field untouched. Otherwise check `ac_qa_lookup` for a saved answer that fits the question and the form’s language. If none fits, call `ac_ask_user` even for a voluntary disclosure. Set `optionalDemographic` to true only for an optional one. A refusal the form offers is a choice the person can make.
- **Date of birth.** It can stand among the equal opportunity questions. Leave it to the person and name it in the summary.
- **Signature.** The form can end with a box that says the answers are true and a field for the person's full name. Leave both to the person and name them in the summary.

## Always hand over when

- The page asks to sign in, create an account or accept a privacy statement.
- A CAPTCHA or an anti-bot challenge appears.
- A field asks for a government ID number, date of birth or bank details.
- A required question needs something a question card cannot take, such as a file other than the CV. Any other question the profile and the saved answers leave open goes to `ac_ask_user` instead.

## Before handing over for submission

1. Every part is open, and the approved CV file shows under My Documents.
2. Every required field is filled, apart from the ones left to the person, and no validation error is showing.
3. Call `ac_handoff(reason: "ready_to_submit")` with a short summary of what was filled and anything the person should check.

The agent does not click the final button. The user does.
