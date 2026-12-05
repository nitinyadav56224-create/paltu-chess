# Phase 0 Discovery & Technical Decision Record — PALTU! Chess Universe

## 1. Environment Audit
- **Host / Build Machine:** Debian 12 Linux (`x86_64`), Node.js 20, Python 3.11, GitHub REST API (`nitinyadav56224-create/paltu-chess`), Cloudflare Workers static publishing (`paltu-chess.sites.tab.bot`).
- **Owner Device:** Android smartphone only (no local desktop Unity Editor / Android Studio).
- **Budget Constraint:** ₹0 initial spend (`free-first`), zero paid cloud/store billing.

## 2. Engine Comparison: Browser-Native (Three.js + WebGL + PWA/WebView) vs Unity 6 + C#
| Criterion | Browser-Native (Three.js + ES Modules + PWA + Android WebView) | Unity 6 + C# |
|---|---|---|
| Instant Play on Android/iOS/PC/Tablet | Instant URL + 1-tap PWA install | Requires multi-GB builds & store/sideload |
| Build Speed on Free CI / Phone Testing | < 5s live publish, ₹0 | Heavy 20–40 min CI runner, large APKs |
| Cross-Platform Protocol | Native WebSocket / HTTPS / JSON | Needs WebGL/Native netcode bridge |
| Physics & Cosmetics Isolation | Pure deterministic JS module (`physics-chess.js`) isolated from `renderer3d.js` | MonoBehaviour / Havok |

**Decision:** Adopt **Browser-Native 3D (Three.js + deterministic JS engines + PWA + Android WebView APK shell)** for Phase 1–2 so Nitin can test every build instantly on Android/PC/Tablet at ₹0, while keeping the server-authoritative protocol ready for Phase 3 multiplayer.
