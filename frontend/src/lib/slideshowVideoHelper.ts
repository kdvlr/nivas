import type { Quality } from '../components/sky/useQuality'

export interface SlideshowMediaLike {
  type: 'image' | 'video' | 'live_photo'
  videoUrl?: string
  playbackUrl?: string
}

/**
 * Returns true when a slideshow card should stream its web-friendly playback clip.
 * Live Photos always autoplay when a playback derivative exists; full videos
 * defer to the adaptive quality tier on constrained devices.
 */
export function isMediaAutoplayable(item: SlideshowMediaLike, quality: Quality): boolean {
  if (!item.playbackUrl) return false
  if (item.type === 'live_photo') return Boolean(item.videoUrl)
  if (item.type === 'video') return quality !== 'low'
  return false
}

/**
 * Returns indices of items on a slide eligible for hardware-decoded playback.
 * Paired slides stagger across indices so Android kiosks only run 1 decoder at a time.
 */
export function getPlayableSlideIndices(
  items: readonly SlideshowMediaLike[],
  quality: Quality
): number[] {
  const indices: number[] = []
  for (let i = 0; i < items.length; i++) {
    if (isMediaAutoplayable(items[i], quality)) indices.push(i)
  }
  return indices
}
