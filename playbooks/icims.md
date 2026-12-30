---
id: icims
name: iCIMS
version: 1
status: draft
url_patterns:
  - "*.icims.com/jobs/*"
tier: community
requires_login: true
form_shape: multi_step
allowed_buttons: []
submit_request_patterns: []
posting_closed: []
---

> **Draft.** Checked on 2026-12-23 on a made-up copy of the form's shape only, with nothing sent. The copy follows iCIMS's guide for candidates and one university's guide ([sources](../docs/research/application-systems.md)). Nobody has checked it on a real iCIMS form. `allowed_buttons` and `submit_request_patterns` are empty until someone does.

## Overview

iCIMS asks for an email address first. A new person then fills a profile with a CV, a login and a password. The employer's questions follow on pages of their own, and equal opportunity questions can come after those. The form may stand in a frame of the employer's page. ApplyCalm reads the frame with the rest of the page.

## Reading the job description

- The posting shows the full description, with a button such as "Apply for this job online".
- That press is the person's. Hand over with `ac_handoff(reason: "button_needs_human")` when the description is read.

## Form quirks

- **Submit at every step.** The buttons that end a step are named "Submit Profile" and "Submit". You cannot press them, and none of them says whether more steps follow. Fill the page and hand over. In the summary, say that this may be a step and not the end. On a page before the equal opportunity questions, ask the person to hand the tab back only if another page with fields to fill shows. On every page, ask them to mark the application as applied when the page says it arrived.
- **No way back.** The person cannot return to an earlier step. Check every field of the page before you hand over.
- **Login and password.** The profile page can hold these among the other fields. Leave the password to the person and name it in the summary. Fill the rest.
- **CV upload.** The CV stands at the top of the profile page. Upload the approved CV file first. iCIMS can fill fields from it, so read the page again and check each one against `ac_profile_get`.
- **Equal opportunity questions.** Never guess. If the person chose to leave it blank, leave the field untouched. Otherwise check `ac_qa_lookup` for a saved answer that fits the question and the form’s language. If none fits, call `ac_ask_user` even for a voluntary disclosure. Set `optionalDemographic` to true only for an optional one. A refusal the form offers is a choice the person can make.

## Always hand over when

- The page asks for a password, a code from an email, or to sign in.
- A CAPTCHA or an anti-bot challenge appears.
- A field asks for a government ID number, date of birth or bank details.
- A required question needs something a question card cannot take, such as a file other than the CV. Any other question the profile and the saved answers leave open goes to `ac_ask_user` instead.

## Before handing over for submission

1. Every required field of the page is filled, apart from the ones left to the person, and no validation error is showing.
2. Nothing tells the last step from the others for sure, so treat every Submit as one that may send the application. The equal opportunity questions are the last step the guides show. The employer's questions before them can be the last one too, when the employer asks no others.
3. On the page with the equal opportunity questions, call `ac_handoff(reason: "ready_to_submit")` with a short summary of what was filled and anything the person should check. On any page before it, the employer's questions too, use `ac_handoff(reason: "button_needs_human")`, so the person can hand the tab back when another page with fields to fill shows.

The agent does not click any of these buttons. The user does.
