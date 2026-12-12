# Tany marketing website: visual plan (Phase B)

**For:** the people who will design, record and build the new visuals.
**Status:** a plan only. Build a section only after it is approved by name. Section numbers (S0 to S19) match `TANY_WEBSITE_MASTER_PROMPT.md`.

---

## 1. Creative direction

**Idea: "Your shop, on their phone."** Each visual shows one real moment: a business adds something, and a customer sees it. Or a customer asks for something, and the owner sees it.

- **90% seeing, 10% reading.** A visitor should understand each section with the sound off and the small text ignored.
- **Real before drawn.** Real Tany screens and real Indian shops. No stock photos, cartoons, 3D mascots, floating coins, rockets or abstract "AI" glows.
- **One action per scene.** If two things move for different reasons, split the scene.
- **Calm, premium, minimal.** Large space, one focal point, soft depth. Keep the site's current type and surfaces.
- **References:** Ramp for rhythm, product framing and scroll restraint. Cashfree for showing an Indian business journey step by step. Take principles only; copy no assets, text or artwork.

### 1.1 Brand

| Item | Use |
| --- | --- |
| Tany red | `#E5270B`, as in the application. Use for one main action or highlight per scene |
| Neutrals | The website's existing whites, warm greys and near-black |
| Product colours | Only inside each product's own logo files |
| Logos | Official files only. Never redraw, recolour, stretch or add effects |

**Logo files** are in the Tany application folder `public/brand/`. Someone with access must copy them into the marketing project:

- Tany: `tany-logo.png`, `tany-icon.png`
- For each of `tanyeats`, `tanyretail`, `tanymotos`, `tanycabs`, `tanyecom`, `tanyexpert`, `tanygaming`, `tanygarage`, `tanymeat`, `tanymeds`, `tanysalon`, `tanysport`: `-icon.svg`, `-glyph.svg`, `-wordmark.svg`, `-wordmark-dark.svg`
- Each product also has `-how-it-works.html`. **Do not use these as proof of features.** Some wording and animations describe things that are not built.

### 1.2 Truth rules for every visual

1. A screen may show only what the master prompt lists as supported. The "Never claim these" list applies to pictures too: no driver assignment, rider app for cabs, test drive button, QR code, automatic WhatsApp chat, payment success or AI.
2. "Real screen" means captured from Tany with sample data. It shows the screen exists, **not** that the feature is proven on the live service.
3. Anything redrawn is labelled "Illustration" in its accessible description.
4. Sample data only: Sample Kitchen, Sample Mart, Sample Motors, Sample Cabs, "Sample customer". No real names, phone numbers, addresses, number plates or faces without written permission.
5. No notification, sales or earnings figure may suggest typical results.
6. Eight coming-soon products get logo and name only, never invented screens.

### 1.3 Motion system

First inspect the existing GSAP timelines and **reuse their easing, durations and triggers**. The values below apply only where nothing exists.

| Use | Guide |
| --- | --- |
| Element entering | 0.5 to 0.7 s, fade and 16 to 24 px rise, gentle ease-out |
| Stagger | 0.06 to 0.1 s |
| Tap or press shown on screen | 0.15 s scale to 0.97 and back |
| Status change | 0.25 s cross-fade, then hold 1.2 s |
| Looping demo | 6 to 9 s, with a 1.5 s hold on the final frame |
| Scroll-linked | Tie progress to the existing scrub; every point must make sense when stopped |

- Animate position, size scale and opacity. Avoid animating layout size.
- **Reduced motion:** show the final, complete frame. No looping.
- **Off screen:** pause loops.
- **Never change** pinned distances or section heights.
- **Phones:** shorter sequence, one device in frame, no important hover-only content.

---

## 2. Capture kit (do this first)

Most later work reuses these captures. Create them in a **disposable demo copy of Tany with made-up data**. Never capture from real businesses.

### 2.1 Demo businesses

| Business | Needs |
| --- | --- |
| Sample Kitchen (TanyEats) | Logo, 12 dishes with licensed or own photos, 3 categories, 1 banner, 1 coupon, delivery area, 1 rider, orders in each stage |
| Sample Mart (TanyRetail, grocery) | 20 products, units, stock, a CSV file for import, delivery range |
| Sample Motors (TanyMotos) | 6 cars with owned photos from several angles, one draft, one sold |
| Sample Cabs (TanyCabs) | 3 vehicle classes, airport and outstation rates, night charge, 3 pending requests |

### 2.2 Shot list

| ID | Screen | Device |
| --- | --- | --- |
| C01 | Restaurant menu page | Phone |
| C02 | Dish added to cart; checkout with delivery, pickup, dine-in | Phone |
| C03 | Restaurant orders list with a new order | Desktop |
| C04 | One order moving through its stages | Desktop and phone |
| C05 | Customer order tracking | Phone |
| C06 | Dish availability change, before and after on the public menu | Desktop and phone |
| C07 | Retail product import: file, preview, result | Desktop |
| C08 | Retail storefront | Phone |
| C09 | Delivery range and areas map | Desktop |
| C10 | Car showroom with filters | Phone and desktop |
| C11 | Car page: photos, price, details, EMI | Phone |
| C12 | Add-car steps with draft | Desktop |
| C13 | Share panel for a car (without QR) | Phone |
| C14 | Cab booking: trip entry, vehicle choices, fare breakdown | Phone, English and Tamil |
| C15 | Cab request sent, status "waiting" | Phone |
| C16 | Operator bookings: accept, reject, adjust fare | Desktop |
| C17 | Rate cards and extra charges | Desktop |
| C18 | Branding settings with preview, two colour choices | Desktop |

**Capture rules:** 2× resolution; same browser zoom; light mode; hide development badges, QR controls, unfinished menu items (Leads, Pipeline, Transfers, Sold cars, Share & promote) and any wording about unbuilt features; check every pixel for personal data. Some in-app wording is known to be wrong (such as car-dealer plan lists shown to restaurants), so do not capture plan screens.

### 2.3 Photography brief

Real, permitted photos of Indian local businesses, ideally in Tamil Nadu:

| ID | Shot | Direction |
| --- | --- | --- |
| P01 | Restaurant counter, owner handling an order on a phone | Daylight, working moment, no posing at camera |
| P02 | Kirana or supermarket shelves with the owner | Eye level, tidy but real |
| P03 | Used car yard, dealer photographing a car | Late afternoon, number plates blurred |
| P04 | Cab operator beside a vehicle, phone in hand | Plate blurred |
| P05 | Wide shop-street front at opening time | Signs without other companies' brands in focus |

Each needs a signed release from people and the business. Deliver landscape 3:2, portrait 4:5, and a focal point for cropping. Do not present a model or business as a Tany customer unless they are one and have agreed. AI-made "customers" are not allowed.

---

## 3. Section storyboards

Frame times are guides. Where a scroll timeline exists, map frames to progress instead.

### S0 Announcement bar and S1 Header

No visual work. Header and mega menu are frozen.

### S2 Hero

- **Composition:** unchanged. The words are the hero; add nothing beside them.
- **Motion:** keep what exists. If there is none, one soft headline rise, once.
- **Interaction:** existing button hover and focus.
- **Assets:** none.

### S3 Hero product window

- **Message:** an order arrives and the owner sees it.
- **Composition:** desktop window shows the restaurant orders list (C03). The phone, in front on the right, shows the customer's side (C02, C05).
- **Storyboard (8 s loop):**

| Time | Window | Phone |
| --- | --- | --- |
| 0.0 | Orders list, calm | Cart with 3 items |
| 1.2 | No change | Customer taps Place order |
| 2.2 | New row slides in at top, marked New | "Order received" with code |
| 3.8 | Row opens: items and total ₹540 | Tracking: New |
| 5.2 | Owner taps Confirm | Tracking moves to Confirmed |
| 6.5 | Status Preparing | Tracking: Preparing |
| 8.0 | Hold, then cross-fade to start | Same |

- **Interaction:** none required. Optional later: tabs for Eats, Retail, Motos and Cabs, only if they fit without changing the frame.
- **Assets:** C02 to C05; built as layered HTML or images so text stays sharp.
- **Fallback:** final frame as one still.

### S4 Activity ticker

- Keep the current motion. Possible polish: a 14 px official product glyph before each item (Motos for car, Eats for menu and ready, Retail for store, product and stock, Cabs for trip; shared order events get no glyph).
- No pulsing "live" dot.

### S5 Product grid

- **Message:** find your business.
- **Composition:** 12 cells with official wordmarks. Four main products in full colour; eight in grey with "Coming soon".
- **Large card:** replace the silhouette with P05 (or a mosaic of P01 to P04) under the existing dark gradient. Keep "8 more".
- **Interaction:** hovering one of the four cross-fades that cell to a one-line moment: Eats "Menu and orders", Retail "Products and orders", Motos "Cars and details", Cabs "Fares and requests". Phone: always show the business type; no hover dependence. Coming-soon cells do nothing.
- **Animation:** cells fade in by row, 0.04 s apart, once.
- **Assets:** 12 wordmarks, P05.

### S6 "Show" intro

- Text and buttons only. No new visual. It gives the eye a rest before the cards.

### S7a TanyEats menu card

- **Message:** change it once; customers see today's menu.
- **Composition:** replace the dark payment-card shape with a storefront identity panel: Sample Kitchen logo, name and the top two dishes (C01, C06). Message bubble stays above.
- **Storyboard (7 s):** 0 s both dishes available → 1.5 s cursor turns off "Paneer tikka" → 2.5 s bubble line 1 → 3.5 s price changes to ₹120, line 2 → 4.5 s phone menu marks dish sold out and shows new price, line 3 → hold.
- **Interaction:** play on enter; replay on hover on desktop.
- **Assets:** C01, C06, two dish photos.

### S7b TanyMotos listing card

- **Message:** every car has its details ready.
- **Composition:** in the existing window, the invoice sheet becomes a car sheet: photo on top, detail rows below; side panel is the add-car steps (C12).
- **Storyboard (7 s):** empty sheet → photo settles → price, year, kilometres, fuel fill row by row → highlight moves to Price → status chip Draft → Live.
- **Assets:** C11, C12, one owned car photo.

### S8a TanyRetail import card

- **Message:** a file becomes a shop list.
- **Storyboard (6 s):** a `products.csv` chip drops onto the table → rows appear showing "Adding…" → categories tick in one by one → last frame cross-fades to the same items on the shop page.
- **Show a review step** if the real import has one (check C07). Do not imply instant publishing.
- **Assets:** C07, C08.

### S8b TanyCabs requests card

- **Message:** each request waits for your answer.
- **Storyboard (6 s):** counter 2 → 3 as a request slides in → fare line appears → cursor taps Accept → chip "Accepted". **Stop there.** No driver, no map movement.
- **Assets:** C16.

### S8c Brand colours card

- **Message:** it looks like your business.
- **Composition:** keep the tile grid; add a small phone preview in the lower area only if it fits the frame.
- **Interaction:** choosing a tile recolours the preview's header and button; logo and name stay. Keyboard: tiles are buttons with colour names. Without interaction, cycle three colours every 2.5 s.
- **Rule:** only colours the real branding settings can produce (C18).
- **Note:** these preview colours are the one place other hues are welcome, because they show a customer's own storefront.

### S9 Suggestion panel

- Keep background and layout.
- **Polish:** the chosen chip gets a red border and a tick. If real front-end results exist, the matching product wordmark rises in below within the existing panel height.
- **Do not** add typing effects or "AI is thinking".

### S10 Scattered work

- **Message:** "that is my day".
- **Art direction:** redraw the collage items as flat, realistic Indian business objects: handwritten order pad, ringing phone, chat bubbles, old printed price list, stock register, photos of products, a call log. No third-party app logos or interfaces that copy them.
- **Motion:** keep the existing paths and parallax. Items may drift slightly more as scrolling continues, only within the existing timeline.
- **Assets:** about 12 layered PNG or SVG items matching **current element sizes**, each as its own layer with the same naming as now.

### S11 White space interaction

**Inspect first.** Write down what the existing timeline does before designing anything. If it already has a complete idea, keep it and only reskin its layers.

If, and only if, it is a gather-and-resolve sequence, use this storyboard **within the same distance and keyframes**:

| Scroll progress | Frame |
| --- | --- |
| 0 to 20% | Scattered items from S10 drift toward the centre |
| 20 to 45% | They sort into three stacks: items, prices, requests |
| 45 to 70% | Stacks flatten into one phone-sized page; a shop name and logo appear |
| 70 to 90% | Page fills with a clean product list |
| 90 to 100% | Page settles and gives way to the S12 statement |

- Item stacks stand for the owner **adding** their list. Do not show Tany reading chats, calls or notebooks automatically.
- Text, if slots exist: the four lines in the master prompt.
- If the white space is empty by design at rest, **leave it empty**.

### S12 Centre statement

- Typography only. Keep existing reveal.

### S13a TanyEats story

- **Message:** from their phone to your kitchen.
- **Composition:** in the large panel, TanyEats wordmark first, then phone (left) and kitchen orders screen (right).
- **Storyboard (9 s):** wordmark with the existing red glow → menu scroll → add two dishes → choose Delivery → order placed → order card travels once to the orders screen → New → Confirmed → Preparing.
- **Video (optional, 20 to 30 s):** P01 opening shot, C01, C02, C03, C04, end card with wordmark. Silent-friendly, captions burned in, no narration claims about speed or sales.
- **Assets:** C01 to C05, P01.

### S13b TanyMotos story

- **Message:** buyers look first, then call. This is the **physical business to digital showroom** scene.
- **Storyboard (9 s):** P03, the real yard → one car lifts out and frames into a listing card → more cards form a showroom grid on a phone → buyer filters by price → opens a car → photos swipe → EMI estimate → **Call dealer** button pulses once.
- No "Book test drive" button anywhere in frame.
- **Video (optional, 20 to 30 s):** same story with real footage.
- **Assets:** P03, C10, C11, car photos.

### S13c TanyCabs story

- **Message:** fare first, then the request.
- **Storyboard (9 s):** pickup and destination fill in → date and passengers → three vehicle options with fares → one chosen → breakdown lines add up to ₹1,450 → "Send request" → status "Waiting for the operator" → operator's Accept → "Confirmed by operator".
- Show the Tamil version for one beat only after a Tamil speaker approves the wording.
- No map car moving, no driver card, no payment.
- **Assets:** C14, C15, C16, P04.

### S14 Banner

- Keep the stripes. No new work.

### S15a Order steps card

- **Message:** you move each order forward.
- **Composition:** same node-and-line style, drawn as three owner steps. Cursor tag "Owner".
- **Storyboard (8 s):** order arrives → cursor taps Confirm → line draws to Prepare → cursor taps → line draws to Send out → rider chip chosen by the cursor.
- **Every step waits for the cursor**, so it cannot be mistaken for automation.
- **Assets:** C04.

### S15b Delivery area card

- **Message:** you decide where you deliver.
- **Composition:** replace the globe with a simplified local street map in the same dotted style: shop pin, delivery circle, two named areas ("Area 1", "Area 2").
- **Interaction:** a drag handle changes the circle; pins inside turn red. Illustration only, with no distance or price promise.
- **Map rights:** draw an original abstract map. Do not screenshot a map provider.
- **Assets:** one SVG map; C09 as reference.

### S16 Everyday jobs marquee

- Keep speed and direction.
- **Polish:** official product icon in each card's square; on hover, the card shows a thumbnail of the matching screen inside the same card size. Touch: no hover content needed.
- No avatars or faces.

### S17 Closing

- No new imagery. Optional: the submit button shows a tick only after a real success.

### S18 Footer

- No new imagery. Show social icons only for real Tany accounts.

### S19 Social image

- 1200 × 630: Tany logo, "Make your way. Tany way.", one small storefront phone frame. Keep text inside a 10% safe margin.

---

## 4. Video production

| ID | Film | Length | Used in | Shots |
| --- | --- | --- | --- | --- |
| V01 | An order at Sample Kitchen | 20 to 30 s | S13a | P01, C01 to C05 |
| V02 | From yard to online showroom | 20 to 30 s | S13b | P03, C10, C11 |
| V03 | A fare, then a request | 20 to 30 s | S13c | P04, C14 to C16 |

- Record only after the flow works on the service being shown and the owner approves it.
- 16:9 master and 4:5 phone version; MP4 (H.264) and WebM; poster image.
- Captions, no required sound, no autoplay with sound.
- Target under 5 MB each for web; load only when the visitor presses play.
- Until a film exists, its "Watch video" button stays hidden.

## 5. Interactive demonstrations (in order of value)

| ID | Demo | Section | Notes |
| --- | --- | --- | --- |
| I01 | Brand colour preview | S8c | Small, safe, front end only |
| I02 | Delivery circle | S15b | Illustration only |
| I03 | Tap through an order | S3 or S13a | Visitor presses Confirm, Preparing, Completed. Sample data held in the page |
| I04 | Try a sample fare | S13c | Fixed sample choices and fixed results. Do not calculate real fares or call Tany |

No demo calls the Tany application, stores visitor data or looks like a real booking or order.

## 6. Asset specifications

| Asset | Format | Notes |
| --- | --- | --- |
| Screens | Layered source plus 2× WebP, or HTML/CSS | Keep text sharp; one crop each for desktop and phone |
| Illustrations and map | SVG | Layer names match animation targets |
| Photos | AVIF or WebP with fallback | Under 300 KB for large images where quality allows |
| Video | MP4 and WebM | Lazy loaded with poster |
| Motion | The existing GSAP setup | No new animation library |

**Every asset records:** ID, section, source, who made it, usage permission, sample-data check, date and the feature it depicts.

## 7. Production order

| Wave | Work | Why first |
| --- | --- | --- |
| 1 | Capture kit (needed screens), logo files, S3, S7a, S13b, S15b | Removes the visuals that still look like a finance or global product |
| 2 | S10, S11 (after inspection), S5 photo, S13a, S13c | Tells the main story |
| 3 | S7b, S8a, S8b, S8c, S15a | Replaces preview text mock-ups with real screens |
| 4 | Videos, demos, S4, S9, S16 polish | Extra delight |

## 8. Approval checklist for each section

- [ ] The message is clear in 3 seconds with small text ignored.
- [ ] It shows one idea not already shown elsewhere.
- [ ] Every screen and action is supported; nothing from the "Never claim" list.
- [ ] The feature was tested on the live service before being presented as working.
- [ ] No real personal data, unlicensed photo or other company's logo.
- [ ] Section height, pin distance and white space are unchanged.
- [ ] Works at 1920, 1440, 768 and 390 px.
- [ ] Reduced-motion still frame is complete.
- [ ] Keyboard and screen-reader use work for anything interactive.
- [ ] Page speed is not noticeably worse.

## 9. What to ask the owner for

1. The official sign-up address.
2. Confirmed business name, address, phone and email.
3. Real social accounts, if any.
4. Permission and a plan for the photo shoot, including releases.
5. Which of the four products has passed live testing.
6. A Tamil speaker to check Tamil screens.
7. Approval for each Phase B wave.
