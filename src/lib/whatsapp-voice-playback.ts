'use client';

/**
 * Optional, local fallback for browsers that cannot play the original WhatsApp
 * audio container (notably older iOS). Never send the recording to a new
 * service; retain the authenticated original download regardless of conversion.
 */
export async function compatibleVoiceFile(file: Blob): Promise<Blob> {
  if (!file.size || file.size > 16 * 1024 * 1024) throw new Error('Unsupported audio size');
  const { Input, Output, Conversion, BlobSource, BufferTarget, WavOutputFormat, ALL_FORMATS } = await import('mediabunny');
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryAudioTrack();
    if (!track) throw new Error('No audio track');
    const duration = await track.computeDuration();
    // Bound the uncompressed mono/24kHz output at ~29MB, including on mobile.
    if (!Number.isFinite(duration) || duration <= 0 || duration > 600) throw new Error('Unsupported audio duration');
    const target = new BufferTarget();
    const conversion = await Conversion.init({
      input, output: new Output({ format: new WavOutputFormat(), target }),
      tracks: 'primary', video: { discard: true },
      audio: { codec: 'pcm-s16', numberOfChannels: 1, sampleRate: 24000 },
    });
    if (!conversion.isValid || !conversion.utilizedTracks.includes(track)) throw new Error('Audio decoding unavailable');
    await conversion.execute();
    if (!target.buffer?.byteLength) throw new Error('Empty audio conversion');
    return new Blob([target.buffer], { type: 'audio/wav' });
  } finally { input.dispose(); }
}
