// The sounds are Ogg Vorbis. Safari has only learned that lately; for an older
// one a small decoder of our own is fetched, and only then.
export async function decode(data, rate) {
  const off = new OfflineAudioContext(1, 1, rate)
  try {
    return await off.decodeAudioData(data.slice(0))
  } catch {
    const { OggVorbisDecoder } = await import('@wasm-audio-decoders/ogg-vorbis')
    const d = new OggVorbisDecoder()
    await d.ready
    const { channelData, samplesDecoded, sampleRate } = await d.decodeFile(new Uint8Array(data))
    d.free()
    if (!samplesDecoded) throw new Error('No sound in it')
    const out = off.createBuffer(channelData.length, samplesDecoded, sampleRate)
    channelData.forEach((c, i) => out.copyToChannel(c.subarray(0, samplesDecoded), i))
    return out
  }
}
