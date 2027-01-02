# Changelog

What changed in Isle, newest first, written for people who use it. Every user-visible change adds a line under **Unreleased** in the same pull request; a release moves them under its version and date. The website's changelog page is built from this file.

Format: `- **Area:** what you can do now.` Use Added / Changed / Fixed. No internal jargon, no commit hashes.

## Unreleased

## 2.0.10 - 2027-01-02

### Added
- **Subscriptions:** a new widget for what you pay for. See what renews next and what it all costs a month and a year, with every coming renewal as an island on the water: the taller, the more it costs. Type “Netflix 15 dollars a month” and it is in. Works with several currencies, and the notch tells you a day before one renews, unless you turn that off. Everything stays on your computer: no account and no bank connection.
- **Skipper:** say “add Netflix, 15 dollars a month”, or ask what your subscriptions cost.

### Fixed
- **Lighter:** Isle no longer uses more memory the longer you use it. Pages you have left are really gone now, and Settings opens with half the work.

## 2.0.9 - 2027-01-01

### Added
- **Your phone stays connected:** scan once, and your phone and computer find each other again by themselves whenever they share a Wi-Fi or a hotspot, until you disconnect on either one.
- **Receive with Isle closed on your phone:** turn on notifications once, and files, links and messages arrive by themselves, with a notification when they are there. Large files too. On iPhone, add Isle to your Home Screen first.
- **Send to a phone that is away:** pick it in Share and send. It waits, also when you restart Isle, and arrives when the phone is back.
- **Messages and links:** send words and links between phone and computer, next to your files.
- **Isle on your phone:** the phone page is new and looks like an app, with everything you sent in one place. Add it to your Home Screen with Isle's icon.
- **Send from Finder:** right-click any file on your Mac and choose Send with Isle.
- **You decide on the phone:** pause everything, pause one file, or take files one by one.
- **AI tokens:** see how many tokens your coding agents used today, the last 14 days as dots, who used the most, and how many days in a row you have been at it. It is in the Usage tab of Agents and there is a new widget. Point at a day to see that day. Works with Claude Code, Codex, Gemini CLI and opencode. It is off until you press Count tokens: Isle then reads only dates, models and token numbers from their logs, never keeps or sends what you wrote, and deletes the numbers when you turn it off.
- **Claude Code and Codex widgets:** the bars now show real tokens for each day.

### Changed
- **Very large files:** a file that was cut off goes on where it stopped, even after closing the browser or Isle.
- **Share:** your devices come first, and the code shows when you add one.

### Fixed
- **Claude Code usage:** no more “Claude Code did not say”. Isle now gets the exact numbers, keeps the last ones when Claude's server is busy, and asks again by itself.
- **Share:** Isle notices at once when your phone closes the page, and no longer shows it as connected.
- **Buttons:** the settings and feedback icons sit in the middle of their buttons.

## 2.0.8 - 2027-01-01

### Fixed
- **Updates:** Isle now has a second place to look for new versions, in case the first one does not answer.

### Changed
- **License:** Isle stays free to use, and its code is public to read, but it may no longer be copied, shared or sold. See the license.

## 2.0.6 - 2027-01-01

### Changed
- **A new logo:** Isle is now a small sleepy island with a palm tree, in your Dock, your menu bar and on the website.

## 2.0.5 - 2026-12-31

### Added
- **Skipper:** the voice mode has a new name and a tab of its own. Type what you want or press the microphone. “Hey Skipper” works, and so does “Hey Isle”.
- **Help with something big:** say “I have a physics exam on Friday” and Skipper first asks what it needs to know, such as the syllabus and what you find hard. Then it writes your notes as a PDF and makes a to-do list with a day for each part. The same goes for a trip, an interview or a deadline.
- **Excel files:** “make a spreadsheet of my expenses” gives you a real Excel file, with totals.
- **Shelf:** every file shows a real preview. Pick one, several or all, and drag them straight into any app or upload field. The original stays where it is.
- **Convert on the shelf:** turn images into JPG, PNG or one PDF, make them smaller, zip and unzip. The new file is saved beside the original and lands on the shelf, ready to drag.
- **Isle and Flick work together:** with [Flick](https://www.useflick.site), the free toolbox app, one press on the shelf opens your files in the right tool: PDF to Word, merge, sign, remove a background, trim a video and hundreds more. Save it there and the result is on your shelf. No Flick app? The Flick website opens in your browser with the file already in it, without going through a server.
- **Beautify a screenshot:** give it a background, space, round corners and a shadow, point at things with an arrow, a box or a word, and hide what is private. Press a new screenshot in the notch, or Beautify on the shelf or a copied picture. Then copy it or save it. Your look is kept for the next one.
- **Screenshot preview, your way:** choose how long a new screenshot stays in the notch and what pressing it does, and turn off the Mac’s own slow preview in the corner. Settings, Clipboard.
- **Files by voice:** “convert this to PDF”, “merge these files” or “zip these”.
- **Images:** select an image and say “compress this image”, “make this image 200 KB” or “convert this photo to PNG”. The original stays.
- **Clean up:** a new widget shows how full your disk is and clears old caches, logs, developer leftovers and old installers with one press. It also shows big files and what uses the most memory. Or say “clean up my computer”; Skipper asks before it clears anything.
- **Claude Code and Codex plans:** a widget for each, and a Usage tab under Agents, show how much of your plan is left, when it resets, and what each day came to. There is nothing to set up: Isle asks Claude Code and Codex themselves, which costs no tokens, and never reads their files.
- **Voice on Windows works from the start:** a new PC needs nothing switched on. Isle listens offline with what Windows already has, and uses Windows’ online speech, which hears better, once you turn that on yourself.
- **Always open on one screen:** choose what you see each time you open Isle, or just the music player. Settings, Opening.
- **Smart paste:** press ⌥V in any text field and Isle finds which of your last copies belongs there, and pastes it. When it is not sure, a short list opens in the notch: press 1 to 6, or click. ⌥⇧V does the same for pictures. On Windows it is Ctrl+Alt+P. Your AI model can help choose, or nothing leaves your computer: you decide the first time. What looks like a password, key or card number is never sent. Settings, Clipboard.
- **Send feedback:** tell us about an idea or a problem from Isle itself, with up to four pictures and an email if you want an answer. There is a button for it at the top of the island, a section in Settings, and is in the search, the tray menu and on the website.
- **Reminders:** say or type “remind me to water the plants at 6” and Isle tells you at 6, with a sound. It drops down from the notch with Done and In 10 min, stays until you answer, and rings again if you miss it. Seconds work too: “in 30 seconds”. A reminder you missed while the computer was off comes when it is back.
- **Rules:** “when my battery drops to 25%, say it is charger time”, “every weekday at 9, open Slack and Notes”, “when my headphones connect, open Spotify”. The new Rules widget lists them, each with a switch. A rule never sends, deletes or closes anything.
- **Your day:** a widget with your meetings, reminders and tasks in one line of time. “Brief me” reads it out, “recap my day” says what you got done, and the first time you use your computer in the morning it says in a few words what is ahead.
- **Deep work:** “deep work for 50 minutes” starts the focus timer and keeps notices away until it is over. Reminders and alarms still come through.
- **Ask without a model:** “fifty euros in dollars”, “weather in Lisbon”, “put a haircut on Friday at 3” and “run my bedtime shortcut” (Mac) work at once, with no AI model chosen.
- **Finished downloads:** a notice when a download is done, with one click to show the file. Turn it on in Settings, Your day.
- **To-dos with days:** tasks can have a day, and the next one comes first.

### Changed
- **Skipper starts while you are still talking:** say “open Notes, set a timer for ten minutes and turn the volume down” and Notes is open before you reach the end. On Macs with Apple silicon and the better hearing installed, your words also show up as you say them, and there is no wait after you let go of the key.
- **Dictation keeps up with you:** the words appear in the app you are in while you speak, about a quarter of a second behind your voice.
- **More at once, without a model:** the time in another city, how many days until a date, closing an app, and “wake me up at seven”.
- **No notch, a capsule:** on a screen without a camera notch Isle is a small black capsule at the top, on Mac, Windows and Linux. It grows a little when you come near.
- **Installers:** on a Mac, a new window that shows what to do: drag Isle across, open it, point at the top of your screen. The Windows installer has pictures to match.
- **Buttons:** one raised, softly lit pill everywhere.
- **A new look for widgets:** deeper cards, large thin numbers and more room, in every theme.
- **New icons:** drawn for Isle, with a soft fill, the same on Mac, Windows and Linux. Prefer your system’s? Settings, Layout, Icons.
- **Command layout:** the tabs are in the middle. Without a camera notch they share one row with the date and the buttons; with one they sit right below it.
- **Rows fill themselves:** a widget beside an empty place grows into it, and shows more when it can. Turn it off in Settings, Layout.
- **Two music players:** Cover, where the album art fills the card, or Classic, with a small cover beside the title. Pick one in Settings, Music.
- **Timer:** the small one is a dial of ticks. The medium one is a ruler of minutes: drag it to set the time.
- **This Mac and System:** memory is drawn as dots, coloured by the apps that use the most.
- **Claude Code and Codex:** what runs out first is the big number, with the last seven days beside it.
- **Audio:** the whole bar is the volume slider.
- **Compact is one row:** every screen shows one row of widgets. Press the arrows for all of them. A screen can still show every row: right-click, then “Show every row when compact”.
- **Packs:** Everyday, Coding, Study, Create and Music, each arranged for what you do. A pack changes your screens and leaves your theme and colours alone.
- **Quiet by default:** a new song no longer pops up in the notch. Turn it back on in Settings, Live notices.
- **Full screen:** on a screen without a camera notch, Isle steps aside while an app fills the screen.
- **Tidier edges:** questions from agents and from Skipper line up with the widgets above them.

### Fixed
- **“Set a timer for ten minutes”:** no longer names the timer “ten minutes”.
- **Lighter over the day:** Isle used to hold on to memory for every picture you copied until it was restarted. Now it lets go of it, and a new copy no longer writes your whole clipboard history again.
- **Timers and alarms make a sound.** Until now they only showed. An alarm rings until you move the mouse or press a key, for a minute at most. Turn sound off in Settings, Your day.
- **Notices in the closed notch** are no longer cut off after a word or two.
- **Two music apps open (Mac):** Isle shows and controls the one that is playing, not a paused Spotify.
- **Microphone blocked or missing:** the message has a button that opens the right settings page, and tells you when it works.
- **Leaving the Harbour theme:** its drawings no longer stay on the cards.
- **Voice took a word for a command:** “I have a physics exam in two hours” set a timer. A quick command now has to be the whole sentence.
- **PDFs on Windows and Linux:** Skipper can make them there too, with the browser you have.

## 2.0.4 - 2026-12-27

### Added
- **Share files with your phone:** a new Share widget shows a code. Scan it with your phone's camera and a page opens, no app needed. Send photos and files to the computer, or from the computer to the phone, as many as you like and both ways at once. What you receive is in Downloads, in the Isle folder.
- **Share with another computer:** type the six-digit code it shows, once. From then on the two find each other. Mac, Windows and Linux.
- **As fast as your network and disk allow:** files go straight from one device to the other, encrypted, over every connection the two have in common. Nothing passes through a server. If the connection drops, it goes on where it stopped.
- **Drop to send:** drag files to the notch and let go on the device they are for, or send them from the Shelf. The closed notch shows how far it is.
- **Ask before receiving:** in Settings, Share, if you want to say yes to each delivery first.
- **Microphone off and on:** the microphone sign beside the X is a button now. Click it, say “mute yourself”, use the menu bar, or press Control Option M (Control Alt M on Windows), and Isle hears nothing until you turn it back on. “Mute yourself for ten minutes” works too.
- **Signs in and fills in forms:** ask Isle to sign you in, fill in a form or pay, and it does it. It uses a sign-in you have saved first. Otherwise you say your password or card number, letter by letter or in words. That is heard on your computer only, goes straight into the field, and no AI model, history or file ever gets it. Mac and Windows.
- **Hands-free from the start:** switch on “Wait for Hey Isle” in Settings, Voice, and no key is needed at all. Only its name is listened for, on your computer. Mac and Windows.
- **Show numbers:** say “show numbers” and everything you can press gets one. Then say “seven”, “right click 7” or “double click 7”. No AI needed. Mac and Windows.
- **Edit by voice:** “delete the last three words”, “go to the end of the line”, “select the paragraph”, “next field”.
- **Better hearing:** Isle can use a free, open speech model that runs entirely on your Mac. In our tests it got fewer words wrong than Apple's, most of all in noisy rooms. Get it once in Settings, Voice (about 600 MB, Apple chips, macOS 14 or later). Your voice never leaves the computer.
- **The computer by voice, without AI:** dark mode, brightness, Wi-Fi, lock, sleep, screenshots, the desktop, any settings page, and windows (“put this on the left”, “full screen”, “close this window”). Also sums and measures: “what is 15 percent of 240”, “5 miles in kilometres”.
- **Acts while you talk:** say “open Notes and write a shopping list” and Notes opens before you have finished the sentence. Only harmless things happen early, such as opening, searching and volume. Anything that types, sends or deletes waits until you are done. You can turn it off in Settings, Voice.
- **More without AI:** many more everyday phrases run at once and cost no tokens, and when part of a request does need your model, it only gets that part. “Open YouTube and search for cats” goes straight to the results.
- **Click by place:** “click the second tab”, “open the first video”, “choose the first result”.
- **Connections (MCP):** connect Notion, Linear, your files or any other MCP server in Settings, Connections, by pasting its address, command or JSON. Then ask for it by voice: “find the trip page in Notion”. Services that need it open your browser to sign in. Isle asks before it changes anything there, and a connection only costs tokens when you use it.
- **Volume and brightness:** the notch shows the new level when you change them. macOS still shows its own as well.
- **Battery and headphones:** the notch tells you when you plug in, unplug, run low or fill up, and when headphones or speakers connect.
- **Calendar:** a new widget with today's and tomorrow's events, and a Join button for video calls. The notch tells you when the next one is near.
- **Music:** shuffle, repeat, favourite (Apple Music) and a link to the song (Spotify). Each new song shows its cover and title for a moment. Swipe the closed notch with two fingers to change song.
- **Displays:** choose which screen Isle lives on, hide it while an app fills the screen, and fine-tune how it fits the camera.
- **Outline:** a thin edge around the notch, for dark windows.
- **Live notices:** a new Settings page to turn each of these on or off.

### Changed
- **Dictation writes itself nicely:** filler words go, corrections are put in place, and lists, times and amounts are written as you would type them. This happens on your computer and costs no tokens. Choose “Word for word” if you want every word. Your model only goes over it if you switch that on.
- **One pointer, every time:** whenever Isle opens, searches or presses something outside the notch, its pointer comes out and shows where, with or without AI.
- **“Go back”** now goes back a page. It means the previous song only right after a music command.
- **Let agents use Isle** is now in Settings under Connections, next to what Isle can use itself.
- **A cleaner closed notch:** both sides are the same width and only as wide as they need to be, with one small thing on the left and one on the right. Nothing hides behind the camera, and it opens and closes without the bounce.
- **Screenshots:** take a screenshot and the notch widens for a moment, with a small picture of it on the left and a check mark on the right. Click it to open the clipboard. It also reaches the clipboard sooner.
- **Copying text is silent:** the notch no longer says anything when you copy text or other pictures. They are still kept in the clipboard history.

### Fixed
- The last word is no longer cut off when you let go of the key while still speaking.
- A longer pause for thought no longer ends dictation.
- Very large screenshots and screenshots saved as JPEG now reach the clipboard history too.
- **Music on Linux:** Isle shows what is playing without needing `playerctl` installed, and a new song shows at once. With two players open it follows the one that is playing, not a paused browser tab.
- **Music that can't be read:** the player says so, instead of “Nothing playing”.

## 2.0.3 - 2026-12-25

### Added
- **2048 plays itself:** say “play 2048” and Isle reads the board once, then plays the whole game on its own, without asking your model for every move.

### Changed
- **Fewer tokens:** every request sends about a quarter less text. Settings, files and coding agents are explained to the model only when you ask for something they are needed for.
- **Games with the keyboard:** Isle can press many keys in one go, so it looks at the screen less often.

## 2.0.2 - 2026-12-25

### Added
- **Dictation types while you speak:** the words appear where your cursor is as you say them, and the end puts right what was understood better later. Hold Control Option D (Ctrl Alt D), or tap it once and just talk: it ends after a pause. You can also say “start dictation”, or pick “Type what I say” from the menu bar icon.

### Changed
- **Answers come sooner:** Isle asks your model while you are still finishing, and that early answer is now really used. Before, a small difference such as “two” and “2” threw it away and the question was asked again, which also cost tokens. The connection to Claude Code is opened while you speak, and a finished sentence is noticed sooner.
- **Dictation without a model:** clear speech needs no model any more, so nothing is sent and nothing has to be waited for. It helps only when you correct yourself or count things off.

### Fixed
- **Dictation started with a tap** never ended, so nothing was typed.
- **Words that could not be typed** are copied, so you can paste them.
- **The lyrics button in the player** was hidden on screens that also have the Lyrics widget. It is always there again.

## 2.0.1 - 2026-12-24

### Added
- **What's new, as a poster:** after an update Isle shows once what it brought, with a button on each thing to try it. Settings > General > What's new brings it back.
- **Lyrics in small:** the line being sung, in one column beside your music. It was only medium and large before.

### Changed
- **Far fewer tokens:** a job in your apps now reads roughly 40% less in our test of a 20-step form. Isle sends a new picture only when the list of what is on the screen does not say it all, tells the model only what this job needs, and forgets old looks sooner.
- **The right model for each task:** in Normal mode the strong model is kept for what needs thought, such as writing, planning and design. It finds the way in longer jobs and hands the plain steps to the quick one, which also answers short requests.
- **AI usage:** always has a chart now, by the hour for one day and by the day for longer, with a scale beside it. A bar below shows how much was new, read again (which costs a fraction) and written.
- **Dragging in the customise window:** the widget itself follows your pointer, a dashed place shows where it will land, and the others make room for it, in whichever row you point at.

### Fixed
- **AI usage was cut off:** a long request in the history stretched the page to twice its width, so the chart and the buttons for the time were out of sight.
- **The tip about right-clicking** never came up. It does now, the first few times Isle opens.

## 2.0.0 - 2026-12-24

The big one: a theme that lives with the sky, every widget redrawn for it, and a customise window that explains itself.

### Added
- **Harbour theme:** the island takes the colours of the sky, from dawn to night, in dots and pixels. All 30 widgets are redrawn for it: a little boat sails along your song, the timer is an hourglass, Focus is a lighthouse, the clock has hands made of steps, record covers are printed in the colours of the hour, and every card has the sea at its foot. It is the first one in Settings > Appearance.
- **Weather:** a new widget. In the Harbour theme it is a living picture of a harbour in today's light and weather: the sun crosses the sky, rain leaves rings on the water, storms bring lightning, and at night the lighthouse turns. In every other theme it wears that theme: its colours, its font, and the day as one clear line. Drag along the hours to see the rest of the day. The number says °F or °C; click it to switch. It shows a sample day until you choose your town, and only then asks open-meteo.com for the forecast.
- **How to customise:** Settings now shows that a right-click anywhere on the island opens the customise window, with a button that does the same, and the island says so itself the first few times.

### Changed
- **Customise window:** two clearly different halves. On the left is the shelf of widgets, sorted into Music, Time, Capture, Agents, System and Tools, each with its colour, and every widget has its name and icon above its picture. On the right are your screens and the one you are arranging. Point at a widget there to see its name.
- **Click outside to finish:** a click anywhere outside the customise window saves what you did and brings the normal island back. Escape and Cancel still leave everything as it was.
- **Pixel theme:** its icons are now real pixel icons.

## 0.1.23 - 2026-12-24

### Added
- **Isle as a tool for your coding agent:** Claude Code, Codex and Cursor can ask Isle to look at the screen, work in an app, point something out, or ask you a question in the notch. It is off until you turn it on in Settings > Agents, where you copy the setup for your agent. Each session asks you once before it sees anything, sending, paying and deleting still ask every time, and Esc stops it.
- **Routines:** do something, say "save this as my morning setup", and later "run my morning setup". When the steps are clear it runs without a model. See, add and remove them in Settings > Voice > Routines.
- **Again:** after scrolling, say "again", "a little more", "a lot more" or "back a bit".
- **History:** Settings > AI usage lists the last 60 requests, what Isle did for each, who asked, and how many tokens it took. It stays on your computer, and you can switch it off or clear it.

### Fixed
- **Saying yes in the middle of a job:** a spoken "yes" could leave the job waiting for ever. It now goes on.

## 0.1.22 - 2026-12-24

### Added
- **Draws on your screen:** ask "where do I export this?" or "circle the total" and Isle draws rings, arrows, underlines and short notes right on top of what you see. It is only a picture: you can click through it. It goes when you say "clear it", scroll or change apps. On Mac and Windows.
- **Only show me how:** a switch in Settings > Voice for learning. Isle points, draws and explains, and leaves the clicking to you.
- **Memory:** say "remember that I sign emails with Best, Sam", for everything or for one app. Settings > Voice > Memory shows all of it, and you can add or remove anything. It is kept on your computer and sent to your model with your requests.
- **Quiet in calls:** while another app uses your microphone, Isle says nothing out loud and listens only for its name. On Mac and Windows.

### Changed
- **Answers start sooner:** your model begins to think at your first short pause, Isle looks at the screen while you finish speaking, and it reads the first sentence aloud while the rest is still being written. Nothing is done before you have finished. Switch it off in Settings > Voice > Head start.
- **Fewer steps:** when a job is plainly done, Isle checks that itself instead of asking the model to look once more.
- **Keys in the right place:** a key pasted under the wrong provider is recognised and saved for the right one.

## 0.1.21 - 2026-12-24

### Added
- **Several helpers at once (Mac):** ask for things that can be done side by side, such as "compare flights, hotels and the weather for Rome", and up to four helpers work at the same time. Each has a window and a coloured pointer with its name, and the notch shows how far they are. Stop one by name or all with Esc. Say "close them" when you no longer need their windows.
- **Show me how:** "show me how to do this" makes Isle point at the next thing to press and wait until you have done it.
- **Press things by name:** "click Save" presses the button at once, without asking a model.
- **Menus by name (Mac):** Isle can choose any command from an app's menus without clicking through them.
- **Ask before every step:** a switch in Settings > Voice for people who want to approve everything.
- **Talk to it like on the phone:** speak while Isle is talking, thinking or working and it stops, listens and does what you say instead. Switch it off in Settings > Voice > Interrupt by speaking.
- **Say yes:** when Isle asks before it sends, deletes or changes something, answer with your voice. "Yeah, allow it" does it, "no" leaves it, and anything unclear never counts as a yes.
- **AI usage:** Settings has a page with the tokens Isle has used, by day, by model and by what they were for. It counts from this version on, only what Isle itself asked for, and stays on your computer.
- **Isle has its own pointer:** when it works in your apps, a second pointer glides out of the notch and draws a thin line around what it is about to use. It is as big as your own but has its own shape and colour, so you can tell them apart, and yours goes back to where you left it. Pick its shape (Classic, Modern, Dot, Ring or Cross) and its colour, or switch it off, in Settings > Voice. On a Mac and on Windows.
- **A natural voice:** Isle can read answers aloud with a voice that sounds like a person, spoken on your computer without the internet. Five voices to choose from, in English: Anna, Eve, Mary, Jane and Vera. It is a download of 78 MB, once, only when you press Get it: Settings > Voice.
- **It writes in the app itself:** "email Priya that I am late" opens your mail, presses Compose and writes it there while you watch, instead of opening a finished link. Prefer the quick draft? Settings > Voice > Emails and posts.
- **Files by voice:** "make a PDF of my resume, put it in Downloads and show me", "find last month's invoice", "rename this", "read that contract and tell me the notice period". Nothing is ever written over, deleting means the Trash and asks first, and keys, passwords and app data are out of reach. PDFs on a Mac.
- **Closer looks:** it can enlarge part of the screen to read small text and hit small buttons, select with a triple click, and hold Shift or Command while it clicks and drags.

### Changed
- **Far fewer tokens:** a long job now sends only what changed on the screen, forgets old pictures, and goes back to the quick model as soon as the stronger one has helped it along.
- **Safer (Mac):** Isle never answers a macOS window that asks for a permission or a password, and it stops listening when the screen is locked.
- **Fast mode is much faster:** the quick model now does whole jobs and calls the stronger one only when it is stuck, and Isle starts the next step the moment an answer is complete, about a second sooner each time with Claude Code. In both modes.
- **Chess at full speed:** Isle reads the board off the screen itself and answers within a second or so, without asking a model for every move.
- **Dictation reads as if you had typed it:** with a model chosen, punctuation is set, "um" and false starts go, and "at five, no, at six" becomes "at 6". Without one, simple rules on your computer do the basics and "comma", "question mark" and "new paragraph" work. Line breaks never send a chat message or run a command.
- **The voice panel is new:** one small sign shows who has the word: white bars move with your voice, coloured bars are Isle talking, dots are work. Questions have buttons that say what they do, and an error takes you straight to the setting that fixes it.
- **Settings > Voice is shorter:** the two keys to remember and what is still missing come first, and the voices are tiles you tap to hear. The long list of system voices is gone; they only step in for other languages.
- **Website:** a shorter, simpler front page. The real app at the top, voice, six pages, five Packs, and that is nearly all of it.
- **Website:** the "Buy me a coffee" pop-up now opens only after a download, never by itself. The floating reminder is gone.

### Fixed
- **"Open my browser"** opens your default browser on a Mac again.
- **Speaking to Isle right after it starts** no longer closes the notch when the greeting ends.
- **Accessibility was asked for again and again:** after an update macOS could show Isle as switched on while it no longer counted. Isle now clears that old entry by itself, asks once, and carries on with what you asked for, also when it has to open again. Settings > Voice shows what is allowed.
- **Dictated words are not lost** when Isle may not type yet: they are copied, ready to paste.
- **Listening** is only shown once the microphone is really open, which takes a moment with wireless headphones.

## 0.1.20 - 2026-12-23

### Added
- **Isle uses your computer for you:** say what you want done and it works through any app by itself: it looks at the screen, clicks, types, checks what happened and goes on until it is finished. "Play chess until you win", "do today's Wordle", "write a post about the release", "find that invoice and rename it". There is no limit on steps. It stops when you say stop or press Esc, takes in what you add while it works, and waits when you use the mouse or keyboard yourself.
- **It stays out of the way:** while it works, only a small light and a stop button show inside the notch.
- **Claude sessions by voice:** "ask Claude to fix the login page in my shop project" opens a session in your terminal on that task. It can also bring a running session forward, write the next prompt and wait for the answer.
- **It really plays:** chess with its own engine that knows the rules and looks ahead, and Wordle with a check of every guess.
- **Posts:** "write a tweet about this" opens a finished draft on X, Threads, Bluesky, LinkedIn or Reddit.
- **Voice:** talk to your notch. Hold Control+Option+V (Ctrl+Alt+V on a PC), say what you want and let go, or tap it and just talk. The words appear in the notch as you say them.
- **Voice, Fast and Normal:** Fast does common things the moment they are clear, without asking any model. Normal takes several steps, looks at the result and carries on.
- **Voice runs the whole notch:** "add lyrics to Home", "make me a study screen with a timer and my tasks", "make the player bigger", "accent orange", "undo that".
- **Voice works in your other apps:** open apps and sites, search, play music, press keys, write text where your cursor is, prepare an email or a calendar event, read the window in front. It asks before it sends, pays, deletes or quits anything, and Esc stops it.
- **Voice uses what you already have:** Claude Code, Codex, Gemini CLI or OpenCode signed in as you, Ollama or LM Studio on your computer, or a key for OpenRouter, Anthropic, OpenAI, Google, Groq or any compatible server. Nothing is sent to one until you say yes. Settings > Voice.
- **Dictation:** hold Control+Option+D and Isle types what you say, where your cursor is. "Scratch that" takes it back.
- **Voice stays with you:** after an answer it listens a little longer for the next request. "Shut down" or "stop" only folds it away. Choose Close, Listen on or Stay on in Settings > Voice; with Stay on it waits for "Hey Isle" after a pause, and "stop listening" ends it.
- **Glow:** colours that travel around the notch while you talk, while music plays, a timer runs or an agent works. Pick a palette, one colour or your own mix, and set whether it flows, breathes or stays still, its speed, strength, size, softness and when it shows. It lights up as you change it. Settings > Glow.
- **Screens:** build your own. Add up to nine, name them, give them an icon, reorder, hide or delete them, and put any widget on any of them.
- **Widgets:** everything is a widget now. Clipboard, Shelf, Timer, Stopwatch, Alarm, Agents, Agents today, Now playing and Lyrics can sit on any screen, most in several sizes from Small to Full.
- **Editor:** right-click the island to arrange your screens. The gallery shows the real widgets, live, instead of names. Click or drag one in, drag to reorder, drop it on a tab to move it to that screen, pick its size, and undo any step. Nothing is saved until Done.
- **Start over:** remove everything down to an empty Home, or restore the default layout, from the editor or Settings > Screens.
- **Dock:** show the name of the open tab, of every tab, or none (Settings > Layout).
- **Agents:** Try it (Agents, or Settings > Agents) sends a pretend question the same way Claude Code does, so you can check that Allow and Deny work.

### Changed
- **Models, tidied up:** Settings > Voice shows only what is ready to use, with a menu each for Fast and Normal. Everything else waits under "Set up another", sorted by a plan you already have, a model on this computer, or your own key.
- **Haptics:** one small tap when you point at the notch and it opens. Clicks and alarms no longer tap twice.
- **Updates on a Mac keep your permissions:** from this version on, releases carry the same signature, so macOS should not ask you to allow Isle again each time.
- **Oldest macOS:** Isle now needs macOS 10.15 or newer.
- **Hearing (macOS 26):** Isle listens with Apple's new speech engine and a second one beside it, so it mishears clearly less, also in a noisy room. It no longer cuts you off while you are still talking, and it knows the names of your apps, screens and widgets.
- **"Play chess" plays chess:** asking to play something that is not music no longer opens a music search.
- **Settings order:** what matters most comes first: Voice, then how Isle looks and opens, then its parts. Packs and General are last.
- **Settings** are grouped into cards under clear pages, with search, a Reset for each page that can be undone, and only the options that do something right now.
- **Lighter:** an idle Isle uses about half the processor time it did. It waits to be told that the music changed instead of asking, and looks for agents and the pointer far more cheaply.
- **Lyrics** are part of the player again: under it in the small view, beside it across the full width when the island is expanded.
- **Your layout moves over by itself:** tabs, their order, and every widget on Home and Tools are kept.
- **Packs** set up whole screens, not only tabs, and show a small picture of each one. Undo brings your own layout back.
- **Icons** are your system's own: Apple's symbols on a Mac, Windows' icon set on Windows, and Isle's drawings on Linux.
- **Agents:** when an agent asks for permission, only the question comes down, with Allow and Deny, and it goes back up when you answer. If the island is already open, the question joins the screen you are on.
- **Agents:** a question shows the exact command, on two lines when it is long.
- **Shelf:** dropping files on the notch opens the Shelf only if one of your screens has it.

### Fixed
- **Album covers in Apple Music:** streamed songs show their cover again. Apple Music no longer gives it to other apps, so Isle looks it up at Apple by title, artist and album. On Linux, covers now show too.
- **Packs:** the small pictures no longer run out of their card in Settings.
- **Agents:** Allow and Deny stopped working after a second copy of Isle had run and quit, for example after an update; questions silently went back to the terminal. Isle now notices within a few seconds and reconnects.
- **Agents:** the command in a question no longer loses characters such as & and >.
- **Agents:** Claude Code's own multiple-choice questions and plans stay in the terminal, where you can read them.
- **Home** scrolls as one page; the music player no longer stays fixed at the top.
- **Tools** scroll to the end. In Generate, all of the filler text can be read.
- **Voice memo:** leaving the tool while recording keeps the recording.
- **Prompter:** the island stays open while your script is scrolling.
- **Sliders** in tools fill up to the handle.

## 0.1.19 - 2026-12-22

### Fixed
- **macOS:** downloads no longer open with "Isle is damaged".
- **Updates:** the notes in the update pop-up no longer arrive wrapped in quote marks.
- **Downloads:** a new version appears only once it is ready for every system, so the Mac download is never missing.

## 0.1.15 - 2026-12-22

### Added
- **Website:** a code signing policy page, with how to uninstall on each system.
- **One-line install** for macOS, Windows and Linux from the download page, without the security warnings. Run it again to update.
- **Share anonymous usage (off by default):** an optional switch in Settings > About. When you turn it on, Isle tells us once a day that it is installed, sending only a random number made on your computer, the Isle version, your system and chip. Nothing about what you do, copy or open. Turn it off and nothing is sent.
- **Website:** a small privacy-first counter for page views and download clicks (no cookies, no addresses stored, Do Not Track respected). The privacy page says exactly what it counts. The app itself sends none unless you turn on the switch above.
- **Website:** the features bento is back (live tiles running the real app), and a new "tools" section lets you browse every tool by kind.
- **Copy notice in the notch:** copying anything now shows "Copied" in the closed notch for a moment. Long text says how much: "Copied · 4,812 chars" or "Copied · 38 lines". Pictures say "Copied image".
- **Tuner:** a Tools widget that listens to your microphone while it is on and shows the note and how many cents sharp or flat. It works on your device and keeps and sends nothing.
- **Metronome:** a Tools widget with tempo from 30 to 300, tap tempo, a chosen number of beats per bar, and an accented first beat.
- **Keep awake:** a Tools widget that stops your computer sleeping for 15 minutes, an hour, or until you switch it off, with a small live dot while it runs. It is released when you quit Isle.
- **This Mac:** a new Tools widget with disk space, battery level and health, and live CPU, memory and network cards with a one-minute sparkline.
- **Generate:** make a UUID, a random password (length, character kinds, no look-alikes), the current Unix time or some filler text, and copy it in one tap. Everything is made on your computer.
- **Transform:** turn copied text into pretty or minified JSON, a decoded JWT payload (never verified or sent anywhere), URL or Base64 encoded or decoded, a date from a Unix time, or another letter case, then copy it in one tap.
- **Voice memo:** record a quick memo, play it back and delete it. Memos are saved as files on your computer and never uploaded.
- **Colour:** pick a colour from anywhere on your screen (Mac) or type one, copy it as hex, rgb or hsl, see its contrast against white and black text, and keep your last picks.
- **Ready check:** a live camera preview with a short checklist before you record or join a call: which microphone is in use, how well lit you are, free disk space, framing and notifications. The camera is only on while the panel is open, and nothing is recorded or saved.
- **Prompter:** a scrolling script that sits under the camera, with speed, text size, mirror, reading time and a list of saved scripts. Add it from Customise on the Tools tab.
- **Packs:** pick Everyday, Builder, Scholar, Studio or Listener and Isle sets your tabs, widgets, theme and accent in one go. Offered once after first launch; switch or undo any time in Settings > Packs.
- **Dock:** the page tabs are now a floating dock under the open island. Only the current tab shows its name; hover any tab to see its shortcut (Option or Alt plus 1 to 6).
- **Agents:** permission questions carry a small tag (Read-only, Writes files, Network, Runs a command), sessions show a ring for how full their context is, and Today adds 7-day totals when the agent service reports them.
- **Home:** a Now list at the top shows agents waiting on you, with Allow and Deny in the row, and work that just finished. It disappears when there is nothing to show.
- **Layout:** choose Island (tabs float under it), Command (tabs above the page with a search box) or Desk (a wider sheet with a tab rail) in Settings > Layout.
- **Look:** Settings > Theme has Black and Glass surfaces (Glass falls back to Black where the system cannot blur) and a row of accent dots with a custom colour.
- **Search:** press Cmd+K (Ctrl+K on Windows) while Isle is open to jump to any page, tool or setting by typing its name.
- **Agents:** switch between Sessions and Today with a small sliding tab; Today lists what ran today.
- **Cards:** every card (timer, clipboard preview, widgets, Today on Agents) now shares one rounded look with a thin inner edge, and numbers use one style.

### Fixed
- **Settings:** every section in the sidebar, including About, now fits without scrolling.
- **Tab switching:** moving between tabs of different heights no longer closes the island when the dock slides out from under the pointer. It waits a moment, and stays if the pointer finds it again.

### Changed
- **Website:** the closed-notch section is now a small desktop that cycles through music, timer, agent and copy; the tools section is a window with live search and coloured kinds; downloads are cards, with your own system featured; Packs show the widgets each one puts first; the Pages tour has a clearer caption.
- **Website:** the "Buy me a coffee" block and pop-up now show only on the home, pricing, setup and download pages, not on the changelog, privacy or terms.
- **Closed notch:** back to one pill in the notch, with nothing beside it. The side pills are removed. The Roundness setting now also rounds the closed notch up to its maximum.
- Screenshots can be copied to the clipboard automatically (macOS), and the Agents page is simpler.
- The macOS installer opens in a branded window.
- **Website:** a rebuilt landing page with live demos of the closed island, the six pages, Packs and agent approvals, plus a public changelog page built from this file.
