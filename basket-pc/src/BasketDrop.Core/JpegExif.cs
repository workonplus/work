namespace BasketDrop;

/// <summary>What is read from a photo. The time words stay as written, so "unchanged" means the same characters.</summary>
public sealed record JpegMeta(string? Time, string? Offset, double? Lat, double? Lon, string? Make, string? Model);

/// <summary>Where the Exif part sits in the file. Length 0 = there is none; Start is then where one would be put.</summary>
public readonly record struct ExifSpan(int Start, int Length);

/// <summary>
/// PHOTO-위치넣기(docs/design/photo-location.md 3절): the C# copy of supabase/functions/_shared/jpeg-exif.ts, place only.
/// Only the Exif part (APP1 "Exif") changes; every byte before and after it stays. Inside it values are overwritten where
/// they are, and a field list that must grow is written again at the end, so no other value moves.
/// The same input gives the same bytes as the TypeScript part (tests/fixtures/jpeg-exif-parity.json). Memory only, no files.
/// </summary>
public static class JpegExif
{
    public const string NotJpeg = "not_jpeg", NoExif = "no_exif", Invalid = "exif_invalid", TooBig = "exif_too_big",
        XmpLocation = "xmp_location", BadChange = "change_invalid", VerifyFailed = "verify_failed";

    private const int TagDateTime = 0x0132, TagMake = 0x010f, TagModel = 0x0110, TagExif = 0x8769, TagGps = 0x8825,
        TagOriginal = 0x9003, TagOffset = 0x9010, TagOffsetOriginal = 0x9011, TagInterop = 0xa005, TagThumbAt = 0x0201, TagThumbSize = 0x0202;
    private const int MaxEntries = 1000;
    private static readonly byte[] ExifHead = { 0x45, 0x78, 0x69, 0x66, 0, 0 };
    private static readonly byte[] EmptyTiff = { 0x49, 0x49, 42, 0, 8, 0, 0, 0, 0, 0, 0, 0, 0, 0 };
    private static readonly byte[] XmpHead = "http://ns.adobe.com/xap/1.0/\0"u8.ToArray();

    private sealed class BadException(string reason) : Exception(reason);

    private static int SizeOf(int type) => type switch
    {
        1 or 2 or 6 or 7 => 1, 3 or 8 => 2, 4 or 9 or 11 or 13 => 4, 5 or 10 or 12 => 8, _ => 0,
    };

    // ---- parts of the JPEG file ----

    private static (ExifSpan? Exif, bool XmpGps) FindSegments(ReadOnlySpan<byte> b)
    {
        if (b.Length < 4 || b[0] != 0xff || b[1] != 0xd8) throw new BadException(NotJpeg);
        var i = 2;
        ExifSpan? exif = null;
        var xmpGps = false;
        while (i + 4 <= b.Length)
        {
            if (b[i] != 0xff) throw new BadException(NotJpeg);
            var marker = b[i + 1];
            if (marker == 0xff) { i++; continue; }
            if (marker is 0xd9 or 0xda) break; // picture data starts (SOS) or the file ends: nothing after it is looked at
            if (marker == 0x01 || marker is >= 0xd0 and <= 0xd7) { i += 2; continue; }
            var len = (b[i + 2] << 8) | b[i + 3];
            if (len < 2 || i + 2 + len > b.Length) throw new BadException(NotJpeg);
            var body = b.Slice(i + 4, len - 2);
            if (marker == 0xe1)
            {
                if (exif == null && body.Length >= 14 && body.StartsWith(ExifHead)) exif = new ExifSpan(i, 2 + len);
                else if (body.StartsWith(XmpHead) && (body.IndexOf("GPSLatitude"u8) >= 0 || body.IndexOf("GPSLongitude"u8) >= 0)) xmpGps = true;
            }
            i += 2 + len;
        }
        return (exif, xmpGps);
    }

    /// <summary>Right after the start mark, or after the JFIF part(s) when there are any.</summary>
    private static int ExifPlace(ReadOnlySpan<byte> b)
    {
        var i = 2;
        while (i + 4 <= b.Length && b[i] == 0xff && b[i + 1] == 0xe0) i += 2 + ((b[i + 2] << 8) | b[i + 3]);
        return i;
    }

    /// <summary>Null when the bytes are not a readable JPEG.</summary>
    public static ExifSpan? Span(ReadOnlySpan<byte> bytes)
    {
        try { return FindSegments(bytes).Exif ?? new ExifSpan(ExifPlace(bytes), 0); }
        catch (BadException) { return null; }
    }

    /// <summary>The file with its Exif part replaced by <paramref name="part"/> (empty = taken out).</summary>
    public static byte[] Splice(byte[] file, ExifSpan span, byte[] part)
    {
        var made = new byte[file.Length - span.Length + part.Length];
        file.AsSpan(0, span.Start).CopyTo(made);
        part.CopyTo(made, span.Start);
        file.AsSpan(span.Start + span.Length).CopyTo(made.AsSpan(span.Start + part.Length));
        return made;
    }

    // ---- TIFF (the inside of the Exif part) ----

    private readonly record struct Entry(int Tag, int Type, long Count, int At, long DataAt, long Size);

    private sealed class Tiff
    {
        public byte[] Buf;
        public int Len;
        private readonly bool _le;

        public Tiff(ReadOnlySpan<byte> src)
        {
            Buf = new byte[Math.Max(64, src.Length * 2 + 1024)];
            src.CopyTo(Buf);
            Len = src.Length;
            if (Len < 8) throw new BadException(Invalid);
            var le = src[0] == 'I' && src[1] == 'I';
            if (!le && !(src[0] == 'M' && src[1] == 'M')) throw new BadException(Invalid);
            _le = le;
            if (U16(2) != 42) throw new BadException(Invalid);
        }

        public void Check(long at, long n)
        {
            if (at < 0 || n < 0 || at + n > Len) throw new BadException(Invalid);
        }

        public int U16(long at)
        {
            Check(at, 2);
            return _le ? Buf[at] | (Buf[at + 1] << 8) : (Buf[at] << 8) | Buf[at + 1];
        }

        public long U32(long at)
        {
            Check(at, 4);
            uint v = 0;
            for (var k = 0; k < 4; k++) v |= (uint)Buf[at + (_le ? k : 3 - k)] << (8 * k);
            return v;
        }

        public void Put16(long at, int v)
        {
            Buf[at + (_le ? 0 : 1)] = (byte)v;
            Buf[at + (_le ? 1 : 0)] = (byte)(v >> 8);
        }

        public void Put32(long at, long v)
        {
            for (var k = 0; k < 4; k++) Buf[at + (_le ? k : 3 - k)] = (byte)(v >> (8 * k));
        }

        /// <summary>Room at the end, on an even place.</summary>
        public int Append(int n)
        {
            if (Len % 2 != 0) { Grow(1); Buf[Len++] = 0; }
            var at = Len;
            Grow(n);
            Array.Clear(Buf, at, n);
            Len = at + n;
            return at;
        }

        private void Grow(int n)
        {
            if (Len + n > Buf.Length) Array.Resize(ref Buf, Math.Max(Buf.Length * 2, Len + n + 1024));
        }

        public (List<Entry> Entries, long Next) Ifd(long at)
        {
            if (at < 8) throw new BadException(Invalid);
            var n = U16(at);
            if (n > MaxEntries) throw new BadException(Invalid);
            Check(at + 2, n * 12 + 4);
            var entries = new List<Entry>(n);
            for (var k = 0; k < n; k++)
            {
                var e = (int)at + 2 + k * 12;
                var type = U16(e + 2);
                var count = U32(e + 4);
                var unit = SizeOf(type);
                if (unit == 0) continue; // an unknown kind is not read, and stays as it is
                var size = unit * count;
                var dataAt = size <= 4 ? e + 8 : U32(e + 8);
                if (size > 4) Check(dataAt, size);
                entries.Add(new Entry(U16(e), type, count, e, dataAt, size));
            }
            return (entries, U32(at + 2 + n * 12));
        }

        public string? Ascii(Entry? found)
        {
            if (found is not { Type: 2, Count: > 0, Size: <= 256 } e) return null;
            var s = new System.Text.StringBuilder();
            for (var k = 0; k < e.Count; k++)
            {
                var c = Buf[e.DataAt + k];
                if (c == 0) break;
                s.Append((char)c);
            }
            return s.ToString();
        }

        public double[]? Rationals(Entry? found)
        {
            if (found is not { Type: 5 or 10, Count: 3 } e) return null;
            var made = new double[3];
            for (var k = 0; k < 3; k++)
            {
                double n = U32(e.DataAt + k * 8), d = U32(e.DataAt + k * 8 + 4);
                if (d == 0) return null;
                made[k] = n / d;
            }
            return made;
        }
    }

    private static Entry? Get(List<Entry> list, int tag)
    {
        foreach (var e in list) if (e.Tag == tag) return e;
        return null;
    }

    private sealed record Value(int Type, int Count, Action<Tiff, long> Write);

    private static Value Letter(char c) => new(2, 2, (t, at) => { t.Buf[at] = (byte)c; t.Buf[at + 1] = 0; });
    private static Value Long(long v) => new(4, 1, (t, at) => t.Put32(at, v));
    private static Value Bytes(byte[] v) => new(1, v.Length, (t, at) => v.CopyTo(t.Buf, at));

    /// <summary>Degrees, minutes, seconds (seconds in 1/10000). The direction is its own field.</summary>
    private static Value Dms(double v)
    {
        var a = Math.Abs(v);
        var deg = Math.Floor(a);
        var min = Math.Floor((a - deg) * 60);
        var sec = JsRound(((a - deg) * 60 - min) * 60 * 10000);
        if (sec >= 600000) { sec -= 600000; min++; }
        if (min >= 60) { min -= 60; deg++; }
        var parts = new (long N, long D)[] { ((long)deg, 1), ((long)min, 1), ((long)sec, 10000) };
        return new Value(5, 3, (t, at) =>
        {
            for (var k = 0; k < 3; k++) { t.Put32(at + k * 8, parts[k].N); t.Put32(at + k * 8 + 4, parts[k].D); }
        });
    }

    /// <summary>Rounds like JavaScript's Math.round (a half goes up, also below zero).</summary>
    private static double JsRound(double x)
    {
        var floor = Math.Floor(x);
        return x - floor >= 0.5 ? floor + 1 : floor;
    }

    /// <summary>Changes one field list. Returns where it is now (the same place, or a new one at the end).</summary>
    private static long EditIfd(Tiff t, long at, List<(int Tag, Value? Value)> changes)
    {
        var (entries, next) = t.Ifd(at);
        // like a JavaScript Map built from the list: the last entry with a tag wins
        var byTag = new Dictionary<int, Entry>();
        foreach (var e in entries) byTag[e.Tag] = e;
        var rebuild = false;
        foreach (var (tag, v) in changes)
        {
            if (!byTag.TryGetValue(tag, out var e)) { if (v != null) rebuild = true; }
            else if (v == null || e.Type != v.Type || e.Count != v.Count) rebuild = true;
        }
        if (!rebuild)
        {
            foreach (var (tag, v) in changes)
            {
                if (v == null || !byTag.TryGetValue(tag, out var e)) continue;
                if (e.Size <= 4) Array.Clear(t.Buf, (int)e.DataAt, 4);
                v.Write(t, e.DataAt);
            }
            return at;
        }
        var n = t.U16(at);
        var rows = new List<(int Tag, byte[]? Raw, Value? Value)>();
        for (var k = 0; k < n; k++)
        {
            var e = (int)at + 2 + k * 12;
            var tag = t.U16(e);
            var change = changes.FindIndex(c => c.Tag == tag);
            if (change < 0) rows.Add((tag, t.Buf.AsSpan(e, 12).ToArray(), null));
            else if (changes[change].Value is { } v) rows.Add((tag, null, v));
        }
        foreach (var (tag, v) in changes)
            if (v != null && !byTag.ContainsKey(tag) && !rows.Exists(r => r.Tag == tag)) rows.Add((tag, null, v));
        rows = rows.OrderBy(r => r.Tag).ToList(); // stable, like JavaScript's sort
        var placed = new int[rows.Count];
        for (var k = 0; k < rows.Count; k++)
        {
            if (rows[k].Value is not { } v) continue;
            var size = SizeOf(v.Type) * v.Count;
            if (size <= 4) { placed[k] = -1; continue; }
            placed[k] = t.Append(size);
            v.Write(t, placed[k]);
        }
        var made = t.Append(2 + rows.Count * 12 + 4);
        t.Put16(made, rows.Count);
        for (var k = 0; k < rows.Count; k++)
        {
            var e = made + 2 + k * 12;
            if (rows[k].Raw is { } raw) { raw.CopyTo(t.Buf, e); continue; }
            var v = rows[k].Value!;
            t.Put16(e, rows[k].Tag);
            t.Put16(e + 2, v.Type);
            t.Put32(e + 4, v.Count);
            if (placed[k] == -1) v.Write(t, e + 8);
            else t.Put32(e + 8, placed[k]);
        }
        t.Put32(made + 2 + rows.Count * 12, next);
        return made;
    }

    /// <summary>Clears a field list and its values, so the old place is not left anywhere in the file.</summary>
    private static void WipeIfd(Tiff t, long at)
    {
        foreach (var e in t.Ifd(at).Entries) if (e.Size > 4) Array.Clear(t.Buf, (int)e.DataAt, (int)e.Size);
        Array.Clear(t.Buf, (int)at, 2 + t.U16(at) * 12 + 4);
    }

    private static string? OrNull(string? s) => string.IsNullOrEmpty(s) ? null : s;

    private static JpegMeta ReadTiff(Tiff t)
    {
        var ifd0 = t.Ifd(t.U32(4)).Entries;
        var exif = Get(ifd0, TagExif) is { Size: 4 } x ? t.Ifd(t.U32(x.DataAt)).Entries : new List<Entry>();
        double? lat = null, lon = null;
        if (Get(ifd0, TagGps) is { Size: 4 } p)
        {
            var g = t.Ifd(t.U32(p.DataAt)).Entries;
            var la = t.Rationals(Get(g, 2));
            var lo = t.Rationals(Get(g, 4));
            var laRef = t.Ascii(Get(g, 1));
            var loRef = t.Ascii(Get(g, 3));
            if (la != null && lo != null)
            {
                var a = (la[0] + la[1] / 60 + la[2] / 3600) * (laRef == "S" ? -1 : 1);
                var o = (lo[0] + lo[1] / 60 + lo[2] / 3600) * (loRef == "W" ? -1 : 1);
                if (Math.Abs(a) <= 90 && Math.Abs(o) <= 180 && !(a == 0 && o == 0))
                {
                    lat = JsRound(a * 1e6) / 1e6;
                    lon = JsRound(o * 1e6) / 1e6;
                }
            }
        }
        return new JpegMeta(OrNull(t.Ascii(Get(exif, TagOriginal))) ?? OrNull(t.Ascii(Get(ifd0, TagDateTime))),
            OrNull(t.Ascii(Get(exif, TagOffsetOriginal))) ?? OrNull(t.Ascii(Get(exif, TagOffset))),
            lat, lon, t.Ascii(Get(ifd0, TagMake)), t.Ascii(Get(ifd0, TagModel)));
    }

    private static ReadOnlySpan<byte> Inside(ReadOnlySpan<byte> bytes, ExifSpan s) => bytes.Slice(s.Start + 10, s.Length - 10);

    private static T Guard<T>(Func<T> run, Func<string, T> fail)
    {
        try { return run(); }
        catch (BadException e) { return fail(e.Message); }
        catch (Exception e) when (e is IndexOutOfRangeException or ArgumentException or OverflowException) { return fail(Invalid); }
    }

    /// <summary>A photo without Exif reads as all empty; that is not a failure.</summary>
    public static (JpegMeta? Meta, string? Fail) Read(byte[] bytes) => Guard<(JpegMeta?, string?)>(() =>
    {
        var (exif, _) = FindSegments(bytes);
        return (exif is { } s ? ReadTiff(new Tiff(Inside(bytes, s))) : new JpegMeta(null, null, null, null, null, null), null);
    }, why => (null, why));

    public static bool ValidPlace(double lat, double lon) =>
        double.IsFinite(lat) && double.IsFinite(lon) && Math.Abs(lat) <= 90 && Math.Abs(lon) <= 180;

    public static bool Near(double? a, double b) => a is { } v && Math.Abs(v - b) < 1e-5;

    /// <summary>
    /// The file's bytes with another place in them (<paramref name="place"/> null = take the place out).
    /// Without an Exif part it fails with no_exif, unless <paramref name="addExif"/> puts an empty one in first.
    /// </summary>
    public static (byte[]? Bytes, string? Fail) WritePlace(byte[] bytes, (double Lat, double Lon)? place, bool addExif) => Guard<(byte[]?, string?)>(() =>
    {
        if (place is { } asked && !ValidPlace(asked.Lat, asked.Lon)) throw new BadException(BadChange);
        var (found, xmpGps) = FindSegments(bytes);
        if (found == null && !addExif) throw new BadException(NoExif);
        if (xmpGps) throw new BadException(XmpLocation);
        var span = found ?? new ExifSpan(ExifPlace(bytes), 0);
        var t = new Tiff(found == null ? EmptyTiff : Inside(bytes, span));
        var before = ReadTiff(t);
        var ifd0 = t.U32(4);
        long? gpsAt = Get(t.Ifd(ifd0).Entries, TagGps) is { Size: 4 } p ? t.U32(p.DataAt) : null;
        var top = new List<(int, Value?)>();
        if (place is { } to)
        {
            var gps = new List<(int, Value?)>
            {
                (1, Letter(to.Lat < 0 ? 'S' : 'N')), (2, Dms(to.Lat)), (3, Letter(to.Lon < 0 ? 'W' : 'E')), (4, Dms(to.Lon)),
            };
            if (gpsAt == null)
            {
                gpsAt = t.Append(6);
                gps.Add((0, Bytes(new byte[] { 2, 2, 0, 0 })));
            }
            top.Add((TagGps, Long(EditIfd(t, gpsAt.Value, gps))));
        }
        else if (gpsAt != null)
        {
            WipeIfd(t, gpsAt.Value);
            top.Add((TagGps, null));
        }
        if (top.Count > 0)
        {
            var moved = EditIfd(t, ifd0, top);
            if (moved != ifd0) t.Put32(4, moved);
        }
        var payload = 6 + t.Len;
        if (payload + 2 > 0xffff) throw new BadException(TooBig);
        var part = new byte[4 + payload];
        part[0] = 0xff;
        part[1] = 0xe1;
        part[2] = (byte)((payload + 2) >> 8);
        part[3] = (byte)(payload + 2);
        ExifHead.CopyTo(part, 4);
        t.Buf.AsSpan(0, t.Len).CopyTo(part.AsSpan(10));
        var made = Splice(bytes, span, part);
        var after = Read(made).Meta ?? throw new BadException(VerifyFailed);
        if (after.Time != before.Time || after.Offset != before.Offset) throw new BadException(VerifyFailed);
        if (place is { } want ? !Near(after.Lat, want.Lat) || !Near(after.Lon, want.Lon) : after.Lat != null || after.Lon != null)
            throw new BadException(VerifyFailed);
        return (made, null);
    }, why => (null, why));

    // ---- files that hold more than one picture ----

    /// <summary>
    /// The second-picture list (MPF, CIPA DC-007): <c>At</c> is where the list starts, <c>SizeAt</c> where it keeps the first
    /// picture's own size (-1 = not kept). That size counts the Exif part; the places of the other pictures count from the list itself.
    /// </summary>
    private readonly record struct Pictures(int At, int SizeAt, bool LittleEnd);

    private static Pictures? FindPictures(ReadOnlySpan<byte> b)
    {
        for (var i = 2; i + 4 <= b.Length && b[i] == 0xff;)
        {
            var marker = b[i + 1];
            if (marker == 0xff) { i++; continue; }
            if (marker is 0xd9 or 0xda) break;
            if (marker == 0x01 || marker is >= 0xd0 and <= 0xd7) { i += 2; continue; }
            var len = (b[i + 2] << 8) | b[i + 3];
            if (marker == 0xe2 && b.Slice(i + 4, len - 2).StartsWith("MPF\0"u8))
            {
                var at = i + 8;
                var t = new Tiff(b.Slice(at, len - 6));
                foreach (var e in t.Ifd(t.U32(4)).Entries)
                    if (e.Tag == 0xb002 && e.Size >= 16)
                        return new Pictures(i, t.U32(e.DataAt + 8) == 0 && t.U32(e.DataAt + 4) != 0 ? at + (int)e.DataAt + 4 : -1, b[at] == 'I');
                return new Pictures(i, -1, true);
            }
            i += 2 + len;
        }
        return null;
    }

    /// <summary>
    /// The file with its Exif part replaced and, when a second-picture list follows it, the first picture's size in that list
    /// counted again (without that a reader that believes the list loses the end of the picture). Doing it back gives the
    /// first file again. Null = the list stands before the Exif part or cannot be read, so the other pictures would be lost.
    /// </summary>
    public static byte[]? Replace(byte[] file, byte[] part) => Guard<byte[]?>(() =>
    {
        if (Span(file) is not { } span) return null;
        var grow = part.Length - span.Length;
        var made = Splice(file, span, part);
        if (grow == 0 || FindPictures(file) is not { } p) return made;
        if (p.At < span.Start) return null;
        if (p.SizeAt < 0) return made;
        var at = made.AsSpan(p.SizeAt + grow, 4);
        var size = (p.LittleEnd ? System.Buffers.Binary.BinaryPrimitives.ReadUInt32LittleEndian(at) : System.Buffers.Binary.BinaryPrimitives.ReadUInt32BigEndian(at)) + (long)grow;
        if (size is <= 0 or > uint.MaxValue) return null;
        if (p.LittleEnd) System.Buffers.Binary.BinaryPrimitives.WriteUInt32LittleEndian(at, (uint)size);
        else System.Buffers.Binary.BinaryPrimitives.WriteUInt32BigEndian(at, (uint)size);
        return made;
    }, _ => null);

    /// <summary>
    /// True when the maker's note points at a picture kept behind the Exif part (some cameras keep a large preview there). The
    /// note is not rewritten, so a longer Exif part would leave it pointing at the wrong bytes. The note's own layout is not
    /// public, so this looks for the number itself: counted from the file, the Exif part or the note.
    /// </summary>
    public static bool NotePointsOutside(byte[] file) => Guard(() =>
    {
        if (FindSegments(file).Exif is not { } span) return false;
        var t = new Tiff(Inside(file, span));
        if (Get(t.Ifd(t.U32(4)).Entries, TagExif) is not { Size: 4 } x || Get(t.Ifd(t.U32(x.DataAt)).Entries, 0x927c) is not { Size: > 4 } note) return false;
        var bytes = t.Buf.AsSpan((int)note.DataAt, (int)note.Size);
        long tiffAt = span.Start + 10, noteAt = tiffAt + note.DataAt;
        for (var from = span.Start + span.Length; ;)
        {
            var found = file.AsSpan(from).IndexOf(new byte[] { 0xff, 0xd8, 0xff });
            if (found < 0) return false;
            long picture = from + found;
            for (var k = 0; k + 4 <= bytes.Length; k++)
            {
                if (IsBase(picture - System.Buffers.Binary.BinaryPrimitives.ReadUInt32LittleEndian(bytes[k..])) ||
                    IsBase(picture - System.Buffers.Binary.BinaryPrimitives.ReadUInt32BigEndian(bytes[k..]))) return true;
            }
            from = (int)picture + 3;
        }
        bool IsBase(long at) => at == 0 || at == tiffAt || (at >= noteAt - 12 && at <= noteAt + 32);
    }, _ => true);

    // ---- what must not have changed ----

    /// <summary>
    /// The bytes around the Exif part are the same ones (compared as a hash, like the design's check 5). The one number that
    /// must follow the Exif part's length, the first picture's size in a second-picture list, is compared as what it should be.
    /// </summary>
    public static bool SameOutsideExif(byte[] a, byte[] b)
    {
        if (Span(a) is not { } x || Span(b) is not { } y || x.Start != y.Start) return false;
        return Replace(a, b.AsSpan(y.Start, y.Length).ToArray()) is { } should && Outside(should, y).AsSpan().SequenceEqual(Outside(b, y));
    }

    private static byte[] Outside(byte[] file, ExifSpan span)
    {
        using var sha = System.Security.Cryptography.IncrementalHash.CreateHash(System.Security.Cryptography.HashAlgorithmName.SHA256);
        sha.AppendData(file, 0, span.Start);
        sha.AppendData(file.AsSpan(span.Start + span.Length));
        return sha.GetHashAndReset();
    }

    /// <summary>
    /// Every Exif field other than the place, with its value and, for values kept elsewhere in the part (maker notes), where
    /// it is: time, camera, size, thumbnail. Two files whose lists are equal differ only in the place. Null = not readable.
    /// </summary>
    public static IReadOnlyList<string>? FieldsExceptPlace(byte[] bytes) => Guard<IReadOnlyList<string>?>(() =>
    {
        var made = new List<string>();
        if (FindSegments(bytes).Exif is not { } span) return made;
        var t = new Tiff(Inside(bytes, span));
        void Add(string list, List<Entry> entries)
        {
            foreach (var e in entries)
            {
                if (list != "exif" && e.Tag is TagExif or TagGps) continue;
                made.Add($"{list} {e.Tag} {e.Type} {e.Count} {(e.Size > 4 ? e.DataAt : 0)} {Convert.ToHexString(t.Buf.AsSpan((int)e.DataAt, (int)Math.Max(e.Size, e.Size <= 4 ? 4 : 0)))}");
            }
        }
        var (ifd0, next) = t.Ifd(t.U32(4));
        Add("main", ifd0);
        if (Get(ifd0, TagExif) is { Size: 4 } x)
        {
            var exif = t.Ifd(t.U32(x.DataAt)).Entries;
            Add("exif", exif);
            if (Get(exif, TagInterop) is { Size: 4 } i) Add("interop", t.Ifd(t.U32(i.DataAt)).Entries);
        }
        if (next != 0)
        {
            var thumb = t.Ifd(next).Entries;
            Add("thumb", thumb);
            if (Get(thumb, TagThumbAt) is { Size: 4 } at && Get(thumb, TagThumbSize) is { Size: 4 } size)
            {
                t.Check(t.U32(at.DataAt), t.U32(size.DataAt));
                made.Add(Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(t.Buf.AsSpan((int)t.U32(at.DataAt), (int)t.U32(size.DataAt)))));
            }
        }
        return made;
    }, _ => null);
}
