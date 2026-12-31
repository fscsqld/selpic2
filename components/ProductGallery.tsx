'use client'

import { useEffect, useMemo, useState, useRef, useCallback, type ReactEventHandler } from 'react'
import ImageGallery from 'react-image-gallery'
import 'react-image-gallery/styles/image-gallery.css'
import { useMediaStore } from '@/lib/mediaStore'
import { hasClientMediaStore, isSuppressedMediaUrl } from '@/lib/mediaDeleteTombstone'
import {
  hydrateMediaStoreFromLocalStorage,
  readAllMediaFromLocalStorage,
  readProductGalleryMediaFromLocalStorage,
} from '@/lib/mediaGalleryLocal'
import { mergeAdminGalleryMedia, readMediaSyncState } from '@/lib/mediaMerge'
import { ImageIcon } from 'lucide-react'
import ProductImageZoomPan from '@/components/ProductImageZoomPan'
import { toSameOriginStorefrontMediaUrl } from '@/lib/storefrontMediaProxy'
import {
  isUsablePrimaryGalleryUrl,
  mergeProductGalleryMediaSources,
  orderProductGallerySlides,
} from '@/lib/productGallerySlides'

function proxyGalleryUrl(url: string): string {
  const t = (url || '').trim()
  if (!t) return t
  return toSameOriginStorefrontMediaUrl(t) || t
}

function isValidFallbackUrl(url: unknown): url is string {
  return isUsablePrimaryGalleryUrl(typeof url === 'string' ? url : '')
}

function buildPrimaryGallerySlide(primaryUrl: string) {
  const proxied = proxyGalleryUrl(primaryUrl)
  return {
    original: proxied,
    thumbnail: proxied,
    originalAlt: 'Product image',
    thumbnailAlt: 'Product thumbnail',
    description: '',
    originalClass: 'gallery-image',
    thumbnailClass: 'gallery-thumbnail',
    fileId: 'primary',
    fileName: 'primary',
    backupUrls: [proxied] as string[],
    isVideo: false,
    videoUrl: undefined as string | undefined,
    fallbackImageUrl: undefined as string | undefined,
    compareUrl: primaryUrl,
  }
}

/** Rows not on the server snapshot yet (blob/data) or very recent HTTPS uploads before snapshot refresh. */
function isLikelyPendingClientOnlyMedia(f: {
  url?: string
  webpUrl?: string
  uploadedAt?: unknown
}): boolean {
  const urls = [f.url, f.webpUrl].filter(Boolean) as string[]
  if (urls.length === 0) return true
  const blobLike = urls.some(
    (u) =>
      u.startsWith('blob:') || u.startsWith('data:') || u.startsWith('indexeddb:') || u.startsWith('indexeddb://')
  )
  if (blobLike) return true
  const t =
    typeof f.uploadedAt === 'string'
      ? new Date(f.uploadedAt).getTime()
      : f.uploadedAt instanceof Date
        ? f.uploadedAt.getTime()
        : 0
  if (!Number.isFinite(t) || t <= 0) return false
  return Date.now() - t < 15 * 60 * 1000
}

interface ProductGalleryProps {
  productId: string
  className?: string
  showThumbnails?: boolean
  showFullscreenButton?: boolean
  showPlayButton?: boolean
  showBullets?: boolean
  autoPlay?: boolean
  slideInterval?: number
  fallbackImage?: string
}

export default function ProductGallery({
  productId,
  className = '',
  showThumbnails = true,
  showFullscreenButton = true,
  showPlayButton = false,
  showBullets = false,
  autoPlay = false,
  slideInterval = 3000,
  fallbackImage
}: ProductGalleryProps) {
  const { getMediaFilesByProduct, mediaFiles, getMediaFileById, refreshMediaFilesFromStorage } = useMediaStore()
  const [remoteProductMedia, setRemoteProductMedia] = useState<any[]>([])
  const [remoteLoaded, setRemoteLoaded] = useState(false)
  const [remoteVersion, setRemoteVersion] = useState('')
  const [remoteRefreshToken, setRemoteRefreshToken] = useState(0)
  /** Immediate storefront hide for admin deletes before server snapshot catches up. */
  const suppressedMediaIdsRef = useRef<Set<string>>(new Set())
  const [suppressionEpoch, setSuppressionEpoch] = useState(0)
  const bumpRemoteRefresh = useCallback(() => {
    setRemoteRefreshToken((n) => n + 1)
  }, [])
  const bumpSuppression = useCallback(() => {
    setSuppressionEpoch((n) => n + 1)
  }, [])

  // 마운트 시 localStorage → Zustand 동기화 (rehydrate가 삭제를 되살리는 것 방지)
  useEffect(() => {
    if (!productId || typeof window === 'undefined') return
    hydrateMediaStoreFromLocalStorage()
    refreshMediaFilesFromStorage()
    // Single suppression bump — a second mount effect used to double-rebuild the gallery (PDP flicker).
    bumpSuppression()
  }, [productId, refreshMediaFilesFromStorage, bumpSuppression])

  // 첫 방문 시에도 fallback 이미지를 즉시 표시 (미디어 스토어 복원 전에도 상품 대표 이미지 노출)
  const [galleryImages, setGalleryImages] = useState<any[]>(() => {
    if (isValidFallbackUrl(fallbackImage)) {
      const proxied = proxyGalleryUrl(fallbackImage)
      return [{
        original: proxied,
        thumbnail: proxied,
        originalAlt: 'Product image',
        thumbnailAlt: 'Product thumbnail',
        description: '',
        originalClass: 'gallery-image',
        thumbnailClass: 'gallery-thumbnail'
      }]
    }
    return []
  })
  const [isLoading, setIsLoading] = useState(() => !isValidFallbackUrl(fallbackImage))
  const [failedImageIds, setFailedImageIds] = useState<Set<string>>(new Set())
  const failedImageIdsRef = useRef<Set<string>>(new Set())
  const retryAttemptsRef = useRef<Record<string, number>>({})
  const gallerySigRef = useRef<string>('')

  useEffect(() => {
    failedImageIdsRef.current = failedImageIds
  }, [failedImageIds])

  const galleryItemsSignature = useCallback((items: Array<{ original?: string; thumbnail?: string; fileId?: string }>) => {
    return items
      .map((it) => `${it.fileId || ''}|${it.original || ''}|${it.thumbnail || ''}`)
      .join('||')
  }, [])

  // Local admin: membership from flushed localStorage (not stale Zustand / server snapshot).
  const productMedia = useMemo(() => {
    if (!productId) return []
    if (hasClientMediaStore()) {
      return readProductGalleryMediaFromLocalStorage(productId)
    }
    const media = getMediaFilesByProduct(productId)
    return media.filter((file) => file.type === 'image' || file.type === 'video')
  }, [productId, getMediaFilesByProduct, mediaFiles, suppressionEpoch])

  useEffect(() => {
    setRemoteLoaded(false)
    setRemoteProductMedia([])
    setRemoteVersion('')
  }, [productId])

  useEffect(() => {
    let cancelled = false
    const loadRemoteMedia = async () => {
      if (!productId) {
        if (!cancelled) {
          setRemoteProductMedia([])
          setRemoteLoaded(false)
        }
        return
      }
      try {
        const res = await fetch(`/api/media/public?productId=${encodeURIComponent(productId)}`, {
          cache: 'no-store',
        })
        if (!res.ok) {
          if (!cancelled) setRemoteLoaded(true)
          return
        }
        const payload = (await res.json()) as { success?: boolean; updatedAt?: string | null; mediaFiles?: unknown[] }
        if (!payload.success || !Array.isArray(payload.mediaFiles)) {
          if (!cancelled) setRemoteLoaded(true)
          return
        }
        if (!cancelled) {
          const normalized = payload.mediaFiles.filter((f): f is any => !!f && typeof f === 'object')
          setRemoteProductMedia(normalized)
          setRemoteVersion(typeof payload.updatedAt === 'string' ? payload.updatedAt : '')
          setRemoteLoaded(true)
        }
      } catch {
        if (!cancelled) setRemoteLoaded(true)
      }
    }
    void loadRemoteMedia()
    return () => {
      cancelled = true
    }
  }, [productId, remoteRefreshToken])

  // Re-fetch shared snapshot when tab becomes visible, storage changes, or media events (admin ↔ storefront).
  useEffect(() => {
    if (!productId || typeof window === 'undefined') return
    const onVisibility = () => {
      if (document.visibilityState === 'visible') bumpRemoteRefresh()
    }
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'media-store') {
        hydrateMediaStoreFromLocalStorage()
        refreshMediaFilesFromStorage()
        bumpSuppression()
        bumpRemoteRefresh()
      }
    }
    const onMediaEvent = (e: Event) => {
      const d = (e as CustomEvent<{
        productId?: string
        productIds?: string[]
        action?: string
        deletedIds?: string[]
      }>).detail
      if (d?.action === 'delete' && Array.isArray(d.deletedIds)) {
        for (const id of d.deletedIds) {
          if (id) suppressedMediaIdsRef.current.add(String(id))
        }
        bumpSuppression()
      }
      hydrateMediaStoreFromLocalStorage()
      refreshMediaFilesFromStorage()
      const affectsThisProduct =
        !d?.productIds?.length ||
        d.productIds.some((pid) => String(pid) === String(productId)) ||
        (d?.productId != null && String(d.productId) === String(productId))
      if (affectsThisProduct) bumpRemoteRefresh()
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('storage', onStorage)
    window.addEventListener('media-files-updated', onMediaEvent)
    window.addEventListener('media-file-uploaded', onMediaEvent)
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') bumpRemoteRefresh()
    }, 60000)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('media-files-updated', onMediaEvent)
      window.removeEventListener('media-file-uploaded', onMediaEvent)
      window.clearInterval(interval)
    }
  }, [productId, bumpRemoteRefresh, bumpSuppression, refreshMediaFilesFromStorage])

  /**
   * Admin browsers keep `media-store` in localStorage. Prefer local rows when this SKU
   * has linked files (pending uploads / unsynced edits). If local is empty for this SKU,
   * use `/api/media/public` so laptop Admin tabs match mobile / incognito.
   */
  const mergedProductMedia = useMemo(() => {
    if (!productId) return []

    const remoteFiltered = remoteProductMedia.filter((f: { id?: string; url?: string; webpUrl?: string }) => {
      if (!f?.id) return false
      return (
        !suppressedMediaIdsRef.current.has(String(f.id)) &&
        !isSuppressedMediaUrl(f.url) &&
        !isSuppressedMediaUrl(f.webpUrl)
      )
    })

    const adminLocal = hasClientMediaStore()
    if (adminLocal) {
      if (remoteLoaded && remoteVersion) {
        const linked = new Set(productMedia.map((f) => String(f.id)))
        return mergeAdminGalleryMedia<any>({
          local: productMedia,
          remote: remoteFiltered,
          remoteVersion,
          state: readMediaSyncState(),
          linkedElsewhere: new Set(
            readAllMediaFromLocalStorage().map((f) => String(f?.id)).filter((id) => !linked.has(id))
          ),
        })
      }
      return mergeProductGalleryMediaSources({
        hasClientMediaStore: true,
        local: productMedia,
        remote: remoteFiltered,
        remoteLoaded,
      })
    }

    if (!remoteLoaded) return productMedia

    const merged = mergeProductGalleryMediaSources({
      hasClientMediaStore: false,
      local: productMedia,
      remote: remoteFiltered,
      remoteLoaded: true,
    })

    // Keep very recent client-only uploads that are not on the server snapshot yet.
    if (productMedia.length > 0 && remoteFiltered.length > 0) {
      const remoteIds = new Set(remoteFiltered.map((f: { id?: string }) => String(f?.id ?? '')))
      const localOnly = productMedia.filter(
        (f) => f.id && !remoteIds.has(String(f.id)) && isLikelyPendingClientOnlyMedia(f)
      )
      if (localOnly.length > 0) {
        return [...merged, ...localOnly].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      }
    }
    return merged
  }, [productId, remoteLoaded, remoteVersion, remoteProductMedia, productMedia, remoteRefreshToken, suppressionEpoch])

  const effectiveProductMedia = mergedProductMedia

  const getImageUrlWithFallback = async (
    file: any,
    _restoredUrl?: string
  ): Promise<{ imageUrl: string | null; originalUrl: string | null; triedUrls: string[] }> => {
    const triedUrls: string[] = []
    const urlPriority = [file.webpUrl, file.url, file.dataUrl].filter(Boolean) as string[]

    for (const url of urlPriority) {
      if (
        !url ||
        typeof url !== 'string' ||
        url.trim() === '' ||
        url === 'undefined' ||
        url.startsWith('undefined') ||
        url.startsWith('indexeddb://')
      ) {
        continue
      }
      triedUrls.push(url)
      return { imageUrl: url, originalUrl: url, triedUrls }
    }

    return { imageUrl: null, originalUrl: null, triedUrls }
  }

  // 이미지 자동 복구 함수
  const recoverImage = async (fileId: string, fileName?: string): Promise<string | null> => {
    const maxRetries = 3
    const currentAttempts = retryAttemptsRef.current[fileId] || 0
    
    if (currentAttempts >= maxRetries) {
      console.warn(`⚠️ [ProductGallery] Max retry attempts reached for file: ${fileId}`)
      return null
    }
    
    retryAttemptsRef.current[fileId] = currentAttempts + 1
    
    try {
      console.log(`🔄 [ProductGallery] Attempting to recover image: ${fileId} (attempt ${currentAttempts + 1}/${maxRetries})`)
      
      // 1. mediaStore에서 파일 재조회
      const file = getMediaFileById(fileId)
      if (!file) {
        console.warn(`⚠️ [ProductGallery] File not found in store: ${fileId}`)
        return null
      }
      
      const { imageUrl } = await getImageUrlWithFallback(file)
      if (imageUrl) {
        console.log(`✅ [ProductGallery] Found valid URL in existing data: ${fileId}`)
        return imageUrl
      }
      
      console.warn(`⚠️ [ProductGallery] Could not recover image: ${fileId}`)
      return null
    } catch (error) {
      console.error(`❌ [ProductGallery] Error recovering image ${fileId}:`, error)
      return null
    }
  }

  // react-image-gallery 형식으로 변환 (모든 이미지 유효성 검사 포함)
  useEffect(() => {
    let cancelled = false

    const commitGallery = (next: any[]) => {
      if (cancelled) return
      const sig = galleryItemsSignature(next)
      if (sig === gallerySigRef.current) {
        setIsLoading(false)
        return
      }
      gallerySigRef.current = sig
      setGalleryImages(next)
      setIsLoading(false)
    }

    // 연결된 미디어가 없으면 fallback만 즉시 표시 (로딩 스피너 없이 첫 방문에서도 이미지 노출)
    if (effectiveProductMedia.length === 0) {
      if (!isValidFallbackUrl(fallbackImage) || isSuppressedMediaUrl(fallbackImage)) {
        commitGallery([])
        return () => {
          cancelled = true
        }
      }

      // Keep showing current frame while resolving fallback — avoid full-gallery spinner flicker.
      if (gallerySigRef.current === '') setIsLoading(true)
      const finalFallback =
        fallbackImage.startsWith('indexeddb://') || isSuppressedMediaUrl(fallbackImage)
          ? ''
          : proxyGalleryUrl(fallbackImage)

      commitGallery(
        finalFallback
          ? [
              {
                original: finalFallback,
                thumbnail: finalFallback,
                originalAlt: 'Product image',
                thumbnailAlt: 'Product thumbnail',
                description: '',
                originalClass: 'gallery-image',
                thumbnailClass: 'gallery-thumbnail',
                fileId: 'fallback',
              },
            ]
          : []
      )
      return () => {
        cancelled = true
      }
    }

    // Soft rebuild: only show the blocking spinner on the first empty paint.
    if (gallerySigRef.current === '') setIsLoading(true)

    const processMedia = async () => {
      const formattedImagesPromises = effectiveProductMedia
        .slice()
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
        .map(async (file) => {
          const { imageUrl, originalUrl, triedUrls } = await getImageUrlWithFallback(file)

          if (!imageUrl || !originalUrl) {
            if (file.id) {
              setFailedImageIds((prev) => {
                if (prev.has(file.id)) return prev
                const next = new Set(prev)
                next.add(file.id)
                return next
              })
            }
            return null
          }

          if (failedImageIdsRef.current.has(file.id)) {
            setFailedImageIds((prev) => {
              if (!prev.has(file.id)) return prev
              const newSet = new Set(prev)
              newSet.delete(file.id)
              return newSet
            })
          }

          const isVideo = file.type === 'video'
          const videoThumbnail =
            isVideo && file.thumbnailUrl
              ? file.thumbnailUrl
              : isVideo && fallbackImage
                ? fallbackImage
                : null
          const finalThumbnail = isVideo && videoThumbnail ? videoThumbnail : imageUrl
          // Proxy backup URLs too — raw supabase backups vs proxied <img src> caused thrash/flicker.
          const proxiedBackups = triedUrls
            .map((u) => proxyGalleryUrl(u))
            .filter((u, i, arr) => !!u && arr.indexOf(u) === i)

          return {
            original: proxyGalleryUrl(originalUrl),
            thumbnail: proxyGalleryUrl(finalThumbnail || imageUrl),
            originalAlt: file.name || 'Product media',
            thumbnailAlt: file.name || 'Product thumbnail',
            description: '',
            originalClass: 'gallery-image',
            thumbnailClass: 'gallery-thumbnail',
            fileId: file.id,
            fileName: file.name || '',
            backupUrls: proxiedBackups,
            isVideo: isVideo,
            videoUrl: isVideo ? proxyGalleryUrl(originalUrl) : undefined,
            fallbackImageUrl: isVideo && fallbackImage ? proxyGalleryUrl(fallbackImage) : undefined,
            compareUrl: originalUrl,
          }
        })

      const formattedImagesResults = await Promise.all(formattedImagesPromises)
      const linkedSlides = formattedImagesResults.filter(
        (img): img is NonNullable<typeof img> =>
          img !== null && !!img.original && !!img.thumbnail
      )

      // Catalog primary always leads; linked Media Management shots follow (URL-deduped).
      const primaryAllowed =
        isUsablePrimaryGalleryUrl(fallbackImage) && !isSuppressedMediaUrl(fallbackImage)
      const formattedImages = orderProductGallerySlides({
        primaryUrl: fallbackImage,
        primaryAllowed,
        linked: linkedSlides,
        buildPrimary: () => buildPrimaryGallerySlide(String(fallbackImage).trim()),
      })

      commitGallery(formattedImages)
    }

    void processMedia()
    return () => {
      cancelled = true
    }
  }, [effectiveProductMedia, fallbackImage, productId, suppressionEpoch, galleryItemsSignature])

  // 이미지가 없을 때
  if (isLoading) {
    return (
      <div className={`flex items-center justify-center bg-gray-100 rounded-lg ${className}`} style={{ minHeight: '400px' }}>
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-gray-600 mx-auto mb-4"></div>
          <p className="text-gray-600">Loading gallery...</p>
        </div>
      </div>
    )
  }

  if (galleryImages.length === 0) {
    return (
      <div className={`flex items-center justify-center bg-gray-100 rounded-lg ${className}`} style={{ minHeight: '400px' }}>
        <div className="text-center text-gray-500">
          <ImageIcon className="w-16 h-16 mx-auto mb-4 text-gray-400" />
          <p className="text-lg font-medium mb-2">No images available</p>
          <p className="text-sm">Images will appear here when linked to this product in Image Management.</p>
        </div>
      </div>
    )
  }

  return (
    <div className={`product-gallery-wrapper ${className}`}>
      <ImageGallery
        items={galleryImages}
        showThumbnails={showThumbnails}
        showFullscreenButton={showFullscreenButton}
        showPlayButton={showPlayButton}
        showBullets={showBullets}
        autoPlay={autoPlay}
        slideInterval={slideInterval}
        slideDuration={450}
        thumbnailPosition="bottom"
        useBrowserFullscreen={true}
        lazyLoad={true}
        // 스타일 커스터마이징
        renderItem={(item) => {
          const safeAlt = item.originalAlt || item.thumbnailAlt || 'Product media'
          const fileId = (item as any).fileId
          const fileName = (item as any).fileName || ''
          const backupUrls = (item as any).backupUrls || []
          const isVideo = (item as any).isVideo || false
          const videoUrl = (item as any).videoUrl
          const fallbackImageUrl = (item as any).fallbackImageUrl || fallbackImage
          
          // 🆕 동영상인 경우 동영상 렌더링
          if (isVideo && videoUrl) {
            return (
              <div className="image-gallery-image relative">
                <video
                  className="w-full max-h-[600px] object-contain bg-black"
                  controls
                  playsInline
                  preload="metadata"
                  poster={fallbackImageUrl || undefined}
                  src={videoUrl}
                  aria-label={safeAlt}
                />
              </div>
            )
          }
          
          const handleImageError: ReactEventHandler<HTMLImageElement> = async (e) => {
            const img = e.currentTarget
            const currentSrc = img.src
            const abs = (u: string) => {
              try {
                return new URL(u, typeof window !== 'undefined' ? window.location.origin : 'https://selpic.com.au')
                  .href
              } catch {
                return u
              }
            }

            console.warn(`⚠️ [ProductGallery] Image load failed: ${safeAlt}`, {
              currentSrc,
              fileId,
              fileName,
              backupUrlsCount: backupUrls.length,
            })

            if (backupUrls.length > 0) {
              const currentAbs = abs(currentSrc)
              const matched = backupUrls.findIndex((url: string) => abs(String(url)) === currentAbs)
              const nextUrlIndex = matched >= 0 ? matched + 1 : 0
              if (nextUrlIndex < backupUrls.length) {
                const nextUrl = backupUrls[nextUrlIndex]
                if (nextUrl && !String(nextUrl).startsWith('indexeddb://')) {
                  console.log(`🔄 [ProductGallery] Trying backup URL ${nextUrlIndex + 1}/${backupUrls.length}`)
                  img.src = proxyGalleryUrl(String(nextUrl)) || String(nextUrl)
                  return
                }
              }
            }

            if (item.thumbnail && item.thumbnail !== currentSrc && !String(item.thumbnail).startsWith('indexeddb://')) {
              console.log(`🔄 [ProductGallery] Trying thumbnail URL: ${safeAlt}`)
              img.src = item.thumbnail
              return
            }

            if (fileId) {
              console.log(`🔄 [ProductGallery] Attempting automatic recovery for: ${fileId}`)
              const recoveredUrl = await recoverImage(fileId, fileName)

              if (recoveredUrl) {
                console.log(`✅ [ProductGallery] Image recovered successfully: ${fileId}`)
                img.src = recoveredUrl
                return
              }
            }

            console.error(`❌ [ProductGallery] All recovery attempts failed: ${safeAlt}`)
            img.style.display = 'none'

            const placeholder = document.createElement('div')
            placeholder.className = 'flex items-center justify-center w-full h-full bg-gray-100 text-gray-400'
            placeholder.innerHTML = `
              <div class="text-center">
                <svg class="w-16 h-16 mx-auto mb-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
                <p class="text-sm">Image unavailable</p>
              </div>
            `
            img.parentElement?.parentElement?.appendChild(placeholder)
          }

          return (
            <div className="image-gallery-image">
              <ProductImageZoomPan
                src={item.original}
                alt={safeAlt}
                className="object-contain"
                style={{ maxHeight: '600px' }}
                loading="lazy"
                onError={handleImageError}
              />
            </div>
          )
        }}
        renderThumbInner={(item) => {
          const safeAlt = item.thumbnailAlt || item.originalAlt || 'Product thumbnail'
          const fileId = (item as any).fileId
          const backupUrls = (item as any).backupUrls || []
          
          return (
            <div className="image-gallery-thumbnail-inner">
              <img
                src={item.thumbnail}
                alt={safeAlt}
                className="w-full h-full object-cover"
                loading="lazy"
                onError={async (e) => {
                  const img = e.currentTarget
                  const currentSrc = img.src
                  
                  console.warn(`⚠️ [ProductGallery] Thumbnail load failed: ${safeAlt}`)
                  
                  // 1단계: 백업 URL 목록에서 다음 URL 시도
                  if (backupUrls.length > 0) {
                    const nextUrlIndex = backupUrls.findIndex((url: string) => url === currentSrc) + 1
                    if (nextUrlIndex < backupUrls.length) {
                      const nextUrl = backupUrls[nextUrlIndex]
                      img.src = nextUrl
                      return
                    }
                  }
                  
                  // 2단계: 원본 URL 시도
                  if (item.original && item.original !== currentSrc) {
                    img.src = item.original
                    return
                  }
                  
                  // 3단계: 자동 복구 시도
                  if (fileId) {
                    const recoveredUrl = await recoverImage(fileId)
                    if (recoveredUrl) {
                      img.src = recoveredUrl
                      return
                    }
                  }
                  
                  // 실패 시 플레이스홀더
                  img.style.display = 'none'
                }}
              />
            </div>
          )
        }}
      />
      
      {/* 커스텀 CSS */}
      <style jsx global>{`
        .product-gallery-wrapper .image-gallery {
          width: 100%;
        }
        
        .product-gallery-wrapper .image-gallery-slide-wrapper {
          background: #fff;
        }
        
        .product-gallery-wrapper .image-gallery-image {
          display: flex;
          align-items: center;
          justify-content: center;
          background: #f9fafb;
          /* Shell only — do not force the img to fill this height (crops portrait stickers). */
          min-height: 280px;
        }
        
        .product-gallery-wrapper .image-gallery-thumbnail {
          border: 2px solid transparent;
          transition: border-color 0.3s;
        }
        
        .product-gallery-wrapper .image-gallery-thumbnail.active,
        .product-gallery-wrapper .image-gallery-thumbnail:hover {
          border-color: #3b82f6;
        }
        
        .product-gallery-wrapper .image-gallery-thumbnail-image {
          width: 100%;
          height: 100%;
          object-fit: cover;
        }
        
        .product-gallery-wrapper .image-gallery-fullscreen-button,
        .product-gallery-wrapper .image-gallery-play-button {
          color: #fff;
          background: rgba(0, 0, 0, 0.5);
          border-radius: 4px;
          padding: 8px;
        }
        
        .product-gallery-wrapper .image-gallery-fullscreen-button:hover,
        .product-gallery-wrapper .image-gallery-play-button:hover {
          background: rgba(0, 0, 0, 0.7);
        }
        
        .product-gallery-wrapper .image-gallery-left-nav,
        .product-gallery-wrapper .image-gallery-right-nav {
          color: #fff;
          background: rgba(0, 0, 0, 0.5);
          border-radius: 50%;
          padding: 12px;
        }
        
        .product-gallery-wrapper .image-gallery-left-nav:hover,
        .product-gallery-wrapper .image-gallery-right-nav:hover {
          background: rgba(0, 0, 0, 0.7);
        }
      `}</style>
    </div>
  )
}

