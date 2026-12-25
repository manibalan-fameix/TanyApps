import Link from "next/link"

import { TextPage } from "@/components/site/text-page"
import { company } from "@/lib/company"
import { copy } from "@/lib/copy"

export const metadata = { title: "Privacy Policy | " + copy.brand.name }

export default function Page() {
  return (
    <TextPage title="Privacy Policy" updated="17 December 2026">
      <p>{copy.brand.name} (&ldquo;we&rdquo;, &ldquo;us&rdquo;) lets businesses in India publish a web page and manage enquiries, orders and bookings. This policy explains what we collect and why.</p>
      <h2>What we collect</h2>
      <p><strong>Business owners and staff:</strong> your name, email address or mobile number, and profile picture from sign-in; your business name, city, address and phone number; billing and payout details; and what you list, including photos, videos, prices and vehicle registration details.</p>
      <p><strong>Customers of a business:</strong> what you submit on its page, such as your name, phone number, address, messages, and details of an enquiry, order or booking. For deliveries and rides we may also process location, including the live location of a delivery rider or driver during a trip.</p>
      <p><strong>Payments:</strong> online payments are handled by a payment gateway. We receive the payment status and reference numbers. We do not store card details.</p>
      <p><strong>Visits to a business&rsquo;s page:</strong> the page or item viewed, taps on shared links, chat use, the type of site you came from (such as WhatsApp or Google), whether you used a phone or a computer, and your country.</p>
      <h2>How we use it</h2>
      <p>To run your account and business page, pass enquiries, orders and bookings to the business you contacted, process payments, read number plates and describe photos with AI, and keep the service secure. We do not sell personal data or use it for advertising.</p>
      <h2>Email and mobile sign-in</h2>
      <p>You can also sign in with an email address and password, or with a code sent to your mobile number. We use Google Firebase to run sign-in and send these codes.</p>
      <h2>WhatsApp order updates</h2>
      <p>Some businesses can send order updates from their own WhatsApp number. We send them only if you tick the box for that at checkout. To send one, we give Meta (WhatsApp) your mobile number, your name, the order reference, the business name and, in a confirmation, the order total. We record whether the message was delivered and read, and keep these message records for 90 days. Reply STOP to a message to end updates from that business. We use your reply to record that choice and do not keep its text.</p>
      <h2>Tany Connect (Windows program)</h2>
      <p>Tany Connect is an optional program a business installs on its own Windows computer to link its billing software, such as TallyPrime, Busy or Marg, with its {copy.brand.name} shop. It sends {copy.brand.name} the shop&rsquo;s item details: names, codes, stock, prices, MRP, GST and HSN, units and item groups. From Busy, Marg and similar software it reads only the stock reports saved in the folder the business chooses. In the other direction it receives the shop&rsquo;s online orders and books them in TallyPrime as sales bills: each order&rsquo;s number, items, amounts and the customer&rsquo;s name, but not their phone number or address. On the computer it keeps a sign-in key (encrypted by Windows for that user), a record of what it has sent and the bills it has booked, and a log, all in its own data folder. It also reports to {copy.brand.name} the program and billing software versions, the company, ledger and godown names it can see, and whether the connection works. It only makes outgoing secure (HTTPS) connections to {copy.brand.name}, collects nothing else from the computer, and shows no adverts. The business can pause or disconnect it in {copy.brand.name} at any time, and uninstalling it removes the program and its data folder.</p>
      <h2>Cookies and browser storage</h2>
      <p>We use cookies to keep you signed in and remember choices such as the business or language you selected. Your browser also stores items such as your cart, favourites and chosen location so that pages work. We do not use advertising cookies. Sign-in, payment and map providers may set their own cookies.</p>
      <h2>Google sign-in</h2>
      <p>When you sign in with Google, we use it only to verify who you are. Signing in gives us your name, email address and profile picture, and nothing else from your Google account. Connecting a Google Calendar is separate and optional, and is explained below.</p>
      <h2>Google Calendar</h2>
      <p>A business that takes bookings can choose to connect its owner&rsquo;s Google Calendar. This is for the business only: customers are never asked to connect a calendar.</p>
      <p><strong>What we read:</strong> the times your main calendar is busy, so that customers cannot book them. Google does not show us the titles, places, guests or notes of your events. We keep only the start and end of each busy time, the email address of the Google account, and an access key, which we store encrypted.</p>
      <p><strong>What we add:</strong> a separate calendar in your Google account for your {copy.brand.name} bookings. Each booking shows the service, the customer&rsquo;s name, phone number, address, map location and note, and the amount and whether it is paid. Times you block in {copy.brand.name} are added too. We change only this calendar, never your other calendars or events.</p>
      <p><strong>How we use it:</strong> only to prevent double bookings and to show you your bookings. We do not sell this data, use it for advertising or use it to train AI models. {copy.brand.name}&rsquo;s use and transfer of information received from Google APIs to any other app will adhere to the <a className="underline" href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">Google API Services User Data Policy</a>, including the Limited Use requirements.</p>
      <p><strong>How to stop:</strong> press Disconnect in your calendar settings in {copy.brand.name}. We then delete the saved busy times and access key, and remove the bookings calendar from your Google account. Your bookings stay in {copy.brand.name}. You can also remove our access in your <a className="underline" href="https://myaccount.google.com/connections" target="_blank" rel="noreferrer">Google account settings</a>. If you do that first, or Google cannot be reached when you disconnect, the bookings calendar may stay in your account until you delete it there.</p>
      <h2>Other calendar links</h2>
      <p>A business can instead paste the secret address of a Google, Apple or Outlook calendar. That address gives us the whole calendar, but we save only the busy times and the address itself, encrypted. A business can also create a private link that shows its bookings, with customer details, in its own calendar app. Anyone who has that link can see them, so the business must keep it private and can replace it at any time.</p>
      <h2>Facebook sign-in</h2>
      <p>If you choose Facebook, we use it only to verify who you are. We receive your name, email address (if your account has one) and profile picture, and nothing else from your Facebook account. We do not post to Facebook or read your friends, photos or activity. To remove the connection, see our <Link className="underline" href="/data-deletion">data deletion instructions</Link>.</p>
      <h2>Who processes your data</h2>
      <p>We use Cloudflare (hosting and file storage), Neon (database) and Google (including Firebase) and Meta (sign-in), Google Calendar (for a business that connects it), Google Maps and OpenStreetMap services (maps and addresses), Google Gemini (AI) and our payment gateway (payments). Car photos and chat messages may be sent to Google&rsquo;s Gemini API to read plates, write descriptions and answer buyer questions. These providers receive the data needed for their service and handle it under their own terms. We may also disclose data when the law requires it.</p>
      <h2>Security</h2>
      <p>Our site uses encrypted (HTTPS) connections, and access to account data is limited by sign-in. No online service can promise complete security.</p>
      <h2>Retention and your rights</h2>
      <p>We keep your data while your account is active. You can ask us to access, correct or delete your data, or close your account, by emailing us. Deleting a business account removes its page and listings. Records we must keep by law, such as payment records, are kept for the required period.</p>
      <h2>Changes</h2>
      <p>If we change this policy, we will post the new version and date on this page.</p>
      <h2>Contact and complaints</h2>
      <p>
        For privacy questions, requests or complaints, contact {company.legalName}, {company.address}. Email: <a className="underline" href={`mailto:${company.email}`}>{company.email}</a>. Phone: <a className="underline" href={`tel:${company.phone.replace(/\s/g, "")}`}>{company.phone}</a>.
      </p>
    </TextPage>
  )
}
