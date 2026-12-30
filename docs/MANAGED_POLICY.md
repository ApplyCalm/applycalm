# Set up ApplyCalm for an organization

A career service, a bootcamp or an employment office can put one settings file on the computers of the people it serves. The file names the organization and the sites ApplyCalm's AI stays off there. It adds limits and can't lift one: a person's own confirmations and every other rule of ApplyCalm still hold.

A person with no such file sees nothing of this.

## Where the file goes

| System  | Path                                                 |
| :------ | :--------------------------------------------------- |
| macOS   | `/Library/Application Support/ApplyCalm/policy.json` |
| Windows | `C:\Program Files\ApplyCalm\policy.json`             |
| Linux   | `/etc/applycalm/policy.json`                         |

An administrator has to put it there, by hand or with your device management. The paths are fixed, and no setting or variable moves them. ApplyCalm reads the file once, as it starts, so a change counts from its next start.

## What it says

```json
{
  "schemaVersion": 1,
  "organization": "Harbour University Career Service",
  "supportUrl": "https://careers.harbour-university.example/help",
  "limits": {
    "sites": ["portal.harbour-university.example", "talent.example.org"]
  }
}
```

| Name            | Needed | What it is                                                                               |
| :-------------- | :----- | :--------------------------------------------------------------------------------------- |
| `schemaVersion` | Yes    | `1`                                                                                      |
| `organization`  | Yes    | Your name as the person reads it in Settings, 120 characters at most                     |
| `supportUrl`    | No     | An `https` page where the person gets help. Settings shows a button that opens it        |
| `limits.sites`  | No     | Up to 1,000 sites. Give each as a host name alone, with no `https://`, path, port or `*` |

A site covers every site under it: `example.org` also covers `jobs.example.org`. It does not cover `example.org.uk` or `my-example.org`. A name of one part, such as `org`, is refused.

## What the person sees

- **Settings, Browser** has a part named From your organization, with your name, your help page and the list of sites. Nothing there can be changed.
- When a job or its form is on one of the sites, the AI says so and leaves that site to the person. They can still open it in ApplyCalm's browser, read the job and apply there themselves.
- **Find jobs** and building a CV from the person's own page read nothing on these sites. New jobs of an employer the person follows still show in ApplyCalm, and none on these sites goes to the AI. A job ApplyCalm saved from one of them before the file named it stays in its list, and the AI is told nothing more of it.

## What the AI can't do on these sites

- Open a page there, also when another page sends it on. ApplyCalm stops that move while the page still opens, before the site is asked for its page.
- Read a page that is open there.
- Type, choose, press or scroll on a page there, or type, choose or press in a frame of such a site on another page.
- Suggest a form there as the way to apply, or ask the person to confirm the site.

## What the file does not do

- A page of another site that shows one of these sites in a frame is still read, with the words in that frame. The AI can put nothing in the frame.
- A press on another page, or a page that sends the tab on a moment after it opened, can lead the tab to one of these sites. The site then opens in the tab as for any visitor, and the AI reads and does nothing there.
- A list of jobs the person saved can send ApplyCalm's browser on to one of these sites when they look at it again. The site then opens in the tab, and ApplyCalm reads nothing there.
- ApplyCalm knows a job of a followed employer by its address on the job system that lists it, such as Greenhouse, Lever or Ashby. When the employer shows that job on a careers site of its own as well, name the system's address too.
- The file covers ApplyCalm's browser. The AI provider's own web search, which Find jobs uses, runs at the provider and can name what it found there. ApplyCalm drops the pages on these sites. A person who runs an AI with its own setup, tools or skills gives it ways to the web outside ApplyCalm.
- ApplyCalm itself still asks the public job lists of Greenhouse, Lever and similar systems whether a saved job is open. No AI takes part in that, and ApplyCalm gives the AI none of the jobs on your sites.
- Anyone who administers the computer can change or remove the file.

## A file ApplyCalm can't use

ApplyCalm does not start on a file it can't read, that is no JSON, or that holds a name this page does not list. It says why and shows the path, and the person's data is unchanged. Going on would let the AI onto sites the file may name. A name from a later version can be a limit this version doesn't know, so update ApplyCalm before you send out a file that uses new names.

Try a new file on one computer before you send it to the others.
