# Euchre

The classic four-player partnership card game in the browser. You and a bot partner play two bots to ten points, with both bowers, ordering up, going alone, and euchres. It works on phones and desktops, saves as you go, and plays offline once loaded.

**Play it:** https://zach-shirley.github.io/euchre/

## The rules in brief

- 24 cards, nine to ace. Five cards each, five tricks a hand.
- A card is turned up. Each player in turn may make its suit trumps (the dealer takes the card and puts one down) or pass. If all four pass, each may name another suit. If everyone passes again, the hand is thrown in; with **Stick the dealer** on, the dealer must name a suit instead.
- **The bowers:** the jack of trumps (right bower) is the highest card. The other jack of the same colour (left bower) is second, and counts as a trump in every way. Both wear a badge in play, and tapping the trump suit at the top shows the full order.
- The callers need three tricks: 1 point for three or four, 2 for all five, 4 for all five alone. If they fall short they are euchred, and the other team scores 2.

## Development

```
npm install
npm run dev     # http://127.0.0.1:4296
npm test        # rules, scoring and bots
npm run sim -- hard normal 100
npm run build
```

React, TypeScript and Vite. Bots only ever receive their own player's view of the table (`src/engine/view.ts`).

All rights reserved; source is public to read.
