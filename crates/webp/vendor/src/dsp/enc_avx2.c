// AVX2 versions of the functions that take most of the time. Not part of libwebp.
// The results are the same as those of the C versions.

#include "src/dsp/dsp.h"

#if defined(WEBP_HAVE_ENC_AVX2)

#include <immintrin.h>
#include <string.h>

#include "src/enc/vp8i_enc.h"

#if defined(_MSC_VER) && !defined(__clang__)
#include <intrin.h>
#define FOR_AVX2
#define COUNT_BITS(v) ((int)__popcnt(v))
static __inline int FirstBit(uint32_t v) {
  unsigned long at;
  _BitScanForward(&at, v);
  return (int)at;
}
#else
#define FOR_AVX2 __attribute__((target("avx2,popcnt,bmi")))
#define COUNT_BITS(v) __builtin_popcount(v)
#define FirstBit(v) __builtin_ctz(v)
#endif

// Swaps rows and columns of four 4x4 blocks that lie side by side.
#define TRANSPOSE(a, b, c, d) do {                 \
  const __m256i t0 = _mm256_unpacklo_epi16(a, b);  \
  const __m256i t1 = _mm256_unpackhi_epi16(a, b);  \
  const __m256i t2 = _mm256_unpacklo_epi16(c, d);  \
  const __m256i t3 = _mm256_unpackhi_epi16(c, d);  \
  const __m256i u0 = _mm256_unpacklo_epi32(t0, t2); \
  const __m256i u1 = _mm256_unpackhi_epi32(t0, t2); \
  const __m256i u2 = _mm256_unpacklo_epi32(t1, t3); \
  const __m256i u3 = _mm256_unpackhi_epi32(t1, t3); \
  a = _mm256_unpacklo_epi64(u0, u2);               \
  b = _mm256_unpackhi_epi64(u0, u2);               \
  c = _mm256_unpacklo_epi64(u1, u3);               \
  d = _mm256_unpackhi_epi64(u1, u3);               \
} while (0)

// (lo * k0 + hi * k1 + round) >> shift, for 16 pairs.
#define ROTATE(lo, hi, k, round, shift)                                       \
  _mm256_packs_epi32(                                                         \
      _mm256_srai_epi32(_mm256_add_epi32(                                     \
          _mm256_madd_epi16(_mm256_unpacklo_epi16(lo, hi), k), round), shift), \
      _mm256_srai_epi32(_mm256_add_epi32(                                     \
          _mm256_madd_epi16(_mm256_unpackhi_epi16(lo, hi), k), round), shift))

#define PAIR(a, b) \
  _mm256_set1_epi32((int)(((uint32_t)(uint16_t)(b) << 16) | (uint16_t)(a)))

FOR_AVX2 static WEBP_INLINE __m256i Difference(const uint8_t* src,
                                               const uint8_t* ref) {
  return _mm256_sub_epi16(
      _mm256_cvtepu8_epi16(_mm_loadu_si128((const __m128i*)src)),
      _mm256_cvtepu8_epi16(_mm_loadu_si128((const __m128i*)ref)));
}

FOR_AVX2 static WEBP_INLINE __m256i Bins(__m256i a, __m256i b) {
  const __m256i max_coeff_thresh = _mm256_set1_epi16(MAX_COEFF_THRESH);
  a = _mm256_srai_epi16(_mm256_abs_epi16(a), 3);
  b = _mm256_srai_epi16(_mm256_abs_epi16(b), 3);
  return _mm256_packs_epi16(_mm256_min_epi16(a, max_coeff_thresh),
                            _mm256_min_epi16(b, max_coeff_thresh));
}

// Most values are in the first bins, and those are counted together.
FOR_AVX2 static WEBP_INLINE void Count(__m256i bins, int* const distribution) {
  uint8_t values[32];
  uint32_t rest = 0xffffffffu;
  int k;
  for (k = 0; k < 3; ++k) {
    const uint32_t mask = (uint32_t)_mm256_movemask_epi8(
        _mm256_cmpeq_epi8(bins, _mm256_set1_epi8((char)k)));
    distribution[k] += COUNT_BITS(mask);
    rest &= ~mask;
    if (rest == 0) return;
  }
  _mm256_storeu_si256((__m256i*)values, bins);
  do {
    ++distribution[values[FirstBit(rest)]];
    rest &= rest - 1;
  } while (rest != 0);
}

// The transform of four 4x4 blocks side by side. Every output has one row of
// each block.
#define TRANSFORM(r0, r1, r2, r3) do {                                        \
  const __m256i k21 = PAIR(2217, 5352);                                       \
  const __m256i k22 = PAIR(-5352, 2217);                                      \
  __m256i a0, a1, a2, a3;                                                     \
  TRANSPOSE(r0, r1, r2, r3);                                                  \
  a0 = _mm256_add_epi16(r0, r3);                                              \
  a1 = _mm256_add_epi16(r1, r2);                                              \
  a2 = _mm256_sub_epi16(r1, r2);                                              \
  a3 = _mm256_sub_epi16(r0, r3);                                              \
  r0 = _mm256_slli_epi16(_mm256_add_epi16(a0, a1), 3);                        \
  r1 = ROTATE(a2, a3, k21, _mm256_set1_epi32(1812), 9);                       \
  r2 = _mm256_slli_epi16(_mm256_sub_epi16(a0, a1), 3);                        \
  r3 = ROTATE(a2, a3, k22, _mm256_set1_epi32(937), 9);                        \
  TRANSPOSE(r0, r1, r2, r3);                                                  \
  a0 = _mm256_add_epi16(r0, r3);                                              \
  a1 = _mm256_add_epi16(r1, r2);                                              \
  a2 = _mm256_sub_epi16(r1, r2);                                              \
  a3 = _mm256_sub_epi16(r0, r3);                                              \
  a0 = _mm256_add_epi16(a0, _mm256_set1_epi16(7));                            \
  r0 = _mm256_srai_epi16(_mm256_add_epi16(a0, a1), 4);                        \
  r2 = _mm256_srai_epi16(_mm256_sub_epi16(a0, a1), 4);                        \
  /* Adds 1 where a3 is not 0. */                                             \
  r1 = _mm256_add_epi16(                                                      \
      ROTATE(a2, a3, k21, _mm256_set1_epi32(12000), 16),                      \
      _mm256_add_epi16(_mm256_cmpeq_epi16(a3, _mm256_setzero_si256()),        \
                       _mm256_set1_epi16(1)));                                \
  r3 = ROTATE(a2, a3, k22, _mm256_set1_epi32(51000), 16);                     \
} while (0)

FOR_AVX2 static void FTransform4_AVX2(const uint8_t* WEBP_RESTRICT src,
                                      const uint8_t* WEBP_RESTRICT ref,
                                      int16_t* WEBP_RESTRICT out) {
  __m256i r0 = Difference(src + 0 * BPS, ref + 0 * BPS);
  __m256i r1 = Difference(src + 1 * BPS, ref + 1 * BPS);
  __m256i r2 = Difference(src + 2 * BPS, ref + 2 * BPS);
  __m256i r3 = Difference(src + 3 * BPS, ref + 3 * BPS);
  TRANSFORM(r0, r1, r2, r3);
  {
    const __m256i b02_top = _mm256_unpacklo_epi64(r0, r1);
    const __m256i b13_top = _mm256_unpackhi_epi64(r0, r1);
    const __m256i b02_low = _mm256_unpacklo_epi64(r2, r3);
    const __m256i b13_low = _mm256_unpackhi_epi64(r2, r3);
    _mm256_storeu_si256((__m256i*)(out + 0),
                        _mm256_permute2x128_si256(b02_top, b02_low, 0x20));
    _mm256_storeu_si256((__m256i*)(out + 16),
                        _mm256_permute2x128_si256(b13_top, b13_low, 0x20));
    _mm256_storeu_si256((__m256i*)(out + 32),
                        _mm256_permute2x128_si256(b02_top, b02_low, 0x31));
    _mm256_storeu_si256((__m256i*)(out + 48),
                        _mm256_permute2x128_si256(b13_top, b13_low, 0x31));
  }
}

FOR_AVX2 static WEBP_INLINE int QuantizeOne(
    int16_t in[16], int16_t out[16], const VP8Matrix* WEBP_RESTRICT const mtx) {
#define AT(i) (char)(2 * (i)), (char)(2 * (i) + 1)
  const __m256i zigzag = _mm256_setr_epi8(
      AT(0), AT(1), AT(4), AT(7), AT(5), AT(2), AT(3), AT(6),
      AT(1), AT(4), AT(5), AT(2), AT(0), AT(3), AT(6), AT(7));
#undef AT
  const __m256i v = _mm256_loadu_si256((const __m256i*)in);
  const __m256i iq = _mm256_loadu_si256((const __m256i*)mtx->iq);
  const __m256i q = _mm256_loadu_si256((const __m256i*)mtx->q);
  const __m256i coeff = _mm256_add_epi16(
      _mm256_abs_epi16(v), _mm256_loadu_si256((const __m256i*)mtx->sharpen));
  const __m256i high = _mm256_mulhi_epu16(coeff, iq);
  const __m256i low = _mm256_mullo_epi16(coeff, iq);
  // The unpacked halves hold #0-3 with #8-11, and #4-7 with #12-15.
  const __m256i bias0 = _mm256_loadu_si256((const __m256i*)&mtx->bias[0]);
  const __m256i bias8 = _mm256_loadu_si256((const __m256i*)&mtx->bias[8]);
  const __m256i bias_l = _mm256_permute2x128_si256(bias0, bias8, 0x20);
  const __m256i bias_h = _mm256_permute2x128_si256(bias0, bias8, 0x31);
  const __m256i out_l = _mm256_srai_epi32(
      _mm256_add_epi32(_mm256_unpacklo_epi16(low, high), bias_l), QFIX);
  const __m256i out_h = _mm256_srai_epi32(
      _mm256_add_epi32(_mm256_unpackhi_epi16(low, high), bias_h), QFIX);
  const __m256i level = _mm256_sign_epi16(
      _mm256_min_epi16(_mm256_packs_epi32(out_l, out_h),
                       _mm256_set1_epi16(MAX_LEVEL)), v);
  int16_t swapped;
  _mm256_storeu_si256((__m256i*)in, _mm256_mullo_epi16(level, q));
  _mm256_storeu_si256((__m256i*)out, _mm256_shuffle_epi8(level, zigzag));
  swapped = out[3];
  out[3] = out[12];
  out[12] = swapped;
  return !_mm256_testz_si256(level, level);
}

FOR_AVX2 static int Quantize2Blocks_AVX2(
    int16_t in[32], int16_t out[32], const VP8Matrix* WEBP_RESTRICT const mtx) {
  const int first = QuantizeOne(in, out, mtx);
  return first | (QuantizeOne(in + 16, out + 16, mtx) << 1);
}

FOR_AVX2 static int QuantizeBlock_AVX2(
    int16_t in[16], int16_t out[16], const VP8Matrix* WEBP_RESTRICT const mtx) {
  return QuantizeOne(in, out, mtx);
}

FOR_AVX2 static void CollectRow(const uint8_t* WEBP_RESTRICT src,
                                const uint8_t* WEBP_RESTRICT ref,
                                int* const distribution) {
  __m256i r0 = Difference(src + 0 * BPS, ref + 0 * BPS);
  __m256i r1 = Difference(src + 1 * BPS, ref + 1 * BPS);
  __m256i r2 = Difference(src + 2 * BPS, ref + 2 * BPS);
  __m256i r3 = Difference(src + 3 * BPS, ref + 3 * BPS);
  const __m256i any = _mm256_or_si256(_mm256_or_si256(r0, r1),
                                      _mm256_or_si256(r2, r3));
  if (_mm256_testz_si256(any, any)) {
    distribution[0] += 64;
    return;
  }
  TRANSFORM(r0, r1, r2, r3);
  Count(Bins(r0, r1), distribution);
  Count(Bins(r2, r3), distribution);
}

// It is only called for all of luma (0 to 16) and all of chroma (16 to 24).
FOR_AVX2 static void CollectHistogram_AVX2(
    const uint8_t* WEBP_RESTRICT ref, const uint8_t* WEBP_RESTRICT pred,
    int start_block, int end_block, VP8Histogram* WEBP_RESTRICT const histo) {
  int distribution[MAX_COEFF_THRESH + 1] = { 0 };
  const int rows = (end_block - start_block) / 4;
  int y;
  assert((start_block == 0 && end_block == 16) ||
         (start_block == 16 && end_block == 24));
  for (y = 0; y < rows; ++y) {
    CollectRow(ref + y * 4 * BPS, pred + y * 4 * BPS, distribution);
  }
  VP8SetHistogramData(distribution, histo);
}

extern void VP8EncDspInitAVX2(void);
void VP8EncDspInitAVX2(void) {
  VP8CollectHistogram = CollectHistogram_AVX2;
  VP8FTransform4 = FTransform4_AVX2;
  VP8EncQuantizeBlock = QuantizeBlock_AVX2;
  VP8EncQuantize2Blocks = Quantize2Blocks_AVX2;
}

#else

typedef int VP8EncAVX2IsNotUsed;

#endif  // WEBP_HAVE_ENC_AVX2
