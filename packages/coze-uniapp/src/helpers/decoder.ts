/* eslint-disable @typescript-eslint/no-magic-numbers -- ignore */
/* eslint-disable security/detect-object-injection -- ignore */

// reference: https://gist.github.com/Yaffle/5458286
class TextDecoderPonyfill {
  private pending?: Uint8Array;

  decode(octets: Uint8Array, { stream = false }: TextDecodeOptions = {}) {
    if (this.pending) {
      const combined = new Uint8Array(this.pending.length + octets.length);
      combined.set(this.pending);
      combined.set(octets, this.pending.length);
      this.pending = undefined;
      octets = combined;
    }

    let string = '';
    let i = 0;
    while (i < octets.length) {
      const octet = octets[i];
      let bytesNeeded = 0;
      let codePoint = 0;
      let lower = 0x80;
      let upper = 0xbf;
      if (octet <= 0x7f) {
        codePoint = octet;
      } else if (octet >= 0xc2 && octet <= 0xdf) {
        bytesNeeded = 1;
        codePoint = octet & 0x1f;
      } else if (octet >= 0xe0 && octet <= 0xef) {
        bytesNeeded = 2;
        codePoint = octet & 0x0f;
        if (octet === 0xe0) {
          lower = 0xa0;
        }
        if (octet === 0xed) {
          upper = 0x9f;
        }
      } else if (octet >= 0xf0 && octet <= 0xf4) {
        bytesNeeded = 3;
        codePoint = octet & 0x07;
        if (octet === 0xf0) {
          lower = 0x90;
        }
        if (octet === 0xf4) {
          upper = 0x8f;
        }
      } else {
        string += '\ufffd';
        i += 1;
        continue;
      }

      const end = i + bytesNeeded + 1;
      let next = i + 1;
      while (next < end && next < octets.length) {
        const continuation = octets[next];
        if (continuation < lower || continuation > upper) {
          break;
        }
        codePoint = (codePoint << 6) | (continuation & 0x3f);
        next += 1;
        lower = 0x80;
        upper = 0xbf;
      }

      if (next === end) {
        string += String.fromCodePoint(codePoint);
      } else if (stream && next === octets.length) {
        // A valid prefix can be completed by the next chunk.
        this.pending = octets.slice(i);
        break;
      } else {
        string += '\ufffd';
      }
      // If a byte interrupted the sequence, decode it again as a new lead byte.
      i = next;
    }
    return string;
  }
}

export const TextDecoder =
  (globalThis || window).TextDecoder ?? TextDecoderPonyfill;
