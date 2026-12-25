# Tany Product Context

**For:** the team writing and building the Tany marketing website
**Checked:** 30 November 2026

---

## 1. Read this first

This document comes from the Tany application code on one computer, including work that is unfinished and not yet saved to the shared repository. **It does not prove that a feature works on the live website.** Features were not tried on the live service for this document.

### Status labels

| Label | Meaning | Can the website advertise it? |
| --- | --- | --- |
| **Built** | The screens and the working steps are in the code | Yes, after a live check |
| **Needs setup** | Built, but depends on an outside service being switched on | Only after that service is confirmed live |
| **Partly built** | Some of it works; an important part is missing | Only the working part, worded carefully |
| **Being built** | Unfinished work is in the code | No |
| **Planned** | Mentioned as future work, or a menu page with no finished screen | Only as "coming soon", if the business agrees |
| **Listed only** | A product name, description and artwork, with no working product | Only as "coming soon" |
| **Not found** | Promised or expected, but no matching feature was found | No |

### The most important warnings

1. **4 products have working features. 8 are listed only.**
2. **TanyMotos test drive booking was not found**, although current Tany wording promises it.
3. **TanyCabs cannot assign a driver to a booking yet.** Current Tany wording says operators can "assign drivers and track every trip".
4. **Tany does not send WhatsApp messages automatically** to a business's customers. Where WhatsApp is used, a person taps to share or send.
5. **Existing animations, slogans and plan lists are not proof of a feature.** Use the status labels in this document.
6. **Live availability must be confirmed.** See section 17.

---

## 2. What Tany is

### Purpose

Tany is subscription software for local businesses in India. It gives a business **its own web page** for customers and **a dashboard** to run what comes in.

### Core value proposition

> **Your business online, on your own link.**

A business adds what it offers, shares its link, and manages orders, bookings or stock from one place.

- A page address looks like `yourbusiness.tany.in`.
- Customers see the business's own name, logo and colours.
- Each business sets its own prices and is responsible for its goods, services, delivery and licences.
- Tany sells software. It does not sell the cars, food, rides or goods shown on a business's page.

### How a business starts

1. Sign in with Google, a mobile number code, or email and password.
2. Explore the products and choose a type of business.
3. For a shop, choose the kind of shop.
4. Enter the business name and contact number.
5. Add branding, such as a logo and colour.
6. Choose a plan.
7. Get a business page link, then add the first car, dish, vehicle or product.

During sign-up, Tany can also suggest a product from a business's description or link (**Needs setup:** an AI service).

---

## 3. All 12 products at a glance

| # | Product | Made for | Status in the code |
| --- | --- | --- | --- |
| 1 | **TanyMotos** | Used car and bike dealers | **Working product with gaps** |
| 2 | **TanyEats** | Restaurants, cafes, cloud kitchens | **Working product** |
| 3 | **TanyCabs** | Taxi and cab operators | **Working product with major gaps** |
| 4 | **TanyRetail** | Shops and supermarkets | **Working product** |
| 5 | TanyEcom | Online stores | Listed only |
| 6 | **TanyExpert** | Professionals who visit customers: pet groomers, makeup and mehandi artists, plumbers, electricians | **Working product** |
| 7 | TanyGaming | Gaming cafes and game stores | Listed only |
| 8 | TanyGarage | Garages and service centres | Listed only |
| 9 | TanyMeat | Meat and fish shops | Listed only |
| 10 | TanyMeds | Pharmacies and medical stores | Listed only |
| 11 | TanySalon | Salons and spas | Listed only |
| 12 | TanySport | Turfs, courts and sports clubs | Listed only |

"Working product" means a business can choose it in the sign-up code and has its own screens. It does not mean it was checked on the live service.

**Note:** this code lists **12** products. If another website or plan shows more, those extra products are not in this code and need a separate source.

---

## 4. What the four working products share

### For the business

| Capability | Status | Notes |
| --- | --- | --- |
| Own business page link | Needs setup | Needs the live web address to be set up for each business |
| Business name, logo and contact details | Built | |
| Brand colour, accent colour and corner style | Built | With a preview |
| Business dashboard | Built | Different for each product |
| Works on phone and computer screens | Built | |
| Team invitations by email or mobile number | Built | Roles are owner and staff. Only the owner can refund |
| Monthly or yearly subscription | Needs setup | Paid through Razorpay |
| Change or cancel a plan | Needs setup | |
| Own web domain, such as `www.yourbusiness.com` | Needs setup | Pro plan. Needs a real-domain check before it is offered |
| Remove the "Powered by Tany" mark | Built | Pro plan |

### Payments from a business's customers

| Capability | Products | Status |
| --- | --- | --- |
| Cash on delivery or payment at the counter | TanyEats, TanyRetail | Built |
| Online payment for orders (UPI, cards, netbanking) | TanyEats, TanyRetail | Needs setup |
| Online booking amount for a car | TanyMotos | Needs setup |
| Online cab advance or fare payment | TanyCabs | Planned |

Online payments use Razorpay and need the business's payout account to be approved.

---

## 5. TanyMotos

### Summary

An online showroom for used car and bike dealers.

**Suggested headline:** Your showroom online. Every car, one link to share.

**Target customers:** used car dealers, bike dealers and showrooms. The detailed screens in the code are written mainly for **cars**, so check bike listings before promising them.

### Problems and benefits

| Business problem | How Tany helps | Customer benefit |
| --- | --- | --- |
| Listing a car takes time | Start from a number plate, video or voice | Stock can appear online sooner |
| Buyers ask the same questions | Each car has a detailed page | Buyers can check details themselves |
| Sharing stock is manual | Share kit with link, caption and photos | Easy to view from a shared link |
| Buyers think about monthly cost | EMI estimate | Buyers can estimate a loan payment |
| A serious buyer wants to reserve | Online booking amount | Buyer can pay to hold the car |

### What buyers can do

| Feature | Status |
| --- | --- |
| Browse a dealer's showroom, search and filter cars | Built |
| View photos, price, overview, specifications and features | Built |
| View condition, inspection, service and accident details entered for the car | Built |
| View warranty and protection plan details entered for the car | Built |
| EMI estimate | Built |
| Tany Score, a score calculated from listing details | Built |
| Comparison with a new car price, when the price is available | Built |
| Call the dealer | Built |
| Pay a booking amount | Needs setup |
| Chat questions about cars, with a link to continue on WhatsApp | Needs setup (AI service) |
| **Book a test drive** | **Not found** |
| Send an enquiry form from a car page | Not found |

The Tany Score is **not** a mechanical inspection or a guarantee.

### What dealers can do

| Feature | Status | Notes |
| --- | --- | --- |
| Add a car step by step and save a draft | Built | |
| Fill details from the number plate | Needs setup | Needs a vehicle record service. The default setting uses sample data |
| "Verified from RTO records" mark | Needs setup | Never shown with sample data |
| Read a number plate from a photo | Needs setup | AI service |
| Create a listing from a walkaround video | Needs setup | AI and video processing services |
| Add a car by voice: English, Tamil or Tanglish | Needs setup | Growth plan and above |
| Photo angle checks and caption help | Needs setup | AI service |
| Share kit for WhatsApp, Instagram and Facebook | Built | The person shares it. Apps differ in what they accept: Instagram takes only photos from a share, and Facebook only the link |
| Mark cars draft, live, on hold, sold or archived | Built | Sold, held and archived cars leave the public page |
| Edit price and details, delete or archive | Built | Price history is kept for published cars |
| Dashboard: views, link clicks, recent sales, stock value, long-listed cars | Built | |
| Listing performance report | Built | |
| Business hours | Partly built | Hours can be set; the test drive booking they refer to was not found |
| Lead list and lead management | Planned | A lead record is created from a paid booking and can appear on the dashboard. The full Leads page is not finished |
| Sales pipeline | Planned | |
| Sold cars page | Planned | A car can still be marked sold |
| RC transfer tracking | Planned | |

### Business workflow

1. Create the dealership page.
2. Add a car by number plate, video or voice.
3. Check the details, add photos and set the price.
4. Publish.
5. Share the car's link.
6. Receive calls or booking payments.
7. Update the car as on hold or sold.

### Customer journey

Shared link or showroom → browse → car page → check details and EMI → call the dealer, or pay a booking amount.

After a successful booking payment, the car is put on hold. The code includes refunds when the car was already taken or the buyer was charged twice.

---

## 6. TanyCabs

### Summary

A branded cab booking page where travellers see a fare and send a booking request.

**Suggested headline:** Your own cab booking page, with your own fares.

**Target customers:** taxi operators, cab fleets and drivers who run their own service.

### Problems and benefits

| Business problem | How Tany helps | Customer benefit |
| --- | --- | --- |
| Quoting every trip takes time | Fares worked out from the operator's rates | Sees the fare before requesting |
| Requests get lost in calls and chats | One bookings list | Can check booking status online |
| Trips are priced differently | Rates for each trip type | Sees a fare breakdown |
| Extra costs are hard to apply | Night, hill, permit, airport and festival charges | Charges are shown in the fare |
| Phone customers need a record | Manual bookings | Can keep booking by phone |

### Trip types

Airport transfer, outstation one-way, outstation round trip, local hourly package and tour package.

### What travellers can do

| Feature | Status |
| --- | --- |
| Booking pages in English or Tamil | Built (have a Tamil speaker check the wording) |
| Search pickup and drop places, with quick choices for airports and stations | Needs setup (maps service) |
| Enter date, passengers and bags | Built |
| Compare vehicle choices and see the fare breakdown | Built |
| Verify a mobile number with a one-time code | Needs setup |
| Send a booking request with notes for the driver | Built |
| Check the status and booking code | Built |
| Cancel a booking | Built |
| Account, saved addresses and saved contacts | Built |
| View tour packages | Built |
| Pay online | Planned |
| Track the driver live | Not found |

### What operators can do

| Feature | Status |
| --- | --- |
| Manage vehicle classes and vehicles | Built |
| Keep driver records and documents, with validity dates | Built (document storage needs setup) |
| Set rate cards for each trip type | Built |
| Set extra charges | Built |
| Set GST, state and GST number details used in fare settings | Built |
| Set advance percentage, notice time, gap between trips, night hours and cities served | Built as settings. No advance is collected yet |
| Set cancellation fee rules | Built as settings. No online fee collection |
| Create tour packages | Built |
| Accept or reject a request | Built |
| Change a fare, with a reason | Built |
| Create a booking for a phone customer | Built |
| View customers | Built |
| Setup checklist on the dashboard | Built |
| Open a ready-written WhatsApp message to the customer | Built |
| **Assign a driver or vehicle to a booking** | **Planned** |
| **Driver app and duty tracking** | **Planned** |
| **Automatic customer messages** | **Planned** |
| **GST invoices** | **Planned** |
| Corporate accounts and employee bookings | Planned |
| Instant, on-demand rides | Planned |

Some status wording, such as "Driver assigned", already exists. This does **not** mean assignment works.

### Business workflow

1. Add vehicle classes and vehicles.
2. Set rates, extra charges and tax settings.
3. Add driver records.
4. Share the booking page.
5. Review each request.
6. Accept, reject or adjust the fare.
7. Arrange the driver outside the booking assignment process, which is not built.

### Customer journey

Booking page → enter trip → choose a vehicle and see the fare → verify mobile number → send request → wait for the operator → check status.

**A request is not an instant confirmed booking.** The traveller pays nothing when requesting.

---

## 7. TanyEats

### Summary

An online menu and ordering system for food businesses.

**Suggested headline:** Your menu online. Orders straight from your guests.

**Target customers:** restaurants, cafes and cloud kitchens.

### Problems and benefits

| Business problem | How Tany helps | Customer benefit |
| --- | --- | --- |
| Printed menus are slow to change | Online menu with availability | Sees the current menu |
| Phone orders are missed or misheard | Guests place orders online | Chooses items at their own pace |
| New orders go unnoticed | Pop-up and sound alerts in the dashboard | Order can be handled sooner |
| Delivery is hard to manage | Delivery areas, riders and tracking | Can follow the order |
| Table requests come at busy times | Online table booking | Can pick a time and a table without calling |

### What guests can do

| Feature | Status |
| --- | --- |
| Browse the menu by category and search | Built |
| View dish details, offers and banners | Built |
| Save favourite dishes | Built |
| Add to cart and check out, with or without signing in | Built |
| Choose delivery, pickup or dine-in, as offered | Built |
| Use a coupon and add a delivery tip | Built |
| Choose cash or online payment | Cash: Built. Online: Needs setup |
| Pick a delivery location on a map | Built (map service setup affects it) |
| Sign in with a mobile code and save addresses | Needs setup |
| Chat-style ordering helper | Built |
| Send a photo to find a matching dish | Needs setup (AI service) |
| Track an order with its code | Built |
| See the rider on a map | Needs setup (rider must share location) |
| Book a table: pick the time and the table on a seating plan | Built. Needs the restaurant's tables and opening hours; without them it is a request and the restaurant calls to confirm |
| Review a completed order, with photos or video | Built (sign-in needed; media storage needs setup) |
| Report a problem as a return chat | Built, off until the owner turns it on |
| View store information and send enquiries | Built |
| Add the restaurant page to the phone's home screen like an app | Built |

### What restaurant owners and staff can do

| Area | Features | Status |
| --- | --- | --- |
| Dashboard | Today's sales, orders and items waiting | Built |
| Orders | Live alerts, order details and status updates | Built |
| Menu | Dishes, categories, photos, availability and stock | Built |
| Bulk work | Spreadsheet-style editing, bulk photos, Excel or CSV import | Built |
| AI import | Read a purchase invoice or stock report | Needs setup |
| Storefront | Home page layout, banners, store words and contacts | Built |
| Offers | Coupons | Built |
| Ordering rules | Pause orders, order types, GST percentage, delivery fee, free delivery level, minimum order, payment types | Built |
| Delivery | Delivery range and areas, riders with PIN sign-in, private delivery links, deliveries in progress | Built |
| Rider screen | Picked up, delivered, delivered but unpaid, directions, call and location sharing | Built |
| WhatsApp | Ready-written messages to guests and riders, sent by a person | Built |
| Guests | Customer list grouped by mobile number | Built |
| Feedback | Approve reviews, view enquiries, handle returns with quick replies | Built |
| Tables | Set up tables by area and booking rules, see bookings, add phone and walk-in bookings, move or update them | Built |
| Money | Collected and pending payments, refunds by the owner | Built (online refunds need setup) |
| Insights | Sales analytics and orders by pincode | Built |

The code also gives TanyEats a monthly-order page whose wording is about groceries. Do not advertise it for restaurants without a business decision.

### Order stages

- **Delivery:** New → Confirmed → Preparing → Out for delivery → Completed
- **Pickup or dine-in:** New → Confirmed → Preparing → Ready → Completed

An unfinished order can be cancelled. An unpaid online order is released after 20 minutes.

### Business workflow

Add menu → set ordering and delivery rules → share link → receive alert → confirm and prepare → give to guest or rider → record payment and completion.

### Customer journey

Shared link → browse → cart → choose delivery, pickup or dine-in → pay online or choose cash → receive an order code → track → review or report a problem.

---

## 8. TanyRetail

### Summary

An online store for local shops. It shares its ordering system with TanyEats, with shop wording.

**Suggested headline:** Your shop online. Take orders from your own store page.

### Business categories

| Shop type | Examples |
| --- | --- |
| Grocery / Kirana | Provision stores, fruit and vegetable shops |
| Supermarket / Hypermarket | Supermarkets, mini marts, wholesale |
| Textile / Garments | Sarees, readymade clothes, fabrics, uniforms |
| Hardware | Tools, plumbing, electricals, paint, building materials |
| Electronics and Mobiles | Phones, appliances, computers, accessories |
| Stationery and Gifts | Books, school and office supplies, toys, gifts |
| Other retail | Footwear, jewellery, furniture, pet supplies and more |

Each type gets suitable starting categories and selling units, such as kilograms, metres or packs.

### Problems and benefits

| Business problem | How Tany helps | Customer benefit |
| --- | --- | --- |
| Typing a large product list | File import and AI invoice reading | Wider range can go online sooner |
| Orders scattered across calls and chats | One order dashboard | Gets an order code to track |
| Delivery needs coordination | Areas, riders and tracking | Can follow the order |
| Repeat monthly shopping | Monthly grocery plans | Repeat list is ordered each month |
| Item problems after delivery | Return chat with photos | Clear way to report a problem |

### What shoppers can do

Everything in the TanyEats guest list **except table booking**, using product wording. Dine-in is an optional setting that starts switched off.

| Extra feature | Status |
| --- | --- |
| Build a monthly grocery list with the shop's subscriber benefits | Built when the shop turns it on. Needs mobile sign-in and the daily scheduled task. Payment is on delivery |
| Report damaged, wrong, missing, expired or poor-quality items, or a change of mind, within the shop's rules | Built, off until the owner turns it on. Up to 3 photos when starting a return |

### What shop owners and staff can do

The TanyEats business features **except table bookings**, plus:

| Feature | Status |
| --- | --- |
| Product catalogue with shop-type categories and units | Built |
| Stock management | Built |
| Excel or CSV import, including stock exports from Tally, Busy, Marg or Vyapar | Built. This is **file import**, not a live connection to those programs |
| AI reading of invoice photos or PDF reports | Needs setup |
| Monthly offer: percentage discount, discount limit and free delivery | Built |
| Return time limits and quick replies | Built |

### Business workflow

Create store → add or import products → set stock, delivery and payment rules → share link → accept orders → prepare → pickup or delivery → handle reviews and returns.

### Customer journey

Shared store link → find products → cart → delivery or pickup → payment choice → track → reorder through a monthly plan if offered.

---

## 9. The other 8 products

These have a **name, short description, logo artwork, introductory captions and a "how it works" animation or page**. No working sign-up, business dashboard or customer service was found for them. A visitor in the sign-up flow can preview them but cannot continue as a business of that type.

**Everything below describes the intended idea. None of it is a working feature.**

| Product | Intended customers | Intended features, as currently described |
| --- | --- | --- |
| **TanyEcom** | Online stores, brands selling direct, home sellers | Product catalogue with variants, checkout, payments, shipping and tracking |
| **TanyExpert** | Consultants, coaches, professionals | Profile, services, appointment booking, reminders and follow-ups |
| **TanyGaming** | Gaming cafes, game stores, gaming centres | Games and pricing, slot booking, tournaments, sales and busy-hour tracking |
| **TanyGarage** | Garages and service centres | Services and prices, service booking, repair progress updates |
| **TanyMeat** | Meat and fish shops | Daily stock, cuts and prices, pickup and delivery orders |
| **TanyMeds** | Pharmacies and medical stores | Prescription upload, availability checks, orders, pickup and delivery |
| **TanySalon** | Salons and spas | Services, team, appointment booking, automatic reminders |
| **TanySport** | Turfs, courts, sports clubs | Grounds and slots, bookings, memberships, offers |

**Website guidance:** show a "Coming soon" label. Use wording such as "Being planned for salons". Do not show prices, release dates or "Start now" buttons. No release dates or prices for these were found.

---

## 10. Pricing and subscription plans

Prices are monthly, in Indian rupees, from the plan settings used by the code.

### TanyMotos

| Plan | Monthly | Yearly | Live car limit |
| --- | --- | --- | --- |
| Free | ₹0 | ₹0 | 5 |
| Starter | ₹2,999 | ₹32,989 | 25 |
| Growth | ₹4,999 | ₹54,989 | 50 |
| Pro | ₹8,999 | ₹98,989 | 100 |

Dealer screens also describe a **100+ cars** option with custom pricing ("Talk to us"). It is not sold through self-service and is not on the public price list.

### TanyEats

| Plan | Monthly | Yearly | Menu item limit |
| --- | --- | --- | --- |
| Free | ₹0 | ₹0 | 50 |
| Starter | ₹1,499 | ₹16,489 | 200 |
| Growth | ₹1,999 | ₹21,989 | 500 |
| Pro | ₹2,999 | ₹32,989 | Unlimited |

### TanyRetail

| Plan | Monthly | Yearly | Product limit |
| --- | --- | --- | --- |
| Free | ₹0 | ₹0 | 100 |
| Starter | ₹1,499 | ₹16,489 | 1,000 |
| Growth | ₹1,999 | ₹21,989 | 5,000 |
| Pro | ₹2,999 | ₹32,989 | Unlimited |

### TanyCabs (no free plan)

| Plan | Monthly | Yearly | Vehicles | Drivers | Bookings each month |
| --- | --- | --- | --- | --- | --- |
| Starter | ₹3,999 | ₹43,989 | 10 | 15 | 400 |
| Growth | ₹7,999 | ₹87,989 | 30 | 45 | 1,500 |
| Pro | ₹14,999 | ₹164,989 | 75 | 110 | 4,000 |

Vehicle and driver limits block new additions. The booking limit does not turn away a traveller; the operator sees a warning.

### Plan rules

- Paid plans start with a **30-day free trial**.
- **Yearly:** pay for 11 months and get 12.
- Plans renew automatically after a payment method is authorised.
- A business can cancel. Access continues to the end of the covered period.
- **Branches** (TanyEats and TanyRetail): one owner account can run several branches. Each needs its own paid plan at full price, with a **7-day** trial and no Free plan. A brand page (`/branches`) suggests the nearest branch to customers, and the main branch's address or own domain can open it first. The owner sees all branches' sales together, can send products and prices to other branches, and can make a teammate the manager of a branch. Built 2026-12-18, not released yet: do not advertise it until it is live.
- If a renewal fails, a business with an active payment authorisation gets a **3-day** grace period.
- The Free plan does not expire and needs no payment method.
- **Pro** includes own domain and removal of the Tany mark.
- **Voice car entry** needs Growth or Pro in TanyMotos.
- **Automatic WhatsApp updates** to customers need Growth or Pro (TanyEats, TanyRetail and TanyExpert). Meta charges the business for messages separately. Not yet open to every business: do not advertise it as available until Tany turns it on.
- TanyEats and TanyRetail have their own lower prices, set 2026-12-18. TanyExpert uses the same prices as TanyMotos.

### Resolve before publishing prices

| Issue | Detail |
| --- | --- |
| **GST wording** | The in-app plan screen says prices **exclude GST**. The public pricing section does not clearly say this. Confirm the tax treatment and state it on the website |
| **Wrong wording for Eats and Retail** | The in-app plan cards use car-dealer feature lists for Motos, Eats and Retail. Do not copy those lists for Eats or Retail |
| **Motos Starter list** | It promises "Leads and test-drive bookings". Lead management is unfinished and test drive booking was not found |
| **AI chat and reports** | The Motos list places them in Starter. No matching plan restriction was found for AI chat. Do not present it as paid-only without confirmation |

---

## 11. Unique selling points

These are strengths of what the code does. They are **not** comparisons with competitors, and no market research was done.

| Selling point | Simple website wording | Applies to |
| --- | --- | --- |
| Own branded page | "Your name, your colours, your link." | 4 working products |
| Built around the type of business | "Tools that match how your business works." | 4 working products |
| Direct relationship | "Customers order or request from your own page." | 4 working products |
| Faster car listing options | "Start a car listing from a plate, video or voice." | Motos, with setup |
| Fare shown first | "Travellers see the fare before they request." | Cabs |
| Local language support | "Cab booking in English and Tamil." | Cabs customer pages |
| Easier catalogue entry | "Bring in your product list from Excel or CSV." | Retail, Eats |
| Delivery tools included | "Manage your own riders and delivery areas." | Eats, Retail |
| Shop-specific starting setup | "Categories and units that suit your shop." | Retail |
| Repeat shopping | "Offer monthly grocery orders." | Retail |
| Free start | "Start with a free plan." | Motos, Eats, Retail only |

### Avoid these claims unless separately confirmed

- "Zero commission", "no fees" or "keep every rupee". Some existing sign-up captions use such slogans. Payment provider charges and Tany's terms must be confirmed.
- "Set up in 3 minutes" or "add a car in under 2 minutes". No proof of timing was found.
- "Best", "number one", sales growth or time-saving figures.
- "Fully automated WhatsApp".
- "Guaranteed verified cars".
- Customer numbers, testimonials or success stories.

---

## 12. Business problems and benefits across Tany

| Common problem | Tany benefit | Products |
| --- | --- | --- |
| No simple online presence | A branded page with a shareable link | All 4 |
| Offer details scattered in chats | One current list of cars, dishes, products or trip prices | All 4 |
| Work scattered across calls and chats | Dashboard for orders or bookings | Eats, Retail, Cabs |
| Repeating the same information | Customers can check details themselves | All 4 |
| Several people help run the business | Team access | All 4 |
| Hard to see performance | Dashboard figures; reports or analytics where offered | Motos, Eats, Retail |

Describe these as ways Tany **helps**. Do not promise more sales.

---

## 13. Available integrations

"In the code" does not mean the service is connected on the live website.

| Service | What it does for the business | Status |
| --- | --- | --- |
| **Razorpay** subscriptions | Collects Tany plan payments | Needs setup |
| **Razorpay** customer payments | Online order and car booking payments, business payouts and refunds | Needs setup. The Retail business category needs checking |
| **Google / Firebase sign-in** | Business sign-in: Google, mobile code, email and password | Needs setup |
| **Firebase mobile codes** | Customer sign-in for Cabs, Eats and Retail | Needs setup |
| **Google Gemini** or a connected AI service | Car chat, plate and video reading, invoice reading, photo matching, listing help | Needs setup |
| **Surepass** | Vehicle record lookup | Needs setup. Sample data is the default |
| **Google Maps** | Maps, place search and road distances | Needs setup |
| **OpenStreetMap** services | Alternative maps. Place search and routing alternatives are for development or light use | Partly built. Do not promise them for live cab search |
| **Cloudflare** | Website hosting, file storage, business links and own domains | Needs setup |
| **WhatsApp links and phone sharing** | A person shares a link or sends a ready-written message | Built. **Not** automatic WhatsApp messaging |
| **Instagram and Facebook sharing** | A person shares car content | Built, with each app's limits. Not account connections or automatic posting |
| **QR codes** | Share store or menu links in person | Being built (part of the unfinished campaigns work) |
| **Excel and CSV** | Product import | Built |
| **MSG91** text messages | Another mobile code provider | Planned |
| Email and app push notifications | Future messaging | Planned |

**Not found as live connections:** Tally, Busy, Marg, Vyapar, accounting software, delivery marketplaces, car marketplaces and external courier services. Tany only reads exported files from the accounting programs named above.

---

## 14. Work that is not ready to advertise

### Being built: "Share & promote" campaigns

Unfinished work in the code lets a business:

- make a social post from its own items or a photo,
- choose a design, size, colour style and English or Tamil,
- share through WhatsApp, Instagram or Facebook,
- see what a campaign brings in,
- download a QR code for a link, or show one on a poster.

Some current welcome messages and captions already tell owners to print or share a QR code. Do not advertise QR codes until this work is released.

It needs further release work, including a database update. **Treat it as upcoming.** The basic car share kit in TanyMotos is separate and already built.

### Tany's internal WhatsApp tools

The code also contains administration screens for the **Tany team**, including unfinished work around WhatsApp templates, automation and inboxes. These are **not** a feature for businesses to buy today. Do not advertise WhatsApp automation based on them. Example messages in templates or chat simulations are not working customer features.

### Other internal tools

Tany's own administration and developer tools are left out of this document because they are not customer products.

---

## 15. Feature status summary

| Product | Ready to describe (after live checks) | Partly built or needs setup | Planned or not found |
| --- | --- | --- | --- |
| **Motos** | Showroom, car pages, filters, EMI, listing management, share kit, basic reports | Plate lookup, video, voice, AI chat, booking payment, hours | Test drive booking, enquiry form, full leads, pipeline, sold cars page, RC transfers |
| **Cabs** | Booking requests, fare rules, vehicles, driver records, tour packages, manual bookings, English and Tamil pages | Mobile verification, place search, document storage, advance and cancellation settings | Driver assignment, driver app, payments, automatic messages, invoices, corporate and instant rides |
| **Eats** | Menu, ordering, cash payment, delivery management, table requests, coupons, reviews, returns, analytics | Online payment, mobile sign-in, maps and live tracking, AI import and photo matching | Automatic WhatsApp messages |
| **Retail** | Store, catalogue, stock, file import, ordering, delivery, monthly offers, returns, analytics | Online payment, mobile sign-in, scheduled monthly orders, maps, AI features | Live accounting connections, automatic WhatsApp messages |
| **Other 8** | Product name and intended audience only | None | All features |

---

## 16. Guidance for website writers

### Recommended structure

1. **Home:** value proposition, 4 working products, 8 coming soon, how it works.
2. **One page for each working product:** audience, problems, solutions, features, how it works, pricing, questions.
3. **Pricing:** only the 4 working products.
4. **Coming soon:** 8 listed products, without prices or dates.
5. **About, Contact and policy pages.**

The current app already has Home, About, Pricing, Contact, Terms of Service, Privacy Policy, Refunds and Cancellation, Shipping and Delivery, and Data Deletion pages. The public website pages are in English.

### Use these words

| Say | Instead of |
| --- | --- |
| "Request a ride" | "Book instantly" |
| "Pick your table online" for restaurants that set up their tables; otherwise "Request a table; the restaurant confirms by phone" | "Instant table reservation" for every restaurant |
| "Share on WhatsApp" | "Automated WhatsApp" |
| "Import a stock file" | "Integrates with Tally" |
| "Tany Score from listing details" | "Certified quality score" |
| "Pay a booking amount, where available" | "Buy your car online" |

### Business details in the current code

| Field | Value |
| --- | --- |
| Name | Tany |
| Address | No. 1/30/2, Mahizh Kudil, Nethaji Street, Piravaloor, Okkur Block, Sivaganga District, Tamil Nadu 630557 |
| Phone | +91 80726 56887 |
| Email | manibalan.raja@fameix.in |

Confirm that these are current and match the business registration papers before publishing.

---

## 17. Checks before the website goes live

- [ ] A new business can sign up on the live service, and its page link opens. An earlier project note dated 25 November 2026 recorded the full app release as paused; this was not rechecked and the note is outside the code.
- [ ] Each "Built" feature to be advertised has been tried on the live service.
- [ ] Online payments, payouts and refunds work end to end for each product.
- [ ] Mobile verification works for real travellers and shoppers.
- [ ] Maps, live rider tracking and scheduled tasks work.
- [ ] Vehicle record and AI services are connected before their features are advertised.
- [ ] Own domains have been checked with a real domain.
- [ ] Returns, enquiries and monthly orders work on the live service.
- [ ] GST wording and all prices are approved.
- [ ] Old promises are corrected in the app too: test drive booking, cab driver assignment and trip tracking, and plan card wording.
- [ ] Privacy, terms and refund pages match the final features.

---

## 18. Where this information came from (for the developer)

| Topic | Main project sources |
| --- | --- |
| Product list and captions | `lib/products.ts` |
| The four working products and shop types | `lib/verticals/` |
| Prices, limits and subscription rules | `lib/plans.ts`, `lib/billing/`, `components/site/pricing-section.tsx`, `components/billing/pricing-table.tsx` |
| Current wording | `lib/copy.ts`, `app/page.tsx`, `app/about/page.tsx` |
| Business menus and screens | `components/admin/nav-config.ts`, `app/(admin)/` |
| Customer pages | `app/(tenant)/sites/[dealer]/` |
| Motos | `lib/cars/`, `lib/bookings/`, `components/cars/` |
| Cabs | `lib/cabs/`, `components/cabs/`, `docs/tanycabs/` |
| Eats and Retail | `lib/restaurant/`, `lib/returns/`, `components/restaurant/` |
| Integrations | `.env.example` (setting names), `lib/ai/`, `lib/rc/`, `lib/core/`, `docs/custom-domains.md` |
| Unfinished campaigns | `lib/share/`, `components/share/` |
| Business details | `lib/company.ts` |

Planned items come from unfinished menu pages, "later phase" notes in the code and the TanyCabs build documents. Update this document whenever features, plans or release status change.
