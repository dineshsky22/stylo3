# Stylo 3 – Billing & Retail

Billing counter, retail stock and sales reports for Stylo 3 Unisex Salon (Thiruvanmiyur).

Next.js 16 (App Router) · PostgreSQL · Prisma 7

## Run it locally

Requirements: Node.js 20+, Docker Desktop.

```bash
npm install                 # also generates the Prisma client
cp .env.example .env        # then fill in DATABASE_URL and SESSION_SECRET
docker compose up -d        # local PostgreSQL on port 5433
npm run db:migrate          # create tables
npm run db:seed             # the store and the first admin login
npm run db:import           # the salon's services & products (prisma/data/catalog.json)
npm run dev                 # http://localhost:3000
```

First login: **admin / admin@123**. Change it straight away with the key icon at the top right.

Everything else is entered in the app by the admin: **Settings** for business details, GSTIN, store addresses and stylists; **Access** for logins (create admins or staff, reset passwords, disable, sign out, delete); **Items** for services, products, prices and stock. The app has no sample data.

`npx tsx prisma/clear-sample-data.mjs --yes` removes all bills, customers, stylists and test logins. It was run once before handing over, and it is only meant for clearing test data.

## Services & products list

`prisma/data/catalog.json` was made from the client's sheet "Stylo3 service & pricing & retail product.xlsx":
- 159 men's and women's services plus 2 unisex combos, and 19 retail products.
- A service can have several prices, for example by hair length. Each price is its own item.
- A price written as a range ("999 - 1999", "899/699") becomes a range item, and the cashier types the amount at billing.
- GST is 0% for now. Product stock ("No. of packs") went to Thiruvanmiyur.

## Who can do what

The server enforces every rule below on each API call. Hiding a button is not the only protection.

- **Employee**: billing, customers, held bills, returns and membership cards, at their own store only.
- **Manager**: everything an employee can do, plus seeing every bill and the reports, and downloading Excel. Cannot edit or cancel bills, or change items, prices, settings or logins. A manager can be given one store or all stores.
- **Admin**: everything, at any store: reports, editing and cancelling bills, items/prices/stock, devices, settings and logins.

## Membership cards

- The customer pays the plan price (default ₹5,000) and can spend up to the card value (default ₹6,500). Price, value and validity are set in **Settings → Business**.
- **Membership** at the top of the billing screen sells a card and checks any card: balance, % used, and every bill it paid. The card picture can be sent on WhatsApp or saved for printing.
- The QR code on the card opens `/m/<card number>` (staff sign in first). A barcode scanner at the counter opens the card too.
- OTP is switched off for now: the cashier picks the card and the amount is taken off it. To switch it on, set `SMS_PROVIDER` and its key in `.env` (see `.env.example`) and restart. Paying a bill with the card then sends a 6-digit OTP to the card holder's mobile, and the bill saves only after the OTP is checked.
- Cancelling a bill puts the card money back on the card. The admin can cancel a card that was never used.

## How it is built

| Path | What it does |
|---|---|
| `prisma/schema.prisma` | Database tables |
| `src/app/api/*` | API routes, each wrapped by `route()` in `src/lib/api.js` (login check, admin check, JSON errors) |
| `src/lib/server/bills.js` | Creating bills and returns. Prices, GST and totals are worked out on the server inside a transaction. Stock is checked and reduced there too, and bill numbers are taken from a per-store counter. |
| `src/lib/server/reports.js` | Sales report SQL, grouped by India time (Asia/Kolkata) |
| `src/lib/auth.js` | Sessions: a random token in an httpOnly cookie; only its SHA-256 hash is stored, and sessions last 12 hours |
| `src/components/*` | Screens (billing, payment, receipt, returns, items, reports, devices) |
| `src/devices/*` | Thermal printer (ESC/POS), cash drawer, and the Paytm EDC link (switched off for now) |

Old bills never change. Each bill line stores a copy of the item name, price and GST rate at the time of sale.

Device settings (printer, drawer, scanner) are saved in each billing computer's browser, because each counter has its own hardware.

## Deploying

1. Create a managed PostgreSQL database (Neon, Supabase, AWS RDS…) and set `DATABASE_URL`.
2. Set `SESSION_SECRET` to a long random value.
3. Run `npx prisma migrate deploy` and `npm run db:seed`, then `npm run build` and `npm start`. The app can also be deployed to Vercel.
4. Change the admin password, then enter the GSTIN, phone and store address in Settings.
