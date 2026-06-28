# Structra v1.0.0-alpha (build v3)

Peer-to-peer knowledge management — Notion + GitHub + Discord in one.

## License

This project is open source and released under the MIT License. See [LICENSE](LICENSE) for details.

## Setup

```bash
npm install
cp .env.example .env
# Add ANTHROPIC_API_KEY to .env
npm run dev
```

## Build installer

```bash
npm run build:win    # → .exe
npm run build:mac    # → .dmg  
npm run build:linux  # → .AppImage
```

## Signaling server (internet peer discovery)

```bash
cd signaling-server && npm install && npm start
# Deploy free: railway up
```

## What's working in v3

- Rack / shelf / page CRUD with base-26 IDs (AAA…ZZZ)
- Shelf folders auto-created: pages/ images/ videos/ tables/ formulas/ windows/
- Live metadata.json index — topics, tags, links updated on every node op
- All 14 block types rendered: H1-H3, text, bullet, number, toggle,
  callout, divider, formula (KaTeX), image, video, table, window
- Slash palette: /h1 /image /katex /table /window /matlab and 10 more
- Formula editor with KaTeX live preview
- Table builder (N×M grid, inline edit)
- Window system: spawn OS process, stream stdout/stderr to page panel
- WiFi peer discovery (UDP broadcast, no server)
- Internet peer discovery (WebRTC + signaling server, no port forwarding)
- Push/pull shelf sync with SHA-256 file diffing
- CROW AI agent (13 tools including metadata search and topic lookup)

## Architecture rule

No module imports another module. Everything via station.emit(MSG.EVENT, payload).
