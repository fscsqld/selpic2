'use client'

import { useState, useEffect } from 'react'
import { X, Save } from 'lucide-react'
import { ContentItem } from '@/lib/contentStore'
import MediaUpload from '@/components/MediaUpload'
import {
  cmsContentFieldShape,
  cmsContentRemovalEffect,
  normalizeCmsContentOrder,
  resolveCmsContentTitle,
} from '@/lib/cmsContentFields'

interface ContentModalProps {
  isOpen: boolean
  onClose: () => void
  onSave: (data: ContentItem) => void
  content?: ContentItem | null
  section: string
  /** Known fields that can still be added to this section. */
  availableTitles?: string[]
  defaultOrder?: number
}

const inputClass =
  'w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500'

export default function ContentModal({
  isOpen,
  onClose,
  onSave,
  content,
  section,
  availableTitles = [],
  defaultOrder = 1,
}: ContentModalProps) {
  const [formData, setFormData] = useState<Partial<ContentItem>>(() =>
    content
      ? { ...content }
      : { section: section as ContentItem['section'], title: '', content: '', linkUrl: '', isActive: true }
  )
  const [orderInput, setOrderInput] = useState(() => String(content ? content.order ?? 1 : defaultOrder))

  useEffect(() => {
    if (content) {
      setFormData({ ...content })
      setOrderInput(String(content.order ?? 1))
    }
  }, [content])

  const rowSection = formData.section || section
  const title = formData.title || ''
  const shape = cmsContentFieldShape(rowSection, title)
  const isActive = formData.isActive ?? true
  const removalEffect = cmsContentRemovalEffect(rowSection, title, 'deactivate')

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()

    if (!title) {
      alert('Please choose a field.')
      return
    }
    if (shape.showContent && !shape.allowEmpty && !formData.content?.trim()) {
      alert(`Please enter ${shape.contentLabel}.`)
      return
    }
    if (!content && shape.showLink && !shape.showMedia && !shape.allowEmpty && !formData.linkUrl?.trim()) {
      alert(`Please enter ${shape.linkLabel}.`)
      return
    }

    // About links are only read from rows of type "link".
    const type = !content
      ? shape.type
      : rowSection === 'about' && shape.type === 'link' && resolveCmsContentTitle(rowSection, title)
        ? 'link'
        : formData.type || 'text'

    // Spread the stored row so hidden fields keep their values.
    const contentData: ContentItem = {
      ...(content || {}),
      id: content?.id || `content-${Date.now()}`,
      type,
      section: rowSection as ContentItem['section'],
      title,
      content: formData.content || (!content && !shape.showContent && !shape.showMedia ? title : ''),
      mediaUrl: formData.mediaUrl,
      linkUrl: formData.linkUrl,
      order: normalizeCmsContentOrder(orderInput, content?.order ?? defaultOrder),
      isActive,
      createdAt: content?.createdAt || new Date(),
      updatedAt: new Date()
    }

    onSave(contentData)
    onClose()
  }

  const handleInputChange = (field: string, value: any) => {
    setFormData(prev => ({
      ...prev,
      [field]: value
    }))
  }

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-lg max-w-2xl w-full max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-6 border-b">
          <h2 className="text-xl font-semibold">
            {content ? 'Edit Content' : 'Add New Content'}
          </h2>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-6">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Field *
            </label>
            {content ? (
              <input
                type="text"
                value={title}
                readOnly
                className={`${inputClass} bg-gray-50 text-gray-600`}
              />
            ) : (
              <select
                value={title}
                onChange={(e) => handleInputChange('title', e.target.value)}
                className={inputClass}
                required
              >
                <option value="">Choose a field</option>
                {availableTitles.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            )}
            <p className="mt-1 text-xs text-gray-500">
              Pages look up content by this fixed name.
            </p>
          </div>

          {title && (
            <>
              {shape.hint && (
                <p className="rounded-md bg-amber-50 border border-amber-200 px-3 py-2 text-sm text-amber-800">
                  {shape.hint}
                </p>
              )}

              {shape.showContent && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    {shape.contentLabel}{shape.allowEmpty ? ' (optional)' : ' *'}
                  </label>
                  <textarea
                    value={formData.content || ''}
                    onChange={(e) => handleInputChange('content', e.target.value)}
                    className={inputClass}
                    rows={3}
                    placeholder="Enter content"
                    required={!shape.allowEmpty}
                  />
                </div>
              )}

              {shape.showMedia && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Logo Image URL
                  </label>
                  <div className="space-y-2">
                    <input
                      type="text"
                      inputMode="url"
                      value={formData.mediaUrl || ''}
                      onChange={(e) => handleInputChange('mediaUrl', e.target.value)}
                      className={inputClass}
                      placeholder="Enter logo image URL"
                    />
                    <MediaUpload
                      type="image"
                      currentUrl={formData.mediaUrl}
                      usage="header-logo"
                      onUpload={(file, url) => handleInputChange('mediaUrl', url)}
                      onRemove={() => handleInputChange('mediaUrl', '')}
                      className="w-full"
                    />
                  </div>
                </div>
              )}

              {/* type=text so relative paths like /stickers validate */}
              {shape.showLink && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    {shape.linkLabel}
                  </label>
                  <input
                    type="text"
                    inputMode="url"
                    value={formData.linkUrl || ''}
                    onChange={(e) => handleInputChange('linkUrl', e.target.value)}
                    className={inputClass}
                    placeholder="Enter link URL (e.g. /hot-goods or https://…)"
                  />
                  <p className="mt-1 text-xs text-gray-500">
                    Site paths like /stickers or /hot-goods are allowed. Absolute https:// URLs also work.
                  </p>
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Order
                </label>
                <input
                  type="number"
                  value={orderInput}
                  onChange={(e) => setOrderInput(e.target.value)}
                  className={inputClass}
                  min="0"
                  step="any"
                />
                <p className="mt-1 text-xs text-gray-500">
                  Sorts this admin list. Page layout stays fixed.
                </p>
              </div>

              {/* Active Status */}
              {shape.showActive && (
                <div>
                  <div className="flex items-center">
                    <input
                      type="checkbox"
                      id="isActive"
                      checked={isActive}
                      onChange={(e) => handleInputChange('isActive', e.target.checked)}
                      className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded"
                    />
                    <label htmlFor="isActive" className="ml-2 block text-sm text-gray-900">
                      Active
                    </label>
                  </div>
                  {removalEffect && (
                    <p className="mt-1 text-xs text-gray-500">When inactive: {removalEffect}</p>
                  )}
                </div>
              )}
            </>
          )}

          {/* Buttons */}
          <div className="flex justify-end space-x-3 pt-4 border-t">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 border border-gray-300 rounded-md hover:bg-gray-200 focus:outline-none focus:ring-2 focus:ring-gray-500"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium text-white bg-blue-600 border border-transparent rounded-md hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 flex items-center"
            >
              <Save className="w-4 h-4 mr-2" />
              {content ? 'Update' : 'Add'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
