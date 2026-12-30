# libwebp, a little faster

This is [libwebp-sys](https://github.com/NoXF/libwebp-sys) 0.14.5 with changes to the C code of libwebp in `vendor`. It writes the same files as the original, byte for byte, in 15 to 45% less time. The exception is a picture that is the same kind of busy everywhere: the original forgets to use its counts there, so its files are larger. The pixels are the same. Only `method` 2 is that much faster, which is what `crates/core/src/convert.rs` uses.

- `enc/frame_enc.c`: `EncLoopKeepingLevels` keeps what the first pass over the picture found, where libwebp works it out again in the second.
- `enc/quant_enc.c`: blocks that a prediction matches exactly need no transform, and small blocks are not tried where their penalty alone is too high.
- `dsp/enc_avx2.c`: new, for processors with AVX2. The processor is asked when the program runs.
- `utils/bit_writer_utils`: writes a bit without branches.
- `enc/picture_csp_enc.c`: a table for the colours of four pixels, and brightness with SSE2.
- `enc/iterator_enc.c`: copies whole blocks with a known size.

Files for MIPS are left out. To take over a new version of libwebp-sys, compare this folder with the original of 0.14.5 and make the same changes. Then compare the files that both versions write for many pictures, also small ones and ones with transparency.
