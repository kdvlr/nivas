import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { isMediaAutoplayable, getPlayableSlideIndices } from './slideshowVideoHelper.ts'

describe('slideshowVideoHelper', () => {
  it('always allows live_photo autoplay when playbackUrl and videoUrl are present, even on low quality', () => {
    const live = {
      type: 'live_photo' as const,
      videoUrl: '/api/photos/media/IMG_1.MOV',
      playbackUrl: '/api/photos/playback/IMG_1.MOV',
    }
    assert.equal(isMediaAutoplayable(live, 'high'), true)
    assert.equal(isMediaAutoplayable(live, 'medium'), true)
    assert.equal(isMediaAutoplayable(live, 'low'), true)
  })

  it('requires playbackUrl for live_photo and blocks long videos on low quality', () => {
    assert.equal(
      isMediaAutoplayable({ type: 'live_photo', videoUrl: '/api/photos/media/IMG_1.MOV' }, 'high'),
      false
    )

    const fullVid = { type: 'video' as const, playbackUrl: '/api/photos/playback/clip.mp4' }
    assert.equal(isMediaAutoplayable(fullVid, 'high'), true)
    assert.equal(isMediaAutoplayable(fullVid, 'medium'), true)
    assert.equal(isMediaAutoplayable(fullVid, 'low'), false)
  })

  it('collects indices for staggered paired-portrait decoding', () => {
    const pair = [
      { type: 'image' as const },
      {
        type: 'live_photo' as const,
        videoUrl: '/api/photos/media/A.MOV',
        playbackUrl: '/api/photos/playback/A.MOV',
      },
    ]
    assert.deepEqual(getPlayableSlideIndices(pair, 'low'), [1])

    const twoLive = [
      {
        type: 'live_photo' as const,
        videoUrl: '/api/photos/media/A.MOV',
        playbackUrl: '/api/photos/playback/A.MOV',
      },
      {
        type: 'live_photo' as const,
        videoUrl: '/api/photos/media/B.MOV',
        playbackUrl: '/api/photos/playback/B.MOV',
      },
    ]
    assert.deepEqual(getPlayableSlideIndices(twoLive, 'low'), [0, 1])
  })
})
