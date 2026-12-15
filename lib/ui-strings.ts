// The words the site's own code writes, in every language the site serves.
//
// Page copy lives in content/*.json. Everything else a visitor reads comes
// from here: a tool's labels, buttons, placeholders, progress and result
// states, error messages and their fixes, aria-labels, the header's and the
// footer's own words. A component never writes a sentence inline.
//
// How a page uses it: the page (a server component) knows its language
// (the resolved locale's code, or siteConfig.language) and passes
// `uiStringsFor(language)` to its "use client" tool as a prop; the tool
// renders `t.someKey`. This module imports nothing, so a client component
// that does import it ships only these strings, never lib/site-config.json.
// A new language is then a data change: add its entry below and its pages
// under /{code}/, and no component changes.
//
// The site's to write and extend: the starter ships it empty.

/** Every string the site's code uses, in the primary language. */
const primary = {
  audioSource: 'Audio source',
  audioFile: 'Audio file',
  microphone: 'Microphone',
  chooseRecording: 'Choose audio file',
  uploadFile: 'Click to upload an audio file',
  uploadFormats: 'MP3, WAV, M4A or FLAC',
  replaceFile: 'Click to replace file',
  transcribingAudio: 'Transcribing audio…',
  transcribing: 'Transcribing…',
  transcriptionFailed: 'Transcription failed. Please try again.',
  transcriptionComplete: 'Transcription complete',
  transcriptTitle: 'Transcript',
  tryAgain: 'Try again',
  copied: 'Copied to clipboard',
  copyText: 'Copy text',
  copySrt: 'Copy SRT',
  plainText: 'TXT — Plain text',
  timedSubtitles: 'SRT — Timed subtitles',
  alignmentError: 'These edits need realignment before you can copy or download SRT. Your TXT edits are still available. Undo the change and correct one cue at a time, or save your TXT edits before restoring the aligned text.',
  restoreAlignment: 'Restore aligned text',
  discardDraft: 'Discard the current edits and restore the last aligned version?',
  aboutTool: 'About this tool',
  timingError: 'This transcript has no usable subtitle timing. You can still copy or download TXT.',
  checkingRecording: 'Checking recording…',
  invalidRecording: 'This recording could not be decoded. Choose a valid audio file or record again.',
  recordingTooLong: 'This recording exceeds your plan limit. Choose a shorter recording.',
  closeBatchFailed: 'Could not close the previous batch. Please try again.',
  microphoneAgain: 'Record again',
  play: 'Play',
  pause: 'Pause',
  playbackPosition: 'Playback position',
  playbackFailed: 'Audio could not be played. Try another file or record again.',
  audioPreview: 'Audio preview',
  transcriptEditor: 'Edit transcript',
  subtitleEditor: 'Edit subtitles',
  outputFormat: 'Output format',
  subtitleError: 'Keep the original cue numbers, timecodes and blank lines between cues. Correct the subtitle text or restore the last valid version.',
  restoreSubtitles: 'Restore valid subtitles',
  copyFailed: 'Copy unavailable. Download the edited file instead.',
  recordingLanguage: 'Recording language',
  speechEnglish: 'English',
  speechMandarin: 'Mandarin Chinese',
  speechSpanish: 'Spanish',
  speechFrench: 'French',
  speechScope: 'Choose the language spoken in your audio. This tool transcribes speech in its original language; it does not translate.',
  microphoneTitle: 'Record your audio',
  microphoneStart: 'Start recording',
  microphoneStop: 'Stop recording',
  microphoneCancel: 'Cancel microphone request',
  microphoneRequesting: 'Waiting for microphone access…',
  microphoneRecording: 'Recording',
  microphoneReady: 'Recording complete',
  microphoneDenied: 'Microphone access is blocked. Allow access in your browser, then try again.',
  microphoneMissing: 'No microphone found. Connect a microphone or upload an audio file.',
  microphoneUnavailable: 'Microphone recording is unavailable. Check that a microphone is connected and not in use, or upload a recording.',
  microphoneEmpty: 'Nothing was recorded. Try again, or upload a recording.',
  microphoneFinishing: 'Preparing your microphone recording…',
  microphoneReplace: 'Replace the current transcript? Copy or download your edits first.',
  microphoneFile: 'Microphone recording',
  modelHint: "Fast is lighter and quicker. Accurate needs a larger download and takes longer.",
 changeModel: "Changing models clears this transcript and its edits. Continue?",
 smallFailed: "Accurate stopped. Check your connection and close other tabs to free memory, then retry or choose Fast.",
 fastFailed: "Fast stopped. Check your connection and free up memory, then retry.",
 loadingSpeech: 'Loading the speech model…',
  recognizingSpeech: 'Recognizing {language} speech…',
  noSpeech: 'No speech was recognized. Check the playback and recording language.',
  changeLanguage: 'Change language and start a new draft? Copy or download your current edits first.',
  modelSizeHint: 'First use downloads about {size} MB.',
} satisfies Record<string, string>;

export type UiStringKey = keyof typeof primary;
export type UiStrings = Record<UiStringKey, string>;

/** Each secondary language, keyed by its locale code ("es", "pt"). Written
 * for that market, not translated word for word: its examples, units and
 * genres are the ones its visitors know. A key left out shows the primary
 * text, which QA reports on that locale's pages. */
const translations: Record<string, Partial<UiStrings>> = {
};

/** The strings of one language, the primary text filling any key it lacks. */
export function uiStringsFor(language: string): UiStrings {
  const code = (language || "").trim().toLowerCase();
  const own = translations[code] ?? translations[code.split("-")[0]] ?? {};
  return { ...primary, ...own } as UiStrings;
}

/** Fill "{name}" slots: formatMessage(t.toolErrorTooLarge, { limit: "50 MB" }). */
export function formatMessage(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (slot, name: string) => (name in values ? String(values[name]) : slot));
}

/** A number as this language writes it (1,234.5 or 1.234,5). */
export function formatNumber(value: number, language: string, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(language || "en", options).format(value);
}

/** A price in its own currency, as this language writes it (R$ 29,90, 9,99 €). */
export function formatPrice(amount: number, currency: string, language: string): string {
  return new Intl.NumberFormat(language || "en", { style: "currency", currency }).format(amount);
}
