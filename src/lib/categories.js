import {
  Crown,
  Droplet,
  Droplets,
  FlaskConical,
  Footprints,
  Gift,
  Hand,
  Leaf,
  Palette,
  Scissors,
  Sparkles,
  Spline,
  SprayCan,
  Sun,
  Tag,
  User,
  Wind,
  Zap,
} from 'lucide-react'

// Icon and colour for each catalog category. Unknown categories get a neutral tag.
export const CATEGORY_STYLE = {
  // Services (from the salon's price list)
  'Hair Cut': { icon: Scissors, color: '#a87a22' },
  Beard: { icon: User, color: '#b45309' },
  Threading: { icon: Spline, color: '#9333ea' },
  'Hair Colour': { icon: Palette, color: '#c2410c' },
  'Hair Spa': { icon: Droplets, color: '#0e7490' },
  'Chemical Treatments': { icon: FlaskConical, color: '#4f46e5' },
  Facials: { icon: Sparkles, color: '#db2777' },
  Manicure: { icon: Hand, color: '#0d9488' },
  Pedicure: { icon: Footprints, color: '#15803d' },
  Combos: { icon: Gift, color: '#a16207' },
  'Waxing Combos': { icon: Zap, color: '#ea580c' },
  // Retail brands
  Seasoul: { icon: Leaf, color: '#0f766e' },
  Schwarzkopf: { icon: SprayCan, color: '#1d4ed8' },
  "L'Oreal": { icon: Crown, color: '#b91c1c' },
  // Older categories still found on past bills
  Hair: { icon: Scissors, color: '#a87a22' },
  Skin: { icon: Sparkles, color: '#db2777' },
  'Hands & Feet': { icon: Hand, color: '#0d9488' },
  Waxing: { icon: Zap, color: '#ea580c' },
  'Hair Care': { icon: Droplet, color: '#2563eb' },
  Styling: { icon: Wind, color: '#4f46e5' },
  'Skin Care': { icon: Sun, color: '#e11d48' },
}

export const categoryStyle = (name) => CATEGORY_STYLE[name] || { icon: Tag, color: '#64748b' }
