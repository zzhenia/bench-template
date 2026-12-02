# Chat

One agent chat for every bench app: the conversations of one Bench job, as Bench shows them. Bench keeps them
(its chat store and gateway sessions); an app only relays.

## Behaviour

- A list over the chat: the job's Main, its other conversations, threads under what they grew from, terminals
  and shells. "+" starts a chat, a Terminal (Claude Code on the Mac) or a Shell; all of them show in Bench too.
- Messages, input, keys, quotes, threads, attachments (images, PDF, EPUB), the Jira switch and the Toggl clock work
  as in Bench's chat. Enter sends, Shift+Enter is a new line.
- Every message carries what the app says is on screen (`benchChat.context()`); "<agent> sees: …" over the input.
- The sidebar is on the right, resizable, ⌘] opens and closes it, full screen on a phone. It stays alive while
  closed, so a half-typed message and open terminals survive. Light and dark follow the app.
- Shift+drop from Finder into the message box types the paths (`core/ui/terminal/droppath.js`).

## Parts

- `relay.py` — the server side, a FastAPI router: `relay.router(sid, main, name, agent, convo, term)`.
- `side.js` — the sidebar in the app's page; any `[data-chat-toggle]` element opens it.
- `chat.html` — the sidebar's page (served at `/chat` with the app's settings).
- `chat.js`, `chat.css` — the panel itself; an app that draws its own panel loads these and sets `window.EC_HOST`
  (see the top of `chat.js`).
