# presets/ — template authoring artifacts

Stitch-generated mockups per vertical preset. These are **design + sales
assets**, not code: the storefront renders from the platform's React
components — what transfers is palette (`theme.css`), type (`brand.json
fonts`), hero direction, and the mockup itself as the `preview/` sales
artifact or template-gallery image. `brands/<slug>/` remains the deployable
preset (cloned from `brands/_template`).

Each folder holds `mockup.html` (the Stitch screen, self-contained),
`mockup.png` (thumbnail for galleries), and optionally `theme-draft.css`
(palette/type distilled toward `theme.css`).

| Folder | Vertical | Mode |
|---|---|---|
| `restaurant-menu/` | Restaurant / café (Градска Къща) | catalog (`ordering: false`) + `allergens[]` |
| `trades-service/` | Plumber / electrician (Майстор Плюс) | booking + `serviceRequests` callback intake |
| `retail-bee/` | Fixed-price retail (Медена Ската) | shop + variants + pickup |
| `collectibles/` | Stamps / coins (Фила-Колект) | shop + `stockQty: 1` culture, grade as variant |
| `bakery/` | Bakery (Златна Кора) | shop, order-for-tomorrow |
| `beauty-salon/` | Beauty salon (Салон Елеганс) | booking, weekly slots |
| `farm-produce/` | Farm produce (Зелена Нива) | shop + `variableWeight` |
| `estate-residential/` | Estate agency (ДомВек) | catalog |
| `estate-lettings/` | Estate lettings (РентМастер) | catalog |
| `estate-premium/` | Premium estates (Престиж Естейтс) | catalog, dark |
| `florist/` | Florist (Цветя Розалия) | shop, same-day |
| `fitness-studio/` | Fitness studio (Студио Пулс) | booking |
| `dental-clinic/` | Dental clinic (Дентал Кер) | booking |
| `barber/` | Barbershop (Барбер Класик) | booking, dark hero + slots |
| `patisserie/` | Patisserie (Сладкарница Макарон) | shop, custom-cake orders |
| `garage/` | Auto garage (АвтоСервиз Мастер) | booking + estimates, slots |
| `welder/` | Welder (МеталАрт Заварки) | booking + quote requests |
| `courier/` | Courier (ДоставиБГ) | booking, fixed tiers + tracking |
| `taxi/` | Long-distance taxi (ТрансферПро) | booking, fixed routes |
| `cleaning/` | Cleaning service (Блясък и Ред) | booking, home-size tiers |
| `dogwalker/` | Dog walker (Лапи на Разходка) | booking, recurring schedule |
| `guest-house/` | Guest house (Вила Слънчев Бряг) | catalog, rooms + availability |
| `coffee-roastery/` | Coffee roastery (Кафе Ростерия Аромат) | shop, subscriptions + origins |
| `greengrocer/` | Greengrocer (Зеленчукова Борса) | shop + `variableWeight`, per-kg |

## Regenerating / adding a preset

Authoring-time only — never called during provisioning (Stitch is a Labs
product; committed artifacts have zero runtime dependency).

Canonical path: `gh workflow run stitch-preset -f slug=<slug> -f title=<title>
-f prompt=<prompt>` — the workflow generates + screenshots and pushes
`preset/<slug>-<ts>`; review and merge it (Actions can't open PRs on this
repo, so the run always ends "failed" after the push — check for the branch).
Manual recipe for reference:

```bash
export STITCH_API_KEY=AQ…            # API key (not an OAuth code)
npx @google/stitch create message \
  --project 15946607357404941192 --wait \
  --content "<vertical prompt — Bulgarian text, palette, sections>"
npx @google/stitch download screen <screen-id> --project 15946607357404941192
# → presets/<slug>/mockup.html; screenshot via headless chrome → mockup.png
```

Notes: parallel `create message` calls hit 503s — run sequentially. Stitch
project `15946607357404941192` ("White-Label Storefront Presets") also keeps
the live canvases + design systems for iteration (`create message` can edit a
screen or generate variants).
