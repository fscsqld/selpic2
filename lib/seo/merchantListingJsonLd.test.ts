import { describe, expect, it } from 'vitest'
import {
  buildMerchantOfferFields,
  buildOfferShippingDetails,
  buildOrganizationMerchantReturnPolicy,
  merchantReturnPolicyId,
  parseDeliveryTransitDays,
} from './merchantListingJsonLd'

const cmsOptions = [
  {
    id: 'market-s-untracked-letter',
    name: 'Untracked letter (Market S singles)',
    price: 3.7,
    deliveryTime: '2–8 business days',
    type: 'delivery',
    isActive: true,
  },
  {
    id: 'standard-letter',
    name: 'Standard Letter',
    price: 3.7,
    deliveryTime: '2–8 business days',
    type: 'delivery',
    isActive: true,
  },
  {
    id: 'tracked-letter',
    name: 'Tracked Letter',
    price: 8.1,
    deliveryTime: '2–8 business days',
    type: 'delivery',
    isActive: true,
  },
  {
    id: 'express-post',
    name: 'Express Post',
    price: 15.2,
    deliveryTime: '1–3 business days',
    type: 'delivery',
    isActive: true,
  },
  {
    id: 'parcel-post',
    name: 'Parcel Post (Goods)',
    price: 11.7,
    deliveryTime: '3–10 business days',
    type: 'delivery',
    isActive: true,
  },
  {
    id: 'local-pickup',
    name: 'Click & Collect (Mansfield)',
    price: 0,
    deliveryTime: 'During store business hours',
    type: 'pickup',
    isActive: true,
  },
]

function rates(details: ReturnType<typeof buildOfferShippingDetails>) {
  return details.map((row) => row.shippingRate.value)
}

describe('merchant listing JSON-LD helpers', () => {
  it('points Organization and Offer return markup at the live refund policy', () => {
    const org = buildOrganizationMerchantReturnPolicy('https://www.selpic.com.au')
    expect(org.merchantReturnLink).toBe('https://www.selpic.com.au/refund')
    expect(org['@id']).toBe(merchantReturnPolicyId('https://www.selpic.com.au'))
    expect(buildMerchantOfferFields({ category: 'Stickers', price: 2.99 }, cmsOptions).hasMerchantReturnPolicy).toEqual({
      '@id': 'https://www.selpic.com.au/refund#return-policy',
    })
  })

  it('uses sticker letter rates and skips pickup / Market S letter', () => {
    const details = buildOfferShippingDetails({ category: 'Stickers', price: 2.99 }, cmsOptions)
    expect(rates(details)).toEqual([3.7, 8.1, 15.2, 11.7])
    expect(details.every((row) => row.shippingDestination.addressCountry === 'AU')).toBe(true)
    expect(details[0].deliveryTime.transitTime).toMatchObject({ minValue: 2, maxValue: 8, unitCode: 'DAY' })
  })

  it('keeps Market S singles on the untracked letter and Family Bundles on parcel', () => {
    const single = buildOfferShippingDetails(
      { category: 'HotGoods', subcategory: 'Single Item', isHotGoods: true, price: 7.5 },
      cmsOptions
    )
    expect(rates(single)).toEqual([3.7, 8.1, 15.2, 11.7])

    const bundle = buildOfferShippingDetails(
      { category: 'HotGoods', subcategory: 'Family Bundle', isHotGoods: true, price: 29.5 },
      cmsOptions
    )
    expect(rates(bundle)).toEqual([15.2, 11.7])
  })

  it('treats hub rows whose category was overwritten with Single Item as Market S letters', () => {
    const details = buildOfferShippingDetails(
      { category: 'Single Item', subcategory: 'Single Item', isHotGoods: true, price: 7.5 },
      cmsOptions
    )
    expect(rates(details)[0]).toBe(3.7)
    expect(rates(details)).not.toContain(0)
  })

  it('follows an Admin CMS price change and skips inactive options', () => {
    const details = buildOfferShippingDetails({ category: 'Stickers', price: 4.5 }, [
      { ...cmsOptions[1], price: 4.2 },
      { ...cmsOptions[2], isActive: false },
      cmsOptions[3],
      cmsOptions[4],
    ])
    expect(rates(details)).toEqual([4.2, 15.2, 11.7])
  })

  it('parses en-dash delivery windows and falls back when CMS options are empty', () => {
    expect(parseDeliveryTransitDays('3–10 business days', 'parcel-post')).toEqual({
      minValue: 3,
      maxValue: 10,
    })
    const fallback = buildOfferShippingDetails({ category: 'Stickers', price: 2.99 }, [])
    expect(fallback.length).toBeGreaterThan(0)
    expect(fallback.some((row) => row.shippingRate.value === 0)).toBe(false)
  })
})
