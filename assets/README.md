# Framelyt PM Brand Assets

Editable SVG sources and Devpost-ready PNG exports for Framelyt PM.

| Asset                            | Use                                         |
| -------------------------------- | ------------------------------------------- |
| `framelyt-logo.svg/png`          | Project thumbnail, favicon, avatar          |
| `framelyt-wordmark.svg/png`      | Devpost header and presentation title slide |
| `framelyt-product-loop.svg/png`  | Product story and demo explanation          |
| `framelyt-architecture.svg/png`  | Technical architecture section              |
| `framelyt-product-brain.svg/png` | Product Brain feature illustration          |
| `framelyt-ide-showcase.svg/png`  | Main product showcase image                 |

The visual system uses deep navy, electric cyan, violet, and mint:

- Navy: `#071329`
- Cyan: `#35E6FF`
- Violet: `#A86CFF`
- Mint: `#62F2C0`

To regenerate PNGs from the SVG sources:

```bash
pnpm exec node scripts/render-assets.mjs
```
