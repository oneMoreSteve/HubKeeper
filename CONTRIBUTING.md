# Contributing

Ideas, bug reports, translations and code are welcome, in English or French.

- **A bug or an idea**: open an issue. Remove tokens, passwords and addresses from what you paste.
- **A security flaw**: see [SECURITY.md](SECURITY.md), not an issue.
- **Code**: for anything larger than a small fix, open an issue first so we agree on the direction.

No game server is needed: a simulated one, with an invented factory, comes with the code
(README → Documentation → Development). Before a pull request:

```bash
npm run check && npm run build
```

Two rules hold for every change: the game's token never reaches the browser, and save files are never edited.
Texts are written in English in the code, with their French version in `web/src/i18n/fr.ts` or
`server/src/i18n/frTexts.ts`. Contributions are published under the project's license, AGPL-3.0.
