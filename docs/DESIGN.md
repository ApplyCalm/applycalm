# Design: how ApplyCalm's screens are made

**Version:** 0.1 (pre-build spec)

A screen an agent draws from memory looks like every other screen an agent has drawn. ApplyCalm's design comes from two sources: what the product is, which the [PRD](./PRD.md) says, and references, which are real products the owner names. There is one design. The owner approves it from screenshots before any feature is built on it. Tokens, a frame and shared components then hold it, and checks keep later screens inside it.

The method is adapted from the `building-stack` skill. ApplyCalm's screens are web pages inside Electron, so every check here runs in a browser engine.

## Skills and what each one does

| Skill                         | Its job                                                                                                                    |
| :---------------------------- | :------------------------------------------------------------------------------------------------------------------------- |
| `unslop:unslop`               | Leads the look of the app's screens. Its passes and its checklist are the review of every screen                           |
| `ui-ux-pro-max:ui-ux-pro-max` | Looks up palettes, font pairings and UX rules, with `--rtl`. Its answers are candidates. The design brief makes the choice |
| `humanizer`, `pstack:unslop`  | Every word in a message file                                                                                               |

One skill leads the look. A second design skill is used only for a job the table gives it.

## Before the first screen

Do these seven steps in order, before any screen of the product is built. They are part of Phase 1 step 1 in the [roadmap](./ROADMAP.md).

1. **Make the app that starts.** An Electron window with the styling part, the component set, the icon set and the translation part from [ARCHITECTURE §11](./ARCHITECTURE.md). Add one message file for Arabic and one for English, the language switch and the appearance switch. Add no feature.
2. **Collect the references.** The owner names real products of the same kind. T3 Code is the first, because ApplyCalm copies its layout of a thread list, a work area and a built-in browser. For each reference, keep pictures of the product in use and notes that count what the pictures show: the panes side by side, every destination of the navigation, what one row of the main list shows, what an open record shows, every action on the screen, and the size of the type. A picture of a marketing page is not a picture of the product.
3. **Write the design brief** in this file, from the PRD and the notes:
   - The working screen, which is the Workspace: what the person does there over and over.
   - Its panes at the usual window size, and what becomes of each pane at the smallest window size.
   - Every thing a row of the Applications list shows, and every part of an open application.
   - Every action of the working screen, each as a control on the screen.
   - Every destination of the navigation, with its icon and its label.
   - The colours, the typeface, the corners and the size of the type. The typeface has the Arabic and the Latin script, and it is installed as a package. A page never loads a typeface from another site.
   - The frame every page sits in: the product's name, the navigation with one current destination, the person's menu that holds the language and the appearance, and the page header with one main action.
4. **Build that one design** as preview pages of the running app, on made-up data. Build the working screen whole, then one list, one record and one form. Build no second variant to choose from. The made-up data is believable and agrees with itself, and there is as much of it as a working day brings.
5. **Check it** before the owner sees it:
   - Run the measured pass, which is a script that opens every screen and measures what an agent cannot judge by eye. [CHECKS.md](./CHECKS.md) lists what it measures.
   - Put the working screen beside the reference's picture and go down the notes. Fix every line where this screen shows less.
   - Run the passes and the checklist of `unslop:unslop`.
   - Read every screenshot against "What generic looks like" below.
6. **Show the owner** the screenshots, each beside its reference, in Arabic and English, in light and dark. Change what the owner asks until the owner says yes. Nothing is built on a design the owner has not approved.
7. **Write the approved design down here, then build it.** Its values become the tokens. Its frame and parts move into `packages/ui`. The preview pages' screenshots are kept in `docs/design/approved/` as the approved design, as lossless WebP. Each preview page stays until the real screen that replaces it is built, and is deleted then. The owner chose both on 2026-12-01.

## Every screen after

1. Build it inside the frame, from the shared components. Add a missing component to `packages/ui` with its tests.
2. Design every state: selected, pending, hover, focus, disabled, error, empty and loading. An empty list is a designed state. A loading state has the shape of the page it stands in for.
3. Use the words the product's people use, not the code's. Show a date, a time and a number in the language's own form.
4. Run the `unslop:unslop` checklist, read the page against "What generic looks like", then run the measured pass.
5. Use the page's main action in the running app. Open the page at the smallest and the usual window size, in light and dark, in Arabic and English, and read the screenshots. Say in the hand-off what you did not look at.

## Standing rules

- Every colour, size, corner, shadow and typeface on a screen is a token. A pattern drawn twice is a component.
- In dark, every large area is a neutral dark, with its red, green and blue within 5 of each other. It is never the accent colour turned down. The accent is for the current item, the main action and marks.
- Body text is never under 13 px.
- Except for the provider mark on the agent picker (Question 70), every icon comes from the one icon set, at one size and one stroke. A destination and a main action carry an icon and a label.
- A status is a word with a mark, never colour alone.
- Motion answers an action, and it stops when the system asks for reduced motion.
- Every page meets WCAG 2.2 AA. Text has a contrast of at least 4.5 to 1. Icons and the borders of controls have at least 3 to 1.
- An icon that points flips in Arabic. A code, a number and an email keep their own direction.
- Labels, prompts and empty carets start on the right in Arabic and on the left in English. Spaces, digits and punctuation keep that position until a letter sets the direction. Clearing the field restores the starting position. Addresses and API keys read from the left.
- Arabic text is written as Arabic, not as English in Arabic words.
- Every control a person presses shows the hand cursor under the pointer, as T3 Code's do: a button, a link, a choice in a menu or a list, a tab, a box and the words that tick it, a circle and a switch. A control that is switched off shows the arrow, words a person selects show the text cursor, and an edge that resizes a pane shows the way it drags. The owner asked for this on 2026-12-14.

## What generic looks like

Each line is a look that nobody chose. Fix a page that matches one before anyone sees it.

- The app is one narrow column in the middle of an empty window, with no frame.
- A destination or a main action has no icon. An emoji stands in for an icon. Icons come from two sets, or in several sizes.
- A control is the platform's own, such as a bare select or an unstyled button, where a shared component exists.
- A button steps through light, dark and system, and shows neither the current choice nor the others.
- A date, a time or a number is in the machine's form, such as `2026-11-17`.
- The colours are the stock palette of the framework or of the component set. The typeface is the one the starter came with.
- Text or an icon is hard to read against what is behind it, in either appearance.
- A purple or indigo gradient, a glow, or gradient text.
- The dark appearance has a violet, navy or green cast over every area.
- Every block is a card of the same size, or a card sits inside a card.
- The rows of a list cannot be told apart, and nothing shows which row is selected.
- Every row carries the same mark, such as one dot of one colour before every status.
- The main action sits among the destinations, or carries the icon of one.
- The button that saves a form stands far from the form's fields.
- Text is cut short while empty space sits beside it.
- One fact is shown twice on one screen.
- A link or a destination leads nowhere, or a row of a list cannot be opened.
- A form is a stack of text boxes, each as wide as the window.
- A record offers an action its state rules out, such as editing an application that was already sent.
- The made-up data does not agree with itself.
- An empty list is a blank page.
- The page title is a headline, several times the size of the text under it.
- A screen shows a few rows and one sentence where the real product would show a day's work.
- The screen holds less than the reference's picture of the same screen.
- The page would fit another product if its name were changed.

## By eye

Taste has no check. The owner approves the design and the first screen of each kind. A change the owner asks for on one screen is made on every screen.

## The references

The owner named these on 2026-12-01:

| Product       | What to take from it                                                          |
| :------------ | :---------------------------------------------------------------------------- |
| T3 Code       | The thread list, the work area and the built-in browser                       |
| Linear        | A list of records with statuses, and an open record beside it                 |
| Huntr or Teal | What one application row and one open application show                        |
| Arc or Dia    | A browser with a side panel, for the built-in browser beside the agent's pane |

The notes of step 2 are in [design/reference-notes.md](./design/reference-notes.md): 14 pictures from the vendors' help pages, docs and release notes, each counted and named with its source page. The pictures stay out of the repository, as the owner chose on 2026-12-01. The notes found four gaps:

- T3 Code's README picture is a marketing picture. The owner pointed to a second picture, from T3 Code's site, which shows one window in use. No picture shows T3 Code's built-in browser, so Dia's pictures stand in for it.
- No Dia picture shows a page and the chat side panel together.
- Huntr shows applications as cards on a board, and an open application as a window over the board, not a pane beside a list.
- Only one Linear picture shows a list beside an open record.

## The design brief

Written for step 3 from the [PRD](./PRD.md) and the notes. Step 4 built it as preview pages, and the owner approved it in step 6 on 2026-12-01, with the changes written into it here. Later that day the owner chose several CVs and the posting watch, and approved the CVs page, the fit card's choice of CV and the "Posting closed" mark as drawn.

### Direction

The owner chose this direction on 2026-12-01.

- **Product:** a desktop app where the person's own AI agent fills job applications in a browser they can see, stops before Submit, and keeps track of each one.
- **Character:** calm, exact, a little warm.
- **World:** a paper folio on a desk, from the Folded Folio logo. Warm-grey neutrals in light, neutral greys in dark, and one ink-blue accent.
- **Moments:** the CV changes, shown as a printed page with marks in the margin, and the Ready-to-submit card.
- **Signature:** a mark on the browser's toolbar that says who is driving, the agent or the person.

### The working screen

The working screen is the Workspace. There the person, over and over:

1. reads what the agent is doing, in the activity feed;
2. confirms the employer's site, once for each application;
3. reads the fit card and chooses Tailor and fill or Skip;
4. turns each CV change on or off, then approves the CV;
5. answers a question the agent could not answer from the profile;
6. watches the form fill, and takes control when it needs a hand;
7. reads the filled form and presses Submit on the employer's site, then marks the application as applied;
8. opens the next application from the sidebar.

### Panes

The window opens at the size and place it had when the app last closed, and maximized if it was, as T3 Code's does. The first time, or when that place lies off every screen, it opens at the usual size, 1280 by 800. At the usual window size, the Workspace has three panes side by side, from the start edge. In Arabic the order mirrors, so the sidebar is on the right.

| Pane       | What it holds                                                                                         | Width                                                                              |
| :--------- | :---------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------- |
| Sidebar    | The frame's navigation, then "Working on": the applications in progress, as in T3 Code's thread list  | 248 px. The person can drag it from 208 to what the other two panes leave          |
| Agent pane | The open application: its header, the activity feed with its cards, and the message box at the bottom | 400 px, and 360 in a window under 1200. The person can drag it between 360 and 520 |
| Browser    | The application's tabs, the toolbar with the driving mark, and the page                               | The rest, 632 px, and never under 480                                              |

The sidebar and the agent pane resize and the sidebar hides as T3 Code's do, as the owner asked on 2026-12-14. Each pane's end edge takes a drag and shows a `line-strong` line under the pointer, and the width follows the pointer. The agent pane's handle is 4 px wide inside its edge, and 8 px for a touch pointer, as T3 Code's beside its preview, so it covers little of the feed's scroll bar. The tab's page takes the pointer, so the handle cannot lie over it as T3 Code's does. A double-click on the sidebar's edge sets it back to 248. Let go of the sidebar's edge under 52 px, a quarter of its minimum, and the sidebar hides with the width it had. It shows again from the sidebar button in the page header, mod+B (Cmd+B on a Mac, Ctrl+B elsewhere), or the handle at the window's start edge. The handle fades in as a mouse comes near. It takes presses 8 px wide, half of T3 Code's, so it ends where the pane's words begin, and its line is half of that, as T3 Code's, so the line stands 4 px clear of them. A click on it shows the sidebar once the mouse is near, and a mouse's drag of 48 px or more shows it at the dragged width. A pen or a touch does neither, as in T3 Code. The button at the end of the sidebar's first row and mod+B hide it. The sidebar button in a header is centred on the title's line and takes no more height than it, so the header keeps its height as the sidebar hides and shows. A restart finds both widths and the hidden or shown sidebar as the person left them. While either pane's edge or the restore handle is dragged, the tab stands down under a picture of its page, drawn at the size it was taken, as under the More menu, and comes back at its new size when the drag ends. A drag keeps to the limits as they change under it, when mod+B shows the sidebar or the window narrows, as T3 Code's does. When the tab leaves the page in the picture, the picture goes and the tab comes back over the page it shows. The browser's 480 px and the sidebar's 208 px are Claude's choices on 2026-12-14 (Questions 68).

At the smallest window size, 960 by 640:

- The sidebar is hidden. The sidebar button at the start of the page header shows it over the panes, and it hides again when the person picks an item.
- The agent pane is 360 px and the browser takes the other 600.
- The window cannot be made so small that its page is narrower than 960 or shorter than 640. The system's title bar lies above the page.

### A row of the Applications list

The list is grouped by status, as in Linear. Each group's header holds the status word, its icon and the count, such as "Needs you 3". The groups come in this order, the ones that wait on the person first: Needs you, Ready to submit, In progress, Inbox, Applied, Interview, Offer, Archived. An empty group is not shown.

One row is 56 px tall and has two lines. From the start edge:

1. The company's initial on a small square tinted from the neutrals. The app fetches no logos, because that would tell a logo service which companies the person applies to.
2. Line 1: the role, cut with an ellipsis when it is long.
3. Line 2, in the muted colour: the company, the location, and the route as an icon with a label for screen readers: the employer's site, a job board or email.
4. At the end of line 1: when the application last changed, such as "2h" or "Mon", in tabular figures.
5. At the end of line 2: the next step, in words, only on a row that waits on the person, such as "Question waiting", "CV changes to review" or "Ready since 09:40". Other rows show nothing there, so the rows that need the person stand out.

On a row whose posting closed before the person applied, line 2 ends its muted facts with "Posting closed" and its icon, after the route. It is not a next step, so the end of line 2 stays empty. The application keeps its status and stays in that status's group, as the owner chose ([ARCHITECTURE §6.3](./ARCHITECTURE.md)).

The selected row has a fill one step darker than the list, and a row under the pointer has a fill half a step darker.

In the Workspace's sidebar a row is 52 px, with 2 px above and below it and a `line` hairline between rows, so each row reads as its own, as the owner asked on 2026-12-02: the role on line 1 and the company on line 2. At its end it shows the status word with its icon on a row that waits on the person, and when it last changed on the others, as in T3 Code.

### An open application

The agent pane, from the top:

1. **Header:** the role, then the company and the confirmed site's domain in the muted colour. The role keeps to one line, as T3 Code's title: a pane too narrow for it cuts it with an ellipsis, its tooltip tells it whole, and it reads in the direction of its own words from the header's start edge. At the end are the status word with its icon, the "Move to" menu of statuses (from Huntr), and the one main action.
2. **Facts:** a row of labelled chips under the header, as in Linear: Route, Site (confirmed, or "Confirm site"), Deadline, Salary, Location, and the CV with its version. A fact the application lacks is left out.
3. **Activity feed**, newest at the bottom. Each step of the agent is a one-line row with its time, as in Linear's tool rows. A step whose line cuts its detail, such as a long address, is a button with a chevron at its end, as T3 Code's work row: a press, Enter or Space opens it, the chevron turns and the detail shows whole on as many lines as it needs, where its words can be selected. A press on the open detail closes nothing, as on T3 Code's opened output, so a press, a double press or a drag there selects words. A press on the rest of the row closes the step. The step that found a posting also opens when it has search results. Their addresses line up below the detail. Each opens in a separate ApplyCalm tab. Settings keeps the result and its popups open. Leaving the application closes them, including any edits there. The links stay in Activity. A step with no more to show than its line is no button. An open step is still open when its run is folded and opened again. A run stands open while the agent works and folds into one line when it ends, such as "Worked for 2 min 14 s", as in T3 Code. A run the person stopped reads "You stopped after" and its time, and stays open until a newer run starts. A press on a run's line opens or folds it. A finished run keeps what the person chose, and a working run folds when it ends. Messages the person sent one after another take corners of 4 px at the end side between them, at the feed's own gap. A message with pictures joins only the one after it, as its pictures stand before its bubble. A message 352 px tall or more is cut at 176 px, with a fade over its last 28 px. A quiet button at the bubble's end, 4 px under the words, reads "Show full message" and then "Show less". A press on it leaves the feed where the person pressed, also within 40 px of the end, and stops a move to the end or to an entry that the feed is on. "Show less" brings the button back into view, 16 px clear of its edge. Find opens a cut message when a search or a step reaches a match in its cut part. The owner has not seen the stopped run, the joined corners or the cut. Claude added them on 2026-12-09 (Questions 68). Cards sit in the feed where they happened: Opening a run stops a scroll in progress and keeps the heading in place. If the feed is already following live work at the end, opening an earlier run leaves it following. Reopening the live run itself keeps its heading in place. If “Scroll to end” would appear over the heading, it sits above it until the person scrolls or moves focus away.
   - the site card: the address the agent is about to fill, "This is the employer's site" and "Not this site". For a form on Ashby it also says that Ashby saves each answer on its server as it is filled in, before Submit, as the owner chose on 2026-12-22. For a job board's own form it asks "Let the agent fill this job board's form?", with "Fill it for me" and "I'll apply myself". It asks the person to check that the address is the job board they know, says to apply by hand when it isn't, and warns in a line of its own that some job boards, LinkedIn and Indeed among them, do not allow automated tools and may limit the account. When the confirmed page takes some or all of its form from another site, a second card asks "Let the agent fill the form from this site?", with "Fill it for me" and "I'll fill it myself". It says that the agent types the person's details there, and that ApplyCalm asks about the site only once. The answered card is a line, "Agent may fill" or "Left to you", and the address. The row in the Applications list says "Second site to check";
   - when a job link's first turn asks the person to sign in, a line under the agent's words with the site the tab is on: "Sign in only if you know this site:" and the host;
   - the fit card: the CV that best matches the job and why, with a way to pick another, then strengths that match, real gaps, "Tailor and fill" and "Skip";
   - the CV changes: a printed page, with each changed line marked in the margin, a switch and a comment for each change, and the profile entry the line comes from;
   - a question card that opens with the full question and either an editable draft, the form's options as a column of buttons, or Yes and No buttons. Pressing the heading folds the card to its title and one line of the question. The draft and “Save for later applications” keep their values. “Answer the question” reopens the card and focuses the answer. Find expands the card for a match beyond the preview. Sent answers stay open;
   - the Ready-to-submit card: what was filled, a picture of the form, and "Review the form".

   A run shows its steps in one of two views, which Settings chooses for the whole app. Simple is the default and shows the steps alone. Detailed also gives each call the agent made of ApplyCalm's tools a row of its own, in the same line, size and colours as a step. A call that went says what the agent did, such as “Read the page”. A call that was refused says what the agent tried and why it did not go, such as “Tried to press a button on the page” and “Only you press that button.” The reason stands whole on a line under the call, as an open step's detail does, and has no chevron. Fields the simple view joins on one row get a row each. A row names the field and never what the agent typed or chose in it. Work from before this view kept no calls, so both views show its steps. Claude added the choice on 2026-12-23.

   When the agent changes, the feed shows the run's start time, a switch icon, “Agent changed” and the two agents with an arrow between them. The new agent's name uses `ink`. The time, icon and text align with the steps in the run (Question 89). A change within one account shows only what changed, such as “High → Low”. The icon space stays empty and screen readers still announce “Agent changed” and “to”. When details wrap, the icon and arrow stay on the first line of the text they introduce. Model names and settings wrap before the account name gets cut. Long model IDs can break anywhere to fit the feed.

   The turn rail lies on the feed's start edge, as T3 Code's `TimelineMinimap`. It draws one strip, 2 px tall, for each message of the person and each card that asks them: the site, fit, CV, question, provider, held-form, ready, pack and email cards. A feed with fewer than two such places has no rail. The strips stand 8 px apart, centred by the feed's height, and at rest each is 8 px wide, inside the feed's 16 px inset. A strip is `line-strong`, and `ink-muted` while any part of its turn is in view. A turn runs from its entry to the next mark's. Under the pointer or the keys the strip in hand is 24 px wide in `ink`, its neighbours are 16 and 10 px, and a preview opens beside it, 32 px in and 320 px wide, with the edge and shadow of a menu. The preview shows on one line the person's words, or what the card's entry says in the feed: its heading while it asks, and the line it becomes once it is settled, such as "Employer's site confirmed". Under that come up to three lines in `ink-muted` of the words the card asks about, or else of the agent's last words in that turn. A long word breaks inside the preview, an address reads from the left, and a mark's words stop at 1,500 characters, as T3 Code's. The rail and its preview lie over the find bar and "Scroll to end". A press brings the entry 24 px under the feed's top, or under the find bar while that is open, in a smooth move and at once under reduced motion, and the feed stops following its end. A press that lands within 40 px of that end follows it again, as a scroll there by hand does. A press dragged along the rail moves the preview with it. The rail is one button named "Go to:" with the words of the mark in hand, and a screen reader is told that mark's words by a line only it gets. Arrow Up and Arrow Down move between marks, Home and End go to the first and the last, Enter and Space go to the entry, and Escape closes the preview. With no mark in hand, as after Escape, the button names the mark being read, and the keys act on that one. A press that says no place, as a screen reader's, goes to the mark the button names. The pointer's strip is the 8 px the strips take at rest, as T3 Code's beside a narrow inset. "Previous turn" above the rail and "Next turn" under it are icon buttons 20 px square for the keyboard, which show when it reaches the rail and let the pointer through. A step with nowhere to go says it is off and stays in the keyboard's reach, with its focus ring inside it. While every mark lies under the view, "Next turn" goes to the first. In a feed too short for the rail and its steps, the rail gives its height to the steps. The wheel over the rail scrolls the feed. A rail with no room for every mark shares a strip between neighbours, 5 px apart or more. "Move to" opens 16 px in from the pane's edge, in line with the feed's column, so that its rows stand clear of the strips.

   Find looks through the feed, as T3 Code's find in thread does. Cmd+F on a Mac and Ctrl+F elsewhere open a bar over the feed's top, 12 px under it, with its sides on the line of the cards. With the focus in the browser pane the shortcut searches the page instead, as The browser pane says below. It waits in menus and dialogs, with one exception. In the command palette it closes the palette and opens Find in the current application, as the owner chose on 2026-12-17. In another application’s row menu, choose Find in activity to open that application and search it. While the bar is open the feed's first entry starts under it, 64 px down, and a control the keyboard reaches at the feed's top is brought clear of it. The bar is one field 40 px tall, named "Find in activity", with the count of matches, "Previous match", "Next match" and "Close find" over its end, where it keeps 192 px clear of the phrase, the room of a count of four digits each way. Every match is painted in the feed with `attention` at 30%, and the one in hand with `attention` in full under text in `surface`. The count reads "0/0" in `danger` when nothing matches. Enter goes to the next match and Shift with Enter to the one before, around both ends. A search starts at the first match in view, and a match the person goes to is brought 96 px clear of the feed's top and foot, or as near to that as the feed scrolls. A phrase matches words the page draws in one line of text, with each run of spaces as one space, and never across two blocks or two parts of a row. Find leaves out a run's steps, the words on a button, what is typed in a field, icons, words only a screen reader gets, words the page does not draw and the cut part of a one-line text. A label's words are found. While the bar is open the feed stays where it is as it grows, and "Scroll to end" waits. Escape in the agent pane, Escape with the focus nowhere, as after a click on the feed's words, or "Close find" closes the bar, clears the marks and gives the message box the focus. A screen reader hears the outcome of a step at once, and of a phrase once the typing has rested 400 ms. A phrase written against the page's direction starts at its own side of the field, clear of the count and the buttons.

4. **Message box:** the person writes to the agent, in a box built as T3 Code's composer is, which the owner asked for on 2026-12-08. Its field is two lines tall when empty and grows by a line for each line written, up to 208 px, and then scrolls. With files attached it scrolls sooner to leave room for the feed’s action and a Find match. Enter sends, and Shift with Enter starts a new line. Enter sends by T3 Code's rule: once for a held key, and never while an input method is composing a word or with Alt held. The round Send button is 32 px across and sits at the end of the row. In English the agent picker sits 8 px before Send. In Arabic it starts on the right, 8 px after the paperclip when present. The picker shows OpenAI’s mark before the Codex account name, followed by the model and reasoning level. The mark identifies Codex even when the person uses another provider or address. ApplyCalm asks the person to confirm that destination separately (Question 70). Fast appears as a bolt. The 16 px mark inherits the text colour and keeps its orientation in Arabic. When space runs short, the mark disappears before the account name gets cut off. Its menu is laid out as T3 Code's model picker. It opens over the message box, as wide as the box, so it stays inside the agent pane, clear of the browser. A rail lists favourites, all models and the available accounts and providers. The plus button opens Providers in Settings. Browsing an account leaves the next turn alone until the person picks a model. A star keeps the model with its account on this device. The list shows numbered shortcuts when space allows. The reasoning column names the picked model and grows from 112 to 144 px as the pane widens. A model with no levels says so there. The column stays hidden until the account lists that model. The foot holds a muted line that says a pick applies from the next turn. Over it stand Standard and the speeds the model offers, side by side, when the model's speeds are read and it offers any. A speed's name wider than the menu is cut inside it. A picked choice shows a check, in the place of its quiet note. A choice's words stay on one line, and words cut short keep their start in both languages and are told whole when the pointer rests on them. In a short window each column scrolls, and the foot keeps its height. While the agent works and the box is empty, a round Stop button in the danger colour takes the send button's place. Once the person has written words or attached a picture, a round button that queues the message takes Stop's place, as in T3 Code, and Enter queues it. A pressed Stop goes off, in the off send button's colours, and its hover text reads "Stopping…" until the run ends. It stays at the foot's end, after the queue button, when the person writes meanwhile. After 10 seconds without an end it takes a press again. The second press of a double press on the queue button lands where Stop then stands, and stops nothing. A stop that could not be asked for gives its button back at once. While a message with pictures is on its way, its button is off and shows a turning circle, and its hover text reads "Sending message". A message of words alone goes with no wait to show, and a message queued while the agent works gives its place back to Stop. An off send or queue button says why in its hover text: the application is still loading, a message is on its way, a picture is still being read, the message is over its limit, which is 4,000 characters and 2,000 for a new application, or the pictures have no words. A box that is empty with nothing under way gives no reason, and nor do words in a new application's box that name no job. When the person reads back more than 40 px from the feed's end, "Scroll to end" shows over the feed's foot and goes there in a smooth move, as T3 Code's, and at once under reduced motion. An entry that grows on the way is followed. A person who scrolls, turns the wheel or opens find on the way stops the move and keeps their place. Within 40 px of the end the feed stays where they left it and follows from there. It leaves as soon as the end is in view again, by a scroll, a taller window or a folded run. A press with the pointer leaves the focus where it was, and a press from the keyboard moves it to the message box. A control the keyboard reaches in the feed stays clear of it. Under the box, one muted line at 13 px says that what is written goes to the AI provider, as the owner chose on 2026-12-07. In an open application the box takes pictures, PDFs and DOCX files. The box shows HEIC and HEIF photos as JPEGs with a .jpg name. Large photos shrink before they join the draft. The paperclip opens a menu with “Files…” and “Folder…”. Choosing a folder or dropping one on the box or application row opens a local list of supported files, including those in subfolders. Files dropped with a folder appear in the same list. While it is open, another drop leaves the list and draft alone. Relative paths distinguish files with the same name. Long lists show 200 files per page. The picker keeps selections across pages and shows the total selected. If a dropped folder is partly unreadable, the picker warns the person and lists what it can. No file starts selected. “Attach selected files” adds only the checked files to the draft. Cancel and Escape leave the draft alone. The folder path stays on the computer. Each document has a row under the pictures with a file icon, name, size and Remove button. The list scrolls after three rows, or two when the box also holds pictures and a warning. A notice explains that quitting clears the draft and its attachments. It appears even while files wait or photos load and stays until the last file leaves the draft. Sent documents appear above the message. Each shows a file icon, the name, the PDF or DOCX extension when present, and the original size. The eye opens the extracted text below the name. A crossed-out eye hides it again. A filename typed in the message stays plain text. Long text scrolls inside the preview. Copy text copies the whole preview. If the app does not recognise a saved attachment’s format, it shows the full name beside a file icon and says the agent cannot read that format. Long names wrap. Pictures attached by the paperclip, a paste or a drop stand above the box in one row of 64 px tiles, 8 px apart. The round button at a tile's top end corner removes the picture. Its whole 24 px square takes the click, including the corners. A press on the picture opens a dialog with its file name and the whole picture. Escape, Close or a press outside returns focus to that picture, even after a resize. When a click closes the preview, the browser stays hidden for another 500 ms so a second click cannot reach the form. When the pictures do not fit, the last tile shows how many more there are, such as "+3". A press reveals the rest in the same row and puts the focus on the first picture it revealed. Double-clicking the count leaves the revealed pictures in place and their previews closed. The row then scrolls sideways so a full draft leaves the feed room for a card's button. Over the box, a line in the danger colour says why a file was left out. Send waits while the app reads a file. If the file becomes unavailable, its name stays in the draft with Attach again and Remove. Send and Queue wait until the person replaces or removes each missing file. The file warning scrolls after two lines. While the app reads and prepares a picture, its tile shows the file name and “Preparing”. When a Remove button has focus, the row keeps that button in view. Remove drops just that photo. The next file keeps its place. While files are dragged over the box, its outline takes the accent colour and its ground sinks. The line under the box then says that what is written and attached goes to the AI provider. In the feed, a message's pictures stand over its bubble at the end side: one at its own shape and 192 px tall, several as a collage 320 px wide with 2 px between two pictures. A picture that is gone from the folder, or that could not be read, shows a mark and its name in its place. The owner has not seen the pictures' parts. Claude added them on 2026-12-09 (Questions 68).

The CVs and the posting watch add three things to the agent pane:

- The fit card lists the person's CVs as one choice, each with its language and title. The CV the agent proposes is chosen and marked "Proposed", and its reasons follow the list. Below them the card names the application's language, the posting's own until the person picks another in a list with a search box. Once the person has chosen, the card names the CV and the language.
- The CV fact names the CV and the version made for this job, such as "Frontend, v1".
- When the posting closes before the person applied, the application leaves "Working on", as a settled thread leaves Active in T3 Code, and opens from its row of the list. Its feed ends with the closing. The header shows "Posting closed" after the status, and offers no main action.

The browser pane, from the top:

1. **Tabs:** this application's tabs only, and a new-tab button.
2. **Toolbar:** back, forward, reload, the address with the domain in full ink and the path muted, then the driving mark, "Take control" or "Hand back", "Save this job" and, last, More, where T3 Code has it. More opens a menu. Its Find on page opens the page's find bar, and its Appearance gives the tab's pages the app's own look, Light or Dark. The first tab starts in the look Settings gives the browser's pages, and a tab a page opens starts in the look of the tab that opened it.
3. **Find on page**, a row of its own while it is open. Cmd+F on a Mac and Ctrl+F elsewhere open it when the focus is in the browser pane or in the page, as does "Find on page" in More. It is the feed's find bar over again: the same field, count, "Previous match", "Next match" and "Close find". It pushes the page down, since nothing can lie over a native view. The page's own marks show the matches, and the count reads "0/0" in `danger` when nothing matches. A search never counts as the person's act, so the agent keeps the tab, and a search asked for during one of the agent's acts waits for that act to end. Escape, "Close find", another page in the tab, whether it loads or the site swaps it in place, another tab and another application each close the bar and clear the marks. The focus then goes to More, or back to the page when the shortcut was pressed there. With no page open the shortcut opens Find in activity, and More leaves "Find on page" out.
4. **The page.** It is a native view (ARCHITECTURE §4), so nothing the app draws can lie over it. The command palette and application menu hide the native view while open and for half a second after a pointer press closes them, even across applications. More opens over a still picture. When More opens, the app takes a picture of the page, shows it where the page is and hides the native view. When the menu closes, the native view comes back and the picture is dropped. After a press of the pointer closed the menu, the picture holds the page's place for half a second more, the usual length of a double click, so its second press lands on the picture and not on the live page. The picture may show what the person typed, so it stays in the app's own page, only until the live page is back over it, and is written nowhere. The owner chose this on 2026-12-08. Any other menu and every tooltip of the browser's toolbar opens downward only as far as the toolbar, or toward the agent pane, and the sidebar shown over the panes at the smallest size stays within the width of the sidebar and the agent pane.

When the person sends a form and its page says the application arrived, the feed ends with a line that names the site and says the application moved to Applied, with "Move back to" and the status before. The Workspace stays open on it. When the page does not make that plain, the line says that a form was sent, that ApplyCalm can't tell whether the application arrived, and offers "Mark as applied". Only the last such line asks. The newest line is also read out as it comes, as the status changes by itself, and not when the application is opened. Once the application is sent, the ready card's button is quiet.

After the person marks it as applied, the application shows the CV that was sent, the answers given, the archived job description and the activity, and offers no action that would change them.

### A new application

"Add job" on Applications opens the Workspace with no application open, as T3 Code opens a new thread. The owner approved it on 2026-12-01.

- **Agent pane:** the header says "New application". The feed is empty. Above the message box, "Add a job" lists the three ways of PRD Journey B with their icons, then says that the agent first looks for the employer's own page and shows its address before it types anything. Under that, a muted line says that on a personal ChatGPT plan (Free, Plus or Pro) OpenAI may train its models on what Codex sends unless the person turns that off, over a small button with the `ExternalLink` icon, "ChatGPT data controls", which opens that page in the person's browser (PRD, principle 4). When the page cannot open, a line in the danger colour says so under the button. The same line and button stand at the top of Add CVs once the files are read, above the files, so a long list cannot push them out of sight. They are hidden while the page asks about another AI service set in the person's Codex settings, whose rules are not OpenAI's. On a preview page the button does nothing. The owner has not seen them. Claude added them on 2026-12-14 (Questions 68). The message box asks for a job link, or a company and role, and carries the same line under it as an open application's.
- **Browser:** one new tab, driven by the person. Back, forward, reload, "Save this job" and More are off. The address is a field the person types into. With no page open, the app draws "No page open" where the page will be, because the native view comes only with a page.
- No row of "Working on" is open.

### A first run

A new data folder opens on the set-up. Without it, before the person has an application or a profile, the app opens on the Workspace with no application open. The owner chose the Workspace and approved its pictures on 2026-12-01. Claude added the set-up on 2026-12-22, and the owner has not seen it.

- The set-up sits in the frame, under the title "Set up ApplyCalm". Its four steps stand in a numbered list at the start edge: Welcome, Your AI, Your CVs and Preferences. The person can press any of them. "Skip set-up" in the header goes to the Workspace, and on the first step the language stands beside it.
- Each step has a heading, one line under it, its content and its buttons at the start edge: the main action, then "Skip this step". The buttons stay at the foot of the view under a line while the content scrolls. The heading takes the focus when the step changes.
- Welcome says what ApplyCalm does in three lines, then what stays on the computer, what the AI gets and what the employer gets.
- Your AI shows one card a row. Programs on the computer come first, under "Use what you have", each with its status. "I have ChatGPT", "I have Claude" and "Start free" follow for the programs that are missing, and one of them says "Ready" once the person has signed in to it. One card is open at a time, with an accent border, and holds what to know, then the install, the sign-in and the model. The training note stands in the Codex card. The signed-in program opens by itself. The main action names it: "Use Claude Code". Once the person added a Codex account, the Codex card names the account in use, which its sign-in and its button keep.
- Your CVs is the import page inside the step. Preferences holds the language, the appearance and what applications ask about the person's work.
- Settings' General has "Open set-up", which shows the same steps with "Close set-up" in the header.

- "Working on" keeps its heading with no count, and one muted line under it: "Nothing in progress".
- The person menu shows a person icon in place of the initial and "You" in place of the name. It still holds the language and the appearance.
- Settings opens as a window over the page, as The frame says, on Providers. Its General section holds the language and the appearance, and in Arabic the digits, 0123 or ٠١٢٣, which every number and date of the app then takes. Under them an Activity part holds the level of detail, Simple or Detailed, then "Quiet applications" with "Move to Settled after", which offers Never, 7 days, 14 days and 30 days and starts on 7 days, then "While the agent works": Notifications, with Off, "Notifications only", Sound and "Notifications with sound", and "Keep the computer awake", with On and Off. They start on "Notifications only" and On. A line under Notifications says that they show only while ApplyCalm's window is not in front. Its Browser section holds "Pages in the browser" and the sites the person confirmed. "Pages in the browser" offers Light, Dark and "Same as the app", in the order of the appearance. A choice there goes to every tab at once and is the look the first tab starts in, and More's Appearance then changes one tab. A press on the choice already made changes nothing, so a tab keeps a look of its own until the choice changes. Claude added this choice on 2026-12-09 (Questions 68), and the owner approved its pictures in the window on 2026-12-14.
- A provider with its own tool has an Account row: its status, Sign in or Sign out, and Claude Code's kinds of account. While it signs in, the row names the site, shows the code to compare in heading size, and offers Open sign-in page, Copy sign-in link and Cancel sign-in. Copy sign-in link is an icon, and has its words when the page did not open, with the buttons under the text. A sign-in that ended says only how. The agent menu, the import and a run that ended signed out show the same sign-in in place.
- In the Codex status row, put Sign-in method after Sign in or Change account so the picker lines up with Model in both languages. Offer ChatGPT first. With API key selected, the button opens a masked field below the row. The key reads from left to right in both languages. Explain where Codex keeps it, what it replaces and how OpenAI bills usage. Offer Connect and Cancel sign-in (Question 71).
- Under the status row, a page signed in with ChatGPT has an Account row. It first says that Codex can give the account's email and plan, and that ApplyCalm shows them on this page only and saves neither. “Show email and plan” asks Codex and puts them in that row, and “Hide email and plan” takes them away, as signing out or in there does. An account that gives neither says so, and a check that failed says it could not read them. An API key has no such row. Once the person added an account, each Codex page has a Color row: seven round swatches and “No color”, with the name of the choice in words beside them. The colour is a dot after the account's name in the list of providers, a dot before it in the picker's accounts, where an account without one keeps the dot's room, a dot on the mark of the picker's button, and the ground of the account's initial in the picker's rail. The account's name always stands with it or names its button. Claude added both rows on 2026-12-23.
- A destination whose real screen is not built yet stays in the navigation and opens a page in the frame that says "This page is not built yet."

### The record of an application

An application that is not in progress opens from its row of the list. Its record shows beside the list, as in Linear's picture 4, and the list narrows to 400 px, or 360 px at the smallest size. A row of the narrowed list leaves out the location, so the company reads whole. The owner chose both on 2026-12-01. From the top:

1. **Header:** the role at 20 px and 500, then the company and the employer's site in the muted colour. Under them, the status word with its icon, which opens "Move to", and the facts as labelled chips: Route, Site, Salary and Location. The weight 600 stays with the role in the Workspace.
2. **CV sent** shows the file, the CV it came from and its version. When View record opens an active job, this section reads "CV for this job". Approving a CV does not submit the application.
3. **Answers given:** each question as the form asked it, and the answer as it was sent.
4. **Job description:** the copy kept when the job was saved, in its own language.
5. **Activity:** each event with its day: the job saved, the application sent, and each move to another status. A move to Applied that ApplyCalm made names the site that said the application arrived. Under the list, in the muted ink, one line says how long the person was active on the application, once that is a minute or more.

A section with nothing in it is left out, so an application in the Inbox shows only its job description and its activity. The record offers no action that would change what was sent.

When the posting closed before the person applied, the header shows "Posting closed" after the status. Activity lists the day the posting closed, whether the person had applied or not.

### The CVs page

The CVs page lists the person's CVs beside the open one, as the Applications list sits beside a record, and opens on the CV used last. "Add CV", with the `Plus` icon, is its main action, in the page header. From the top:

1. **A row of the list:** the CV's name on line 1, with when it was last used at its end, or "Not used yet" for a CV no application has used, as the owner chose on 2026-12-02. Line 2, in the muted colour: its language and its title.
2. **Header of the open CV:** its name at 20 px and 500, then its title in the muted colour, and the facts as labelled chips: Language, Template and Last used, which also says "Not used yet".
3. **Entries:** the profile entries it shows, in its order, each a link to the entry in My profile. A muted line under them says that jobs print before education and other entries.
4. **Preview:** the CV as it prints, on a sheet in the `paper` colour, in the CV's own language and direction. Since 2026-12-02, by the owner's choice, the sheet is a picture of the print template, so the person sees the CV they send.

Edit, with the `Pencil` icon, sits at the end of the open CV's header and opens a form for that CV: Name, Title, Summary, Language, its entries and its skills, with Save CV at the foot. An entry's row and a skill's row carry a grip to drag and Move up and Move down, and an entry's row also has Remove. Add entry is a list with a search box over the entries the CV does not show yet, and an entry kept out of CVs is not offered. A skill comes from an entry, so the form orders skills and adds none. Muted lines say that jobs print before education and other entries, that the language sets the direction and the headings and translates no words, and that an application that already has its CV file keeps that file. Claude drew the form on 2026-12-23 and its pictures wait for the owner.

Remove CV sits at the foot of that form, at the end opposite Save CV, and asks in the dialog My profile uses. The dialog names the CV and says that applications that already use it keep it and its file, that its entries stay in My profile, and that an application whose fit still waits for a review asks for another CV. Removing the CV leads back to the list. A fit card that waits on a removed CV says so in place of its reasons, and Tailor and fill waits until the person picks another. With no CV left, the card has Add CV instead of the list. Claude drew these on 2026-12-23 and their pictures wait for the owner.

With no CV yet, the page shows a short line on what a CV is here and Add CVs, as My profile's empty state does. The owner chose it on 2026-12-02 and approved its pictures the same day, with those of a CV not used yet and of the sheet as a picture.

While the agent sorts the files on Add CVs, a quiet Stop, with the `Square` icon, sits at the end of the line that says so, as Add files sits beside the line before Read my CVs. Stop ends the run and goes back to the files with nothing kept, as the owner chose on 2026-12-07.

### My profile

My profile holds the facts every CV line cites. Each job, entry, study and certification has Edit, which opens its form. A job's row also has Add entry, and Education and Certifications each have Add at the end of their heading. When an import kept lines or skills on a job itself, they show as the job's first row, "Your work as" and the role, like an entry. Its Edit opens a form for those lines and the job's skills, with no name and no Remove, as the owner chose on 2026-12-07. Each line of an entry or a job is a paragraph of its own, a small gap from the next and with no marker, so a line that wraps stays together. The owner chose this on 2026-12-08. What an import saved at a company with no job shows under Other experience. A study may lack either year, and a certification shows one year. Remove sits at the foot of a row's form, at the end opposite Save. It asks in a dialog that names what goes, with a job's entries, and the CVs that lose it, with Keep and Remove. The page behind the dialog is dimmed and inert, and a removal cannot be undone. The owner chose these on 2026-12-02 and approved their pictures the same day.

Save on an entry's form asks in the same dialog when the person unticked its use in CVs and a saved CV shows it. The dialog names the CVs that will no longer show the entry and says that they do not get it back by themselves, with Cancel and Take out and save. Cancel saves nothing and leaves the form as it was. The owner chose on 2026-12-07 that the app asks first, and on 2026-12-08 that the entry does not go back into those CVs when the agent may use it again. The dialog was drawn on 2026-12-08, and its pictures wait for the owner.

What you look for sits under the contact facts once those exist: the roles, the places, remote work and the salary range, each with its name and only when it has a value. Its Edit opens a form of its own. Roles and places take one to a line, remote work is a tick box, and a salary needs its currency and says whether it is for a year or a month. Either end of the range may stay empty. Its pictures wait for the owner.

### Actions of the working screen

| Action                                                  | Control                                                                                                                                                                                                                                                                         | Where                                    |
| :------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :--------------------------------------- |
| Confirm the employer's site                             | "This is the employer's site" and "Not this site" buttons                                                                                                                                                                                                                       | Site card                                |
| Answer for a job board's form                           | "Fill it for me" and "I'll apply myself" buttons                                                                                                                                                                                                                                | Site card                                |
| Answer for a form taken from another site               | "Fill it for me" and "I'll fill it myself" buttons                                                                                                                                                                                                                              | Site card                                |
| Prepare the application                                 | "Tailor and fill", the main action, and "Skip"                                                                                                                                                                                                                                  | Fit card                                 |
| Keep or drop one CV change                              | A switch on each change                                                                                                                                                                                                                                                         | CV changes                               |
| Ask for another version of a CV change                  | A comment button on each change, then "Send comments", the main action once a comment is written                                                                                                                                                                                | CV changes                               |
| Approve the CV                                          | "Approve CV", the main action                                                                                                                                                                                                                                                   | CV changes                               |
| Answer a question                                       | A text box holding the draft, "Send answer", or a button for each option of the form's list, and a "Save for later applications" check box. A draft translated from a saved answer shows that answer above it                                                                   | Question card                            |
| Take the browser from the agent, or give it back        | "Take control" or "Hand back"                                                                                                                                                                                                                                                   | Browser toolbar, beside the driving mark |
| Send a form ApplyCalm held                              | "Send it", which sends that form once                                                                                                                                                                                                                                           | Held-form card                           |
| Stop the agent                                          | The round Stop button, which takes the send button's place while the agent works and the message box is empty                                                                                                                                                                   | Message box                              |
| Write to the agent                                      | The message box, then its send button or Enter                                                                                                                                                                                                                                  | Agent pane, at the bottom                |
| Go to a place in the feed where you spoke or were asked | A strip of the turn rail, or its "Previous turn" and "Next turn"                                                                                                                                                                                                                | At the feed's start edge                 |
| Find words in the feed                                  | Cmd+F or Ctrl+F, then the bar's field, "Previous match", "Next match" and "Close find"                                                                                                                                                                                          | Over the feed's top                      |
| Find words on the page                                  | Cmd+F or Ctrl+F with the focus in the browser pane, or "Find on page" in More, then the bar's field, "Previous match", "Next match" and "Close find"                                                                                                                            | Under the browser's toolbar              |
| Go to the feed's newest entry                           | "Scroll to end", which shows once the feed is read back from its end                                                                                                                                                                                                            | Over the feed's foot                     |
| Review the filled form                                  | "Review the form", the main action once the form is ready. It brings the form's tab back on show and moves the keys into its page                                                                                                                                               | Ready-to-submit card                     |
| Record that it was sent                                 | "Mark as applied", a plain button while the form waits, for after the person presses Submit. On any site the application moves by itself once the page says it arrived. While that is not plain, the button stands on the feed's line about the sent form and leaves the header | Header                                   |
| Change the status                                       | "Move to", a menu of every status                                                                                                                                                                                                                                               | Header                                   |
| Browse                                                  | Back, forward, reload, the address box, a new tab, closing a tab                                                                                                                                                                                                                | Browser                                  |
| Save a job seen while browsing                          | "Save this job"                                                                                                                                                                                                                                                                 | Browser toolbar                          |
| Open another application                                | A row of "Working on"                                                                                                                                                                                                                                                           | Sidebar                                  |

The header holds at most one main action: the one the application's state asks for. A step that waits on a card is taken on that card only, as T3 Code keeps a pending approval's buttons on its row of the timeline and none in its header. So the header holds no main action while the site, the fit card or the CV changes wait, nor while a ready form waits on Review the form, and a step never has two main buttons. A question is the one exception: the header's main action is "Go to question", which takes the person to the card's answer. Claude chose this on 2026-12-15 by Question 68 (gap review of 2026-12-13, finding 5). The person presses Submit in the employer's own form, and no control in ApplyCalm submits but Send it, which sends once a form the page itself sent with no press of the person's, as the owner chose on 2026-12-04 (ARCHITECTURE §4.4).

### Navigation

| Destination   | Icon (lucide)       | Label         | Arabic label, a draft for the owner's review |
| :------------ | :------------------ | :------------ | :------------------------------------------- |
| Applications  | `BriefcaseBusiness` | Applications  | الطلبات                                      |
| Workspace     | `AppWindow`         | Workspace     | مساحة العمل                                  |
| My profile    | `UserRound`         | My profile    | ملفي الشخصي                                  |
| CVs           | `FileText`          | CVs           | السير الذاتية                                |
| Saved answers | `MessagesSquare`    | Saved answers | الإجابات المحفوظة                             |
| Settings      | `Settings`          | Settings      | الإعدادات                                     |

"Add job", with the `Plus` icon, is the main action of the Applications page. It sits in the page header, never among the destinations.

### Colours

Each colour is a token with a light and a dark value. Text meets 4.5 to 1 and the borders of controls 3 to 1, measured on the colours they sit on.

| Token         | Light     | Dark      | Used for                                     |
| :------------ | :-------- | :-------- | :------------------------------------------- |
| `surface`     | `#f7f6f2` | `#161616` | The page and the panes                       |
| `sunken`      | `#efede7` | `#111111` | The sidebar                                  |
| `raised`      | `#fbfaf7` | `#1c1c1c` | Cards, menus, the message box                |
| `paper`       | `#fffdf8` | `#20201e` | The printed CV page                          |
| `ink`         | `#1d1c1a` | `#ededeb` | Text                                         |
| `ink-muted`   | `#5c5952` | `#a6a49f` | Second lines, times, labels                  |
| `line`        | `#dedad1` | `#2e2e2e` | Hairlines between panes and rows             |
| `line-strong` | `#8c877c` | `#6e6e6e` | Borders of controls                          |
| `accent`      | `#2b4a78` | `#93b2e0` | The main action, the current item, links     |
| `accent-soft` | `#e4e9f1` | `#1f2733` | The fill of the current choice               |
| `accent-ink`  | `#1f3557` | `#c9d8ef` | Text on `accent-soft`                        |
| `attention`   | `#875400` | `#e0b45c` | The icon of Needs you, a match of find       |
| `success`     | `#2f6b45` | `#7fc79a` | The icon of Applied and Offer, an added line |
| `danger`      | `#a3291f` | `#e88a7a` | Errors, a removed line                       |

Seven more tokens tell one Codex account from another, and the person picks which. In light and dark they are `account-blue` `#2f5fa8` and `#8db4ee`, `account-teal` `#0f6b6b` and `#6cc7c2`, `account-green` `#3c6e28` and `#9ccb7c`, `account-amber` `#8a5a00` and `#e3b65a`, `account-red` `#a8322a` and `#f0958a`, `account-pink` `#a12f6e` and `#ee97c4`, and `account-purple` `#6b44a6` and `#bda0ee`. Text on them takes `on-accent`.

Every large dark area has its red, green and blue within 5 of each other. The accent is ink blue, flat, with no gradient and no glow. A status is always a word with its icon, and colour only adds to them.

### Type

- **Typeface:** IBM Plex Sans for Latin and IBM Plex Sans Arabic for Arabic, installed from `@fontsource/ibm-plex-sans` and `@fontsource/ibm-plex-sans-arabic` 5.3.0, as the owner chose on 2026-12-01. No page loads a typeface from another site.
- **Weights:** 400 and 500. 600 only for the role in an open application's header.
- **Sizes:** 12 px for counts and times beside other text, 13 px for second lines and labels, 14 px for body text, 16 px for a section's heading and a page's title, 20 px for the role in an open application. A page's title is never a headline.
- **Line height:** 1.5, and 1.6 for Arabic.
- **Figures:** tabular wherever they line up, such as times and counts. A date, a time and a number are shown in the language's own form.

### Corners, spacing and density

- Corners: 4 px on chips, 6 px on controls and rows, 10 px on cards and menus, 14 px on the message box and the printed page. The message box's send, queue and Stop buttons and "Scroll to end" are fully round.
- Spacing on a 4 px grid. Space inside a group is smaller than space between groups.
- Heights: 32 px for a sidebar item, 36 px for a button, 40 px for the browser's toolbar, 52 px for a row in the sidebar, 56 px for a row in the Applications list.
- Panes are divided by a `line` hairline, never by a shadow. Only menus and the sidebar shown over the panes cast a soft neutral shadow.

### The frame

Every page sits in the same frame:

- **Product name:** at the top of the sidebar, the Folded Folio mark and "ApplyCalm", and at the row's end the button that hides the sidebar, with the `PanelLeftClose` icon.
- **Sidebar search** sits below the product name in a 32 px field. It searches all applications, even when the Applications page has a filter (Question 117). Both fields accept up to 200 characters. A query replaces Working on with one list, most recently changed first. Each row shows the role and time, with the company below when known. It opens the same page as the corresponding application and keeps the query. The open result has the `accent-soft` fill. Applied, interview, offer and archived roles use regular `ink-muted` text until hover. The same applies to postings that closed before submission. An empty result and a failed search have separate messages. Clear returns focus to the field. Escape in the field or on Clear empties the query before it closes an overlay sidebar. During text composition, the input method handles Escape.
- **Navigation:** the six destinations, each with its icon and label. The current one has the `accent-soft` fill and `accent-ink` text, and no other item does.
- **Working on:** under the navigation, pinned jobs come first and snoozed jobs last. Their rows show a pin or clock. A snoozed job keeps its pin, and its row shows the day it comes back in place of its last change. A 6 px `accent` dot before the role marks a job that came to wait on the person since they last had it open, and a pointer on it says "Unread". "Mark as unread" in the row's menu, as in T3 Code's, puts it back. Opening the job takes the dot away. The list hides its scrollbar. At each edge with rows out of view, the last 12 px fade, or less when fewer pixels are hidden. The fades disappear while a row has keyboard focus.
- **Settled:** under Working on, a heading with its count that folds and unfolds its rows. It starts folded and keeps the state the person left. It holds applications settled by hand or after days without activity, and postings that closed before submission. Its rows look like the search's quiet rows, scroll apart from Working on and take up to half of the sidebar. With nothing settled, the heading is gone. The Applications page lists the same ones last, under Settled.
- **Job rows** in Working on and search are 32 px tall for one line and 44 px for two. Hover or keyboard focus replaces the time with a menu button. Right-click, Shift+F10 and the Context Menu key open the same menu. An active job offers Find in activity, Open application and View record. A result that was sent or archived opens its record. One resting in Settled while still at work opens the Workspace. The menu also offers Pin or Unpin, "Move to Settled" or "Move back to Working on", Snooze or Unsnooze, "Mark as unread" in Working on, Archive unless already archived, and "Delete…" last, in the danger colour. In a window 640 px tall the whole menu shows from any row. Snooze opens its own list in the menu's place: each of the next 60 days in order, all at nine in the morning, with "Tomorrow" and "In a week" in their places. A list that hides rows past an edge fades there, as Working on does. Neither a settled row nor the record of an application resting in Settled offers a snooze. Archive asks for confirmation and warns that it stops an active run. Delete, also on the record, asks with a list of what is removed and what stays, and "This cannot be undone." stands on its own line at the end.
- **The person's menu:** at the bottom of the sidebar, the person's initial and first name. It opens a menu that holds the language (English, العربية) and the appearance (Light, Dark, Follow the system), each showing the current choice.
- **Page header:** the sidebar button while the sidebar is hidden, the page's title, and at the end the page's one main action, such as "Add job" on Applications. A form's Save sits under its last field instead, at the start edge, as the owner chose on 2026-12-01.

Settings is the one screen drawn another way, as T3 Code draws it: a window over the page that opened it, at most 1280 by 960 px, with the sheet's corners and shadow. The page behind fades and blurs, and Close, Escape or a press beside the window goes back to it. The window's list of sections sits at its start edge, as the sidebar does, and the section's name and Close sit in a bar beside it. An error nothing caught shows above that bar. The owner chose this on 2026-12-14 (Question 81) and approved its pictures the same day.

### The two moments and the signature

- **The CV changes:** a sheet in the `paper` colour, set like the printed CV, with a soft shadow, the one place where depth is drawn. An added line is underlined in `success`, and a removed line is struck through in `danger`. When the person drops a change, a line it would have added turns `ink-muted` and is struck through: the line of a dropped addition, and the new line of a dropped rewrite. A line that stays in the CV reads plain: the line of a dropped removal, and the old line of a dropped rewrite. The owner chose this on 2026-12-08. Each changed line has a margin mark in `accent` that names the profile entry it comes from, and the switch to keep or drop it. Beside the switch, a comment button opens a box under the line. It takes T3 Code's keys for a comment on a diff: Cmd or Ctrl with Enter finishes the comment, and Escape closes the box. A finished comment stands under its line on a `sunken` ground, with "Not sent yet" in `ink-muted`, until the person deletes or sends it. In the thread, the person's message shows each line they commented on as a quote, in `ink-muted` at the small size with a `line-strong` border at its start, and their comment under it. "Send comments" is the main action once there is one, and Approve CV is then a quiet button. While the agent works on the comments, the card says so and shows each change as kept or dropped, with no switch and no action. The agent's new changes then replace the card. When that turn stops or fails first, the card waits as it did before, and a muted line over Approve CV says that the agent has not answered the comments and which button sends them again.
- **The Ready-to-submit card:** a card in `raised` with a folded corner, from the logo, holding what was filled, a picture of the form, and "Review the form".
- **The driving mark:** a pill on the browser's toolbar. While the agent drives, it reads "Agent is filling" with the `PenLine` icon. While the person drives, it reads "You have control" with the `Hand` icon. It appears nowhere else.

## The approved design

The owner approved the design brief above in step 6 on 2026-12-01, as the preview pages draw it. Step 7 keeps it in three places.

- **The pictures.** `docs/design/approved/` holds the 208 pictures of the preview pages, in English and Arabic, light and dark, at the usual and the smallest size, as lossless WebP. Its README says how they are named. When the owner approves a change, its pictures are replaced. The question card's answer label is in ink, as in every form, by the owner's choice on 2026-12-01. The CVs page, the fit card's choice of CV and the "Posting closed" mark joined them when the owner approved them the same day. On 2026-12-02 the owner approved My profile's empty state, its contact facts, new-job and new-entry forms, and the sidebar's roomier Working on rows.
- **The tokens.** `packages/ui/src/styles.css` holds every colour with its light and its dark value, the corners, the five sizes of type, the widths of the panes, the breakpoint and the shadows. It is the one file where a raw value may be written, and it must agree with the tables above. Rule 25's check refuses a colour or a pixel value anywhere else in a screen ([CHECKS.md](./CHECKS.md)).
- **The frame and the parts.** `packages/ui/src` holds the frame (the sidebar, the person's menu, the page header and the sidebar button) and the parts every screen is built from: the buttons, the text field, the check box, the choice group, the icon and the text parts. They take every word and every item from the app, so the package has no message file and no data of its own.

Each preview page stays until the real screen that replaces it is built.

The measured pass compares each picture it takes with the approved one and fails on any change ([CHECKS.md](./CHECKS.md)). A change to a screen therefore fails the pass until the owner approves its new pictures.
