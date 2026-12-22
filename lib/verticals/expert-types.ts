/**
 * The kinds of professional a TanyExpert business can be. Asked in onboarding and stored on `dealers.business_type`, like a shop's
 * type (retail-types.ts). It picks the starter categories, the sample services and the placeholder words. Plain data, so it can be
 * imported from the server, the browser and the proxy.
 */

export const EXPERT_TYPE_KEYS = ["pet_care", "beauty", "mehandi", "plumbing", "electrical", "appliance", "cleaning", "fitness", "tutor", "photography", "influencer", "expert"] as const
export type ExpertTypeKey = (typeof EXPERT_TYPE_KEYS)[number]

export const DEFAULT_EXPERT_TYPE: ExpertTypeKey = "expert"

export type ExpertType = {
  key: ExpertTypeKey
  label: string
  /** Examples shown under the label, so owners recognise themselves. */
  examples: string
  namePlaceholder: string
  starterCategories: readonly string[]
  /** Suggested names for a service's options ("Small dog"), each with its own price. */
  units: readonly string[]
  previewItems: readonly { name: string; price: string }[]
  searchHint: string
  /** What a customer should mention when booking, shown in the note box. */
  noteHint: string
  /**
   * The work is done online, not at the customer's place: no address, no time slot, no calendar. The customer sends a brief with the
   * booking and the professional accepts or declines it.
   */
  online?: true
}

export const EXPERT_TYPES: Record<ExpertTypeKey, ExpertType> = {
  pet_care: {
    key: "pet_care",
    label: "Pet grooming & care",
    examples: "Groomers, pet sitters, dog walkers, trainers",
    namePlaceholder: "Happy Paws Grooming",
    starterCategories: ["Grooming", "Bath & Spa", "Nail & Ear Care", "Pet Sitting", "Packages"],
    units: ["Small dog", "Medium dog", "Large dog", "Cat"],
    previewItems: [{ name: "Full grooming at home", price: "₹1,499" }, { name: "Bath and blow dry", price: "₹799" }, { name: "Nail trim", price: "₹299" }],
    searchHint: "Search bath, haircut, nail trim...",
    noteHint: "Your pet's name, breed, age, and anything we should know",
  },
  beauty: {
    key: "beauty",
    label: "Bridal makeup & beauty",
    examples: "Makeup artists, hair stylists, beauticians",
    namePlaceholder: "Glow by Divya",
    starterCategories: ["Bridal Makeup", "Party Makeup", "Hair Styling", "Skin Care", "Packages"],
    units: ["1 person", "Bride", "Bride + 2 guests"],
    previewItems: [{ name: "Bridal makeup", price: "₹12,000" }, { name: "Party makeup", price: "₹3,500" }, { name: "Saree draping", price: "₹800" }],
    searchHint: "Search bridal, party, hair...",
    noteHint: "The occasion, the look you like, and any skin allergies",
  },
  mehandi: {
    key: "mehandi",
    label: "Mehandi artist",
    examples: "Bridal mehandi, events, baby shower",
    namePlaceholder: "Mehandi by Ayesha",
    starterCategories: ["Bridal Mehandi", "Guest Mehandi", "Festival Designs", "Packages"],
    units: ["One hand", "Both hands", "Hands and feet"],
    previewItems: [{ name: "Bridal mehandi", price: "₹5,000" }, { name: "Arabic design", price: "₹500" }, { name: "Baby shower mehandi", price: "₹1,500" }],
    searchHint: "Search bridal, Arabic, guests...",
    noteHint: "The occasion, how many people, and any design you like",
  },
  plumbing: {
    key: "plumbing",
    label: "Plumber",
    examples: "Leaks, fittings, tanks, bathrooms",
    namePlaceholder: "Kumar Plumbing Works",
    starterCategories: ["Repairs", "Taps & Fittings", "Bathroom", "Water Tank & Motor", "Inspection Visit"],
    units: ["1 point", "2 points", "Full bathroom"],
    previewItems: [{ name: "Tap repair", price: "₹199" }, { name: "Drain unblocking", price: "₹499" }, { name: "Inspection visit", price: "₹149" }],
    searchHint: "Search tap, leak, tank...",
    noteHint: "What is wrong, and where in the house",
  },
  electrical: {
    key: "electrical",
    label: "Electrician",
    examples: "Wiring, fans, lights, inverters",
    namePlaceholder: "Bright Electricals",
    starterCategories: ["Repairs", "Fans & Lights", "Switches & Wiring", "Inverter & Power", "Inspection Visit"],
    units: ["1 unit", "2 units", "Full house"],
    previewItems: [{ name: "Fan installation", price: "₹249" }, { name: "Switchboard repair", price: "₹199" }, { name: "Inspection visit", price: "₹149" }],
    searchHint: "Search fan, switch, wiring...",
    noteHint: "What is wrong, and where in the house",
  },
  appliance: {
    key: "appliance",
    label: "AC & appliance repair",
    examples: "AC, washing machine, fridge, RO",
    namePlaceholder: "Cool Care Services",
    starterCategories: ["AC Service", "Washing Machine", "Refrigerator", "Water Purifier", "Inspection Visit"],
    units: ["Split AC", "Window AC", "1 unit"],
    previewItems: [{ name: "AC deep cleaning", price: "₹599" }, { name: "Washing machine check", price: "₹299" }, { name: "Gas refill", price: "₹2,499" }],
    searchHint: "Search AC, fridge, washing machine...",
    noteHint: "The brand and model, and what is wrong",
  },
  cleaning: {
    key: "cleaning",
    label: "Home cleaning",
    examples: "Deep cleaning, sofa, kitchen, pest control",
    namePlaceholder: "Spotless Homes",
    starterCategories: ["Deep Cleaning", "Kitchen & Bathroom", "Sofa & Carpet", "Pest Control", "Packages"],
    units: ["1 BHK", "2 BHK", "3 BHK"],
    previewItems: [{ name: "Full home deep cleaning", price: "₹3,499" }, { name: "Bathroom cleaning", price: "₹499" }, { name: "Sofa shampoo", price: "₹899" }],
    searchHint: "Search kitchen, sofa, bathroom...",
    noteHint: "The size of the home and the areas that need most work",
  },
  fitness: {
    key: "fitness",
    label: "Fitness, yoga & therapy",
    examples: "Personal trainers, yoga, physiotherapy",
    namePlaceholder: "FitLife with Arjun",
    starterCategories: ["Personal Training", "Yoga", "Physiotherapy", "Packages"],
    units: ["1 session", "5 sessions", "10 sessions"],
    previewItems: [{ name: "Personal training", price: "₹800" }, { name: "Yoga at home", price: "₹600" }, { name: "Physiotherapy visit", price: "₹900" }],
    searchHint: "Search yoga, training, therapy...",
    noteHint: "Your goal, and any injury or health condition",
  },
  tutor: {
    key: "tutor",
    label: "Tutor & music teacher",
    examples: "Home tuition, music, dance, languages",
    namePlaceholder: "Vidya Home Tuition",
    starterCategories: ["School Subjects", "Music", "Languages", "Exam Preparation"],
    units: ["1 class", "4 classes", "8 classes"],
    previewItems: [{ name: "Maths class", price: "₹500" }, { name: "Keyboard class", price: "₹400" }, { name: "Spoken English", price: "₹350" }],
    searchHint: "Search maths, music, English...",
    noteHint: "The student's class and what they need help with",
  },
  photography: {
    key: "photography",
    label: "Photographer",
    examples: "Weddings, baby shoots, products, events",
    namePlaceholder: "Frames by Karthik",
    starterCategories: ["Weddings", "Baby & Family", "Events", "Product Shoots", "Packages"],
    units: ["2 hours", "Half day", "Full day"],
    previewItems: [{ name: "Baby photo shoot", price: "₹4,999" }, { name: "Event coverage", price: "₹9,999" }, { name: "Portrait session", price: "₹2,499" }],
    searchHint: "Search baby shoot, wedding...",
    noteHint: "The occasion, the number of people, and the style you like",
  },
  influencer: {
    key: "influencer",
    label: "Influencer & content creator",
    examples: "Instagram, YouTube, reels, brand promotions",
    namePlaceholder: "Priya Creates",
    starterCategories: ["Instagram Reels", "Stories & Posts", "YouTube", "UGC Videos", "Packages"],
    units: ["1 reel", "2 reels", "Reel + story", "1 story", "3 stories"],
    previewItems: [{ name: "Instagram reel", price: "₹5,000" }, { name: "Story with your link", price: "₹1,500" }, { name: "YouTube video mention", price: "₹8,000" }],
    searchHint: "Search reel, story, YouTube...",
    noteHint: "Your brand, the product link, what to promote, and the date you need it",
    online: true,
  },
  expert: {
    key: "expert",
    label: "Other professional",
    examples: "Carpenter, painter, tailor, astrologer and more",
    namePlaceholder: "Your Name or Business",
    starterCategories: ["Popular Services", "Home Visits", "Packages"],
    units: ["1 visit", "Half day", "Full day"],
    previewItems: [{ name: "Home visit", price: "₹499" }, { name: "Half-day service", price: "₹1,499" }, { name: "Full-day service", price: "₹2,499" }],
    searchHint: "Search services...",
    noteHint: "Anything we should know before we come",
  },
}

export const expertTypeList: ExpertType[] = EXPERT_TYPE_KEYS.map((k) => EXPERT_TYPES[k])

export const isExpertType = (v: unknown): v is ExpertTypeKey => typeof v === "string" && (EXPERT_TYPE_KEYS as readonly string[]).includes(v)

/** The type for a stored value; anything unknown is the general professional. */
export const getExpertType = (key: string | null | undefined): ExpertType => EXPERT_TYPES[isExpertType(key) ? key : DEFAULT_EXPERT_TYPE]
