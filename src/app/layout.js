import './globals.css'

export const metadata = {
  title: 'Stylo 3 - Billing',
  description: 'Billing and retail counter for Stylo 3 Unisex Salon',
}

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
