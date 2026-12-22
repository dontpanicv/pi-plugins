# Credentials

Agents ask a person for a password or token in a private form and use it in commands by reference. Say "ask me securely
for the password": a form with a masked box shows in the conversation (and in your Inbox), and what you type goes to
Pi's encrypted vault, not into the chat. The agent gets an id; its commands get the value as an environment variable. It
is deleted when the agent is done or its time is up.

## For agents

- `vojtech__credentials__tools__ask({ fields: [{ name: "STRIPE_API_KEY", label: "Stripe key" }], why, minutes? })` shows the
  form and answers `{ request, status }`; the conversation gets a notice once a person saved or declined it. A field may
  be `plain` (a user name: not masked) or `multiline` (a private key).
- `__run({ credentials: [request], command, timeout? })` runs a bash command with the values in the variables named.
- `__list({})` names what is kept, `__forget({ credential })` deletes one.

## Where a value goes

- **From the form to the server**, which encrypts it with Pi's vault (`pi.secrets`) and answers the request with nothing
  in it. The request, the transcript and the plugin's own table hold no value.
- **From the server to the session's worker and the command's environment**, for the session that asked only.
- **Deleted** by `forget`, or after `minutes` (an hour by default, a day at most), whichever comes first.
- **Masked** as `[redacted]` in every tool's result while it is kept, also in base64, hex, URL and JSON form, so a
  command that prints it, or a file it was written to, doesn't show it to the model.

## Limits

- The masking stops accidents, not an agent that means to get around it: a command can cut a value up or transform it,
  and the masking doesn't recognize that.
- Once a credential is forgotten or expired nothing knows its value, so nothing masks it: a command that wrote it to a
  file left it there in the clear.
- A backup of Pi made while one is kept holds it encrypted, as every saved secret.
- One form's values are together at most 64 KiB.

Each tool can be switched off per place: Settings, "Agent tools", Credentials.

## Develop

```sh
npm install --ignore-scripts
npm run format
npm run check
npm test
npm run test:page
```
