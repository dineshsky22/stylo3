// Shared by the server and the browser

// Business name, GSTIN, phone and receipt footer are entered by the admin in Settings (database).

export const PAYMENT_MODES = [
  { id: 'cash', name: 'Cash' },
  { id: 'card', name: 'Card' },
  { id: 'upi', name: 'UPI' },
  { id: 'wallet', name: 'Wallet' },
  { id: 'membership', name: 'Membership' },
]

// Ways a membership card itself can be paid for
export const MEMBERSHIP_SALE_MODES = ['cash', 'card', 'upi']

export const GENDERS = [
  { id: 'male', name: 'Male' },
  { id: 'female', name: 'Female' },
]

export const GST_RATES = [0, 5, 12, 18, 28]

export const NO_DISCOUNT = { type: 'flat', value: 0 }
