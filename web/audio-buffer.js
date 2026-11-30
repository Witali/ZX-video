// Maximum queued PCM duration, not a prefill delay or device-latency promise.
export const MIN_AUDIO_BUFFER_MS = 50;
export const MAX_AUDIO_BUFFER_MS = 300;
export const DEFAULT_AUDIO_BUFFER_MS = 100;
export const isAudioBufferMs = value => Number.isInteger(value)
  && value >= MIN_AUDIO_BUFFER_MS && value <= MAX_AUDIO_BUFFER_MS;
