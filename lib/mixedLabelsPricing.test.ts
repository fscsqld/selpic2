import { describe, expect, it } from 'vitest'
import { resolveMixedLabelsSheetBundle } from './mixedLabelsPricing'
import { isMixedLabelsProduct, stripLeakedMixedLabelsCatalogFields } from './mixedLabelsProduct'
import {
  repairCartLines,
  repairCartLinesAgainstCatalog,
  sanitizeCartLineCustomizations,
} from './cartLinePriceRepair'

const mixedCustomizations = {
  mixedSheetBundleId: '1',
  mixedSheetBundleSheets: '1',
  mixedSheetBundlePrice: '2.99',
  mixedSheetBundleLabel: '1 sheet',
}

const leakedBundles = [
  { id: '1', sheets: 1, price: 2.99, label: '1 sheet' },
  { id: '2', sheets: 2, price: 5.5, label: '2 sheets' },
]

describe('resolveMixedLabelsSheetBundle', () => {
  it('prices a Mixed Labels SKU from the selected sheet bundle', () => {
    const bundle = resolveMixedLabelsSheetBundle(
      {
        price: 2.99,
        subcategory: 'Mixed Labels',
        customizationMode: 'fixed-mixed-sheet',
        mixedLabelsSheetBundles: leakedBundles,
      },
      mixedCustomizations
    )
    expect(bundle?.price).toBe(2.99)
  })

  it('does not apply Mixed Labels sheet prices to a Market S mask', () => {
    const bundle = resolveMixedLabelsSheetBundle(
      {
        price: 7.5,
        category: 'HotGoods',
        subcategory: 'Single Item',
        mixedLabelsSheetBundles: leakedBundles,
      },
      mixedCustomizations
    )
    expect(bundle).toBeNull()
  })

  it('does not apply Mixed Labels sheet prices when a mask leaked mixed customizationMode', () => {
    const bundle = resolveMixedLabelsSheetBundle(
      {
        price: 7.5,
        category: 'HotGoods',
        isHotGoods: true,
        subcategory: 'Single Item',
        customizationMode: 'fixed-mixed-sheet',
        mixedLabelsSheetBundles: leakedBundles,
      },
      mixedCustomizations
    )
    expect(bundle).toBeNull()
  })

  it('does not apply Mixed Labels sheet prices to a Basic name label', () => {
    const bundle = resolveMixedLabelsSheetBundle(
      {
        price: 3.5,
        subcategory: 'Basic',
        mixedLabelsSheetBundles: leakedBundles,
      },
      mixedCustomizations
    )
    expect(bundle).toBeNull()
  })
})

describe('stripLeakedMixedLabelsCatalogFields', () => {
  it('keeps Mixed Labels sheet bundles and drops them from masks', () => {
    const mixed = stripLeakedMixedLabelsCatalogFields({
      subcategory: 'Mixed Labels',
      customizationMode: 'fixed-mixed-sheet',
      mixedLabelsSheetBundles: leakedBundles,
    })
    expect(mixed.mixedLabelsSheetBundles).toEqual(leakedBundles)

    const mask = stripLeakedMixedLabelsCatalogFields({
      category: 'HotGoods',
      subcategory: 'Single Item',
      mixedLabelsSheetBundles: leakedBundles,
      mixedSheetTemplateId: 'default',
    })
    expect(mask.mixedLabelsSheetBundles).toBeUndefined()
    expect(mask.mixedSheetTemplateId).toBeUndefined()
  })

  it('does not treat a HotGoods mask as Mixed Labels even if mixed mode leaked', () => {
    expect(
      isMixedLabelsProduct({
        category: 'HotGoods',
        isHotGoods: true,
        subcategory: 'Single Item',
        customizationMode: 'fixed-mixed-sheet',
      })
    ).toBe(false)
  })
})

describe('repairCartLines', () => {
  it('strips leaked Mixed Labels options from a mask and merges the duplicate line', () => {
    const mask = {
      id: 'mask-real',
      subcategory: 'Single Item',
      price: 7.5,
    }
    const repaired = repairCartLines([
      { product: mask, quantity: 9, customizations: {} },
      { product: mask, quantity: 1, customizations: mixedCustomizations },
    ])
    expect(repaired).toHaveLength(1)
    expect(repaired[0].quantity).toBe(10)
    expect(repaired[0].customizations).toEqual({})
  })

  it('repairs a leaked 9+1 mask cart against the live catalog to 10 × $7.50', () => {
    const leakedMask = {
      id: 'mask-real',
      name: 'Real Collagen Mask',
      category: 'HotGoods',
      isHotGoods: true,
      subcategory: 'Single Item',
      price: 7.5,
      mixedLabelsSheetBundles: leakedBundles,
    }
    const liveMask = {
      id: 'mask-real',
      name: 'Real Collagen Mask',
      category: 'HotGoods',
      isHotGoods: true,
      subcategory: 'Single Item',
      price: 7.5,
    }
    const repaired = repairCartLinesAgainstCatalog(
      [
        { product: leakedMask, quantity: 9, customizations: {} },
        { product: leakedMask, quantity: 1, customizations: mixedCustomizations },
      ],
      [liveMask]
    )
    expect(repaired).toHaveLength(1)
    expect(repaired[0].quantity).toBe(10)
    expect(repaired[0].customizations).toEqual({})
    expect(
      resolveMixedLabelsSheetBundle(repaired[0].product, repaired[0].customizations)
    ).toBeNull()
    expect(repaired[0].product.price).toBe(7.5)
  })

  it('keeps Mixed Labels customizations on a Mixed Labels SKU', () => {
    const customizations = sanitizeCartLineCustomizations(
      { id: 'mixed-1', subcategory: 'Mixed Labels', customizationMode: 'fixed-mixed-sheet' },
      mixedCustomizations
    )
    expect(customizations.mixedSheetBundleId).toBe('1')
  })
})
