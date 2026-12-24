export type HelpFaqCategoryId =
  | 'market-s-masks'
  | 'name-stickers'
  | 'payments-accounts'
  | 'shipping-delivery-issues'

export type HelpFaqAnswerPart = string | { href: string; label: string }

export type HelpFaqItem = {
  id: string
  categoryId: HelpFaqCategoryId
  q: string
  searchText: string
  answer: HelpFaqAnswerPart[]
}

export const HELP_FAQ_CATEGORIES: Array<{ id: HelpFaqCategoryId; label: string }> = [
  { id: 'market-s-masks', label: 'Market S & Masks' },
  { id: 'name-stickers', label: 'Name Stickers & Custom' },
  { id: 'payments-accounts', label: 'Payments & Accounts' },
  { id: 'shipping-delivery-issues', label: 'Shipping, Delivery & Issues' },
]

export const HELP_FAQ_ITEMS: HelpFaqItem[] = [
  {
    id: 'what-is-market-s',
    categoryId: 'market-s-masks',
    q: 'What is Market S?',
    searchText: 'what is market s k-beauty mask packs hot-goods care products',
    answer: [
      "Market S is Selpic's Australian range of K-beauty and everyday care products. Sheet mask packs are a core focus. Browse the range on ",
      { href: '/hot-goods', label: 'Market S' },
      '.',
    ],
  },
  {
    id: 'market-s-authentic',
    categoryId: 'market-s-masks',
    q: 'Are Market S mask packs authentic?',
    searchText: 'authentic genuine authorised supplier brand dermafix masks',
    answer: [
      'We source Market S products through authorised supplier arrangements. What you see on the product page is what we pack and dispatch from Mansfield, QLD.',
    ],
  },
  {
    id: 'ingredients-usage',
    categoryId: 'market-s-masks',
    q: 'Where can I see ingredients and usage information?',
    searchText: 'ingredients inci usage packaging product page allergy',
    answer: [
      'Ingredient and usage details appear on the product packaging. Where helpful, we also show information on the product page. Contact us before ordering if you need clarification.',
    ],
  },
  {
    id: 'opened-masks-return',
    categoryId: 'market-s-masks',
    q: 'Can I return opened mask packs or other Market S personal-care items?',
    searchText: 'return opened masks hygiene seal refund personal-care cosmetics acl',
    answer: [
      'Opened personal-care items are not accepted for change of mind for hygiene reasons (including broken seals or opened outer packaging). Faulty, damaged, or incorrectly supplied goods are still covered under the Australian Consumer Law. See our ',
      { href: '/refund', label: 'Refund Policy' },
      '.',
    ],
  },
  {
    id: 'aicis-registration',
    categoryId: 'market-s-masks',
    q: 'Is Selpic “AICIS approved” or are products AICIS certified?',
    searchText: 'aicis approved certified registration introducer import cosmetics government',
    answer: [
      'Selpic is registered with AICIS as an industrial chemicals introducer for cosmetics we import and sell in Australia. That is a business registration requirement for importers—it is not a government endorsement or safety certification of individual products.',
    ],
  },
  {
    id: 'market-s-shipping-letter-parcel',
    categoryId: 'market-s-masks',
    q: 'How does shipping work for Market S (letter vs parcel)?',
    searchText: 'shipping letter parcel tracked untracked family bundle single item postage',
    answer: [
      'Eligible Single Item packs (typically 1–3 thin packs within letter size/weight limits) may offer an untracked letter or Tracked Letter at checkout. Extra sticker items can share that Market S letter because they add little weight. One higher-value Single Item pack (for example a 1+1 Duo or 3-Pack Discovery Set) usually defaults to Tracked Letter. Two or more of those higher-value packs require Parcel Post or another parcel option. Family Bundle SKUs (for example multi-packs registered as Family Bundle) require Parcel Post from the first unit. When the cart meets the store free-shipping threshold, regular delivery is free. Untracked letters cannot be tracked; choose Tracked Letter or Parcel if you need tracking.',
    ],
  },
  {
    id: 'sticker-customise',
    categoryId: 'name-stickers',
    q: 'How do I customise name stickers?',
    searchText: 'customise customize name stickers labels template proof text',
    answer: [
      'You do not need to upload your own artwork for standard name labels. Choose a template, enter your text and options on the customise page, then approve the on-screen proof before production.',
    ],
  },
  {
    id: 'sticker-proof',
    categoryId: 'name-stickers',
    q: 'Do you provide a proof before printing stickers?',
    searchText: 'proof before printing stickers customisation approval production',
    answer: [
      'Yes. The final design is shown live on the customisation page. Production starts only after you confirm the design.',
    ],
  },
  {
    id: 'sticker-change-cancel',
    categoryId: 'name-stickers',
    q: 'Can I change or cancel a sticker order after proof approval?',
    searchText: 'change cancel sticker order after proof production started',
    answer: [
      'Changes or cancellations may not be possible once production has started. Contact support as soon as possible if you need help.',
    ],
  },
  {
    id: 'currency-gst',
    categoryId: 'payments-accounts',
    q: 'What currency and tax (GST) do you use?',
    searchText: 'currency aud gst tax prices australia',
    answer: ['All prices are in AUD. Where indicated, GST is included.'],
  },
  {
    id: 'payment-methods',
    categoryId: 'payments-accounts',
    q: 'What payment methods are accepted?',
    searchText: 'payment methods card bank transfer checkout paypal stripe',
    answer: [
      'Available methods (for example card, bank transfer, and others enabled in checkout) are shown when you place an order.',
    ],
  },
  {
    id: 'order-history',
    categoryId: 'payments-accounts',
    q: 'Where can I check my order history?',
    searchText: 'order history account login past orders',
    answer: ['After signing in, open Order History to view current and past orders.'],
  },
  {
    id: 'shipping-time',
    categoryId: 'shipping-delivery-issues',
    q: 'How long does shipping take?',
    searchText: 'shipping time delivery mansfield qld australia-wide holidays',
    answer: [
      'We ship Australia-wide from Mansfield, QLD. Checkout delivery estimates are indicative and can vary with carriers, public holidays, and (for stickers) production time.',
    ],
  },
  {
    id: 'tracking-number',
    categoryId: 'shipping-delivery-issues',
    q: 'How do I track my shipment?',
    searchText: 'track tracking number email untracked letter',
    answer: [
      'When your order ships with a tracked service, we email a tracking number. If you chose an untracked letter option, tracking is not available.',
    ],
  },
  {
    id: 'international-shipping',
    categoryId: 'shipping-delivery-issues',
    q: 'Do you ship outside Australia?',
    searchText: 'international shipping overseas outside australia',
    answer: ['Currently we only ship within Australia.'],
  },
  {
    id: 'faulty-damaged-incorrect',
    categoryId: 'shipping-delivery-issues',
    q: 'What if my order is faulty, damaged, or incorrect?',
    searchText: 'faulty damaged incorrect acl refund photos order id',
    answer: [
      'Please notify us within 7 days of delivery with photos and your Order ID. We will assist in line with the Australian Consumer Law (ACL). See the ',
      { href: '/refund', label: 'Refund Policy' },
      '.',
    ],
  },
  {
    id: 'change-of-mind-refund',
    categoryId: 'shipping-delivery-issues',
    q: 'Can I get a refund for change of mind?',
    searchText: 'change of mind refund return personalised stickers opened market s hygiene',
    answer: [
      'Personalised stickers are not accepted for change of mind. Opened Market S personal-care items are not accepted for change of mind for hygiene reasons. Where the ACL allows a non-faulty return for your order type, contact us within 14 days of delivery before sending anything back. Full details are in our ',
      { href: '/refund', label: 'Refund Policy' },
      '.',
    ],
  },
]

export function helpFaqAnswerText(item: HelpFaqItem): string {
  return item.answer.map((part) => (typeof part === 'string' ? part : part.label)).join('')
}

export function helpFaqPlainCorpus(): string {
  return HELP_FAQ_ITEMS.map((item) => `${item.q} ${helpFaqAnswerText(item)}`).join('\n')
}
