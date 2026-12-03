# Replaying the corrected example

The original WAV is unchanged; only its misleading filename changed. The shipped file is `/examples/northanger-abbey.wav` (SHA-256 `d61e344d27472bd403e1610fa0e37e8b5c1ff2349bfc2ddd0ac8af876f4ff656`). Its audio matches [librosa's 198-209-0000 recording](https://librosa.org/data/audio/198-209-0000.ogg), not the work named in the download's description. Consult the chapter and reader tables in [LibriSpeech SLR12](https://www.openslr.org/12/), the [utterance alignment](https://huggingface.co/datasets/Holger1997/LibriSpeech-Alignments/tree/main/LibriSpeech/train-clean-100/198/209), and the dialogue opening chapter XII of [Northanger Abbey](https://www.gutenberg.org/ebooks/121). The boundaries below follow the words and intervening silences in utterance 198-209-0000 rather than dividing the clip into equal parts.

On `/`, choose **Try an example recording → Open corrected transcript**. Chromium reported a duration of 13.910068 s. Click each time button. The `seeked` event on the audio player gave these replay positions; let playback continue through the indicated last words:

| First word (s) | Last word ends (s) | Passage |
|---:|---:|---|
|0.43|5.36|“Mrs. Allen,” said Catherine the next morning, “will there be any harm in my calling on Miss Tilney today?|
|5.69|8.20|I shall not be easy till I have explained everything.”|
|8.90|11.75|“Go, by all means, my dear; only put on a white gown;|
|11.89|13.52|Miss Tilney always wears white.”|

For the replacement check, download [the whisper.cpp JFK speech sample](https://raw.githubusercontent.com/ggml-org/whisper.cpp/master/samples/jfk.wav), save it as `Northanger Abbey.wav`, select **Replace**, choose that file, then **Transcribe**. On the same page Chromium showed **Transcript**, not **Corrected example transcript**. The only passage read: “And so my fellow Americans ask not what your country can do for you, ask what you can do for your country.” No Austen dialogue remained.
