# Tany marketing website: master implementation prompt

Paste this whole file into Claude Code, opened in the **marketing website project**. It is self-contained.

---

## 0. Your role and your task

You are a senior front-end developer and UX writer working on **Tany's existing marketing website**. The site is already built, using Ramp.com as its design reference. Its home page still carries placeholder finance content under the name "Acme".

**Your task now is Phase A only: replace the content.** Keep the design, layout and motion exactly as they are. Phase B (new visuals and animation) is documented here for later. **Do not build any of Phase B.** When Phase A is done and checked, stop and report.

### Hard rules

1. Work only inside the current marketing website project. Never open, change or call the Tany application or its backend.
2. Never rebuild the site or a section from scratch. Edit what exists.
3. Keep section order, section heights, grid, spacing, typography, colours, radii and shadows.
4. Keep every GSAP and scroll-triggered interaction: triggers, pins, scrub, timings, easing and scroll distances. If the project uses another animation tool, keep that in the same way.
5. **The large white space in the middle of the page is part of a scroll interaction. Do not remove, shrink or fill it.**
6. **Do not modify the header or the product mega menu**: no text, markup, styles or behaviour.
7. Keep responsive behaviour. Add no breakpoints unless a text change breaks a layout.
8. Add no dependencies.
9. Do not create new images, videos, illustrations or animations.
10. Do not invent features, numbers, customers, quotes, ratings, awards, partners, links, prices or dates.
11. Do not change form handlers, API routes, environment settings or analytics. Change only the words around them, unless a step below says otherwise.
12. Do not push or deploy.

If an instruction here conflicts with what you find in the code, keep the existing behaviour, make the safe text change, and report the conflict.

---

## 1. What Tany is

- Subscription software for **local businesses in India**.
- A business gets **its own web page** for customers and **a dashboard** to handle what comes in.
- The page shows the business's own name, logo and colours.
- Each business sets its own prices and is responsible for its goods, services, delivery and licences. Tany does not sell the food, cars, trips or goods.
- Brand idea: **Make your way. Tany way.** The owner runs the business their way. Tany gives them the online tools.
- Audience: owners of traditional businesses. Many read English as a second language and will mostly look, not read.

### 1.1 The 12 products

**Four main products.** Working features exist in the application code. **This does not prove they are live.** Never label them "Live" or "Available now".

| Product | For | What the code supports (safe basis for copy) |
| --- | --- | --- |
| **TanyEats** | Restaurants, cafes, cloud kitchens | Online menu with availability and stock; cart and orders for delivery, pickup or dine-in; cash payment; order stages; delivery areas and riders; coupons; table **requests** the restaurant confirms by phone; reviews; sales analytics |
| **TanyRetail** | Grocery and kirana, supermarket, textile and garments, hardware, electronics and mobiles, stationery and gifts, other retail | Product catalogue with units and stock; Excel or CSV import; the same ordering and delivery tools as TanyEats (no table requests); coupons; optional returns and monthly grocery orders |
| **TanyMotos** | Used car dealers | Showroom with search and filters; car pages with photos, details and EMI estimate; call the dealer; add a car step by step with drafts; mark cars live, on hold, sold or archived; share kit for a person to share |
| **TanyCabs** | Taxi and cab operators | Booking page in English or Tamil; fare shown from the operator's rate cards and extra charges; traveller sends a booking **request**; operator accepts, rejects or adjusts the fare; manual bookings for phone customers; vehicle and driver records; tour packages |

**Eight products: always labelled "Coming soon".** Show name, logo and the business type only. No features, prices, dates or "Get started" buttons.

| Product | Business type label |
| --- | --- |
| TanyEcom | Online stores |
| TanyExpert | Consultants and professionals |
| TanyGaming | Gaming cafes |
| TanyGarage | Garages and service centres |
| TanyMeat | Meat and fish shops |
| TanyMeds | Pharmacies |
| TanySalon | Salons and spas |
| TanySport | Turfs, courts and sports clubs |

Priority order wherever order is free: **Eats, Retail, Motos, Cabs**, then the eight alphabetically.

### 1.2 Never claim these

| Never say or show | Why |
| --- | --- |
| Test drive booking, buyer enquiry form for cars, lead pipeline, RC transfer | Not found or unfinished |
| Bike listings | The detailed car screens are built for cars |
| Driver or vehicle assignment for a booking, driver app, trip tracking, instant rides, online cab payment, GST invoices | Not built |
| "Book a ride", "Instant booking" | A cab booking is a request |
| Instant table reservation | A table booking is a request |
| Automatic WhatsApp messages, WhatsApp ordering, WhatsApp bots | A person shares or sends |
| QR codes | Unfinished work |
| Live connection with Tally, Busy, Marg, Vyapar or accounting software | Only exported files can be imported |
| AI features of any kind on this page | Depend on services not confirmed |
| Online payments, UPI, payouts | Depend on payment setup not confirmed |
| "Zero commission", "no fees", "set up in minutes", "best", growth or time-saving figures | No proof |
| Customer counts, testimonials, success stories, partner or customer logos, certifications | None are confirmed |
| "Free" as a claim about all products | TanyCabs has no free plan |

### 1.3 Plans (background only)

The home page has no pricing section. **Do not add one and do not show prices.** For reference only: TanyEats, TanyRetail and TanyMotos have a free plan and three paid plans; TanyCabs has paid plans only; paid plans have a 30-day trial.

---

## 2. Writing rules

- Plain, short English. A shop owner should understand each line at first reading.
- One idea per section. **Do not repeat a message from another section.**
- Say what the owner can do. Avoid: platform, solution, seamless, leverage, empower, workflow, ecosystem, agents, scale.
- "your" for the owner; "customers" for their buyers.
- Use the text in this file exactly, including full stops.
- **Two-tone headlines:** where the current heading has a dark part and a grey part, "Dark:" and "Grey:" below map to those parts.
- **Length:** keep each replacement to the same number of lines as the current text at every breakpoint. If a line wraps differently, fix it with the existing container and report it. Do not change type size.
- Sample business names: **Sample Kitchen, Sample Mart, Sample Motors, Sample Cabs**. People in previews are **"Sample customer"**. Money is **₹**. No dollar signs anywhere.

### Message map (why each section exists)

| Section | Its one message |
| --- | --- |
| Hero | Bring your local business online |
| Product window and ticker | This is what a working day can look like |
| Product grid | Find the product for your business type |
| Intro and five cards | **Show** what you sell, in your own brand |
| Guided suggestion panel | Tell us what you sell |
| Scattered-work scene and white space | The problem: your day is spread everywhere |
| Centre statement | Different businesses need different tools |
| Three stories | **How a customer goes from looking to asking or ordering** |
| Banner | Talk to us |
| Two large cards | **Handle** orders and delivery, with you in charge |
| Card marquee | Small daily jobs you can do |
| Closing | Take the next step |

---

## 3. Before you change anything

### 3.1 Inspect

Read the project and write a short inventory:

1. Framework, router, styling method and installed packages. If the project has instruction files (`AGENTS.md`, `CLAUDE.md`), follow them. If its framework version ships documentation in `node_modules`, read what applies before editing.
2. The component and data file for **each section S0 to S18** below. Component names are unknown; find them by searching for the current text.
3. Every GSAP timeline and ScrollTrigger: target, trigger, start, end, pin, scrub. Note which text each one animates, including **hidden or later animation states that the screenshot does not show**.
4. Any text splitting by letter, word or line (changing text can change its timing).
5. Text inside image, SVG, video or Lottie files.
6. What each form does when submitted: the hero email form, the suggestion panel, the closing form and the footer form.
7. The product links already used by the mega menu. **Reuse those addresses** for product links. Read them; do not edit the menu.

### 3.2 Git checkpoint

1. Run `git status`. If this is not a Git repository, tell the user and ask before running `git init`.
2. Check that no secret or `.env` file would be committed.
3. If there are uncommitted changes, commit them as `chore: checkpoint before Tany content` (say so in your report).
4. Tag it: `git tag pre-tany-content`.
5. Work on a new branch: `content/tany-phase-a`.

### 3.3 Baseline

Using the project's existing tools (install nothing), capture the page at **1920, 1440, 768 and 390 px** wide. Scroll slowly through it so scroll animations play. Record the total page height, each section's height, and each pinned trigger's start and end. If you cannot take screenshots, record the measurements in the browser and tell the user.

### 3.4 Content constants

Reuse the project's content file if it has one. Otherwise add one small file in the project's existing style:

| Constant | Value |
| --- | --- |
| `SIGNUP_URL` | Reuse the address the site already uses for sign-up or "Get started". **If none exists, do not guess.** Use `#products` for now and list it as a launch blocker |
| `PRODUCTS_ANCHOR` | `#products` (put this id on section S5 without changing layout) |
| `CONTACT_URL` | The site's existing contact page. If none, `mailto:` the email in S18 |
| Product links | The mega menu's existing addresses |

**Dead links:** if a link has no real destination, show the text without a link or hide it while keeping its space (`visibility: hidden`). Never use `href="#"`.

### 3.5 Section reference sheet (read from the screenshot)

"Likely" motion is a guess from a still image. **Inspect the code and keep what is really there.**

**A. What is there now**

| ID | Layout and composition | Reading order | Likely motion or interaction | Marketing job in the new version |
| --- | --- | --- | --- | --- |
| S0 | Full-width black bar, centred line, close button | Line, link | Close | Send people to products |
| S1 | White bar: logo, three menus, red button | Logo, menus, button | Mega menu | Frozen |
| S2 | Left-aligned, very large heading | Heading, line, field and button | Entry reveal | State the brand promise |
| S3 | Wide rounded grey panel; app window with side rail and three columns; phone overlapping right | Window title, main record, phone | Timed or scroll states | Show a working day |
| S4 | One-line strip: label, items split by rules, faded edge | Label, items | Moving strip, possibly stuck to the screen | Show activity |
| S5 | Two-tone heading and link on the left; 6 x 2 bordered cells; tall dark photo card on the right | Heading, cells, large card | Cell arrows, card hover | Show breadth |
| S6 | Left two-tone heading, two buttons | Heading, buttons | Reveal | Open the "show" chapter |
| S7 | Two large cards; heading above a product mock-up | Heading, mock-up | Scroll reveal, in-card steps | Menu and car details |
| S8 | Three equal cards with arrow buttons: table, dashboard, tile grid | Heading, mock-up | Spinners, chart drawing, moving tiles | Catalogue, fares, brand |
| S9 | Full-width rounded soft panel, dotted curves, centred form, 3 x 2 chips | Heading, field, chips, button | Chip selection, submit | Self-selection |
| S10 | Centred heading; collage joined by dashed paths | Heading, then items | Parallax or drawn paths | Name the problem |
| S11 | Large white area | None visible | Existing pinned or scroll interaction | Turn from problem to answer |
| S12 | Centred two-tone statement and button | Statement, button | Scroll reveal | Bridge to journeys |
| S13a | Text and quote left, large visual right, video button | Heading, link, visual, quote | Text fades in step with scroll; logo glow | Restaurant journey |
| S13b | Large visual left, text and quote right | Mirror of S13a | Same | Car journey |
| S13c | Text left; loading chip and cropped document right | Heading, chip, document | Loading then document states | Cab journey |
| S14 | Wide low banner, text left, dark button right, stripes | Title, text, button | Hover | Offer a conversation |
| S15 | Centred two-tone heading; two equal visuals with title, text and link below | Heading, visuals, captions | Cursor building steps; turning globe | Handle orders and delivery |
| S16 | Centred heading and button; three rows of cards with faded edges | Small line, heading, button, cards | Opposing marquees | Make daily use feel easy |
| S17 | Centred line and joined field and button; rounded bottom edge | Line, form | Submit | Final action |
| S18 | Near-black, six link columns, rule, legal text, address, badges, second form | Links, legal, form | Links, submit | Trust and navigation |

**B. What to do with each**

Phase A for **every** row: keep the current animation and interaction exactly, and create no assets. The last two columns are Phase B.

| ID | CTA after Phase A | Assets already needed now | Later visual (Phase B) | Later motion and interaction (Phase B) |
| --- | --- | --- | --- | --- |
| S0 | See products | None | None | None |
| S1 | Unchanged | None | None | None |
| S2 | Get started; Explore products | None | None | One soft heading rise if none exists |
| S3 | None | None | Real order screens, owner and customer | Order placed, confirmed, preparing |
| S4 | None | None | Small product glyphs | Existing motion only |
| S5 | Contact us; four product arrows | Official logos if present, else text | Wordmarks, real shop photo | Row fade; hover line on four cells |
| S6 | Get started; See how it works | None | None | None |
| S7 | Card links where they exist | None | Menu panel and car listing | Sold out and price change; draft to live |
| S8 | Product arrows; brand arrow hidden | None | Import, requests, brand preview | File to list; accept a request; choose a colour |
| S9 | Depends on form behaviour | None | Same panel | Selected chip tick |
| S10 | None | None | Indian business objects | Existing paths |
| S11 | None | None | Items gather into one page, only if it fits the existing idea | Existing scroll distance |
| S12 | Find your product | None | Type only | Existing reveal |
| S13a | Explore TanyEats | Wordmark if present | Phone to kitchen screen, short film | Menu, cart, order, stages |
| S13b | Explore TanyMotos | None | Real car yard to online showroom, short film | Filter, open car, EMI, call |
| S13c | Explore TanyCabs | None | Fare and request screens, short film | Trip, fare, request, accept |
| S14 | Contact us | None | None | None |
| S15 | Explore TanyEats; Explore TanyRetail | None | Owner order steps; local delivery map | Tap-by-tap stages; drag delivery circle |
| S16 | Explore products | Icons if present, else letters | Screen thumbnails | Hover preview |
| S17 | Depends on form behaviour | None | None | Success tick on real success |
| S18 | Page links; form by behaviour | None | None | None |

---

# PHASE A: DO THIS NOW

Positions below are approximate pixels from the top of a 1920 px wide capture. They help you find sections. They are not values to set.

In every section, **animation and interaction stay as they are**. "Visual: keep" means the same component with new text only.

**If a preview is an image, video or other file with text baked in:** do not redraw it. Keep it, list it as a launch blocker with its file name, and continue.

---

## S0. Announcement bar (top, black)

- **Purpose now:** company news. It makes a **false funding claim**.
- **Concept and value:** point visitors to the products.
- This bar is separate from the navigation. Change only its text and link. If it is built inside the header component, change only those two strings.

| Current | New |
| --- | --- |
| We raised a new round to give you back more of every dollar and hour. | Twelve Tany products for local businesses. Eight are coming soon. |
| Learn more | See products |

- **CTA:** `PRODUCTS_ANCHOR`. **Interaction:** keep the close button. **Assets:** none.
- **Phone:** if it wraps to more lines than before, use "Tany products for local businesses."

## S1. Header and mega menu

**FROZEN. Do not edit.** If you notice finance or "Acme" text in the header, "Solutions", "Customers" or mega menu panels, **report it only**. Keep the logo and "Sign in".

## S2. Hero (≈128 to 500)

- **Purpose now:** headline, one line of support, email box and button.
- **Concept and value:** Tany brings a local business online.
- **Approved content. Do not reword:**

| Element | Content |
| --- | --- |
| Headline | Make your way.<br>Tany way. |
| Description | Everything you need to bring your local business online. |
| Primary CTA | Get started |
| Secondary CTA | Explore products |

- The screenshot shows the headline on one line at 1920 px. **The words must match exactly; keep the current wrapping** unless forcing the two-line break keeps the hero's height and all scroll positions unchanged. Report which you did.
- **CTA change (approved):** replace the email box and "Send enquiry" with two buttons in the same row and at the same height.
  - Primary: the existing red button style. Goes to `SIGNUP_URL`.
  - Secondary: the site's existing light grey button style (as on "View demo" lower down). Goes to `PRODUCTS_ANCHOR`.
  - On phones, stack them only if the old form stacked, with the same total height.
  - **Do not delete the enquiry handler.** The closing and footer forms may use it. Report that the hero no longer collects email.
- **Visual:** keep. **Assets:** none.
- **Accessibility:** both are real links with visible focus.

## S3. Hero product window and phone (≈523 to 1253)

- **Purpose now:** shows a bill-paying screen with a phone in front.
- **Concept:** an order arriving at Sample Kitchen. **Value:** the owner sees what came in.
- **Visual:** keep window, side rail, three columns and phone. Change text only.
- **On-screen card titles and labels:**

| Current | New |
| --- | --- |
| Acme (window title) | Sample Kitchen |
| ← Back to Bills | ← Back to Orders |
| Missing info | New |
| Northbeam Coffee / Invoice NB-2041 · Due | Order #1042 / Delivery · 3 items |
| Kite Analytics / Invoice KA-0930 · Pay… | Order #1041 / Pickup · 2 items |
| Pallet & Co / Payment alert · PC-202… | Order #1040 / Delivery · 1 item |
| Ready for review | Preparing |
| Brightline / Reminder · BL-2025 | Order #1039 / Pickup · 4 items |
| Avatar letters N, K, P | 42, 41, 40 (or O if two characters do not fit) |
| Draft | New |
| Northbeam Coffee INV# NB2041 | Delivery order #1042 |
| Overview / Activity | Details / History |
| Vendor | Customer |
| Northbeam Coffee / ap@northbeam.co · Last paid $12,400.00 | Sample customer / Cash on delivery |
| See past bills | View order |
| Entity / Acme Holdings Inc. | Outlet / Sample Kitchen |
| Invoice / Email / Documents | Items / Delivery / Payment |
| Northbeam Coffee (right panel) | Order #1042 |
| Invoice total / $2,418.20 | Order total / ₹540 |
| Bills (phone title) | Your order |
| Green "qb" badge | A plain neutral square with "T" in the same size. This looks like another company's mark |
| $184,000.00 to Ledger sync | Order #1042 · Received |
| Dana Whitfield | Sample customer |

- Replace any other finance text in later states or tabs using the same scenario: items "Chicken biryani", "Paneer tikka", "Lime soda"; stages New, Confirmed, Preparing, Out for delivery, Completed.
- **CTA:** none. **Animation and interaction:** keep. **Assets:** none.
- Add an accessible description: "Illustration of a restaurant order screen with sample data."

## S4. Activity ticker "BUSINESS IN MOTION." (≈1280)

- **Purpose:** a moving strip of business events. **Value:** many kinds of daily activity.
- The screenshot shows it twice. This is probably one pinned or sticky strip captured twice. **Inspect; do not remove either instance.**
- Keep the label **BUSINESS IN MOTION.**
- Items, in this order:

`NEW CAR LISTED` · `ORDER RECEIVED` · `TRIP REQUESTED` · `NEW STORE ORDER` · `ORDER CONFIRMED` · `PRODUCT ADDED` · `ORDER READY` · `MENU UPDATED` · `ORDER COMPLETED` · `STOCK UPDATED`

- Changes from now: RIDE REQUESTED → TRIP REQUESTED; ORDER DELIVERED → ORDER COMPLETED; INVENTORY UPDATED → STOCK UPDATED.
- These are examples, not a live feed. Add no times, counts, places or "live" badge. **CTA:** none.
- The round "N" button in the capture is the Next.js development badge. Ignore it.

## S5. Product grid (≈1400 to 2096). Anchor `#products`

- **Purpose now:** a customer-count claim, 12 fictional company logos in 6 × 2 cells, and a large photo card with a savings figure.
- **Concept:** the 12 cells become the 12 products. **Value:** "there is one for my kind of business."

| Element | Current | New |
| --- | --- | --- |
| Heading, dark | Join 80,000 of the world's most driven teams | Find the Tany |
| Heading, grey | growing 3x faster than the typical business. | made for your kind of business. |
| Link | Read the report → | Contact us → (`CONTACT_URL`) |

- If the shorter heading uses fewer lines, keep the block's height with the existing spacing.
- **Cells, in this order (left to right, top row first):**

| # | Product | Small label under it | State |
| --- | --- | --- | --- |
| 1 | TanyEats | Restaurants and cafes | Arrow, linked |
| 2 | TanyRetail | Shops and supermarkets | Arrow, linked |
| 3 | TanyMotos | Used car dealers | Arrow, linked |
| 4 | TanyCabs | Cab operators | Arrow, linked |
| 5 | TanyEcom | Coming soon | No arrow, not linked |
| 6 | TanyExpert | Coming soon | No arrow, not linked |
| 7 | TanyGaming | Coming soon | No arrow, not linked |
| 8 | TanyGarage | Coming soon | No arrow, not linked |
| 9 | TanyMeat | Coming soon | No arrow, not linked |
| 10 | TanyMeds | Coming soon | No arrow, not linked |
| 11 | TanySalon | Coming soon | No arrow, not linked |
| 12 | TanySport | Coming soon | No arrow, not linked |

- The screenshot has arrows on cells 2, 4, 9 and 10. Move them, through the cell data, to cells 1 to 4. If arrows also drive hover effects, keep the effect on cells 1 to 4 only.
- **Logos:** use official files only if the project has them: `tany<name>-wordmark.svg` or `tany<name>-icon.svg` (for example `tanyeats-wordmark.svg`). Otherwise set the product name as text in the current wordmark style. **Never draw or imitate a logo.** The label sits under the name without changing cell size. For screen readers include the business type for the eight too: name, type, "coming soon".

- **Large card (right):**

| Current | New |
| --- | --- |
| Orbitly (small label) | Coming soon |
| $1M+ | 8 more |
| saved on global spend | products on the way for other businesses |
| ↗ button | Hide it, keeping its space, unless a coming-soon page already exists |

- The dark photo placeholder (a person's silhouette): keep it in Phase A. It is not a real customer. Add no name to it.
- **Animation:** keep. **Assets:** product logos (optional now).

## S6. "Show" intro (≈2255 to 2462)

- **Purpose now:** introduces the platform. **Concept and value:** show customers what you sell.

| Element | Current | New |
| --- | --- | --- |
| Dark | One platform for every dollar. | Show what you sell. |
| Grey | Agents for every workflow, around the clock. | On a page with your own name on it. |
| Primary | Switch in days, not months | Get started (`SIGNUP_URL`) |
| Secondary | View demo | See how it works (scroll to S13) |

## S7. Two large cards (≈2500 to 3150)

The tops of these cards and any section text above them are hidden or faded in the screenshot (a scroll reveal caught mid-way). **Inspect the code for their full headings** and replace all of them. Keep each heading's two-tone split.

### S7a. Left card: TanyEats

- **Current:** expense heading ending "…file themselves", a message bubble and a payment card. **Value:** keep the menu current.
- **Heading:** Dark: **Your menu.** Grey: **As it is today.**

| Current | New |
| --- | --- |
| $38.20 at Corner Market, charged to "Design offsite". | Paneer tikka marked sold out. |
| Grabbing your receipt from email… nothing for you to do. | Meals price changed to ₹120. |
| Memo set to "Team supplies". | Your online menu shows the change. |
| Card: acme | Sample Kitchen |
| Card: NETWORK / Business Signature | TanyEats / Your menu |
| Chip-like strip | Keep the shape. It is decoration |

- Replace the three emoji only if they show payment or receipt objects; use the project's existing icons.
- **CTA:** the card links to TanyEats if it already links somewhere.
- **Note for later:** the dark card still looks like a payment card. List it as a priority Phase B item.

### S7b. Right card: TanyMotos

- **Current:** heading ending "…chasing approvals", an invoice inside an admin window, and a draft side panel. **Value:** each car has its details in one place.
- **Heading:** Dark: **Every car.** Grey: **With the details buyers ask for.**

| Current | New |
| --- | --- |
| Acme Admin | Sample Motors |
| Fieldwork Studio™ | Sample hatchback |
| Bill to: / 120 Market St, Springfield, 01101 | Details: / Petrol · Manual |
| Invoice details: Date / Invoice # / Due | Listing: Year 2021 / 32,000 km / 1 owner |
| Description / Rate / Amount | Item / Detail / (leave third header empty) |
| Software license / $225.00 / $11,250.00 (highlighted) | Price / ₹5,45,000 / Shown |
| Design services / $1,000.00 / $50,000.00 | Service history / Added / Shown |
| Support / $5,000.00 / $5,000.00 | Photos / 12 / Shown |
| Subtotal: $66,250.00 | Status: Draft |
| Draft (side panel) | Draft |
| Line items | Car details |
| Software… | Overview |
| Category | Section |
| Design… | Features |

## S8. Three smaller cards (≈3175 to 3822)

All keep their ↗ button: link to the product, except S8c (see below).

### S8a. TanyRetail (was accounting)

- **Heading:** Dark: **Your shelves.** Grey: **Listed from a file.**
- **Table:** headers "Merchant / Ledger category" → "Product / Category". Status "Categorizing…" → "Adding…". If a finished state shows categories, use the categories below.

| Product | Small line | Finished category |
| --- | --- | --- |
| Ponni rice 5 kg | Bag | Grocery |
| Sunflower oil 1 L | Bottle | Grocery |
| Tea powder 250 g | Pack | Beverages |
| Bath soap | Piece | Personal care |
| Notebook | Piece | Stationery |
| Wheat flour 1 kg (sixth row) | Pack | Grocery |

- Update avatar letters to each product's first letter. Replace search and toggle labels, if any, with "Search products" and "All / New".
- **Value:** a long product list need not be typed one by one. **Do not** mention Tally or AI.

### S8b. TanyCabs (was banking)

- **Heading:** Dark: **Your rates.** Grey: **A fare for every trip request.**

| Current | New |
| --- | --- |
| Cash & Treasury | Bookings |
| Overview / Forecast (New) / Automations / Documents | Requests / Today (keep badge: New) / Upcoming / All |
| Total balance / $612,480.12 | New requests / 3 |
| All-time earnings / $13,902.55 | Upcoming trips / 5 |
| Any chart | Keep the shape; replace labels with weekday names; no money values |
| Requires your approval | Waiting for your answer |
| N avatar | S |
| $30,000.00 withdrawal by Northwind | Airport transfer · Sample customer |
| From Checking · Expires in 21 hours | 2 passengers · Sedan · Fare ₹1,450 |
| ✓ Approve | ✓ Accept |

- Do not show a driver being assigned.

### S8c. Your brand (was integrations)

- **Heading:** Dark: **Your name.** Grey: **Your logo and your colours.**
- **Visual:** keep the grid of coloured tiles. Read them as colour choices. If any tile is a real company's logo, replace it with a plain coloured shape of the same size.
- **CTA:** hide the ↗ button but keep its space, unless a branding page exists.
- **Value:** the page looks like the owner's business.
- Remove "200+ Integrations with the tools you already use" everywhere, including alt text.

## S9. Suggestion panel (≈3983 to 4839)

- **Purpose now:** collects a company website and a task, offers AI recommendations.
- **Concept and value:** "tell us what you sell".

| Element | New |
| --- | --- |
| Heading | Find your Tany<br>in a tap. |
| Text field placeholder | Your business name |
| Question | What do you sell or offer? |
| Chips (same order and grid) | Food and drinks · Groceries · Other shop goods · Cars · Cab trips · Something else |
| Button | Show my product |
| Footer line | We use your answers to suggest a Tany product. Read our Privacy Policy. |

**Decide by what the code does. Do not add new logic or a backend call.**

| What you find | What to do |
| --- | --- |
| It shows results using logic in the front end | Rewrite results: Food and drinks → TanyEats; Groceries and Other shop goods → TanyRetail; Cars → TanyMotos; Cab trips → TanyCabs; Something else → "See all 12 products" linking to `#products` |
| It sends data to a service or sales inbox | Keep the handler and field names. Change the button to "Send my details" and the footer line to "By sending this, you agree to our Privacy Policy." Report where the data goes and which old option values it sends |
| It does nothing | Make the button a link to `#products`, labelled "Explore products". Remove the footer line but keep its space. Chips may keep their selected style |

- Remove the claim that AI suggests content. Link "Privacy Policy" only to a real page.
- If the field's stored name is "company website", change the visible label and placeholder only, and report it. If the field validates for a web address, report it as a blocker; do not rewrite the handler.
- **Interaction and animation:** keep chip selection, focus and background lines.

## S10. Scattered-work scene (≈5070 to 5830)

- **Purpose now:** a collage of disconnected finance tools. **Concept:** one busy day without an online page. **Value:** the owner recognises their own day.
- **Heading:** Too many places to look?
- **Sub-line:** Calls, chats and notebooks. Just one busy day.
- Keep every element, position, line and motion. Change text only. All names are generic.

| Current | New |
| --- | --- |
| Receipt photo, "Send" button | Handwritten order slip (keep the graphic), "Send" |
| Folder: Receipts | Order slips |
| Riley: Can you submit your expenses today? | Customer: Is this still available? |
| Form: Enter your card details / Expiry date / Security code / What's your first pet's name? | Your name / Phone number / Delivery address / Which item was it? |
| ▲ The details entered do not match | ▲ Some details are missing |
| File: invoice.pdf | price-list.pdf |
| Folder: [UNPAID] Invoices | Unread messages |
| Three green sheets: Receipts | Orders |
| Columns: Date / Employee / Description / Category / Amount / Approved? | Date / Customer / Item / Type / Amount / Done? |
| Rows | "Customer A" to "Customer D"; items Rice, Meals, Saree, Cab trip; types Shop, Food, Shop, Trip; amounts in ₹; Yes, No, Pending |
| Travel_Policy_2026.pdf / Share | price-list-old.pdf / Share |
| Company policy / Last updated… | Price list / Updated last month |
| Jordan: Is this flight in policy? | Customer: What's today's menu? |
| Round "X" app icon with badge "!" | Neutral phone icon, same size, badge "!" |
| Gmail "M" icon with badge 7,261 | Neutral message icon, badge "9+" |
| Re: VP approval required | Re: change my order |
| Flight search: Round trip / 1 / Economy | One way / 2 passengers / Sedan |
| Springfield / Where to? / Departure – Return | Pickup / Where to? / Date and time |
| Trip summary / Select flights | Trip details / Choose a vehicle |
| SPRINGFIELD TO PORTLAND, OR · MAR 15 – MAR 18 | PICKUP TO AIRPORT · SAT 6:00 AM |
| Five airline marks and $ prices | Five plain shapes, prices "₹ ?" |
| Coastal Supply Co. | Stock notes |
| Home / Bills / Vendors / Reports | Home / Items / Orders / Notes |
| Payrolls / Active payrolls / Pay group 1… | Call log / Today / Missed call 1… (country codes → "—", dates → times such as 10:05) |
| Casey: hey quick question | Customer: Can you send the price? |

- The cab and call-log items illustrate the problem only. They do not promise Tany handles calls or chats. **Do not add copy saying Tany collects messages or calls.**

## S11. Centre white space and pinned interaction (≈5834 to 8541, about 2,700 px at 1920 wide)

**PRESERVE COMPLETELY.**

- It belongs to the existing scroll interaction, probably continuing from S10. The screenshot cannot show what happens inside it.
- **Inspect it.** Do not change height, spacers, pin, start, end, scrub or timeline order.
- Scroll through it in the running site. If it reveals finance or "Acme" text, logos or numbers, replace **text only**, using this story: scattered items come together into one clear online page.
- Approved lines for any text states, in order; use only as many as there are slots:
  1. Your day is all over the place.
  2. Give customers one place to look.
  3. Your items, in one list.
  4. Your page, with your name.
- Report every state you found, with its timeline position. If there is no text, change nothing.

## S12. Centre statement (≈8565 to 8960)

| Element | Current | New |
| --- | --- | --- |
| Dark | Trained on the know-how of 80k+ finance teams. | Food, cars and cab trips work differently. |
| Grey | One platform for the age of agents. | So your Tany does too. |
| Button | Explore Acme Intelligence | Find your product (`#products`) |

- It may be the end of the pinned interaction. Keep its trigger.

## S13. Three stories (≈9016 to 12065)

- **Purpose now:** three product stories with large visuals and **fabricated testimonials**.
- **Concept:** three customer journeys. **Value:** how a customer goes from looking to ordering or asking.
- **Remove every quote, person, job title and company.** Put the "journey line" in the quote's place, with **no quotation marks**. Put the two "caption" lines where the name and job title were. Keep their styles and space.

### S13a. TanyEats (text left, visual right)

The heading is mostly hidden in the screenshot (only "…accounting teams." shows). Find and replace it fully.

| Element | New |
| --- | --- |
| Heading, dark | From their phone |
| Heading, grey | to your kitchen. |
| Link (was "Learn about Ledger Agent") | Explore TanyEats → |
| Journey line (was quote) | Browse the menu. Add to cart. Choose delivery, pickup or dine-in. |
| Caption 1 (was name) | For restaurants and cafes |
| Caption 2 (was title) | Options depend on what you offer |
| Lower link (was "Read their story") | Hide, keeping space |
| Large "Ledger" wordmark | The official TanyEats wordmark if present, else the text "TanyEats". Remove the three-layer "Ledger" mark, keeping any animated container and red glow |
| Watch video button | Hide, keeping space. If it plays a real file, report what the file shows; do not play finance footage |

### S13b. TanyMotos (visual left, text right)

| Element | New |
| --- | --- |
| Heading, dark | Buyers look first. |
| Heading, grey | Then they call you. |
| Link | Explore TanyMotos → |
| Journey line | Search your cars. Open one. See photos, price and an EMI estimate. |
| Caption 1 | For used car dealers |
| Caption 2 | EMI shown is an estimate |
| Lower link | Hide, keeping space |
| Office illustration | Keep for Phase A. It shows no real customer. Mark as top Phase B replacement |
| Watch video button | Same rule as S13a |

### S13c. TanyCabs (text left, document panel right)

| Element | New |
| --- | --- |
| Heading, dark | Fare first. |
| Heading, grey | Then the trip request. |
| Link (was "Learn about Policy Agents") | Explore TanyCabs → |
| Journey line | Enter the trip. Compare vehicles and fares. Send a request. |
| Caption 1 | For cab operators |
| Caption 2 | You accept or reject each request |
| Lower link | Hide, keeping space |
| Loading chip: Analyzing policy | Working out the fare |
| Document title: Northgate T&E Policy | Sample Cabs fare |
| Nov 2026 | Airport transfer |
| All employees | 2 passengers · 2 bags |
| Sam Ortiz / Policy Agent | Sample customer / Sedan |
| Projects | Fare details |
| Body paragraph | Base fare and extra charges are shown before the request is sent. The trip is confirmed only when the operator accepts. |

- Replace later states of this animation with: Base fare ₹1,200 · Night charge ₹150 · Airport charge ₹100 · Total ₹1,450 (tax depends on the operator's settings). The panel is cropped at the right edge by design; keep that.
- Do not mention AI.

## S14. Banner (≈12231 to 12452)

| Element | Current | New |
| --- | --- | --- |
| Title | See what agents can take on. | Not sure where to start? |
| Text | Get a personalized view of the busywork agents can lift off your team. | Tell us about your business. We'll point you the right way. |
| Button | View demo | Contact us (`CONTACT_URL`) |

- Keep the striped decoration.

## S15. Two large cards: handle orders and delivery (≈12615 to 13720)

| Element | Current | New |
| --- | --- | --- |
| Dark | Grow the team. | Customers order. |
| Grey | Shrink the paperwork. | You stay in charge. |
| Sub-line | You had red tape. Now you have a business again. | For restaurants and shops that take orders. |

### S15a. Left card: order steps

The current graphic looks like an automation rule builder. Tany does **not** run custom rules, so label it as **steps the owner takes**.

| Current | New |
| --- | --- |
| When a bill is created | A delivery order arrives |
| If the · Amount · is at least · $5,000.00 × | First · you check · then tap · Confirm (remove the ×, keep its space) |
| Require · DO · Department Owner (+) | Prepare · KT · Your kitchen or packing team (hide the +) |
| Notify · VO · Vendor Owner Manager | Send out · RI · Your rider |
| Cursor tag: Admin | Owner |

| Below the card | New |
| --- | --- |
| Title | Every order has a next step. |
| Text | Move each order along, from new to completed. Your customer can check its status. |
| Link (was Enterprise solutions) | Explore TanyEats → |

### S15b. Right card: delivery area

| Element | New |
| --- | --- |
| Visual | Keep the globe in Phase A |
| Title | You choose where you deliver. |
| Text | Set your delivery range and areas. Add your own riders. |
| Link (was Global spend management) | Explore TanyRetail → |

- A globe suggests worldwide delivery. Add no wording about countries. Mark it as a priority Phase B replacement.

## S16. Everyday jobs marquee (≈13890 to 14931)

- **Purpose now:** a wall of **fabricated testimonials**.
- **Concept:** small jobs an owner can do. **Value:** it feels manageable. These are **not** testimonials: no quote marks, people, stars or company names.

| Element | New |
| --- | --- |
| Small line (was "80,000 teams and counting") | Everyday jobs |
| Heading (was "The receipts are in.") | Small jobs. Sorted. |
| Button (was "View demo") | Explore products (`#products`) |

- In each card: logo square = product icon or first letter; top line (was name) = product; second line (was title) = business type; body = the job.

| Row | Product / type | Job |
| --- | --- | --- |
| 1 | TanyEats / Restaurant | Mark a dish as sold out. |
| 1 | TanyRetail / Shop | Bring in products from Excel or CSV. |
| 1 | TanyMotos / Car dealer | Save a car as a draft. Finish it later. |
| 1 | TanyCabs / Cab operator | Set rates for each type of trip. |
| 2 | TanyRetail / Shop | Update stock as your shelves change. |
| 2 | TanyMotos / Car dealer | Mark a car sold and take it off your page. |
| 2 | TanyCabs / Cab operator | Add night or hill charges. |
| 2 | TanyEats / Restaurant | Pause new orders when the kitchen is full. |
| 3 | TanyMotos / Car dealer | Share a car's link from your phone. |
| 3 | TanyCabs / Cab operator | Enter a booking for a phone customer. |
| 3 | TanyEats / Restaurant | See table requests, then call to confirm. |
| 3 | TanyRetail / Shop | Create a coupon for your shop. |

- If a row needs more cards to loop smoothly, repeat that row's four in the same order. Never leave an old card. Keep card size, speed, direction, edge fade, hover pause and reduced-motion behaviour.

## S17. Closing (≈15130 to 15425)

- **Heading** (was "Less busywork. More business."): **Open your doors online.**
- **Form, decide by what it does:**

| What you find | Field placeholder | Button |
| --- | --- | --- |
| It sends the email as an enquiry or lead | Your email | Send enquiry |
| It starts sign-up | Your email | Get started |
| It does nothing | Replace the field with one centred "Get started" link to `SIGNUP_URL`, same box height | Get started |

- Remove "for free" and "work email". Success and error messages: "Thanks. We have your email." / "That did not work. Please try again." Use the success message only if the handler really succeeds.
- Keep the white block's rounded bottom corners.

## S18. Footer (≈15425 to 16875)

- **Value:** easy finding and honest business details.
- Keep six columns and styles. Replace all finance links. Show a link only if its page exists; otherwise show plain text **only** in the "Coming soon" and "Shop types" lists, and omit other items.

| Column 1: Company | Column 2: Products | Column 3: Coming soon | Column 4: Built for | Column 5: Shop types | Column 6: Policies |
| --- | --- | --- | --- | --- | --- |
| About us | TanyEats | TanyEcom | Restaurants and cafes | Grocery and kirana | Terms of Service |
| Pricing | TanyRetail | TanyExpert | Shops and supermarkets | Supermarket | Privacy Policy |
| Contact us | TanyMotos | TanyGaming | Used car dealers | Textile and garments | Refunds and Cancellation |
| | TanyCabs | TanyGarage | Cab operators | Hardware | Shipping and Delivery |
| | | TanyMeat | | Electronics and mobiles | Data Deletion |
| | | TanyMeds | | Stationery and gifts | |
| | | TanySalon | | Other retail | |
| | | TanySport | | | |

- Keep the footer's current minimum height if a footer reveal effect depends on it.
- **Legal row:** link Terms of Service and Privacy Policy only if those pages exist. If they do not, report a **launch blocker**. Remove "Editorial Guidelines". Keep "Manage Preferences" only if it opens a real consent control.
- **Remove:** all three placeholder disclosures, the "Acme" copyright line, the placeholder address and phone, the "CITY" badge, both app store badges, and any social link without a real Tany profile.
- **Copyright:** © 2026 Tany. All rights reserved.
- **Line under it:** Tany provides software. Each business is responsible for its own goods and services.
- **Business details** (taken from the application code; **the owner must confirm them before launch**):
  - Tany
  - No. 1/30/2, Mahizh Kudil, Nethaji Street, Piravaloor, Okkur Block, Sivaganga District, Tamil Nadu 630557
  - Support: +91 80726 56887
  - manibalan.raja@fameix.in
- **Footer form line** (was "Join the 80,000+ businesses…"): Have a question? Leave your email.
- **Footer form:** same decision table as S17. If it only starts sign-up, change the line to "Ready to begin?". If it does nothing, show one "Contact us" link in the same space and remove the line.

## S19. Hidden content (whole project)

Also replace content you cannot see in the screenshot:

| Item | Content |
| --- | --- |
| Home page title | Tany: Bring your local business online |
| Meta and social description | Everything you need to bring your local business online. |
| Social title | Make your way. Tany way. |
| Image alt text and labels | Describe the new content; start preview descriptions with "Illustration of" |
| Social image, favicon | Keep if already Tany. If finance or Acme, report it as a blocker |
| Mobile-only and tablet-only variants | Same content as desktop |
| Structured data | Remove ratings, reviews, counts and finance types |

**Final search.** Search the source and visible text, ignoring case, for: `acme`, `$`, `dollar`, `finance`, `invoice`, `bill`, `expense`, `receipt`, `ledger`, `treasury`, `bank`, `card details`, `payroll`, `vendor`, `reimburs`, `spend`, `accounting`, `approval`, `agent`, `80,000`, `80k`, `3x`, `$1M`, `200+`, `Northbeam`, `Orbitly`, `Halden`, `Lumenfield`, `Quillon`, `Corvid`, `Nimbus`, `Fernway`, `Brightwave`, `Vanta`, `Marlowe`, `Oakr`, `Tessa`, `Aster`, `Springfield`, `555-`.

Review each match; do not blindly replace. `$` is normal in code, and "card" is often a component name. Do not rename code identifiers only to remove a word. Matches in the frozen header or mega menu are reported, not edited. "Billing" in a real legal page is fine.

---

# PHASE B: DOCUMENTED FOR LATER. DO NOT BUILD

Start only when the user separately approves a named section. The full storyboards are in `TANY_WEBSITE_VISUAL_PLAN.md`. Summary:

| Priority | Section | Later improvement |
| --- | --- | --- |
| 1 | S13b | Replace the office illustration with a real dealer's yard becoming an online showroom |
| 1 | S7a | Replace the payment-card shape with a storefront identity card or menu screen |
| 1 | S15b | Replace the globe with a local delivery-area map |
| 1 | S3 | Real product screens captured from Tany with sample data |
| 2 | S5 | Real photo in the large card; product icons in cells |
| 2 | S8c | Live brand-colour demonstration |
| 2 | S10, S11 | New artwork for scattered items and their coming together |
| 2 | S13a, S13c | Real ordering and fare screens; short videos |
| 3 | S7b, S8a, S8b, S15a | Real screen captures inside the existing frames |
| 3 | S9, S16, S17 | Small interaction polish |

---

## 4. Check your work

1. Run the project's own commands from `package.json`. Run its TypeScript check (or `npx tsc --noEmit` if TypeScript is already installed), its lint command, and a production build. Report results exactly. Do not fix unrelated old errors; list them.
2. Compare with the baseline at **1920, 1440, 768 and 390 px**:
   - Same section order.
   - Section heights and total page height unchanged (report any difference over 8 px and why).
   - Pinned triggers start and end at the same places relative to their sections.
   - The centre white space is the same.
   - No horizontal scrolling, clipped, overlapping or unexpectedly wrapped text.
3. Scroll down and up through the whole page twice. Resize once, then reload halfway down the page.
4. Test with reduced motion turned on.
5. Check the header and mega menu behave as before. `git diff pre-tany-content` must show no change to their files, except the two strings of S0 if the bar lives there.
6. Test every button and link. Test forms **without sending real data to a live service**: stop at validation unless a safe test mode exists.
7. Check the browser console for new errors.
8. Confirm `package.json` dependencies are unchanged.

## 5. Report, then stop

Give the user:

1. Files changed, section by section.
2. Check results, with any failures shown.
3. Before and after screenshots or measurements.
4. What you found inside the white space interaction.
5. Form behaviour found, and which option you used.
6. **Launch blockers:** missing sign-up address, missing policy pages, finance text baked into media, finance text in the frozen header or mega menu, unconfirmed business details.
7. Anything you could not verify.

Commit on the branch only if the user asks. **Do not push, deploy or begin Phase B.**

## 6. Before publishing (for the owner)

Code being present does not show a feature works for real customers. Test each item on the live Tany service. If one fails, remove or soften its line.

| Claim on the website | Test | Sections |
| --- | --- | --- |
| A business can sign up and its page opens | Create a new business | S2, S6, S17 |
| Menu changes, sold out, order pause, table requests | TanyEats | S7a, S16 |
| Orders: delivery, pickup, dine-in, cash, stages, status check | Place and complete test orders | S3, S13a, S15a |
| Delivery range, areas and riders | One delivery | S15b |
| Excel or CSV import, stock, coupons | TanyRetail | S8a, S16 |
| Car details, drafts, sold cars hidden, search, EMI, call, sharing | TanyMotos on a phone | S7b, S13b, S16 |
| Fare shown, request sent, accept or reject, rates, charges, manual booking | TanyCabs. Mobile code and place search must work for travellers | S8b, S13c, S16 |
| Own name, logo and colours | Change them and view the page | S6, S8c |
| Contact and enquiry forms reach a person | Send one test | S9, S14, S17, S18 |
| Business name, address, phone, email; policy pages | Compare with registration papers | S18 |
