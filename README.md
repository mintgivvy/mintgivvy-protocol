# Givvy

**Tokens that carry surprises.**

[![Live site](https://img.shields.io/badge/live-mintgivvy.fun-orange)](https://mintgivvy.fun)
![Chain](https://img.shields.io/badge/chain-Solana-blueviolet)

**Contract address:** `not announced yet`

## Overview

Givvy is a Solana project about putting small surprises (pictures, tunes, tiny games) into memos tied to a token. This repository holds the website. Minting tools are not open yet.

## Features

- Live board of the most boosted Solana tokens, with a moving price strip
- Mint address lookup with figures read from a Solana node
- Local pixel preview for artwork (nothing leaves your browser)
- Register-driven contract slot and social icons
- Motion that switches off for people who prefer reduced motion

## Links

- Website: <https://mintgivvy.fun>
- X: not published yet
- GitHub: not published yet
- Whitepaper: [docs/whitepaper.md](docs/whitepaper.md)

## Development

```sh
npm install
npm run build    # writes dist/ and runs every gate
npm run mutate   # proves the gates catch breakage
npm run serve    # preview dist/ on localhost
```

External facts live in `src/register.json`. Each record is `stated`, `absent` or `unconfirmed`; only `stated` records become links or copyable values. Colours live in `src/tokens.css`.
