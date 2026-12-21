export type Stop = { name: string; lat: number; lng: number; address: string }
export type TestLink = { id: string; title: string; note: string; href: string }
export type Receiver = { name: string; phone: string }

const PARCEL = "rapido://home_c2c_local"
// The link Rapido's own web app (m.rapido.bike) opens when someone picks Parcel.
const ONELINK = "https://m.rapido.cc/Ewte/s9iw5nym"

const query = (values: Record<string, string | number>) =>
  Object.entries(values)
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join("&")

/** Links 1 to 3 are known. The field names in 4 to 8 are guesses: Rapido publishes none. */
export function testLinks(pickup: Stop, drop: Stop, receiver: Receiver): TestLink[] {
  const full = query({
    pickupLatitude: pickup.lat, pickupLongitude: pickup.lng, pickupAddress: pickup.address,
    dropLatitude: drop.lat, dropLongitude: drop.lng, dropAddress: drop.address,
  })
  const filled = `${PARCEL}?${full}`
  // Style D, the one that fills in the drop.
  const d = { lat: drop.lat, lng: drop.lng, destination: `${drop.lat},${drop.lng}`, address: drop.address }
  const digits = receiver.phone.replace(/\D/g, "").slice(-10)
  const withReceiver = (names: [string, string][]) =>
    `${PARCEL}?${query({ ...d, ...Object.fromEntries(names.flatMap(([n, p]) => [[n, receiver.name], [p, digits]])) })}`
  return [
    { id: "1", title: "Parcel, app link", note: "No address. Should open Parcel.", href: PARCEL },
    { id: "2", title: "Parcel, Rapido's web link", note: "No address. Should open Parcel, or the app store if Rapido is missing.", href: ONELINK },
    { id: "3", title: "Parcel, Android link", note: "Android Chrome only. No address.", href: "intent://home_c2c_local#Intent;scheme=rapido;package=com.rapido.passenger;end" },
    { id: "4", title: "Parcel with drop, style A", note: "dropLatitude, as named in Rapido's web code.", href: filled },
    { id: "5", title: "Parcel with drop, style B", note: "drop_lat", href: `${PARCEL}?${query({ pickup_lat: pickup.lat, pickup_lng: pickup.lng, drop_lat: drop.lat, drop_lng: drop.lng, drop_address: drop.address })}` },
    { id: "6", title: "Parcel with drop, style C", note: "dropLat", href: `${PARCEL}?${query({ pickupLat: pickup.lat, pickupLng: pickup.lng, dropLat: drop.lat, dropLng: drop.lng, dropAddress: drop.address })}` },
    { id: "7", title: "Parcel with drop, style D", note: "destination and lat, lng", href: `${PARCEL}?${query({ lat: drop.lat, lng: drop.lng, destination: `${drop.lat},${drop.lng}`, address: drop.address })}` },
    { id: "8", title: "Web link with drop", note: "Style A carried inside Rapido's web link.", href: `${ONELINK}?${query({ deep_link_value: filled, af_dp: filled })}` },
    { id: "10", title: "Style D, pin only", note: "lat and lng only: does the drop still fill in?", href: `${PARCEL}?${query({ lat: drop.lat, lng: drop.lng })}` },
    { id: "11", title: "Style D, destination only", note: "destination only", href: `${PARCEL}?${query({ destination: d.destination })}` },
    { id: "12", title: "Style D, address only", note: "address only", href: `${PARCEL}?${query({ address: drop.address })}` },
    { id: "13", title: "Drop + receiver, guess set A", note: "receiverName, receiverPhone, receiverNumber, receiverMobile", href: withReceiver([["receiverName", "receiverPhone"], ["receiver_name", "receiverNumber"], ["receiverContactName", "receiverMobile"]]) },
    { id: "14", title: "Drop + receiver, guess set B", note: "receiver_name, receiver_phone, receiver_number, receiver_mobile", href: withReceiver([["receiver_name", "receiver_phone"], ["receiver", "receiver_number"], ["receiverFullName", "receiver_mobile"]]) },
    { id: "15", title: "Drop + receiver, guess set C", note: "contactName, contactNumber, contact_name, contact_number", href: withReceiver([["contactName", "contactNumber"], ["contact_name", "contact_number"], ["contact", "contactPhone"]]) },
    { id: "16", title: "Drop + receiver, guess set D", note: "dropContactName, dropContactNumber, dropName, dropPhone", href: withReceiver([["dropContactName", "dropContactNumber"], ["dropName", "dropPhone"], ["drop_contact_name", "drop_contact_number"]]) },
    { id: "17", title: "Drop + receiver, guess set E", note: "name, phone, mobile, recipientName, recipientPhone", href: withReceiver([["name", "phone"], ["recipientName", "recipientPhone"], ["recipient_name", "mobile"]]) },
    { id: "9", title: "Map pin", note: "Android only. Choose Rapido if asked. Probably opens Ride, as you saw.", href: `geo:${drop.lat},${drop.lng}?q=${drop.lat},${drop.lng}(${encodeURIComponent(drop.name)})` },
  ]
}
