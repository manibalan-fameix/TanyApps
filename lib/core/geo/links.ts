export const mapsUrl = (lat: number, lng: number) => `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`

/**
 * Opens the Rapido app on Parcel, with the drop at this pin when there is one. Rapido has no public link format: this is the link its own
 * web app uses for Parcel, and Rapido reads only `lat` and `lng` from it (checked in Rapido 8.138.0, Android and iPhone, December 2026).
 * The pickup is always the phone's current location, and the receiver's phone cannot be passed, so staff paste it in Rapido.
 */
export const rapidoParcelUrl = (pin: { lat: number; lng: number } | null) => (pin ? `rapido://home_c2c_local?lat=${pin.lat}&lng=${pin.lng}` : "rapido://home_c2c_local")
