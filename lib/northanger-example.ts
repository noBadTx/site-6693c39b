import type { Segment } from './media-transcription';

// LibriSpeech 198-209-0000. The empty tokens in the word alignment are pauses.
// Keep these replay anchors on the recording's clock, including its leading silence.
export const exampleRecording = {
  path: '/examples/northanger-abbey.wav',
  sha256: 'd61e344d27472bd403e1610fa0e37e8b5c1ff2349bfc2ddd0ac8af876f4ff656',
  cues: [
    {start: 0.43, end: 5.36, text: '“Mrs. Allen,” said Catherine the next morning, “will there be any harm in my calling on Miss Tilney today?'},
    {start: 5.69, end: 8.20, text: 'I shall not be easy till I have explained everything.”'},
    {start: 8.90, end: 11.75, text: '“Go, by all means, my dear; only put on a white gown;'},
    {start: 11.89, end: 13.52, text: 'Miss Tilney always wears white.”'},
  ] satisfies Segment[],
};
