#!/usr/bin/env python3
"""Extract an H.264 mp4 into the flat asset the WebCodecs player reads.

The page shouldn't carry an mp4 demuxer for one known clip, so the box
walking happens here, once, and the browser gets a header, a sample
table, and the samples back to back in decode order. Rerun this whenever
the clip changes:

    python3 scripts/extract-iphone-clip.py assets/animations/iphone-scroll/screen.mp4 assets/animations/iphone-scroll/screen.wc

Format, little endian throughout because DataView reads it that way
without ceremony:

    4s   magic "BCSW"
    u32  version (1)
    u32  header JSON length, then the JSON (codec, width, height,
         durationUs, sampleCount, fps)
    u32  decoder config length, then the raw avcC bytes
    sampleCount x 20 bytes: i32 ptsUs, u32 durationUs, u32 offset
         (from the start of the data block), u32 size, u8 keyframe,
         3 bytes padding
    the sample data, decode order, nothing between samples

Samples keep their original AVCC length-prefixed NAL units, which is
what VideoDecoder wants when the config carries a description. Timestamps
are presentation times, normalized so the first frame sits at zero. The
clip has B-frames, so decode order isn't presentation order, and the
decoder does that reordering itself.
"""
import json
import struct
import sys


def boxes(data, start, end):
    while start + 8 <= end:
        size, kind = struct.unpack(">I4s", data[start:start + 8])
        kind = kind.decode("latin1")
        header = 8
        if size == 1:
            size = struct.unpack(">Q", data[start + 8:start + 16])[0]
            header = 16
        elif size == 0:
            size = end - start
        yield kind, start + header, start + size
        start += size


def find(data, path, start=0, end=None):
    end = len(data) if end is None else end
    for kind, s, e in boxes(data, start, end):
        if kind != path[0]:
            continue
        if len(path) == 1:
            return s, e
        return find(data, path[1:], s, e)
    return None


def u32(data, at):
    return struct.unpack(">I", data[at:at + 4])[0]


def full_box_entries(data, box, entry_size, fmt):
    s, _ = box
    count = u32(data, s + 4)
    out = []
    for i in range(count):
        at = s + 8 + i * entry_size
        out.append(struct.unpack(fmt, data[at:at + entry_size]))
    return out


def extract(path):
    data = open(path, "rb").read()
    stbl = ("moov", "trak", "mdia", "minf", "stbl")
    mdhd = find(data, ("moov", "trak", "mdia", "mdhd"))
    version = data[mdhd[0]]
    timescale = u32(data, mdhd[0] + (20 if version == 1 else 12))

    # Sample description: one avc1 entry, with avcC nested after the
    # fixed 78 byte visual sample entry header.
    s, e = find(data, stbl + ("stsd",))
    entry_size, entry_kind = struct.unpack(">I4s", data[s + 8:s + 16])
    assert entry_kind == b"avc1", f"expected avc1, got {entry_kind!r}"
    width, height = struct.unpack(">HH", data[s + 8 + 32:s + 8 + 36])
    avcc = None
    for kind, cs, ce in boxes(data, s + 8 + 86, s + 8 + entry_size):
        if kind == "avcC":
            avcc = data[cs:ce]
    assert avcc, "no avcC, this isn't a clip we can configure a decoder for"
    codec = "avc1." + "".join(f"{b:02x}" for b in avcc[1:4])

    # Timing. stts gives decode deltas, ctts the presentation offset for
    # each sample, stss the keyframes (1 based).
    deltas = []
    for count, delta in full_box_entries(data, find(data, stbl + ("stts",)), 8, ">II"):
        deltas += [delta] * count
    count = len(deltas)
    offsets_ctts = [0] * count
    ctts = find(data, stbl + ("ctts",))
    if ctts:
        signed = data[ctts[0]] == 1
        flat = []
        for n, off in full_box_entries(data, ctts, 8, ">Ii" if signed else ">II"):
            flat += [off] * n
        offsets_ctts = flat
    stss = find(data, stbl + ("stss",))
    keys = {n - 1 for (n,) in full_box_entries(data, stss, 4, ">I")} if stss else set(range(count))

    s, _ = find(data, stbl + ("stsz",))
    uniform, n = struct.unpack(">II", data[s + 4:s + 12])
    sizes = [uniform] * n if uniform else [u32(data, s + 12 + i * 4) for i in range(n)]
    assert n == count, (n, count)

    # Chunk map. stsc says how many samples each run of chunks holds,
    # stco/co64 where each chunk starts in the file.
    stsc = full_box_entries(data, find(data, stbl + ("stsc",)), 12, ">III")
    co = find(data, stbl + ("stco",)) or find(data, stbl + ("co64",))
    wide = 8 if co and data[co[0] - 4:co[0]] == b"co64" else 4
    chunk_offsets = [x[0] for x in full_box_entries(data, co, wide, ">Q" if wide == 8 else ">I")]
    file_offsets = []
    sample = 0
    for ci, chunk_at in enumerate(chunk_offsets):
        per = [p for first, p, _ in stsc if first <= ci + 1][-1]
        at = chunk_at
        for _ in range(per):
            if sample >= count:
                break
            file_offsets.append(at)
            at += sizes[sample]
            sample += 1
    assert len(file_offsets) == count, (len(file_offsets), count)

    to_us = lambda ticks: round(ticks * 1_000_000 / timescale)
    samples, dts = [], 0
    for i in range(count):
        samples.append({
            "pts": dts + offsets_ctts[i],
            "dur": deltas[i],
            "key": i in keys,
            "bytes": data[file_offsets[i]:file_offsets[i] + sizes[i]],
        })
        dts += deltas[i]
    # The edit list shifts presentation so the first frame shows at zero.
    # Doing the same arithmetic directly is simpler than honoring elst.
    base = min(x["pts"] for x in samples)
    for x in samples:
        x["ptsUs"] = to_us(x["pts"] - base)
        x["durUs"] = to_us(x["dur"])
    duration_us = max(x["ptsUs"] + x["durUs"] for x in samples)
    header = {
        "codec": codec, "width": width, "height": height,
        "durationUs": duration_us, "sampleCount": count,
        "fps": round(count / (duration_us / 1e6), 3),
        "keyframes": len(keys),
    }
    return header, avcc, samples


def main():
    src, dst = sys.argv[1], sys.argv[2]
    header, avcc, samples = extract(src)
    blob = json.dumps(header, separators=(",", ":")).encode()
    out = bytearray(b"BCSW" + struct.pack("<II", 1, len(blob)) + blob)
    out += struct.pack("<I", len(avcc)) + avcc
    offset = 0
    for x in samples:
        out += struct.pack("<iIIIB3x", x["ptsUs"], x["durUs"], offset,
                           len(x["bytes"]), 1 if x["key"] else 0)
        offset += len(x["bytes"])
    for x in samples:
        out += x["bytes"]
    open(dst, "wb").write(out)
    print(json.dumps(header), f"{len(out)} bytes -> {dst}")


if __name__ == "__main__":
    main()
