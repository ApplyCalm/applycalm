# Your data in ApplyCalm

ApplyCalm keeps your data on your computer. It needs no server and no account. A server of ours is optional. It passes [notifications to your phone](#notifications-while-the-phone-app-is-closed), [connects your phone or another computer of yours from other networks](#connecting-your-phone-away-from-home) or takes [counts of use](#counts-of-use), each only once you turn that on. Cloudflare stands [in front of it](#cloudflare-in-front-of-our-server). A developer can have it send traces to a collector of their own, as [Traces for developers](#traces-for-developers) says. This page says what it keeps, what leaves your computer and how to delete it all.

## What is kept, and where

Everything is in one folder.

| System  | Folder                                    |
| :------ | :---------------------------------------- |
| macOS   | `~/Library/Application Support/ApplyCalm` |
| Windows | `%APPDATA%\ApplyCalm`                     |
| Linux   | `~/.config/ApplyCalm`                     |

On Linux, if you set `XDG_CONFIG_HOME`, the folder is `$XDG_CONFIG_HOME/ApplyCalm` instead.

The folder holds:

- your profile, CVs, saved answers, applications and messages, with the files you attached
- the drafts you save in an application. Your AI provider gets one only after you put it back in the message box and send it, and deleting the application deletes them
- the questions you asked in an application's side chat, and their answers. A copy you make of your data holds them, and deleting the side chat or the application deletes them from this computer. A phone you allowed gets none of them
- the PDF or Word file each CV came from, unchanged
- a copy of each job description, and the tailored CV and answers you used for it, with a copy of your own CV file if you sent that one. A copy you make to try another CV for the same job has its own tailored CV and answers. ApplyCalm makes its PDF anew and copies no CV file to it
- when an application goes on by itself after a usage limit, if you asked for that, whether that ended early, and what your AI tool said as it reached the limit
- the day of each follow-up reminder. Its notification names no company or role
- while you build a CV with the agent, the text of the pages you had read, the questions, your answers and what the agent found. They go once you finish that CV or press **Start again**
- what you look for in each search on **Find jobs**, the pages the web search listed for it and those you opened yourself, the jobs it found with their words, addresses and how each fits, the jobs you said no to, when you last saw the list, and the sites whose lists you let the AI read. Deleting the job search deletes its jobs, and the question before it says so
- the CV you chose for each job you started from that list, and whether the agent may adjust it. Deleting the application deletes it
- the employers you follow, the words you limit them by, the title and place of each job on their public lists, and what those lists say of each new job, with which ones you started
- the jobs on Greenhouse, Lever and Ashby you said no to or dismissed, by the employer's name there and the job's number. This stays when you delete the search or stop following the employer, so ApplyCalm doesn't show you the job as new again. **Undo** deletes it
- the steps the agent took on each application, by name, without what it typed
- when Codex, Claude Code, OpenCode, Antigravity, Grok Build, Kiro or Pi runs with your own setup, that it asked for your permission, what kind of request it was, the name of your own tool that asked, where the request gives it, and how it ended. ApplyCalm writes the command, the file names, the text it wants to change and your answers to no file. A question that Codex marks as secret, such as one for a password, is refused and never shown
- when you choose **Ask before each step**, that choice, that the agent asked about steps in the page and how each request ended. The record of the request holds neither the field, the value nor the file. The application's history still keeps the name of each file the agent attached and the field it went in, as in the other mode
- when you let the agent look at your other applications, that choice, which applications it looked at in which one, and the company and role of a job it suggested with how you answered. Once you add the job, the record names it by its number alone. The record holds no answer it read. For a message the agent wrote for another application, it keeps which application that is and how you answered. Once you send the message, it is kept there with your own
- pictures of forms as the agent handed them to you, which can show what was typed
- when you turn on **Record the agent's work**, pictures of an application's tab, taken while the agent worked in it. They can show what the agent typed. Read more under [Recordings](#recordings)
- files you downloaded in the built-in browser
- the built-in browser's own data, such as cookies and sign-ins, in a folder for each browser profile
- your settings, and the sign-ins of Codex accounts you added beside your main one
- what you set for each AI tool and each account you added under **Settings**, then **Providers**: its name and color, the path of its program, its folder, its launch arguments, its variables and the models you typed. The value of a locked variable is in a file of its own, `provider-secrets.json`, encrypted with a key your system keeps, and ApplyCalm never shows it again. An unlocked value is plain text. A copy you make with **Export workspace** holds none of these
- what the last check of each AI tool said, so that Settings and the agent menu show it at once: whether the tool was found, where its program is, its version, whether it was signed in and how, and the models it listed. The file, `provider-status.json`, holds no key, email or plan. A check replaces what it held about that tool
- once you let agents outside ApplyCalm suggest jobs, that choice, the port, the key those agents use, and for each job they suggested a number, how you answered and which application it became. The company, the role and the link are kept only as a code made with the key, which tells the same job when it comes again. Copies you export have none of this. A job you added is an application like any other, so your workspace and the copies you export hold it, with a note that an agent outside ApplyCalm suggested it
- how much your AI tools said they used: the time, the tool, the account's place in ApplyCalm, the model, the application and the numbers, such as tokens. It holds no message, answer, page text, key or email. Counts are deleted after 3 months (92 days) unless you choose another time in **Settings**, under Usage. A shorter time there deletes the older ones once you confirm it, and **Delete all counts** removes them all at once and stops counting a run still under way. If you delete an application, its counts stay without saying which one it was. A copy you make of your data holds the counts kept at that moment. The prices you set for models are kept until you remove them
- the phones and computers you allowed to connect, by the name each gave, its public key and when it last connected, and the key that they know this computer by
- once you open [another computer's applications](#when-another-computer-of-yours-connects) here, the key this computer has for that one, the other computer's key, name and addresses, and the keys by which the two find each other at ApplyCalm's server if you turned on **Away from home** there
- the whole workspace you had before each time you restored a copy, in Settings or when ApplyCalm could not start, in a folder whose name starts with `workspace-before-restore`, and a restored one the app could not open, in `workspace-restore-failed`
- the whole damaged workspace, if ApplyCalm could not read it and you started with an empty one, in a folder whose name starts with `workspace-damaged`. Your settings and the sign-ins of the built-in browser stay in use
- a log of errors, which can hold some of your data

Settings can also show the email and plan of your ChatGPT account. ApplyCalm asks Codex for them only after you press “Show email and plan” on that account's page, and asks you again after you sign out or sign in there. Hiding them, or signing out or in, counts for every account in ApplyCalm that uses the same sign-in. It holds them in memory while the app is open and writes them to no file.

The usage limits in Settings come from what your AI tool says while the agent works. ApplyCalm asks no one for them, holds them in memory while the app is open and writes them to no file. The Usage page shows the same limits. ApplyCalm forgets an account's limits when you sign in or out there. It keeps the time you last did that, for each tool and each Codex account, in its settings file, so that a limit of an earlier account counts no more. ApplyCalm also checks when Codex's sign-in file last changed, before an application goes on by itself and when it looks for an account at its limit. It does not open the file for this.

On macOS and Linux, other users of the computer cannot open the folder. On Windows, it sits inside your own user folder. Apart from locked variables, ApplyCalm does not encrypt the files, so a program that runs as you can read them. Turning on your system's disk encryption protects them if the computer is lost.

Windows encrypts the browser's cookies with a key tied to your Windows account. A signed Mac build keeps such a key in your keychain. An unsigned Mac build and the Linux build do not encrypt them. Once you have used a signed build on a Mac, an unsigned one refuses to open, because it would delete your sign-ins.

Every Mac build keeps the key for locked variables in your keychain. An unsigned build can make your Mac ask for your password when it needs that key, and again after an update. If you say no, the tool doesn't start, and you can type the value again. A Linux desktop without a key store can't keep a locked variable, and ApplyCalm says so.

You can add browser profiles under **Settings**, then **Browser**, to stay signed in to one site with two accounts. ApplyCalm keeps the cookies and sign-ins of each apart. A site can still tell that both come from your internet address. Your AI provider is never told which profile an application is in, though the agent reads the pages open in it. **Clear data** beside a profile lists the sites that saved cookies there, then closes its open pages and deletes its cookies, its sign-ins and everything else sites kept there, such as drafts. **Remove** does the same and takes the profile away too. Your accounts on those sites stay. The profile ApplyCalm starts with can be cleared, but not removed.

## What goes to your AI provider

The agent runs on the AI provider you choose, such as OpenAI or Anthropic. What the agent reads goes to that provider, under the provider's own terms.

- When you import CVs, their text.
- When you build a CV with the agent and press **Make my CV from this**, the main text of each page you had ApplyCalm read, such as your LinkedIn profile. ApplyCalm keeps the text of a page only when you press **Read this page** and said on a card that the page is yours. At the press, before the card, it looks on your computer whether the page asks for a password, and keeps and sends nothing of that. It presses and opens nothing there. It leaves out the page's bars, side columns, chats and links, but a site can write other people's names or a message in the middle of your page. It refuses pages whose address says they hold messages, contacts, searches or an account. An address can't always tell, so look at the page before you press. When you press **Add these to my CV** or **Make my CV from these**, the questions and your answers go, with the employers, titles and dates of your jobs, but not of those you keep out of your CVs. When you press **Ask me**, the new CV's title, summary and entries go, without your name and contact details.
- When you look for a job by company and role, those words, which the provider also uses to search the web. With OpenCode, the search goes to another company, TinyFish, which gets those words too. While it searches, the AI may open a site it chose, and that site can then see the words of the search.
- When you press the arrow on **Find jobs**, what you look for there, as the tags and your words show it. The provider also uses it to search the web. Tags filled in from your job preferences, such as your pay, go along unless you take them off. Nothing else of your profile does. With OpenCode, the search goes to TinyFish, which gets those words too. While it searches, the AI may open a site it chose, and that site can then see the words of the search. ApplyCalm's own browser opens none of the pages found until you press **Read its jobs** or **Open**.
- When you press **Compare** in the question about the employers you follow, the titles, places and descriptions of the new jobs of those you tick, with what you look for. ApplyCalm has them from the public lists already, so it opens no page for them. They are then compared with your profile, as the next line says of a list. When you had ApplyCalm read a page into that list, **Compare** opens and reads the page again too, as **Look again** does in the next line.
- When you press **Find jobs here** or **Read its jobs**, the words of the list on that page, with what you look for. When you press **Look again**, the same for each page that search was read from before. ApplyCalm opens those pages one after another. The first one opens before it asks for your yes to its site, so that site can see you come, with your sign-in there. Nothing on it goes to the AI before your yes. ApplyCalm reads each list until the last job on the page is one you have seen. When a new job stands below one you have seen, it reads on, for at most 40 more parts of that list. A page can also send itself to another address, such as a sign-in. ApplyCalm then looks only for a password field there, on this computer. ApplyCalm presses the list's "Next page" or "Load more" by itself and sends the words of those parts too, until it has 40 new jobs, the list ends or you use the page. It sends each of those pages whole, so the last one can hold more jobs than the list then shows. ApplyCalm leaves out the page's bars, side columns, chats and links, but a site can write your name or a message in the middle of its list. The jobs then go with your work history, skills, headline, languages, place, right to work, notice period and job preferences, and with the title, summary and language of each of your CVs, so the AI can compare them. Your name, your contact details, your links, the names of your CVs and what you keep out of CVs stay out. ApplyCalm asks once for each site before it reads a list there, and you can take that back in **Settings**, **Browser**. It refuses a page whose address says it holds messages, people or your account, and a page that asks for a password. An address can't always tell, so look at the page before you press.
- When it works on an application, the pages it reads in that application's tab, your profile, your CVs, your saved answers, and what you write or attach.
- When your message mentions another of your applications, its company, its role, its status, and the answers you saved for any form to questions it asked. No other part of that application goes with the mention. When it mentions an entry of your profile, that entry in full. ApplyCalm reads both each time the agent starts work, until you start fresh with /clear or go back to before that message with “Edit from here”, so a change you made meanwhile counts, and a removed entry is not sent. It leaves out an answer or an entry that looks like an ID, a date of birth, bank details or a password. One such line keeps a whole entry back. While the site is not confirmed, or once you take it back, nothing you mentioned is sent.
- If you pick a fallback agent in **Settings**, a new application goes to its provider while your usual agent is at its usage limit. The page names that provider before you send. An application you already started goes to it only when you press **Continue with** that agent there. If that starts a search for the job with OpenCode, the page also names TinyFish first, the web search service that gets the company and role. There is no fallback agent until you pick one.
- When you tailor a CV with two models, the job and that CV go to both of their providers, or through both accounts when they have the same one. Before you start, the dialog names each provider. For Codex it names the account instead, with OpenAI as an example, as the account decides which provider gets them.
- When a helper works for the agent, or one you asked with "@" and a model, its task, the application's details and answers, the latest messages between you and the agent, and what it reads of your profile. Answers that look like an ID, a date of birth, bank details or a password are left out. For a form on a site, your answers and your CV go once you confirmed that site, and to no helper that starts after you take it back. It may run on another provider than your agent. ApplyCalm names that provider and waits for your yes before the first helper on it in an application. For Codex the yes is for the place its settings send to, so ApplyCalm names it and asks again when it changes. Sending a message with a model picked is that yes.
- When you ask something in the side chat, your question, the earlier ones there with their answers, the application's details and answers, and the latest messages between you and the agent. The job description, your CV and your saved answers go along too. For a form on a site they go once you confirmed that site, and no longer after you take it back. For a job you apply to by email, or that is only on a job board, there is no site to confirm, so they go as soon as the agent has read the job. It can read your profile too. Answers that look like an ID, a date of birth, bank details or a password are left out. It goes to the application's own provider, or to the one whose model you name with "@", which ApplyCalm shows before you send. All of the above then goes to that provider. The agent that fills the form gets none of it.

ApplyCalm can also let the agent look at your other applications. This is off until you turn on “Let the agent look at your other applications” in **Settings**, under General. The agent can then ask for this while it works on one application, and what it reads goes to the provider it runs on:

- the company, the role, the status, whether the posting is closed, and the days you saved, sent and last changed each of the others, up to 10 applications at a time
- whether the agent works on one of them now, or whether it waits for its turn or for you
- the questions of one of them with the answers you gave on question cards, up to 30 at a time
- which of the others hold the words it searches for in their company, their role or a question you answered there

It does not get your messages, files, drafts, sign-ins, notes, your own name for an application, the job description itself or what is in a form. A link in an answer loses the part after “?” or “#”. ApplyCalm leaves out an answer when its question or its words name an ID, a date of birth, bank details, a password, a code or a file on your computer, or when it cannot tell your words from the end of a link. It finds those by their words, so it can miss one. An application you delete, or the setting you turn off, counts at once, also for a look that is under way. The feed names each application the agent looked at. Once it looked, ApplyCalm asks you before each step the agent takes in a page, until its current work ends. A helper, a CV import, a job search and a run with your own setup never get this.

With the same setting on, the agent can suggest a new application. Nothing is added until you say yes on its card. When you add one with a link, ApplyCalm asks that address whether the job is still open when you open the application and once a day, as for any other. The agent starts on it only when you open it and press Continue.

The agent can also write a message to the agent of another application. You see the application and the whole message on a card, and nothing is sent until you say yes. Then it goes to the provider that application runs on, marked as written by another agent, and the agent there can start working. It stays in that application until you delete the application.

The agent can also suggest a copy of its own application to try another CV, or using a copy's CV in the original. Neither happens before you say yes on its card. A copy is an application like any other, holds your answers too and stays until you delete it. The record keeps that the agent suggested it, how you answered and which application it was about.

The page text the agent gets leaves out what is in a field for a government ID, a date of birth, bank details or a password. Only you fill those fields. ApplyCalm recognizes such a field by its type and its words, so look at the form yourself too.

The agent does not read your profile while it is still looking for the application page. It types only into sites you confirmed.

Your AI tool has its own folder and may keep a record of its own. ApplyCalm asks Codex, Claude Code and Pi to keep none. OpenCode keeps sessions in its database, which ApplyCalm deletes after use, and one can remain after a crash.

An advanced setting runs Codex, Claude Code, OpenCode, Antigravity, Grok Build, Kiro or Pi with your own setup, tools and skills. Those tools can then read and send whatever you let them. Claude Code runs what it or your settings for it already allow without asking you. OpenCode asks you only where a permission rule in its settings says so. Antigravity asks you before every command, file change and tool of yours. Grok Build does too, but it reads your files and searches the web without asking, and it runs your hooks by itself. Kiro asks you where neither it nor your permission rules for it already allow the step, and it runs your hooks by itself. Pi asks you before every command, file change and tool of yours, but it reads your files without asking, and your extensions run inside it by themselves. Your extensions, your servers on this computer and the commands you allow can also read the API key Pi works with. When the AI or one of your tools asks you something first, your answer goes to it, and what it learns goes to its AI provider. If your Claude Code, OpenCode, Grok Build or Pi settings name another AI service, the text goes to that one. For its own turns ApplyCalm switches off OpenCode's sharing, the memory OpenCode shares between your projects, and the memory of Grok Build and Kiro.

Launch arguments and variables you add for an AI tool go to that tool as you typed them, each time it starts. They can give it tools ApplyCalm doesn't control, or send your data to another address than its usual one. Those tools can then read and send whatever they reach, and ApplyCalm's promise about Submit covers its own browser only.

## What your usual browser can send

**Settings**, then **Browser**, has a bookmark for the browser you usually use. When you press it, it hands the address of the page you are on to ApplyCalm on this computer, and nothing else of the page. ApplyCalm puts the address in the message box of a new application. Your AI provider and the site get nothing until you press Send.

On Linux, your browser hands over the address in the command that starts ApplyCalm, and other users of the computer can read that command while it runs.

A web page can open ApplyCalm in the same way, after your browser asks you. All it can do is put an address in that box.

## When you report a problem

**Report a problem** opens a report that you write yourself. It starts with technical details: the versions of ApplyCalm, Electron, Node and your AI tools, your kind of system, and the last five errors since ApplyCalm started. Of an error it has the time, ApplyCalm's own word for where it came up, its kind, a system code such as `ENOENT` and its places in ApplyCalm's own files. An error's message and the log can hold your data, so neither goes in. You can change or delete every word.

ApplyCalm sends nothing. **Open on GitHub** opens a new issue in your usual browser with the text filled in, and you post it there with your own account. The text is part of the page's address, so GitHub gets it as the page opens, before you press Create, and your browser keeps it in its history. An issue is public. **Copy report** puts the same text on the clipboard and opens nothing.

Before you press, ApplyCalm looks in the text for your name, an email address, your phone number, a key, a link, the path of a folder and the companies you applied to. It does this on your computer, and names the kinds it found. It changes nothing in your text and still lets you send it. When it cannot read your profile and applications, it says that it did not look for your name, phone number or companies. The report stays in memory until ApplyCalm closes, and no file keeps it.

The AI agent can tell you of a problem it had with ApplyCalm's own tools. It picks the tool and the kind of problem from two fixed lists and can write nothing itself, so none of your data and nothing of a page can get in that way. ApplyCalm keeps the two choices with the application, shows them in its feed and writes a report from them. The agent can't open or send that report. It goes out only as described above, when you press **Open on GitHub**.

## What the command line tool shows

ApplyCalm comes with a small command line tool for developers. It does nothing until you run it. `list` and `show` print what your computer already holds: each application's number, company, role, location, link, status and dates, and its last steps with the agent's questions. They print none of your answers, no line of your CV, no key and no path of a file. What you print can stay in your terminal's window, and in any file or program you send it to.

`start --wait` keeps two commands from waiting for the same job link. It creates an empty file in `command-waits` in your data folder. The name is a hash of the link. Someone who knows a link can check whether it matches the name. When the wait ends, the tool removes its file and leaves an empty `index` file. If another file has taken its place, the tool leaves that file alone. If you interrupt the command or the tool cannot remove the file, it can stay until the next wait for that link finishes.

`send` hands your words to the app that is open on this computer. Like any command, one with your words in it can stay in your terminal's history, and other users of the computer may be able to read it while it runs. To avoid both, use `-` and give the words on standard input. Your AI provider gets the message as it gets one you type in the app.

## What an agent outside ApplyCalm can do

You can let an AI agent you use elsewhere on this computer, such as Claude Code or Codex, suggest jobs. This is off until you turn it on in **Settings**, under **Outside agents**, and nothing listens until then.

While it is on and ApplyCalm is open, ApplyCalm listens at an address that only programs on this computer can reach. The network, other devices and web pages in a browser cannot. A program needs the key Settings shows. ApplyCalm asks for no other proof, so any program that has the key can do all that is listed here, and the card cannot tell you which one it was.

With the key an agent can do two things:

- suggest a job by its company, its role and a link. You see a card, and nothing is added until you say yes. One card waits at a time, with at most five an hour
- ask how a job it suggested stands: still waiting for you, not added, deleted, or its status in your list, such as applied or interview. The answer goes to whoever asks with the number ApplyCalm gave the suggestion. ApplyCalm picks the number of each new suggestion at random, so it cannot be guessed, and it stays with that one posting. But an agent that suggests the same job again gets the answer too, whichever agent suggested it first

It never gets your other applications, a copy you made of a job it suggested, your profile, your CVs, your answers, your messages, a page of the browser or the number of your applications. It cannot start the agent in ApplyCalm, open a page or change a setting. What it does get goes to the AI provider that agent runs on.

The text you copy from Settings to connect an agent holds the key. When you paste it into a chat with the agent, its AI provider gets the key too. The provider cannot reach your computer with it. **Revoke** cuts off every agent at once, deletes the key with the record of the suggestions, and makes a new key. If the old key cannot be deleted, Settings says so. No agent can connect then, but the old key may work again after you close ApplyCalm, so press **Revoke** again. Choosing another address makes a new key in the same way. Jobs you added stay.

If you add a suggested job that has a link, ApplyCalm asks that address whether the job is still open, as for any other job.

## What goes to websites

The built-in browser loads pages as any browser does, and an employer's site gets what is typed into its form. Some sites save a form before you press Submit.

ApplyCalm checks whether a job is still open when you open its application, and once a day while the app runs. Under Background activity in Settings you can make that every 3 or 7 days, or only when you open the application. Archived applications and jobs that already closed are not checked. It sends one request to the job's address. When no site answers, the check by itself tries again after about an hour, and after three tries it waits as long as after an answer. The request carries no cookies and nothing about you, though the site sees your internet address as with any visit.

When you follow an employer, ApplyCalm asks for its public job list right away, and then about once a day while the app runs. When a system does not answer, ApplyCalm tries again after 6 hours, and then waits longer each time. The request goes to the system that holds the list: `boards-api.greenhouse.io`, `api.lever.co`, `api.eu.lever.co` or `api.ashbyhq.com`. It names the employer, and carries no cookies and nothing about you. The system sees your internet address, so it can tell that someone there follows this employer. With nobody followed, ApplyCalm asks none of them.

ApplyCalm does this only while it runs. Closing the window ends it, unless you turned on **Keep running with the window closed** under Background activity in Settings, or Phone access is on. ApplyCalm then goes on until you quit it. On a Linux desktop that shows no icon for running apps, closing the window ends it all the same. It never starts by itself with your computer.

On Windows and Linux, the spell checker downloads its dictionary from Google. Google sees your internet address and the dictionary's language. What you type is not sent.

If you press **Install** for an AI tool in Settings, ApplyCalm runs that vendor's own install script, which downloads the tool.

When it starts and then once a day while it runs, and when you press **Check for updates** or **Download**, ApplyCalm asks GitHub whether a newer ApplyCalm is out. While GitHub gives no answer, it asks again each hour. A copy that came from no installer does not ask. GitHub sees your internet address, so it can tell that someone there uses ApplyCalm. The request carries no cookies, nothing about you and not which version you have. The file it asks for tells GitHub whether you use macOS, Windows or Linux. The update tool ApplyCalm uses gives each installation a random number of its own, which stays on your computer. ApplyCalm sends the same number for everyone in its place. Nothing is downloaded until you press **Download**, and nothing is installed until you press **Restart and install**. A Mac app that is not signed and the `.deb` package cannot replace themselves, so there **Open download page** opens the release in your browser. To stop the question at the start and each day, turn off **Check for new versions of ApplyCalm and AI tools** under Background activity in Settings.

When you open Providers in Settings, ApplyCalm asks for the newest version of Codex, Claude Code, OpenCode and Pi, where they are installed. The question goes to the place the tool was installed from: `registry.npmjs.org`, `releases.openai.com`, `downloads.claude.ai` or `formulae.brew.sh`. An answer holds for an hour. When a site does not answer, ApplyCalm asks it again the next time you press Check again or open Providers. The request names the tool, and for Claude Code whether you follow its latest or its stable versions, which ApplyCalm reads from Claude Code's own settings. It carries no cookies and nothing about you. The site sees your internet address, so it can tell that someone there has this tool. To stop it, turn off **Check for new versions of ApplyCalm and AI tools** under Background activity in Settings.

Nothing is updated until you press **Update**. ApplyCalm then runs the tool's own update command, or npm, pnpm, Bun or Homebrew when one of them installed the tool. That program downloads the new version and sends what it always sends when you run it yourself. ApplyCalm gives it no key and nothing of your profile.

## Traces for developers

ApplyCalm keeps and sends no traces until you save the address of an OpenTelemetry collector under **Settings**, then **Advanced**. From then on it sends them to that address and to no other. When the collector answers with another address, ApplyCalm does not go there. **Test** sends an empty trace to the address you typed, also before you save it. While an address is saved, ApplyCalm sends such an empty trace each time you open that page, to say whether the collector answers.

A trace holds:

- the names of steps: a turn of the agent, each tool the agent used, such as reading a page or attaching a file, each request that ApplyCalm's own pages or a phone you connected made, such as opening the list of applications, and each check whether a job is still open. A turn of a helper or a side chat is a step too, but what it reads of your profile is no step of its own. Left out are the agent's looks at your other applications, what it proposes from a CV you import, and Take control, Back, Forward and Reload on a phone
- when each step started, how long it took and how many tools a turn used
- how each step ended, as one word of a fixed list, and the kind of an error, also from a fixed list
- which AI tool worked, and whether the app, a phone, you or ApplyCalm by itself asked for a step
- ApplyCalm's version and whether the computer runs macOS, Windows or Linux

It holds nothing you or the agent wrote, no text or address of a page or a job, no employer, no email address, no path of a file, no key and no value you set. Times and names of steps do show when you worked and what on, such as that the agent attached a file at noon.

Whoever runs the collector can read the traces and sees your computer's internet address. With an `http://` address on another computer, others on the network in between can read them too. ApplyCalm holds the last few seconds of steps in memory and writes none to a file. When the collector is slow or gone, or when you quit, it drops them. To stop, clear the address and press **Save**. What the collector already has is deleted there.

## Counts of use

No released build of ApplyCalm offers this yet. The server it needs runs since 31 December 2026. This part says what holds once a build has it.

ApplyCalm sends us no numbers until you turn on **Send counts of use** under **Settings**, then **Your data**. From then on it sends what each day on which ApplyCalm was open came to. A day goes out once it is over and ApplyCalm is open again, by way of [Cloudflare](#cloudflare-in-front-of-our-server) to ApplyCalm's own server and nowhere else. **See what is sent** shows all of it for today, also while this is off.

A day holds:

- the date, and whether it was the first such day since you turned this on, and the first one in its month and in its week
- how many applications you started and marked as sent, and how many of your job searches ran
- how many times the agent's work finished, was stopped by you or failed, and whether a usage limit, an AI that was signed out or something else ended it
- which AI tools were used, such as Codex or Claude
- whether a phone is paired
- ApplyCalm's version and language, and whether the computer runs macOS, Windows or Linux

No name, company, role, CV, answer, email address or link is in it. It has no ID of you or your computer, so nothing in it ties one day to another. While only a few people send counts, the sums of a day can be the numbers of a single computer. They don't say whose.

- **What our server keeps.** It adds each number to its sums for that day and that version of ApplyCalm, and keeps no message. Like any server, it sees the internet address your computer calls from. It writes that down nowhere, and only counts in memory, for an hour, how many days arrived from it. [Cloudflare](#cloudflare-in-front-of-our-server) sees the numbers and the address too.
- **What your computer keeps.** The moment you turned this on, the days that were not sent yet, each with the time it began and the version of ApplyCalm, and the last one that was sent, in the file `use-counts.json` in ApplyCalm's folder. No copy you export has it. A day that doesn't get through waits for a week at most.
- **Turning it off.** ApplyCalm deletes that file at once, and what it had not sent never goes out. What the server already added to its sums stays there, as nothing in them says which part came from you.

## When you connect a phone

Phone access is off until you turn it on in **Settings**, under **Phones and computers**. While it is on and the app is running, ApplyCalm listens on the local network your computer has joined, in a café as well as at home. Any device on that network, or on a private network linked to it, can see that something listens. You can turn Phone access off there.

Closing the window does not stop this. ApplyCalm keeps running, with an icon in the menu bar or the taskbar that opens the window again or quits. The computer also stays awake while Phone access is on.

If you use Tailscale, ApplyCalm listens on your Tailscale network too, so that your phone can reach the computer when you are out. The other devices on that network can then see that something listens. ApplyCalm only reads your computer's own network addresses to know that Tailscale is on. It never starts, installs or signs in to it. What Tailscale itself learns about your devices is in its own privacy policy.

Only a phone you allowed gets further, and the connection is encrypted between that phone and this computer. It goes through no server of ApplyCalm's unless you [turn that on](#connecting-your-phone-away-from-home) for when you are out. [Notifications](#notifications-while-the-phone-app-is-closed) go through one if you turn them on.

A phone needs the code you show in Settings and your **Allow**. ApplyCalm then sends it the list of applications that wait for you, with the company and role of each, what each one waits for and since when. It also sends the applications in the waiting line and the ones at work, with their company and role. The phone can also ask for the list of all your applications, the archived ones too. It then gets the number, company, role and status of each, when it last changed and whether its posting closed. It can ask for any one of them, and gets:

- the company and role, whether the agent works on it now, why the agent stopped and, at a usage limit, when it resets
- each question that waits, with the agent's draft, the form's options and the saved answer the draft translates
- the address of the site you are asked to confirm
- while you choose a CV, the name, title and language of each of your CVs, why the agent proposes one of them, how you fit the job and what is missing
- each change to the CV that waits, before and after, with the profile entries it draws on
- your comments on those changes, until the agent has answered them
- the name of the file you added that CV from, and whether text can be read from it
- while that CV waits for your approval, a picture of each page you open of the PDF that would go to the employer, whether ApplyCalm made it or it is the file you added. You can't open a Word file on the phone
- the approved CV as the PDF that ApplyCalm makes of it
- the last few steps on it, such as which site you confirmed, which CV you chose and which question you answered, without your answers
- the title and address of the browser tab of each application, and the site a form waits to be sent to

The phone can ask for your CVs too. It gets the name, language, title and last use of each, and whether your own file goes to employers. As you look at the list, it also gets a small picture of the first page of each. Of a CV you open it gets its text, the name, organization and skills of the entries of your profile it can show, the name of your own file and a checksum of it, by which the phone knows a file it sent, the applications that used it, and pictures of its pages, which show your contact details. It can change a CV, add a file from the phone to it, choose which file employers get and remove a CV with its file, after it asks you. It saves nothing over a change made on the computer that it has not shown you.

When you add a CV file from the phone, the app reads only the file you choose, holds it in memory while it sends it to this computer, and then forgets it. If you connect the phone to another computer meanwhile, nothing of the file goes there. For that the app has a copy of the file for a moment. An iPhone makes it, and on Android the app copies your file into its own storage. The app deletes the copy as soon as it has read it. If the app is closed in that moment, or the phone does not let it delete the copy, the copy may stay until the phone clears its temporary files. Your own file stays where it is. This computer holds what has arrived in memory alone. It keeps the file with the CV once it is whole and opens, and drops an unfinished one when another file starts or the connection ends, at the latest as you leave the app.

The phone can ask for your whole profile: your name, headline, contact details, links, right to work, languages and notice period, what you look for with the salary, and your jobs, entries, education and certifications by name and year. Of a job or an entry you open it gets the text and skills, and of each thing you open the names of the CVs that show it. It can add to all of this, change it and remove it. Before it removes something it asks you, and names what goes and which CVs lose it. Here too it saves nothing over a change made on the computer that it has not shown you.

The phone can ask for your searches for jobs: the name of each, the site it was read from, when ApplyCalm last looked and how many jobs are new. The list of what waits for you names the searches with new jobs too. Of a search you open the phone gets what it is sorted by, and up to 300 of its jobs, each with its title, company, place, pay and addresses, why it fits, what is missing or why it is left out, and the application you have for it. It also gets which AI the applications of that search go to. The lines on what fits come from your profile. The words of a posting stay on the computer. An address you open there opens in your phone's own browser, which then calls that site from the phone.

Anyone who can open the app on your unlocked phone can do the same. If you lose the phone, remove it in Settings on your computer.

When you open an application's browser tab on the phone, ApplyCalm sends it pictures of the page as they change, with whatever the page shows, such as your name, your answers and an account you are signed in to there. The phone also gets the choices of a list you tap and the words of a message the page opens. The pictures stop when you leave the tab on the phone or the connection ends, and ApplyCalm saves none of them.

After **Take control** on the phone, you tap, scroll and type in that tab, and you can press Submit there, or **Send it** for a form that ApplyCalm held. What you type goes to the page as if you had typed it at the computer. For a password field the app uses a password field of its own, so that your phone's keyboard does not learn from it. One phone at a time can do this. While **Run Codex with my own setup**, or the same switch of another tool, is on, or a tool works with launch arguments or variables you added, a phone can look at the tab and touch nothing in it.

All of this is encrypted between the phone and your computer. If you turned on [Away from home](#connecting-your-phone-away-from-home), it goes through ApplyCalm's server while you are out, which can't read it.

The phone can start a new application from a job link you give it there. The app reads what you copied only when you press **Paste**, and takes nothing but a link from it. The agent then reads that page and works on it with the AI you use for new applications, as if you had sent the link on the computer. The phone can also answer the agent, confirm or refuse a site, choose a CV, approve or comment on its changes, skip a job, stop the agent or start it again, reorder and shorten the waiting line, put one of its applications ahead of the others, and mark an application as applied. From a search for jobs it can start up to ten applications with one yes, with a CV for each, after it names who gets your profile and those postings. It can say no to a job, take that back, and press **Look again**. ApplyCalm on the computer then opens the pages of that search and sends their lists to your AI provider, as it does when you press there. It passes every site you have not said yes to on the computer, and a phone cannot say that yes. If you ask on the phone to save an answer, it joins your saved answers and replaces the one you had saved for the same question. What the agent does next can send text to your AI provider, as it does when you answer on the computer. A phone can change the name it has in Settings, under Phones, and whether it gets notifications while its app is closed, and no other setting. It cannot name another phone or delete an application or a search. When the agent asks for permission or has a question in a run with your own setup, the phone shows only that it asks, and you answer on the computer.

You can remove a phone in Settings at any time, which cuts it off at once. Anything it asked for that has not started is dropped and leaves the waiting line, and a look for jobs it began stops. An application it started that waits for a usage limit to reset waits no more. After a restart ApplyCalm no longer knows which phone started such an application, so if you remove the phone only then, it still goes on by itself at the reset. Press **Don’t continue automatically** on its page if you don't want that. ApplyCalm keeps a removed phone's name and key, marked as removed, so that it cannot connect with them again.

The phone app keeps its own key, your computer's key, its name and addresses, and what you chose in the app's Settings. If you turned on [Away from home](#connecting-your-phone-away-from-home), it keeps the keys for that too. They are in the phone's keychain, or its keystore on Android, and stay out of the phone's backups to other devices. The app keeps no application, CV, CV file, picture or part of your profile. It holds the pages of a CV, the small pictures in the list of CVs and the pictures of an application's page only while you look at them, and drops them when you close them, open Settings over them, leave the app or forget the computer. The list of what waits for you, what you opened from it, your searches for jobs, your profile and what you typed are gone when you close it. The picture your phone keeps for its app switcher shows nothing of your applications. On Android 12 and older, this also stops you from taking a screenshot of the app. On an iPhone, the lock screen shows up to three applications that wait for you or that the agent works on, each with its company, its role or both, and what it needs. Anyone who sees your locked phone can read that. An Apple Watch paired with the phone and the screen of a car with CarPlay can show it too. The phone's own system shows it. It goes through no server unless you turn on [notifications while the phone app is closed](#notifications-while-the-phone-app-is-closed). It can stay there for up to 12 hours after you close the app. Turn off **Show on the lock screen** in the app's Settings to take it away. **Forget this computer** in the app's Settings also takes it away, and deletes the keys and the addresses. After 8 hours the phone ends the status itself and can leave it there for a while. If you closed the app since it came, the app can't take that one away, so swipe it away. An iPhone can keep them after you delete the app, so press it first. Remove the phone on your computer too.

### Connecting your phone away from home

No released build of ApplyCalm offers this yet. The server it needs runs since 31 December 2026. This part says what holds once a build has it.

If you turn on **Away from home** in Settings, under Phones and computers, a phone you allowed can also connect from another network, such as mobile data. Your computer and your phone then each open a connection to ApplyCalm's server, which passes on what one sends to the other. The switch is off at first. Your computer calls the server only while it and Phone access are on, and your phone only when it can't reach the computer directly.

- **What the server can read.** Nothing of what the two send. It is encrypted between your phone and your computer, as at home. The server sees the internet addresses both connect from, the keys by which they find each other, the versions of ApplyCalm, how much they send and when. [Cloudflare](#cloudflare-in-front-of-our-server) sees the same and can't read what the two send either.
- **What the server keeps.** It writes none of that down and logs none of it. It holds it in memory while the two are connected, and counts in memory, for up to a day, how much passes for each internet address.
- **What the server could do.** It could hold a message back or end the connection. Whatever your phone sent more than 15 seconds before it arrives does nothing, so a press on Submit can't be kept for later.
- **What your computer keeps.** A key for each phone, in the file `phone-meeting.json` in ApplyCalm's folder. No copy you export has it. Someone who copies ApplyCalm's folder could wait for your phone at the server in place of your computer. Settings then says that another computer has taken its place, and what you can do.
- **Turning it off.** The phones that are connected this way are cut off at once, and your computer deletes the keys. A phone that is connected then deletes its own at once. Any other does so the next time it connects to your computer, or when you press **Forget this computer**. Without your computer's key it opens nothing.

Tailscale also works when you are out, and goes through no server of ApplyCalm's.

### Notifications while the phone app is closed

No released build of ApplyCalm offers this yet. The server it needs runs since 31 December 2026. This part says what holds once a build has it.

A phone shows nothing new from your computer while the app is closed. If you turn on **Notify me while the app is closed** in the phone app's Settings, your computer sends such a notification to ApplyCalm's server. The server passes it to Apple for an iPhone and to Google for a phone with Android, and they pass it to your phone. What an iPhone's lock screen shows of your applications goes the same way, each time it changes and every few minutes in between. The switch is off at first, and nothing goes to the server before you turn it on.

- **What passes through.** Each notification has what an application needs, its role and its company, and the number your computer gives the application. What an iPhone's lock screen shows has the same of up to three applications. [Cloudflare](#cloudflare-in-front-of-our-server), ApplyCalm's server and Apple or Google can read all of it on the way. Your answers, CVs and profile are never in it.
- **What our server keeps.** An ID for your phone and one for each computer that may reach it, whether the phone is an iPhone or has Android, the addresses Apple or Google gave the app on it, the ID of the status on an iPhone's lock screen, when each of them registered and called last, and marks by which it recognizes their keys. For each day it also counts how many phones registered and how many notifications and changes of the lock screen got through or failed, without saying whose. It neither stores nor logs what a notification or the lock screen says. Like any server, it sees the internet address your phone and your computer call from. It writes that down nowhere, and only counts in memory, for an hour, how many phones registered from it.
- **What Google keeps.** Once you turn the switch on, a phone with Android asks Google for an address for the app. Google may keep that address after you turn the switch off. ApplyCalm sends it nothing more then.
- **What stays on your phone.** A notification stays in your phone's list until you open or clear it, or open the app while it reaches your computer. The app also takes them away as you turn the switch off.
- **What your computer keeps.** The key it needs to reach your phone there, for an iPhone with the fixed words and colours of its lock screen and the ID of the last status it took off there, in the file `phone-notices.json` in ApplyCalm's folder. No copy you export has it.
- **When none is sent.** No application's notification is sent while you are at the computer with ApplyCalm in front, or have the phone app open and connected. Nor is one about what you saw there and then put aside. As you turn the switch on, one comes at once, which names no application and only shows that it works.
- **Turning it off.** The server deletes what it keeps of your phone once you turn the switch off or press **Forget this computer**, which turns the switch off too. If the phone can't reach the server then, the app's Settings say so, and the app tries again each time you open it. A computer that isn't connected as you turn it off hears of it on the next connection. If the phone can't reach the server either, notifications can still come until one of the two hears of it. Apple and Google hold a notification for up to a day for a phone that is off or has no connection, so one that they already have can still come too. If you remove the phone on your computer, the computer deletes its key from that file at once and takes its applications off the lock screen. If that doesn't get through, it tries again every minute until ApplyCalm quits. What stays there after that says that it may be out of date, and the phone takes it away within 12 hours. The same goes for a status that came only seconds before you closed the phone app, as your computer has not heard of it yet. The phone app hears that you removed it the next time it connects to this computer, and then has the server delete the rest. The switch stays on for that computer alone, should you connect the two again. If you delete the app first, the server drops the phone's address once Apple or Google says the app is gone, and the rest 30 days after the last of these addresses is gone. It also deletes a phone after a year in which neither the phone nor a computer called for it.

Anyone who sees your locked phone can read a notification on it. You can change that in the phone's settings.

A copy you made with **Export workspace** names your phones, without this computer's key. When you restore a copy, no phone is allowed any more, and you add each one again.

## When another computer of yours connects

ApplyCalm on another computer of yours can open the applications of this one. It connects as a phone does: at home, over Tailscale, or through ApplyCalm's server if you turn that on. It needs the code you show in **Settings**, under **Phones and computers**, and your **Allow**. What a phone can ask for, and what it does here, [stands above](#when-you-connect-a-phone), and holds for that computer too. Its pages show less than that for now: the list of your applications, and for each one the questions, the site to confirm, the CVs to choose from, the changes to the CV with the pages of its file, where it stands, why the agent stopped, and what you chose and answered before. When you open an application's page there, it gets pictures of that browser tab as a phone does, sends your clicks and what you type to this computer, and saves none of it. They show no profile. A Remove in Settings cuts it off at once.

The computer that opens them keeps a key of its own for the connection, and your computer's key, name and addresses, in the file `other-computer.json` in ApplyCalm's folder. While **Away from home** is on at your computer, the file also holds the keys by which the two find each other at ApplyCalm's server. Only your account on that computer can read the file, and no copy you export holds it. Someone who copies that file could connect with it, and while **Away from home** is on they could do so from any network. That ends when you remove the computer in the Settings of the one that holds your applications, so remove one you lose. The pages hold the applications in memory while ApplyCalm runs, with what you wrote and did not send, and nothing of them goes into that computer's own workspace. **Forget** in its Settings deletes the file and empties those pages.

No released build of ApplyCalm connects two computers through ApplyCalm's server yet. Once a build has the server's address, this holds:

- **When it goes through the server.** Only if you turn on **Away from home** at the computer with your applications, and only after the other one could not reach it directly. An address that answers slowly can be passed over for the server. While the two are connected through it, the other computer tries your computer's own addresses every three minutes and when you come back to its window, and changes over once one answers. It waits with that while you use a page there or an answer is on its way. The other computer gets its key for this while the two are connected directly. You can't add a computer through the server.
- **What the server and Cloudflare see of the other computer.** The same as of [a phone away from home](#connecting-your-phone-away-from-home): the internet address it connects from, the key by which the two find each other, its version of ApplyCalm, how much the two send and when. Neither can read what they send. The server writes none of it down.
- **How often it calls.** While ApplyCalm is open there and can't reach your computer, it calls the server again, also behind other windows. In the first five minutes it waits at most 15 seconds between two calls, and after that five minutes. It starts anew when you come back to its window, press **Try now** or wake that computer. So the server and Cloudflare can see that ApplyCalm is open there. It stops while that computer sleeps and when you quit ApplyCalm there.
- **Turning it off.** **Off** at the computer with your applications cuts the other one off at once where the two are connected through the server. A direct connection stays. Either way, one that is connected deletes its keys for the server as it hears of the Off. Any other deletes them the next time it connects directly, or when you press **Forget** there. Until then it can still call the server, where your computer no longer waits for it.

## Cloudflare in front of our server

Every call to ApplyCalm's server first reaches Cloudflare, a company that many websites use for this. The encryption of the call ends there and begins again on the way to our server. So Cloudflare can read what our server can read: the text of a notification and of an iPhone's lock screen, the addresses that Apple or Google gave the app on your phone, the ID and the keys by which the server knows your phone and your computers, the counts of use, the version of ApplyCalm, and the internet address you call from. What your phone or another computer of yours and your computer say to each other [away from home](#connecting-your-phone-away-from-home) is encrypted between the two, so neither Cloudflare nor our server can read it.

ApplyCalm does not decide what Cloudflare records of a call. [Cloudflare's privacy policy](https://www.cloudflare.com/privacypolicy/) says what it keeps. Our server runs on a rented computer, and nothing there keeps a log of your calls.

Nothing goes to Cloudflare or our server before you turn on one of the three switches. After you turn one off, your phone can still call the server for a while: to have it delete what it keeps of your phone, or, until it next connects to your computer, to look for the computer there. [Another computer of yours](#when-another-computer-of-yours-connects) can look for it there too. Your computer can still send a notification there until it hears that you turned them off.

## Delete it all

1. If you signed in to Codex or gave it an API key in ApplyCalm, open **Settings**, then **Providers**, and sign out there. Codex keeps your main sign-in in its own folder, usually `~/.codex`, so deleting ApplyCalm's folder leaves it. Signing out also signs out other programs that use that folder.
2. If your phone gets notifications while its app is closed, press **Forget this computer** in the phone app's Settings, so that ApplyCalm's server deletes what it keeps of the phone.
3. Quit ApplyCalm.
4. Delete the folder above. This removes your applications, your settings and the browser's sign-ins, and cannot be undone.
5. Remove the app. On a Mac, move it to the Trash. On Windows, uninstall it in Settings. On Linux, run `sudo apt remove applycalm` or delete the AppImage.

An update you downloaded can also wait in a folder named `applycalm-updater`, which you can delete. It is in `~/Library/Caches` on a Mac, in `%LOCALAPPDATA%` on Windows and in `~/.cache` on Linux. On Windows, this folder holds a copy of the installer from the first installation on, about 110 MB, and uninstalling ApplyCalm leaves it there.

Removing the app alone leaves the folder in place. A signed Mac build also leaves an entry named **ApplyCalm Safe Storage** in Keychain Access, as does any Mac build that kept a locked variable. You can delete it. On Windows, a registry entry stays that names ApplyCalm as the program for its bookmark. It is the key `applycalm-job` under `HKEY_CURRENT_USER\Software\Classes`, and you can delete it.

A copy you made with **Export workspace** stays where you saved it. What reached your AI provider or an employer is theirs to delete, so ask them.

## Recordings

ApplyCalm records nothing until you turn on **Record the agent's work** under **Settings**, then **Browser**. From the agent's next turn on, it saves a picture of the application's tab whenever the page changed, at most one a second, for as long as the agent works there. The pictures lie beside the application's attachments, and only your user on this computer can open them. No picture goes to your AI provider, to your phone or to any site.

ApplyCalm saves a picture only after it checked the page for fields that only you fill, such as a password, a code, a date of birth or a bank account. While a page has one, nothing of that page is saved. Recording stops as soon as you take the tab, type or click in it or press **Send it**, and starts again with the agent's next turn. It then leaves out every page you used until the site opens another one. ApplyCalm recognizes such fields by their type and their words, so look through a recording before you share its pictures. A site that shows your details as plain text can be in a picture.

Each application keeps up to 100 MB, and a picture goes after 30 days. The oldest go first. To delete a recording sooner, right-click the application in the sidebar, choose **View record** and press **Delete recording**. Turning the setting off keeps the recordings you have. **Export workspace** copies them with the rest.

## Delete one thing

ApplyCalm never deletes the workspaces it kept from a restore, or a damaged one it kept when you started with an empty one. When you no longer need one, quit ApplyCalm and delete that folder.

You can remove a saved answer, a profile entry, a confirmed site or a phone in the app. If you remove a confirmed site while the agent is still starting, the agent stops before it gets your profile. When you remove a profile entry, its title and company also leave each message and draft that mentioned it.

To delete an employer you follow, open **Applications**, then **Employers you follow**, and press **Stop following**. This removes the employer and the jobs found on its list. Those you compared stay in the search "New jobs of employers you follow" on **Find jobs**, until you delete that search. Applications you started stay.

When you remove a CV, the PDF or Word file it came from goes with it. If an application still uses that CV, both stay until you delete the application. The copy in an application goes with that application.

“Edit from here” deletes nothing. The agent no longer reads the message and what was written after it, and the application keeps them on your computer.

To delete an application, open its menu in the list and press **Delete**. This removes its messages, its side chat, activity, follow-up reminder, tailored CV, answers for that job, attachments, downloads and recording from the folder, and it cannot be undone. Its role and company also leave each message and draft of another application that mentioned it, which then says “Deleted application”. What you typed yourself stays there as you wrote it. Forks of it stay whole. When you had sent it, they still know that an application for this job was sent, so that you don’t apply twice by accident. Your profile, CVs and saved answers stay. If you had already removed a CV and only this application still used it, that CV is deleted now. The text is wiped from the database file too. The browser's cookies and sign-ins for that site stay in its browser profile until you clear or remove that profile, and so can a line in the log of errors. When you started it from the list of an employer you follow, the job's title stays with that employer until you press **Stop following**. A copy you exported, a workspace kept from a restore or a damaged one that ApplyCalm kept still has the application.
