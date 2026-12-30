---
id: workday
name: Workday
version: 1
status: draft
url_patterns:
  - "*.myworkdayjobs.com/*"
tier: community
requires_login: true
form_shape: multi_step
allowed_buttons: []
submit_request_patterns: []
posting_closed: []
---

> **Draft.** Checked on 2026-12-23 on a made-up copy of the form's shape only, with nothing sent. The copy follows guides that employers publish for their applicants ([sources](../docs/research/application-systems.md)). Nobody has checked it on a real Workday form. `allowed_buttons` and `submit_request_patterns` are empty until someone does.

## Overview

Workday asks for an account before its form shows. The form then has steps, named in a list at the top: My Information, My Experience, Application Questions, Voluntary Disclosures, sometimes Self Identify, and Review. An employer can drop, rename or repeat a step. Each step but the last ends with "Save and Continue".

## Reading the job description

- The posting shows the full description, with an Apply button.
- Apply opens a box with "Autofill with Resume", "Apply Manually" and "Use My Last Application". These presses are the person's. Hand over with `ac_handoff(reason: "button_needs_human")` and say in the summary that "Apply Manually" opens the form for you to fill.

## Form quirks

- **Lists.** A button that says "Select One", or that shows an answer and the word "Required", opens a list. Use `select` on it, never `click`.
- **How Did You Hear About Us.** This list can have two levels, such as "Job Board" and then the board's name. When the refusal says that your option opened a second list, the options it names are the second level. Select the true one there. When it says that the list has no such option, the ones it names are what the list offers now, which can be of both levels. When the list then offers its first options again, leave it to the person.
- **Search fields.** School, skills and the country's phone code are fields you select in. The answer then shows beside the field, and the field itself reads empty. Do not fill it again.
- **Country and phone code.** Both can come filled in with the employer's country. Check them against `ac_profile_get` before you go on.
- **Jobs, schools and languages.** Each part starts empty, with an Add button. Press Add once for each entry you have, then read the page again. The button may then say "Add Another".
- **Dates.** A job's dates can be a month and a year in two fields, under "From" and "To". Type digits only, such as 6 and 2021. "I currently work here" takes the "To" date away.
- **CV upload.** The upload stands on My Experience, under "Resume/CV". Upload the approved CV file there, even when the person used "Autofill with Resume".
- **Fields filled from an earlier application.** Workday can keep answers in the person's account. Read each filled field and correct one that differs from the profile.
- **Voluntary Disclosures and Self Identify.** Never guess. If the person chose to leave it blank, leave the field untouched. Otherwise check `ac_qa_lookup` for a saved answer that fits the question and the form’s language. If none fits, call `ac_ask_user` even for a voluntary disclosure. Set `optionalDemographic` to true only for an optional one. A refusal the form offers is a choice the person can make.

## Always hand over when

- The page asks to sign in, create an account or confirm an email address.
- A CAPTCHA or an anti-bot challenge appears.
- A field asks for a government ID number, date of birth or bank details.
- A box asks the person to sign or to agree to terms, and they have not answered that question.
- A required question needs something a question card cannot take, such as a file other than the CV. Any other question the profile and the saved answers leave open goes to `ac_ask_user` instead.

## Before handing over for submission

1. The step list shows Review as the current step. This is the last step. Its Submit button sends the application.
2. The review shows the approved CV file and an answer for every required question, apart from the ones left to the person.
3. Call `ac_handoff(reason: "ready_to_submit")` with a short summary of what was filled and anything the person should check.

The agent does not click the final button. The user does.
