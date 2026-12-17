# Tany Marketing Creative Guide

**For:** discussion and manual approval, one section at a time.
**Date:** 30 November 2026

> **This is not an implementation prompt.** Nothing here should be built until that section is approved. The website's design, layout, section order, typography, colours, animations, interactions, white space and pinned scrolling stay as they are. Every headline and visual below is a **proposal**. Until you approve one, the current content stays.

---

## 0. How to use this guide

1. Read sections 1 to 3 once.
2. Approve sections one at a time, using the cards in section 5.
3. Before approving a visual, check its source in section 4 and its transfer entry in section 8.

### What this is based on

| Source | How it was checked |
| --- | --- |
| Website | The full-page screenshot `tany-marketing-reference.png` (1920 × 16875). The website's code was **not** seen |
| Application | Source files and asset folders in the Tany project on this computer, including unfinished work |
| 12 product animations | Played in a test browser and viewed as still frames. Four main products at several moments; the other eight at one late moment |
| Images and logos | Viewed on contact sheets |
| Interactive screens | **Read as code only.** They were not run for this guide |

- Seeing something in code or an animation **does not prove it works on the live service**.
- Screen positions and motion on the website are read from a still image. "Likely" means a guess; check the website's code.
- File paths are relative to the **Tany application folder** unless stated.

### Status words

| Word | Meaning |
| --- | --- |
| **Direct** | Copy and use without editing |
| **Adapt** | Copy, then change the copy before use |
| **Reference** | Do not copy into the website. Use it to redraw or recreate the look |
| **Exclude** | Do not transfer |

---

## 1. The biggest findings

1. **Your best marketing asset already exists.** Each of the 12 products has a 3D "how it works" animation. For Eats, Retail, Motos and Cabs, an empty room builds into a branded business. This is the "physical business to online" story, made in Tany's own style.
2. **The first 4.95 seconds of the four main animations show no phone screen, price or business claim.** Only the caption on top must be hidden. This was checked on frames at 1.0, 2.5, 3.5 and 4.95 seconds.
3. **The later parts are not safe to publish as they are.** They show "0% commission", "Every rupee is yours", "in 3 minutes", made-up star ratings, "↑ live" counts, coins flying to the till, test drive booking (Motos), "30 min delivery" (Retail) and "3 min away" (Cabs).
4. **Every animation can jump to any moment.** Each file offers `window.renderAt(seconds)` and `window.LOOP` (15.6 seconds). So you can export clean video or still images, or link the animation to scrolling.
5. **All 12 products have official logos** (icon, symbol, light and dark wordmark). All 48 are SVG files with no outside links or live text.
6. **Onboarding already has phone previews that change with a business's name, logo, colours and corner style.** They suit the brand-colour card.
7. **Very little new artwork is needed** for a first version.

**A correction to earlier advice:** `TANY_WEBSITE_VISUAL_PLAN.md` told you not to treat these animations as proof and then planned new scenes and a photo shoot instead. That advice was written without viewing them. Having now seen them, **reuse them first**; a photo shoot is optional. For visuals, use this guide.

---

## 2. Creative direction

**Idea: "Watch your business come online."**

- **One visual language:** the 3D rooms for big story moments; clean product screens for small cards. Do not mix in new illustration styles.
- **Each animation appears once.** Repeating a scene weakens it.
- **90% visual:** hide the animations' own captions. The website's headline does the talking.
- **From Ramp:** calm panels, one focal point, motion tied to scrolling. **From Cashfree:** show an Indian business journey step by step. Borrow principles, not assets.
- **Backgrounds:** each animation uses a product tint (Eats `#D0FAE5`, Retail `#DBEAFE`, Motos `#FFEDD4`, Cabs `#FCE7F3`). The drawing area is transparent, so set the copy's `--ground` value to the website's panel grey. Product colours then stay inside the room and logo, and the page stays calm.
- **Tany red:** `#E5270B`.
- **Always show the light theme.** The files turn near-black when the visitor's device uses dark mode.

---

## 3. Inventory of what exists

### 3.1 Product how-it-works animations

Folder: `public/brand/`. Self-written HTML files using **Three.js 0.160.0**, loaded from `cdn.jsdelivr.net`, and the **Space Grotesk** font from Google Fonts. Each is 15.6 seconds long, square, and plays at 0.8 speed (about 19.5 seconds per loop). Used today in `app/(admin)/onboarding/onboarding-wizard.tsx` (`StoryFrame`).

| File | Sample business | Shows | Marketing use |
| --- | --- | --- | --- |
| `tanyeats-how-it-works.html` | Chennai Kitchen | Restaurant, homes, orders, scooters | Adapt |
| `tanyretail-how-it-works.html` | Murugan Stores | Grocery, clothing and dairy store, scooters | Adapt |
| `tanymotos-how-it-works.html` | Velan Cars | Car showroom, price tags, sold car | Adapt |
| `tanycabs-how-it-works.html` | Ravi Travels | Cab office, rate tags, car trip | Adapt |
| `tanyecom-`, `tanyexpert-`, `tanygaming-`, `tanygarage-`, `tanymeat-`, `tanymeds-`, `tanysalon-`, `tanysport-how-it-works.html` | Sample names | Eight coming-soon businesses with booking or order screens | **Exclude for now** |

The sample business names are invented examples. Check that none matches a real business you should not name.

**Why exclude the eight:** they show booking, ordering, prescription upload and commission claims for products that are not built. Their opening seconds were not checked frame by frame. Revisit them as clearly labelled "Coming soon" art only after checking.

**Scene timing of the four main files**

| Seconds | What happens | Verdict |
| --- | --- | --- |
| 0 to about 3.5 | Empty room; walls, furniture, stock or cars, sign and awning arrive | **Safe after hiding the caption** |
| About 3.7 to 4.95 | View pulls back to show nearby homes and a road | **Safe after hiding the caption** |
| 5.0 onwards | Phone rises, with the sample business's screen. Motos, Cabs and Retail labels appear from about 5.7 | Phone screen needs editing |
| About 6.5 to 8.7 | Order or booking markers fly from homes | Eats and Retail: usable. Motos: represents test drives, so remove. Cabs: usable as "requests" |
| About 8.7 onwards | Scooters deliver; a car is sold and driven away; a cab makes a trip | Eats and Retail: usable where delivery is offered. Motos: end at "SOLD", before the drive. Cabs: needs the label change below |
| About 11 to 12.6 | Coins fly to the till | **Remove** (suggests online payment is collected) |
| About 11.7 to end | "0% commission" badge | **Remove** |

**Exact places to edit, in a copy only** (line numbers as of today)

| Change | Eats | Retail | Motos | Cabs |
| --- | --- | --- | --- | --- |
| Font link | 9 | 8 | 9 | 8 |
| Three.js address (`importmap`) | 30 | 28 | 30 | 29 |
| Spoken description (`aria-label`), which repeats the claims | 34 | 32 | 34 | 33 |
| Phone screen (`drawScreen`) | from 307 | from 330 | from 293 | from 298 |
| Order or booking markers (`ORDERS`) | 367 | 408 | 370 | 375 |
| Coins (`COINS`) | from 369 | from 410 | from 378 | from 383 |
| Commission badge (`badge`) | from 374 | from 415 | from 383 | from 388 |
| Captions (`CAPS`) | from 432 | from 473 | from 424 | from 430 |
| Playback speed | 547 | 595 | 550 | 565 |

- **Phone screen:** remove the `★` rating, "↑ live" counter, "orders/rides/test drives today" box and "Marketplace/Aggregator commission ₹0" line. Retail: change "Checkout · 30 min delivery" to "Checkout". Motos: change "Book a test drive" to "Call dealer". Cabs: change "Book a ride" to "Send request" and remove "3 min away", "5 min away", "8 min away".
- **Cabs tag** (line 382): change "Ride booked" to "Request accepted". The moving car then illustrates the operator's own trip. Tany does **not** assign drivers or track the trip. For the safest version, end before the car moves.
- **Motos:** remove the booking markers. Cut before the sold car drives away.

### 3.2 Ways to place an animation on the website

| Option | How | Good | Watch out | Advice |
| --- | --- | --- | --- | --- |
| **A. Exported video** | In an offline step, call `renderAt` for each frame, then encode MP4 and WebM with a still poster | Light, smooth on cheap phones, no 3D code on the site | Needs a video tool at build time; re-export after edits | **Recommended** |
| **B. Still image** | Export one frame | Smallest | No motion | Reduced-motion and fallback |
| **C. Live frame (`iframe`)** | As the application does | Sharp; edits are easy | Heavy: 3D graphics and large shadows per frame. Run one at a time and load only when visible | Only if video is not good enough |

Technical notes for option C:

- Self-host the three Three.js files: the main module, `RoundedBoxGeometry.js` and `RoomEnvironment.js` (version 0.160.0, MIT licence; the first file may need its companion build files, so copy the package's own build set and test).
- The application uses `sandbox="allow-scripts"` only. The website then **cannot call** `renderAt`, and self-hosted modules need a cross-origin (CORS) header. For scroll control, add a small message listener inside the copied file, with an origin check.
- Add `?theme=light`. Use `?video=1` to stop automatic playing when the frame will be driven from outside.
- For video export, `?video=1&theme=light`, wait for `window.ready`, call `window.brandRefresh()`, then `window.renderAt(t)`. This worked in the test browser. Use `t` from 0 to 4.95 for the clean opening.
- Hide the caption with the style `.cap { display: none }` in the copy. At narrow widths the file also shifts the drawing down by 28 px for the caption; remove that too.

### 3.3 Logos and brand files

| Asset | Path | Notes |
| --- | --- | --- |
| Tany logo (mark and name) | `public/brand/tany-logo.png` | 916 × 320 picture file. No SVG version was found in `public/brand/` |
| Tany mark | `public/brand/tany-icon.png` | 320 × 320 |
| App icons | `public/brand/icon-192.png`, `public/brand/icon-512.png`, `app/icon.png`, `app/apple-icon.png` | Keep the website's own if already Tany |
| Product icon (coloured tile) | `public/brand/tany<product>-icon.svg` | 12 files |
| Product symbol | `public/brand/tany<product>-glyph.svg` | 12 files |
| Wordmark for light backgrounds | `public/brand/tany<product>-wordmark.svg` | 12 files |
| Wordmark for dark backgrounds | `public/brand/tany<product>-wordmark-dark.svg` | 12 files |
| Logo display rules | `components/logo.tsx` | Reference |
| Product tints | `app/globals.css`, `--ground-tany…` values | Reference |

`<product>` is one of: `eats`, `retail`, `motos`, `cabs`, `ecom`, `expert`, `gaming`, `garage`, `meat`, `meds`, `salon`, `sport`.

Typeface: Space Grotesk (`app/layout.tsx`). The website appears to use it already.

### 3.4 Illustrations and pictures

| Path | What it is | Verdict and reason |
| --- | --- | --- |
| `public/storefront/location-shop-v3.webp` | 3D shop with the Tany "T" sign, pink background, 1280 × 533 | **Adapt** (crop; background may need to blend). Confirm ownership |
| `public/onboarding/step-1.jpg` to `step-4.jpg` | 3D car, cut-away car, car display, sales counter | **Reference or optional.** A different style from the animations; ownership not recorded |
| `public/onboarding/step-5.jpg` | Car with a diagnostic tool and tick | **Exclude:** suggests an inspection |
| `public/tanyretail/category-icons/snacks-beverages/` | 12 photo-style food pictures plus 1 small copy | **Optional** for the shop card. Confirm how they were made and the right to use them; resize (originals are about 1 to 2 MB each) |
| `public/offer-easy-finance.png`, `offer-quality-checked-cars.png`, `offer-transparent-documentation.png` | Car dealer banners | **Exclude:** they promise finance help, checked cars and ownership transfer |
| `public/preview-car.jpg` | Photo of a branded car in a showroom | **Exclude:** another company's brand and signage; rights unknown |
| `public/sri-murugan-motors-logo.png` | A motor business's logo | **Exclude:** may belong to a real business |

### 3.5 Interactive and customer-facing screens

These are application components. Many need Tany's server or database, so **the website should recreate their look, not import them**, unless marked Adapt.

| Screen | Source path | Verdict | Supporting needs and cautions |
| --- | --- | --- | --- |
| Restaurant phone preview | `components/onboarding/restaurant-preview.tsx` | **Adapt** | `lib/theme/tokens.ts` (radius and readable text colour; the file also uses `zod`, so copy only those parts), `cn` from `lib/utils.ts`, Hugeicons, theme colour classes. Remove the star icons |
| Shop phone preview (changes by shop type) | `components/onboarding/retail-preview.tsx` | **Adapt** | Same, plus `lib/verticals/retail-types.ts`. Remove the star icons |
| Cab booking phone preview | `components/onboarding/cabs-preview.tsx` | **Adapt** | Same basics. Change "Reliable rides and outstation trips" to "Local and outstation trips". Check that every tab shown exists |
| Order status steps | `components/restaurant/store/order-sheet.tsx`, `components/restaurant/order-status-badge.tsx` | Reference | Use the wording in `lib/restaurant/orders.ts` |
| Orders board and new-order pop-up | `components/restaurant/live-board.tsx`, `new-orders-popup.tsx`, `ops-grids.tsx`, `order-detail.tsx` | Reference | Server data and maps |
| Menu availability switch | `components/restaurant/availability-toggle.tsx` | Reference | Calls the server |
| File import steps | `components/restaurant/import-wizard.tsx`, `import-preview-table.tsx` | Reference | Server actions; crop out AI options |
| Delivery area setup | `components/restaurant/service-area-form.tsx` | Reference | Maps service |
| Restaurant and shop storefront | `components/restaurant/store/` (`web-home.tsx`, `app-home.tsx`, `dish-card.tsx`) | Reference | Many dependencies |
| Chat-style order helper | `components/restaurant/store/order-assistant.tsx` | Reference | Do not present it as AI or WhatsApp |
| Car listing card and gallery | `components/cars/car-grid-card.tsx`, `buyer-gallery.tsx` | Reference | Needs real car photos you may use |
| EMI estimate | `components/cars/emi-calculator.tsx`, `lib/cars/emi.ts` | Reference | Label as an estimate |
| Tany Score card | `components/cars/tany-score-card.tsx` | Exclude for now | A score is easy to read as an inspection |
| New car price comparison | `components/cars/new-car-comparison-card.tsx` | Exclude for now | Implies savings |
| Car share panel | `components/cars/share-kit-panel.tsx` | Reference | It has changes not yet saved to the shared repository |
| Cab fare breakdown | `components/cabs/fare-breakdown.tsx` | Reference | Crop the "advance" line; online payment is not built |
| Cab accept, reject, adjust | `components/cabs/booking-ops.tsx` | Reference | Show no driver assignment |
| Dashboards and charts | `components/restaurant/restaurant-dashboard.tsx`, `components/dashboard/`, `components/cabs/dashboard.tsx`, `components/charts/charts.tsx` | Reference | Database. Never show real figures |

### 3.6 Onboarding motion and small animations

| Item | Source path | What it does | Verdict |
| --- | --- | --- | --- |
| Caption story for products | `components/onboarding/product-story.tsx` | Rotates captions over a large icon | Reference the motion only; **do not copy captions** from `lib/products.ts` (they include unproven claims) |
| Product carousel for phones | `components/onboarding/product-carousel.tsx` | Swipeable product cards | Reference |
| Product ruler | `components/onboarding/scroll-ruler.tsx` | Tick marks to move through products | Reference |
| "Scroll products" nudge | `components/onboarding/scroll-hint.tsx`, `scroll-hint-nudge` in `app/globals.css` | Bouncing arrow | Not needed |
| Find my Tany | `components/onboarding/find-my-tany.tsx` | Describe a business, get a product suggestion | Reference for layout. **Do not copy its server or AI call** |
| Creating your showroom | `components/onboarding/creating-showroom.tsx` | Five pictures cross-fading | Not needed |
| Numbered steps that open in turn | `components/settings/domain-steps.tsx` | Done, current and later states | Reference for the order-steps card |
| Moving shine on text | `components/ui/shimmering-text.tsx` | Needs `motion` | Reference; do not add a library for it |
| Celebration bursts | `components/onboarding/confetti.ts`, `components/cars/confetti.tsx` | Confetti | Not recommended: too playful here |

### 3.7 Do not transfer

| Item | Reason |
| --- | --- |
| `.local-uploads/` | Photos uploaded by businesses. **Customer data** |
| `.env`, `.env.*`, any key or secret file | Credentials |
| `lib/db/`, `drizzle/`, `app/api/`, server actions, `workers/`, `scripts/` | Backend |
| `demo-data/`, test files | Not marketing material |
| `components/share/`, `lib/share/` | Unfinished campaigns work, including QR codes |
| `components/super/` | Tany's internal admin, including unfinished WhatsApp screens |
| `components/blocks/realtime-transcriber-01.tsx` | Voice tool part; depends on an outside service |
| `floorplan/index.html` | A map of the code |
| `TanyApps/` | A second, partial copy; the checked animation files match. Use `public/brand/` |

---

## 4. Which asset goes where

| Section | Recommended visual | Source | Status |
| --- | --- | --- | --- |
| S0 Announcement bar | None | None | None |
| S1 Header | Unchanged | Existing | Frozen |
| S2 Hero | Typography | None | None |
| S3 Hero product window | A restaurant order arriving, in the existing window and phone | Order screens and wording | Reference |
| S4 Ticker | Optional small product symbols | Glyph SVGs | Direct |
| S5 Product grid | 12 wordmarks; Tany shop in the large card | Wordmarks; `location-shop-v3.webp` | Direct; Adapt |
| S6 Intro | Typography | None | None |
| S7a Menu card | Restaurant phone preview | `restaurant-preview.tsx` | Adapt |
| S7b Car card | Car details sheet in the existing window | `car-grid-card.tsx` | Reference |
| S8a Shop card | File becoming a product list | `import-preview-table.tsx` | Reference |
| S8b Cab card | Requests waiting for an answer | `booking-ops.tsx` | Reference |
| S8c Brand card | Shop preview changing colour | `retail-preview.tsx` | Adapt |
| S9 Suggestion panel | Product symbols on the choices | Glyph SVGs | Direct |
| S10 Scattered work | Keep the existing collage | Existing | Text only |
| S11 White space | Leave as it is | Existing | Preserve |
| S12 Statement | Typography | None | None |
| S13a Restaurant story | **Eats 3D animation** | `tanyeats-how-it-works.html` | Adapt |
| S13b Car story | **Motos 3D animation** | `tanymotos-how-it-works.html` | Adapt |
| S13c Cab story | Keep the existing chip-and-document motion with fare content. **Option:** Cabs 3D animation | `fare-breakdown.tsx`; `tanycabs-how-it-works.html` | Reference; Adapt |
| S14 Banner | Existing stripes | Existing | Keep |
| S15a Order steps | Existing node graphic with order stages | `lib/restaurant/orders.ts` | Reference |
| S15b Delivery | **Retail 3D animation** in place of the globe | `tanyretail-how-it-works.html` | Adapt |
| S16 Card marquee | Product icons | Icon SVGs | Direct |
| S17 Closing | Existing layout | None | None |
| S18 Footer | Tany logo | `tany-logo.png` | Direct (test on the dark background) |

---

## 5. Section-by-section recommendations

Each card has the same 12 points. **Unless stated:** keep the website's current animation and interaction, and add nothing new to its layout. Positions are approximate pixels from the top of the screenshot.

---

### S0. Announcement bar (0 to 50)

1. **Name and purpose:** top news bar. It now makes a finance funding claim.
2. **Heading:** Twelve Tany products for local businesses. Eight are coming soon.
3. **Support:** link, "See products".
4. **Value:** there is a Tany for many kinds of business.
5. **Visual:** text only.
6. **Reuse:** none.
7. **Path:** none.
8. **Adaptation:** none.
9. **Composition:** unchanged single centred line.
10. **Interaction:** existing link and close button.
11. **New media:** none.
12. **Supporting files:** none.

**Approve first:** the current funding claim should not be published.

### S1. Header and mega menu (50 to 128)

1. **Name and purpose:** navigation, already made for Tany.
2. **Heading:** unchanged.
3. **Support:** unchanged.
4. **Value:** unchanged.
5. **Visual:** unchanged.
6. **Reuse:** nothing to add. If a logo inside the mega menu ever needs checking, compare it with the official SVGs.
7. **Path:** none.
8. **Adaptation:** none.
9. **Composition:** frozen.
10. **Interaction:** frozen.
11. **New media:** none.
12. **Supporting files:** none.

The open mega menu is not in the screenshot, so it was not reviewed.

### S2. Hero (128 to 500)

1. **Name and purpose:** the brand promise.
2. **Heading (approved):** Make your way. / Tany way.
3. **Support (approved):** Everything you need to bring your local business online.
4. **Value:** your business, online, your way.
5. **Visual:** the words. No new picture.
6. **Reuse:** none.
7. **Path:** none.
8. **Adaptation:** none.
9. **Composition:** unchanged. The screenshot shows the headline on one line.
10. **Interaction:** **keep the current email box and "Send enquiry" for now.** Your earlier brief approved "Get started" and "Explore products" as buttons. This brief asks to preserve the current content, so decide separately whether to make that change.
11. **New media:** none.
12. **Supporting files:** none.

### S3. Hero product window and phone (523 to 1253)

1. **Name and purpose:** first proof of the product. It now shows bills.
2. **Heading:** none. Window title: Sample Kitchen.
3. **Support:** labels only: New, Preparing, Delivery order #1042, ₹540.
4. **Value:** a customer orders; you see it.
5. **Visual:** restaurant orders in the window; the same order in the phone.
6. **Reuse:** order stage names and the layout of the order list, order detail and status steps.
7. **Paths:** `lib/restaurant/orders.ts`; `components/restaurant/store/order-sheet.tsx`; `components/restaurant/order-detail.tsx`; `components/restaurant/new-orders-popup.tsx`.
8. **Adaptation:** recreate inside the website's existing window and phone with sample data. Do not import application components.
9. **Composition:** side rail, order list left, order detail centre, items and total right, phone overlapping on the right.
10. **Interaction:** keep existing states. See storyboard A.
11. **New media:** no artwork. New text and layout inside the mock-up.
12. **Supporting files:** none from the application.

**Why not a 3D animation here:** visitors should see an actual product experience first; the 3D rooms are saved for the stories.

### S4. Ticker "BUSINESS IN MOTION." (about 1280)

1. **Name and purpose:** moving list of business moments. It is already Tany content.
2. **Heading:** BUSINESS IN MOTION. (keep).
3. **Support:** suggested items: New car listed · Order received · Trip requested · New store order · Order confirmed · Product added · Order ready · Menu updated · Order completed · Stock updated.
4. **Value:** one family of products, many daily jobs.
5. **Visual:** text; optional small symbol before each item.
6. **Reuse:** product symbols.
7. **Paths:** `public/brand/tanyeats-glyph.svg`, `tanyretail-glyph.svg`, `tanymotos-glyph.svg`, `tanycabs-glyph.svg`.
8. **Adaptation:** display at about 14 px in a single neutral colour if the website's method allows; otherwise skip.
9. **Composition:** unchanged strip.
10. **Interaction:** existing movement. No "live" dot, times or counts.
11. **New media:** none.
12. **Supporting files:** the four SVGs.

"Ride requested" is better as "Trip requested", because a cab booking is a request. The strip appears twice in the screenshot, probably a capture effect; check the code.

### S5. Product grid and large card (1400 to 2096)

1. **Name and purpose:** social proof now (fictional logos and a savings figure); becomes the product range.
2. **Heading:** Find the Tany / made for your kind of business.
3. **Support:** under each name, the business type; "Coming soon" on eight. Large card: **8 more** / products on the way for other businesses.
4. **Value:** "there is one for me."
5. **Visual:** 12 official wordmarks. Large card: the Tany storefront.
6. **Reuse:** wordmarks and storefront art.
7. **Paths:** `public/brand/tany<product>-wordmark.svg` (12); `public/storefront/location-shop-v3.webp`.
8. **Adaptation:** wordmarks Direct, with equal visual height. Crop the storefront to the card's shape around the shop and apply the card's existing dark fade. Test it: the pink background may look soft; if it does, keep the current dark card.
9. **Composition:** same 6 × 2 grid. Order: Eats, Retail, Motos, Cabs, then Ecom, Expert, Gaming, Garage, Meat, Meds, Salon, Sport. Arrows on the first four only.
10. **Interaction:** existing hover and arrows; arrows link to the mega menu's product pages.
11. **New media:** none. Optional later: a wider Tany storefront render on a neutral background.
12. **Supporting files:** 12 SVGs, one WebP.

### S6. Intro (2255 to 2462)

1. **Name and purpose:** opens the product cards.
2. **Heading:** Show what you sell.
3. **Support:** On a page with your own name on it.
4. **Value:** your own online presence.
5. **Visual:** typography.
6. **Reuse:** none.
7. **Path:** none.
8. **Adaptation:** none.
9. **Composition:** unchanged heading and two buttons. Proposed labels: Get started · See how it works.
10. **Interaction:** "See how it works" scrolls to S13a. "Get started" needs an official address.
11. **New media:** none.
12. **Supporting files:** none.

### S7a. Large left card: restaurant menu (2640 to 3150)

1. **Name and purpose:** first product card. Now an expense card.
2. **Heading:** Your menu. / As it is today.
3. **Support:** three short lines: Paneer tikka marked sold out. · Meals price changed to ₹120. · Your online menu shows the change.
4. **Value:** the menu customers see stays current.
5. **Visual:** phone menu in place of the payment card.
6. **Reuse:** the onboarding restaurant preview.
7. **Path:** `components/onboarding/restaurant-preview.tsx`.
8. **Adaptation:** name "Sample Kitchen", neutral city line, website grey, Tany red as primary. Remove star icons and the "Bestseller" tag. Add a sold-out state, designed to match the real menu (check `components/restaurant/store/dish-card.tsx`).
9. **Composition:** message bubble stays above; the phone's top half rises from the bottom edge, cropped by the card as the payment card is now.
10. **Interaction:** existing reveal. Storyboard B.
11. **New media:** none required. Dish photos optional (the preview uses blank squares).
12. **Supporting files:** see section 8, group C.

### S7b. Large right card: car details (2640 to 3150)

1. **Name and purpose:** second product card. Now an invoice.
2. **Heading:** Every car. / With the details buyers ask for.
3. **Support:** labels: Price, Year, Kilometres, Owner, Photos, Draft, Live.
4. **Value:** buyers can check a car before calling.
5. **Visual:** a car listing inside the existing admin window.
6. **Reuse:** car card and gallery layout.
7. **Paths:** `components/cars/car-grid-card.tsx`; `components/cars/buyer-gallery.tsx`.
8. **Adaptation:** recreate as a sheet with sample values (Sample hatchback, ₹5,45,000, 2021, 32,000 km).
9. **Composition:** photo area on top, detail rows in the existing document, side panel for sections.
10. **Interaction:** existing highlight moves down the rows; status Draft to Live.
11. **New media:** **one car photo** you own, number plate hidden. Until then, use a plain car symbol (`tanymotos-glyph.svg`).
12. **Supporting files:** the glyph SVG.

### S8a. Small card: shop product list (3175 to 3822, left)

1. **Name and purpose:** now accounting automation.
2. **Heading:** Your shelves. / Listed from a file.
3. **Support:** table: Product, Category, "Adding…".
4. **Value:** no need to type a long list one item at a time.
5. **Visual:** rows filling in.
6. **Reuse:** import preview layout; shop-type categories.
7. **Paths:** `components/restaurant/import-preview-table.tsx`; `components/restaurant/import-wizard.tsx`; `lib/verticals/retail-types.ts`.
8. **Adaptation:** recreate in the existing table with sample goods (rice, oil, tea, soap, notebook, flour). No AI, Tally or accounting names.
9. **Composition:** unchanged table window.
10. **Interaction:** the existing "Categorizing…" spinner becomes "Adding…", then a category.
11. **New media:** none.
12. **Supporting files:** none required.

### S8b. Small card: cab requests (middle)

1. **Name and purpose:** now banking.
2. **Heading:** Your rates. / A fare for every trip request.
3. **Support:** New requests 3 · Airport transfer · Fare ₹1,450 · Accept.
4. **Value:** you set rates and answer each request.
5. **Visual:** bookings panel with one request waiting.
6. **Reuse:** operator buttons and fare layout.
7. **Paths:** `components/cabs/booking-ops.tsx`; `components/cabs/fare-breakdown.tsx`; `lib/cabs/trip-status.ts` (wording reference only: several of its stages are not working features).
8. **Adaptation:** recreate. Show Requested and Confirmed only.
9. **Composition:** same window; the approval box becomes the request.
10. **Interaction:** "Approve" becomes "Accept". Stop there.
11. **New media:** none.
12. **Supporting files:** none required.

### S8c. Small card: your brand (right)

1. **Name and purpose:** now "200+ integrations".
2. **Heading:** Your name. / Your logo and your colours.
3. **Support:** none.
4. **Value:** the page looks like your business.
5. **Visual:** a shop phone preview that changes colour as tiles are chosen.
6. **Reuse:** onboarding shop preview, which already accepts name, city, colours, corner style, logo and shop type.
7. **Paths:** `components/onboarding/retail-preview.tsx`; `lib/theme/tokens.ts`.
8. **Adaptation:** copy the layout; use `readableOn` so text stays readable; keep corner choices to `RADIUS_OPTIONS`; remove star icons. Offer only colours the real branding check accepts (very pale ones are rejected).
9. **Composition:** keep the existing tile grid as colour choices; the top of a phone sits in the lower part, within the same frame. If it feels crowded, keep the tiles alone.
10. **Interaction:** tap a tile to recolour; keyboard reachable. Without clicking, change every 2.5 seconds. Storyboard C.
11. **New media:** none.
12. **Supporting files:** see section 8, group C.

This is the best **new interaction** on the page and reuses real Tany behaviour.

### S9. Suggestion panel (3983 to 4839)

1. **Name and purpose:** visitor picks a need. Now finance tasks and an AI note.
2. **Heading:** Find your Tany / in a tap.
3. **Support:** What do you sell or offer? Choices: Food and drinks · Groceries · Other shop goods · Cars · Cab trips · Something else.
4. **Value:** quick route to the right product.
5. **Visual:** existing panel; a small symbol on five choices.
6. **Reuse:** product symbols; layout ideas from Find my Tany; sample sentences if wanted.
7. **Paths:** `public/brand/tany*-glyph.svg`; `components/onboarding/find-my-tany.tsx`; `PRODUCT_EXAMPLES` in `lib/products.ts`.
8. **Adaptation:** symbols Direct. **Do not copy** the application's recommendation action or AI.
9. **Composition:** unchanged field, 3 × 2 choices, button.
10. **Interaction:** a fixed front-end match (food → Eats, goods → Retail, cars → Motos, trips → Cabs), showing that wordmark. Check what the current form sends before changing it. Remove the AI sentence unless AI is really used.
11. **New media:** none.
12. **Supporting files:** glyph SVGs.

### S10. "Systems that never talked" (5070 to 5830)

1. **Name and purpose:** shows the problem as a collage.
2. **Heading:** Too many places to look?
3. **Support:** Calls, chats and notebooks. Just one busy day.
4. **Value:** "that is my day."
5. **Visual:** the same collage, retold for a shop: order slips, price list, messages, call log, trip enquiry.
6. **Reuse:** no matching application asset. Keep the website's own pieces.
7. **Path:** none in the application.
8. **Adaptation:** change words inside the pieces. Replace marks that resemble other companies (Gmail-style "M", the round "X" icon).
9. **Composition:** unchanged.
10. **Interaction:** existing motion.
11. **New media:** none for the first version.
12. **Supporting files:** none.

Do not suggest that Tany reads or collects calls, chats or notebooks.

### S11. Centre white space (5834 to 8541, about 2,700 px)

1. **Name and purpose:** part of an existing scroll interaction.
2. **Heading:** none proposed.
3. **Support:** none.
4. **Value:** whatever the existing interaction does.
5. **Visual:** **leave unchanged.**
6. **Reuse:** none recommended. Do not place a Tany animation here.
7. **Path:** none.
8. **Adaptation:** none.
9. **Composition:** preserve height, pin and timing.
10. **Interaction:** preserve. View it in the running website; if any hidden state shows finance content, raise it for approval.
11. **New media:** none.
12. **Supporting files:** none.

### S12. Centre statement (8565 to 8960)

1. **Name and purpose:** bridge into the stories.
2. **Heading:** Food, cars and cab trips work differently.
3. **Support:** So your Tany does too. Button: Find your product.
4. **Value:** tools that fit the business.
5. **Visual:** typography.
6. **Reuse:** none.
7. **Path:** none.
8. **Adaptation:** none.
9. **Composition:** unchanged.
10. **Interaction:** existing reveal; button goes to S5.
11. **New media:** none.
12. **Supporting files:** none.

### S13a. Restaurant story (9016 to 9847)

1. **Name and purpose:** first story: text left, large visual right. Now "Ledger" and an invented quote.
2. **Heading:** From their phone / to your kitchen.
3. **Support:** Browse the menu. Add to cart. Choose delivery, pickup or dine-in. (No quotation marks; no person's name.) Link: Explore TanyEats.
4. **Value:** a restaurant can take orders from its own page.
5. **Visual:** **the restaurant builds itself**, then orders arrive.
6. **Reuse:** Eats 3D animation and wordmark.
7. **Paths:** `public/brand/tanyeats-how-it-works.html`; `public/brand/tanyeats-wordmark.svg`.
8. **Adaptation:** Version 1: export 0 to 4.95 s, caption hidden. Version 2: after the edits in section 3.1, add the phone, order markers and scooters. Storyboard D.
9. **Composition:** existing right panel (about 944 px wide). Animation centred; its square shape fits with little cropping. Replace the "Ledger" art; the existing red glow can introduce the wordmark, then fade to the room.
10. **Interaction:** play once as the panel enters; hold the last frame. If this panel already follows scrolling, map the video or `renderAt` to that same progress.
11. **New media:** a video export from the existing file. No new filming. Hide "Watch video" unless a separate film exists.
12. **Supporting files:** see section 8, group B.

### S13b. Car story (10020 to 10956)

1. **Name and purpose:** second story: large visual left, text right. Now an office illustration and an invented quote.
2. **Heading:** Buyers look first. / Then they call you.
3. **Support:** Search your cars. Open one. See photos, price and an EMI estimate. Link: Explore TanyMotos.
4. **Value:** buyers can look through your stock online.
5. **Visual:** **the showroom builds itself** and cars arrive.
6. **Reuse:** Motos 3D animation.
7. **Path:** `public/brand/tanymotos-how-it-works.html`.
8. **Adaptation:** Version 1: 0 to 4.95 s. Version 2: phone with the edited screen and price tags, ending before any booking marker; no test drive, coins, drive-away or badge. Storyboard E.
9. **Composition:** existing left panel, about 3:2. The drawing widens to fit wide frames; check that walls and sign are not cut.
10. **Interaction:** same as S13a.
11. **New media:** video export only.
12. **Supporting files:** group B.

### S13c. Cab story (11129 to 12065)

1. **Name and purpose:** third story: text left, loading chip and document right. Now an expense policy.
2. **Heading:** Fare first. / Then the trip request.
3. **Support:** Enter the trip. Compare vehicles and fares. Send a request. You accept or reject it. Link: Explore TanyCabs.
4. **Value:** travellers see a fare before they ask; you stay in control.
5. **Visual, recommended:** the same motion with cab content: "Working out the fare", then a fare sheet.
6. **Reuse:** fare breakdown layout.
7. **Paths:** `components/cabs/fare-breakdown.tsx`; `components/onboarding/cabs-preview.tsx`.
8. **Adaptation:** recreate lines: Base fare ₹1,200 · Night charge ₹150 · Airport charge ₹100 · Total ₹1,450. Leave out the advance line. Add "Tax depends on your settings" only if the layout has room.
9. **Composition:** unchanged chip left, document running off the right edge.
10. **Interaction:** existing states. Storyboard F.
11. **New media:** none.
12. **Supporting files:** none required.

**Option for your decision:** use `public/brand/tanycabs-how-it-works.html` (0 to 4.95 s) so all three stories share one style. It reuses more, but **replaces the existing chip-and-document animation**, so it is not the default.

### S14. Banner (12231 to 12452)

1. **Name and purpose:** a pause with one action. Now about "agents".
2. **Heading:** Not sure where to start?
3. **Support:** Tell us about your business. We'll point you the right way. Button: Contact us.
4. **Value:** a person can help you choose. Approve only if enquiries are answered.
5. **Visual:** existing stripes.
6. **Reuse:** none.
7. **Path:** none.
8. **Adaptation:** none.
9. **Composition:** unchanged.
10. **Interaction:** link to a working contact page.
11. **New media:** none.
12. **Supporting files:** none.

### S15 heading (12615 to 12795)

1. **Name and purpose:** introduces two cards.
2. **Heading:** Customers order. / You stay in charge.
3. **Support:** For restaurants and shops that take orders.
4. **Value:** control after the order arrives.
5. **Visual:** typography.
6. **Reuse:** none.
7. **Path:** none.
8. **Adaptation:** none.
9. **Composition:** unchanged centred text.
10. **Interaction:** existing reveal.
11. **New media:** none.
12. **Supporting files:** none.

### S15a. Left card: order steps (12868 to 13720)

1. **Name and purpose:** now an approval rule builder.
2. **Heading:** Every order has a next step.
3. **Support:** Move each order along, from new to completed. Your customer can check its status.
4. **Value:** nothing gets lost between order and delivery.
5. **Visual:** the same connected steps: A delivery order arrives → Confirm → Prepare → Send out.
6. **Reuse:** real order stages; numbered step states.
7. **Paths:** `lib/restaurant/orders.ts`; `components/settings/domain-steps.tsx`.
8. **Adaptation:** words only in the existing graphic. Cursor tag "Owner". **The owner taps every step**, because Tany does not run custom rules.
9. **Composition:** unchanged.
10. **Interaction:** existing cursor motion. Storyboard G.
11. **New media:** none.
12. **Supporting files:** none.

### S15b. Right card: delivery (12868 to 13720)

1. **Name and purpose:** now a globe about worldwide spending.
2. **Heading:** You choose where you deliver.
3. **Support:** Set your delivery range and areas. Add your own riders.
4. **Value:** local delivery on your terms.
5. **Visual:** **a local shop delivering to nearby homes.**
6. **Reuse:** Retail 3D animation.
7. **Path:** `public/brand/tanyretail-how-it-works.html`.
8. **Adaptation:** Version 1: 0 to 4.95 s (shop builds; homes appear). Version 2: after editing, show the delivery scooters, with no phone claims, coins or badge. Storyboard H.
9. **Composition:** same card frame (about 805 × 640). Room slightly above centre.
10. **Interaction:** play when visible. Keep any scroll trigger the globe has.
11. **New media:** video export only.
12. **Supporting files:** group B.

**This replaces an existing animation** (the globe appears to be animated), so approve it on its own. The scene shows delivery to nearby homes but **not** the range-and-area setting; the text carries that.

### S16. Card marquee (13890 to 14931)

1. **Name and purpose:** now a wall of invented testimonials.
2. **Heading:** Small jobs. Sorted. Small line: Everyday jobs.
3. **Support:** one task per card, for example: Mark a dish as sold out. · Update stock as your shelves change. · Mark a car sold. · Add night or hill charges. · Pause new orders when the kitchen is full. · Bring in products from Excel or CSV. · Save a car as a draft. · Set rates for each type of trip. · See table requests, then call to confirm. · Create a coupon. · Share a car's link from your phone. · Enter a booking for a phone customer.
4. **Value:** daily use feels easy.
5. **Visual:** product icon in each card's square.
6. **Reuse:** product icons.
7. **Paths:** `public/brand/tanyeats-icon.svg`, `tanyretail-icon.svg`, `tanymotos-icon.svg`, `tanycabs-icon.svg`.
8. **Adaptation:** Direct. Card title = product; second line = business type. No quote marks, people or companies.
9. **Composition:** same three rows.
10. **Interaction:** existing movement.
11. **New media:** none.
12. **Supporting files:** four SVGs.

### S17. Closing (15130 to 15425)

1. **Name and purpose:** last action before the footer.
2. **Heading:** Open your doors online.
3. **Support:** none. Button wording must match what the form does: "Send enquiry" or "Get started". Do not say "for free": TanyCabs has no free plan.
4. **Value:** a simple next step.
5. **Visual:** existing layout.
6. **Reuse:** none needed. Keep the calm space.
7. **Path:** none.
8. **Adaptation:** none.
9. **Composition:** unchanged.
10. **Interaction:** existing form; show success only on real success.
11. **New media:** none.
12. **Supporting files:** none.

### S18. Footer (15425 to 16875)

1. **Name and purpose:** navigation and business details. Now finance links and placeholder legal text.
2. **Heading:** column titles: Company · Products · Coming soon · Built for · Shop types · Policies.
3. **Support:** © 2026 Tany. All rights reserved. · Tany provides software. Each business is responsible for its own goods and services.
4. **Value:** trust.
5. **Visual:** Tany logo only if the current footer has a logo position.
6. **Reuse:** Tany logo; product names; shop types.
7. **Paths:** `public/brand/tany-logo.png`; `lib/products.ts`; `lib/verticals/retail-types.ts`; business details in `lib/company.ts`.
8. **Adaptation:** test the logo on near-black. Type the business details after the owner confirms them; do not copy application code.
9. **Composition:** same six columns and legal area.
10. **Interaction:** only links with real pages. Remove app store badges and social links without real accounts.
11. **New media:** possibly an SVG or reversed Tany logo if the picture file looks poor.
12. **Supporting files:** `tany-logo.png`.

---

## 6. Animation storyboards

Times are guides. Where the website's animation follows scrolling, use the same progress instead. With reduced motion, show the final frame.

### A. Hero: an order arrives (S3)

| Time | Window | Phone |
| --- | --- | --- |
| 0.0 s | Quiet order list | Cart with three items |
| 1.2 s | No change | Customer places the order |
| 2.2 s | New order slides in | Order code shown |
| 3.8 s | Order opens: items, ₹540 | Status: New |
| 5.2 s | Owner taps Confirm | Status: Confirmed |
| 6.5 s | Status: Preparing | Status: Preparing |
| 8.0 s | Hold, then restart if the current visual loops | Same |

The phone must not claim an instant alert time. Test how its status updates before suggesting it is instant.

### B. Menu change (S7a)

0 s menu open → 1.5 s one dish marked sold out → 2.5 s first bubble line → 3.5 s price changes, second line → 4.5 s third line → hold 2 s.

### C. Brand colours (S8c)

0 s Tany red shop → tap or 2.5 s: header, buttons and tags change to a second colour → 5 s third colour → name and logo stay. Corners may change once, using real options.

### D. Restaurant story (S13a, from `tanyeats-how-it-works.html`)

| Source time | Frame | Version |
| --- | --- | --- |
| Before playing | Red glow and TanyEats wordmark (website's own effect) | 1 |
| 0 to 1.5 s | Walls and floor rise | 1 |
| 1.5 to 3.5 s | Kitchen, tables, sign and awning drop in | 1 |
| 3.7 to 4.95 s | View pulls back to homes and road; **hold** | 1 |
| 5.0 to 6.5 s | Phone rises with the edited screen | 2 |
| 6.5 to 8.7 s | Order markers travel to the shop | 2 |
| 8.7 to about 10.9 s | Scooters deliver; hold before coins start | 2 |

### E. Car story (S13b, from `tanymotos-how-it-works.html`)

| Source time | Frame | Version |
| --- | --- | --- |
| 0 to 3.5 s | Showroom builds; cars arrive | 1 |
| 3.7 to 4.95 s | Pull back to the neighbourhood; **hold** | 1 |
| 5.0 to 6.4 s | Phone with edited screen; price tags appear | 2, ends here |

### F. Cab fare (S13c)

Chip "Working out the fare" → sheet appears: Airport transfer, 2 passengers, 2 bags → fare lines appear one by one → total ₹1,450 → hold. If a further state exists: "Request sent. Waiting for the operator."

If the 3D option is approved: use 0 to 4.95 s of `tanycabs-how-it-works.html`, then hold.

### G. Order steps (S15a)

Order arrives → cursor "Owner" taps Confirm → line draws to Prepare → tap → line draws to Send out → tap → rider chip selected → hold. Nothing advances without the cursor.

### H. Local delivery (S15b, from `tanyretail-how-it-works.html`)

| Source time | Frame | Version |
| --- | --- | --- |
| 0 to 3.5 s | Shop fills with shelves, produce and clothing | 1 |
| 3.7 to 4.95 s | Homes and road appear; **hold** | 1 |
| 8.7 to about 10.9 s | Scooters ride to homes | 2 |

Version 2 needs the copied file edited so that the skipped scenes (phone, labels, markers) are removed or safe; do not simply jump in time without checking every frame.

### Page rhythm

Type → product screen → ticker → logos → product cards → choice → problem → **existing white space** → statement → **3D, 3D, fare sheet** → pause → order steps and **3D delivery** → tasks → action. The 3D scenes appear in the lower half, after the visitor understands the problem.

---

## 7. New assets needed

### Required for the proposed first version

| ID | Asset | Section | How |
| --- | --- | --- | --- |
| N1 | Clean video and poster of the Eats opening | S13a | Export from the existing animation |
| N2 | Clean video and poster of the Motos opening | S13b | Export |
| N3 | Clean video and poster of the Retail opening | S15b | Export |
| N4 | New text and layouts inside existing mock-ups | S3, S7, S8, S13c, S15a | Website work; no artwork |

**No new photography, illustration or filming is required** for this version.

### Optional later

| ID | Asset | Why |
| --- | --- | --- |
| O1 | Edited full-length versions of the four animations | Adds orders and delivery safely |
| O2 | One owned car photo | Makes S7b real |
| O3 | A few dish photos you own or license | Warms S7a |
| O4 | Cabs opening export | Only if the S13c option is chosen |
| O5 | Tany logo as SVG and a reversed version | Sharper header and footer |
| O6 | Wider neutral-background storefront render | Better S5 large card |
| O7 | Real product screenshots from a demo copy with made-up data | Checks the recreated mock-ups against the real product |
| O8 | Checked "coming soon" stills for the other eight | Only when needed |

---

## 8. Asset transfer checklist

**Transfer nothing until its section is approved.** Copy files; never move or edit the originals. Suggested destination folder names are for the website project and are your choice.

### Group A: logos

| ✓ | Asset name | Exact original path | Section | Purpose | Dependencies | Status |
| --- | --- | --- | --- | --- | --- | --- |
| ☐ | Tany logo | `public/brand/tany-logo.png` | S18 (header is frozen) | Brand | None | Direct |
| ☐ | Tany mark | `public/brand/tany-icon.png` | Social image, favicon if needed | Brand | None | Direct |
| ☐ | Eats wordmark | `public/brand/tanyeats-wordmark.svg` | S5, S13a | Product name | None | Direct |
| ☐ | Retail wordmark | `public/brand/tanyretail-wordmark.svg` | S5, S9 | Product name | None | Direct |
| ☐ | Motos wordmark | `public/brand/tanymotos-wordmark.svg` | S5, S9 | Product name | None | Direct |
| ☐ | Cabs wordmark | `public/brand/tanycabs-wordmark.svg` | S5, S9 | Product name | None | Direct |
| ☐ | Ecom wordmark | `public/brand/tanyecom-wordmark.svg` | S5 | Coming soon | None | Direct |
| ☐ | Expert wordmark | `public/brand/tanyexpert-wordmark.svg` | S5 | Coming soon | None | Direct |
| ☐ | Gaming wordmark | `public/brand/tanygaming-wordmark.svg` | S5 | Coming soon | None | Direct |
| ☐ | Garage wordmark | `public/brand/tanygarage-wordmark.svg` | S5 | Coming soon | None | Direct |
| ☐ | Meat wordmark | `public/brand/tanymeat-wordmark.svg` | S5 | Coming soon | None | Direct |
| ☐ | Meds wordmark | `public/brand/tanymeds-wordmark.svg` | S5 | Coming soon | None | Direct |
| ☐ | Salon wordmark | `public/brand/tanysalon-wordmark.svg` | S5 | Coming soon | None | Direct |
| ☐ | Sport wordmark | `public/brand/tanysport-wordmark.svg` | S5 | Coming soon | None | Direct |
| ☐ | Eats icon | `public/brand/tanyeats-icon.svg` | S16 | Card mark | None | Direct |
| ☐ | Retail icon | `public/brand/tanyretail-icon.svg` | S16 | Card mark | None | Direct |
| ☐ | Motos icon | `public/brand/tanymotos-icon.svg` | S16 | Card mark | None | Direct |
| ☐ | Cabs icon | `public/brand/tanycabs-icon.svg` | S16 | Card mark | None | Direct |
| ☐ | Eats symbol | `public/brand/tanyeats-glyph.svg` | S4, S9 | Small mark | None | Direct |
| ☐ | Retail symbol | `public/brand/tanyretail-glyph.svg` | S4, S9 | Small mark | None | Direct |
| ☐ | Motos symbol | `public/brand/tanymotos-glyph.svg` | S4, S7b, S9 | Small mark | None | Direct |
| ☐ | Cabs symbol | `public/brand/tanycabs-glyph.svg` | S4, S9 | Small mark | None | Direct |
| ☐ | Dark wordmarks (4 main) | `public/brand/tany{eats,retail,motos,cabs}-wordmark-dark.svg` | Dark areas only | Product name | None | Direct |

Icons and symbols for the eight coming-soon products follow the same naming (`tany<product>-icon.svg`, `-glyph.svg`); transfer only if used.

### Group B: animations

| ✓ | Asset name | Exact original path | Section | Purpose | Dependencies | Status |
| --- | --- | --- | --- | --- | --- | --- |
| ☐ | Eats story | `public/brand/tanyeats-how-it-works.html` | S13a | Restaurant comes online | Three.js 0.160.0 (3 files), Space Grotesk | Adapt |
| ☐ | Motos story | `public/brand/tanymotos-how-it-works.html` | S13b | Showroom comes online | Same | Adapt |
| ☐ | Retail story | `public/brand/tanyretail-how-it-works.html` | S15b | Local shop and delivery | Same | Adapt |
| ☐ | Cabs story | `public/brand/tanycabs-how-it-works.html` | S13c option | Cab office comes online | Same | Adapt, only if chosen |

- If you use exported video (recommended), **only the video and poster go into the website**; the HTML files and Three.js are used to make them and are not published.
- **Never publish an unedited copy** on the website, even at a hidden address: it contains the unproven claims.
- The files draw their own signs and logos inside the code, so no other picture files are needed. Retail builds its logo from text inside the file.

### Group C: preview screens (only if S7a or S8c is approved)

| ✓ | Asset name | Exact original path | Section | Purpose | Dependencies | Status |
| --- | --- | --- | --- | --- | --- | --- |
| ☐ | Restaurant preview | `components/onboarding/restaurant-preview.tsx` | S7a | Menu phone | `lib/theme/tokens.ts`, `cn` helper, Hugeicons, theme colour names | Adapt |
| ☐ | Shop preview | `components/onboarding/retail-preview.tsx` | S8c | Brand colours | Above plus `lib/verticals/retail-types.ts` | Adapt |
| ☐ | Theme helpers | `lib/theme/tokens.ts` | S7a, S8c | Corners and readable text | `zod` for parts you do not need | Adapt (copy `RADIUS_OPTIONS`, contrast functions and `readableOn`) |
| ☐ | Shop types | `lib/verticals/retail-types.ts` | S8a, S8c, S18 | Sample words | No imports | Adapt |

**Avoid adding packages:** use the website's own icons in place of Hugeicons, its own class helper, and its own colour values. Class names such as `bg-background` and `text-muted-foreground` come from the application's theme and will need the website's equivalents.

The cab preview (`components/onboarding/cabs-preview.tsx`) is an extra option for the Cabs product page or S13c, with the same needs.

### Group D: pictures

| ✓ | Asset name | Exact original path | Section | Purpose | Dependencies | Status |
| --- | --- | --- | --- | --- | --- | --- |
| ☐ | Tany storefront | `public/storefront/location-shop-v3.webp` | S5 large card | Local shop | Ownership confirmed | Adapt |

### Checks for every transfer

- [ ] The section is approved.
- [ ] You own the asset or may use it.
- [ ] No customer data, real phone number, address, number plate, key or server code.
- [ ] No claim from the list in section 9.
- [ ] Sample names are acceptable.
- [ ] Licences kept for Three.js, Space Grotesk and any icon set used.
- [ ] No new website dependency without approval.

---

## 9. Claims and visuals to keep off the website

| Do not show or say | Reason |
| --- | --- |
| "0% commission", "Every rupee is yours" | Not confirmed; payment and plan charges may apply |
| "Set up in 3 minutes" | No timing proof |
| Star ratings, "live" counters, order or booking totals as results | Invented |
| Test drive booking | Not found in the application |
| Driver or vehicle assignment, live trip tracking, "minutes away", instant rides, online cab payment | Not built |
| "30 min delivery" | Each business sets its own delivery; no such promise |
| Automatic WhatsApp messages, QR codes, share campaigns | Not built or unfinished |
| AI features | Depend on services not confirmed |
| Bike listings | Detailed screens are built for cars |
| Features, prices or dates for the eight coming-soon products | Not built |
| Customer counts, quotes, partner logos | None confirmed |
| "Live" or "Available now" for the four main products | Code is not proof of live service |

**Also fix at the source, separately:** the onboarding screens in the Tany application play these animations today, so visitors signing up may already see the unproven claims. This guide changes nothing; raise it with your team.

---

## 10. Suggested approval order

| Step | Approve | Why | Effort |
| --- | --- | --- | --- |
| 1 | S0, S3 text, S5 wordmarks, S16 | Removes false and finance content with ready assets | Low |
| 2 | S13a, then S13b | Biggest visual gain; clean openings need no scene editing | Low to medium |
| 3 | S15b | Replaces the globe with a local scene | Medium (replaces a motion) |
| 4 | S4, S6, S10, S12, S14, S15 heading, S15a, S17, S18 | Words and small changes | Low to medium |
| 5 | S7a, S8c | Reuses real preview screens | Medium |
| 6 | S7b, S8a, S8b, S9, S13c | Recreated mock-ups | Medium |
| 7 | Full edited animations | Adds order and delivery scenes | Medium to high |

S1, S2 (as it is) and S11 need no change.

### Before publishing any section

- Test the feature it mentions on the live Tany service.
- Check desktop, tablet and phone, plus reduced motion.
- Confirm section heights, pinned scrolling and the white space are unchanged.

### Decisions for you

1. **Hero:** keep the email box, or change to "Get started" and "Explore products"?
2. **S13c:** keep the existing document motion (recommended) or use the Cabs 3D scene?
3. **S15b:** replace the globe with the Retail scene?
4. **S5 large card:** use the Tany storefront art?
5. **Animations:** exported video (recommended) or live frame?
