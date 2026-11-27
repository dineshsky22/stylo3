import { categoryStyle } from '@/lib/categories'

export default function CategoryIcon({ category, size = 36 }) {
  const { icon: Icon, color } = categoryStyle(category)
  return (
    <span
      className="cat-icon"
      style={{ width: size, height: size, color, background: `color-mix(in srgb, ${color} 12%, white)` }}
    >
      <Icon size={size * 0.5} strokeWidth={2} />
    </span>
  )
}
