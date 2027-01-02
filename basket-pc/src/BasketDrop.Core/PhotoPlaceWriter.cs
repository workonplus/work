using System.Security.Cryptography;

namespace BasketDrop;

/// <summary>Reasons a photo was not written; the exact words the server accepts.</summary>
public static class PhotoWhy
{
    public const string NotJpeg = "not_jpeg", NoExif = "no_exif", XmpLocation = "xmp_location", TooBig = "too_big",
        NoFile = "no_file", Changed = "changed", CheckFailed = "check_failed", WriteFailed = "write_failed";

    public static readonly IReadOnlyList<string> All = new[] { NotJpeg, NoExif, XmpLocation, TooBig, NoFile, Changed, CheckFailed, WriteFailed };

    /// <summary>Known from the kind of photo, so it says nothing about this PC and does not count towards stopping.</summary>
    public static bool IsExpected(string why) => why is NotJpeg or NoExif or XmpLocation or TooBig;
}

/// <summary>What Windows and OneDrive know about a photo. The app asks Windows; the tests answer themselves.</summary>
public interface IOneDrivePc
{
    /// <summary>The personal account's OneDrive folder as registered in Windows, or null.</summary>
    string? Home();
    /// <summary>Only in the cloud: reading it downloads it.</summary>
    bool IsCloudOnly(string path);
    /// <summary>True = the cloud has this exact file. Null = OneDrive does not look after this file, or that cannot be told.</summary>
    bool? IsUploaded(string path);
    /// <summary>Makes it "online only" again.</summary>
    void FreeUpSpace(string path);
    long FreeBytes(string path);
    /// <summary>How many names the opened file has. More than one = writing here would change a file elsewhere too.</summary>
    int Names(Microsoft.Win32.SafeHandles.SafeFileHandle file);
}

public enum PhotoOutcome
{
    /// <summary>The photo is as asked now.</summary>
    Done,
    /// <summary>Not written, see Why. The photo is untouched (or put back).</summary>
    Fail,
    /// <summary>Not now (another program has it open). Nothing is reported.</summary>
    Skip,
    /// <summary>OneDrive is not working; no photo is tried.</summary>
    OneDriveOff,
    /// <summary>A photo could not be put back. Nothing else may be written until it is.</summary>
    Broken,
}

/// <param name="Wrote">The file's bytes changed, so OneDrive has something to upload.</param>
/// <param name="Undone">It is exactly the first file again.</param>
public sealed record PhotoResult(PhotoOutcome Outcome, string? Why = null, bool Wrote = false, bool Undone = false,
    string? Path = null, bool CloudOnly = false, string? After = null);

/// <summary>Places in a write where the tests pull the plug.</summary>
public enum PhotoStep { Kept, BackedUp, Chunk, Written, Verified, TimesSet }

/// <summary>
/// '사진 위치 적기' for one photo (docs/design/photo-location.md 3절, 여덟 단계). The only code in this program that changes a
/// file that already exists, and it can change one thing: the place inside a JPG under the OneDrive folder. Whatever the server
/// sends, the path is built here from plain names, every folder on the way is checked on disk (<see cref="PcFiles"/>: no
/// links, no hidden or system folders), and the new bytes are made here from the file itself.
/// </summary>
public sealed class PhotoPlaceWriter
{
    public const long MaxPhotoBytes = 200L * 1024 * 1024;
    private const int Block = 512, Chunk = 64 * 1024;
    private const int DownloadTries = 3;

    private readonly IPcFiles _files;
    private readonly IOneDrivePc _pc;
    private readonly PhotoVault _vault;
    private readonly Action<PhotoStep>? _step;
    private readonly Dictionary<string, int> _downloads = new();

    public PhotoPlaceWriter(IPcFiles files, IOneDrivePc pc, PhotoVault vault, Action<PhotoStep>? step = null)
    {
        _files = files;
        _pc = pc;
        _vault = vault;
        _step = step;
    }

    // ---- 1. the file ----

    /// <summary>One plain folder or file name: no separator, no "..", nothing Windows reads as something else.</summary>
    private static bool IsPlainName(string name) => PcPath.Parse("C:\\" + name) is { Length: 2 } p && p[1] == name;

    /// <summary>The chosen folder as names. It is not known whether the server's words hold percent codes, so both readings are tried.</summary>
    private static IEnumerable<string[]> RootReadings(string root)
    {
        var raw = root.Length == 0 ? Array.Empty<string>() : root[0] == '/' ? root[1..].Split('/') : null;
        if (raw == null) yield break;
        yield return raw;
        var plain = raw.Select(Uri.UnescapeDataString).ToArray();
        if (!plain.SequenceEqual(raw)) yield return plain;
    }

    /// <summary>
    /// The chosen folder on this PC. Null when OneDrive's folder or the chosen folder is not here: then no photo is tried,
    /// instead of calling every photo missing.
    /// </summary>
    public IReadOnlyList<string>? Roots(string? home, string root)
    {
        if (PcPath.Parse(home) is not { Length: >= 2 } top) return null; // never a whole drive
        var found = new List<string>();
        foreach (var names in RootReadings(root))
        {
            if (!names.All(IsPlainName)) continue;
            var path = PcPath.Join(top.Concat(names).ToArray());
            if (_files.Find(path) is (PcLookup.Ok, PcItemKind.Folder, _)) found.Add(path);
        }
        return found.Count > 0 ? found : null;
    }

    private string? Locate(IReadOnlyList<string> roots, PhotoTodo row)
    {
        if (!row.Folders.Append(row.Name).All(IsPlainName)) return null;
        var found = new List<string>();
        foreach (var root in roots)
            if (_files.Find(string.Join('\\', new[] { root }.Concat(row.Folders).Append(row.Name))) is (PcLookup.Ok, PcItemKind.File, { } full)) found.Add(full);
        return found.Count == 1 ? found[0] : null; // two readings, two files: which one is meant cannot be told
    }

    // ---- one photo ----

    public PhotoResult Handle(IReadOnlyList<string> roots, PhotoTodo row)
    {
        if (Path.GetExtension(row.Name).ToLowerInvariant() is not (".jpg" or ".jpeg")) return new(PhotoOutcome.Fail, PhotoWhy.NotJpeg);
        if (Locate(roots, row) is not { } path) return new(PhotoOutcome.Fail, PhotoWhy.NoFile);
        var key = PhotoVault.KeyOf(row.Item);
        var cloudOnly = false;
        try
        {
            var keep = _vault.Kept(key);
            var length = new FileInfo(path).Length;
            if (length > MaxPhotoBytes) return new(PhotoOutcome.Fail, PhotoWhy.TooBig);
            if (length != row.Size && keep == null) return new(PhotoOutcome.Fail, PhotoWhy.Changed); // told before anything is downloaded
            if (_pc.IsUploaded(path) == null) return new(PhotoOutcome.OneDriveOff);
            cloudOnly = _pc.IsCloudOnly(path);
            if (cloudOnly && Download(path, key) is { } stop) return stop;
            using var file = new FileStream(path, FileMode.Open, FileAccess.ReadWrite, FileShare.None, 0);
            return Change(file, path, key, row, keep, cloudOnly) with { Path = path, CloudOnly = cloudOnly };
        }
        catch (UnauthorizedAccessException) { return new(PhotoOutcome.Fail, PhotoWhy.WriteFailed, Path: path, CloudOnly: cloudOnly); }
        catch (Exception e) when (e is FileNotFoundException or DirectoryNotFoundException) { return new(PhotoOutcome.Fail, PhotoWhy.NoFile); }
        catch (IOException) { return new(PhotoOutcome.Skip, Path: path, CloudOnly: cloudOnly); } // open in another program; nothing was written
    }

    /// <summary>Reading a cloud-only file brings it to this PC. Read without locking it, because OneDrive is working on it.</summary>
    private PhotoResult? Download(string path, string key)
    {
        try
        {
            using var file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            file.CopyTo(Stream.Null);
            _downloads.Remove(key);
            return null;
        }
        catch (IOException e)
        {
            // ERROR_CLOUD_FILE_*: OneDrive is not running, is paused or has no network. That is not this photo's fault.
            if ((e.HResult & 0xffff) is >= 358 and <= 426) return new(PhotoOutcome.OneDriveOff);
            var tries = _downloads[key] = _downloads.GetValueOrDefault(key) + 1;
            return tries < DownloadTries ? new(PhotoOutcome.Skip) : new(PhotoOutcome.Fail, PhotoWhy.NoFile);
        }
    }

    private PhotoResult Change(FileStream file, string path, string key, PhotoTodo row, PhotoKeep? keep, bool cloudOnly)
    {
        if (_pc.Names(file.SafeFileHandle) != 1) return new(PhotoOutcome.Fail, PhotoWhy.NoFile);
        var now = ReadAll(file);
        var hash = PhotoVault.Hash(now);

        // 2. the same file as in the list, or a version this program made from it (the list may not have caught up yet)
        var ours = keep != null && (hash == keep.Before || keep.Afters.Contains(hash));
        var listed = now.Length == row.Size && (row.Sha1 == null || Convert.ToHexString(SHA1.HashData(now)).Equals(row.Sha1, StringComparison.OrdinalIgnoreCase));
        if (!listed && !ours) return new(PhotoOutcome.Fail, PhotoWhy.Changed);

        // 4. the new bytes, in memory
        var (meta, unreadable) = JpegExif.Read(now);
        if (meta == null) return new(PhotoOutcome.Fail, WhyOf(unreadable!));
        if (JpegExif.Span(now) is not { } span) return new(PhotoOutcome.Fail, PhotoWhy.NotJpeg);
        var first = ours && keep!.Before != null ? JpegExif.Splice(now, span, keep.Part) : null;
        if (first != null && PhotoVault.Hash(first) != keep!.Before) first = null;
        byte[] made;
        var undone = false;
        if (row.Lat is { } lat && row.Lon is { } lon)
        {
            if (JpegExif.Near(meta.Lat, lat) && JpegExif.Near(meta.Lon, lon)) return new(PhotoOutcome.Done);
            var from = first ?? now;
            var (bytes, fail) = JpegExif.WritePlace(from, (lat, lon), addExif: true);
            if (bytes == null) return new(PhotoOutcome.Fail, WhyOf(fail!));
            if (!OnlyThePlaceDiffers(from, bytes, (lat, lon))) return new(PhotoOutcome.Fail, PhotoWhy.CheckFailed);
            made = bytes;
        }
        else if (first != null && hash != keep!.Before)
        {
            made = first;
            undone = true;
        }
        else
        {
            if (meta.Lat == null) return new(PhotoOutcome.Done);
            var (bytes, fail) = JpegExif.WritePlace(now, null, addExif: false);
            if (bytes == null) return new(PhotoOutcome.Fail, WhyOf(fail!));
            if (!OnlyThePlaceDiffers(now, bytes, null)) return new(PhotoOutcome.Fail, PhotoWhy.CheckFailed);
            made = bytes;
        }
        // 5. against the file as it is on the disk right now
        if (!JpegExif.SameOutsideExif(now, made) || JpegExif.Span(made) is not { } madeSpan) return new(PhotoOutcome.Fail, PhotoWhy.CheckFailed);
        var after = PhotoVault.Hash(made);

        // 6. what is needed to go back, on the disk first. A file that already had a place nobody here wrote has no known first version.
        if (!undone)
            _vault.SaveKeep(key, first != null ? keep! with { Afters = keep.Afters.Append(after).ToList() }
                : meta.Lat == null ? new PhotoKeep(hash, new[] { after }, span.Start, now.AsSpan(span.Start, span.Length).ToArray())
                : new PhotoKeep(null, new[] { hash, after }, span.Start, Array.Empty<byte>()));
        _step?.Invoke(PhotoStep.Kept);
        var journal = new PhotoJournal(key, path, hash, after, span.Start, span.Length, made.AsSpan(madeSpan.Start, madeSpan.Length).ToArray(),
            File.GetCreationTimeUtc(file.SafeFileHandle), File.GetLastWriteTimeUtc(file.SafeFileHandle), cloudOnly);
        try { _vault.Begin(journal, now); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            _vault.Finish(key); // the photo has not been touched
            return new(PhotoOutcome.Fail, PhotoWhy.WriteFailed);
        }
        _step?.Invoke(PhotoStep.BackedUp);

        // 7. into the same file, 8. read again
        var good = false;
        try
        {
            Overwrite(file, made, span.Start);
            _step?.Invoke(PhotoStep.Written);
            good = PhotoVault.Hash(ReadAll(file)) == after;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        if (!good)
        {
            try
            {
                Overwrite(file, now, 0);
                if (PhotoVault.Hash(ReadAll(file)) != hash) return new(PhotoOutcome.Broken);
                SetTimes(file, journal);
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return new(PhotoOutcome.Broken); }
            _vault.Finish(key);
            return new(PhotoOutcome.Fail, PhotoWhy.WriteFailed, Wrote: true, After: hash);
        }
        _step?.Invoke(PhotoStep.Verified);
        try { SetTimes(file, journal); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { } // the photo is right; only its date is new
        _step?.Invoke(PhotoStep.TimesSet);
        _vault.Finish(key);
        return new(PhotoOutcome.Done, Wrote: true, Undone: undone, After: after);
    }

    private static string WhyOf(string fail) => fail switch
    {
        JpegExif.NotJpeg => PhotoWhy.NotJpeg,
        JpegExif.NoExif => PhotoWhy.NoExif,
        JpegExif.XmpLocation => PhotoWhy.XmpLocation,
        JpegExif.TooBig => PhotoWhy.TooBig,
        _ => PhotoWhy.CheckFailed,
    };

    /// <summary>Same picture bytes, same time and camera, every other Exif field as it was, and the place as asked.</summary>
    public static bool OnlyThePlaceDiffers(byte[] from, byte[] made, (double Lat, double Lon)? place)
    {
        if (!JpegExif.SameOutsideExif(from, made)) return false;
        if (JpegExif.Read(from).Meta is not { } a || JpegExif.Read(made).Meta is not { } b) return false;
        if (a with { Lat = null, Lon = null } != b with { Lat = null, Lon = null }) return false;
        if (place is { } p ? !JpegExif.Near(b.Lat, p.Lat) || !JpegExif.Near(b.Lon, p.Lon) : b.Lat != null || b.Lon != null) return false;
        return JpegExif.FieldsExceptPlace(from) is { } x && JpegExif.FieldsExceptPlace(made) is { } y && x.SequenceEqual(y);
    }

    private static byte[] ReadAll(FileStream file)
    {
        var bytes = new byte[file.Length];
        file.Position = 0;
        file.ReadExactly(bytes);
        return bytes;
    }

    /// <summary>
    /// Into the opened file, never a new one (a new file could get another number in OneDrive). Room is taken first, so a full
    /// disk fails before a byte changes. Pieces end on block borders, which is what lets <see cref="IsHalfWritten"/> know them.
    /// </summary>
    private void Overwrite(FileStream file, byte[] bytes, int from)
    {
        if (bytes.Length > file.Length) file.SetLength(bytes.Length);
        file.Position = from;
        while (from < bytes.Length)
        {
            var end = Math.Min(bytes.Length, (from / Chunk + 1) * Chunk);
            file.Write(bytes, from, end - from);
            from = end;
            _step?.Invoke(PhotoStep.Chunk);
        }
        if (bytes.Length < file.Length) file.SetLength(bytes.Length);
        file.Flush(true);
    }

    private static void SetTimes(FileStream file, PhotoJournal journal)
    {
        File.SetCreationTimeUtc(file.SafeFileHandle, journal.CreatedUtc);
        File.SetLastWriteTimeUtc(file.SafeFileHandle, journal.WrittenUtc);
    }

    // ---- after the program or the PC went off in the middle ----

    /// <summary>
    /// Finishes every write that began: a complete one is kept, a half one becomes the first file again. A file that is
    /// neither was changed by somebody else since; it is left alone and the copy is kept aside.
    /// </summary>
    /// <returns>What happened to each, and false in Clear while a photo cannot be looked at yet (then nothing new may be written).</returns>
    public (IReadOnlyList<PhotoResult> Settled, int Held, bool Clear) Recover(string? home)
    {
        var settled = new List<PhotoResult>();
        var held = 0;
        foreach (var (key, journal, original) in _vault.Unfinished())
        {
            if (journal == null || original == null) { _vault.Hold(key); held++; continue; }
            if (home == null || _files.Find(home) is not (PcLookup.Ok, PcItemKind.Folder, { } top)) return (settled, held, false);
            var inside = journal.Path.StartsWith(top.TrimEnd('\\', '/') + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase);
            if (!inside || FindAgain(journal.Path) is not { } path) { _vault.Hold(key); held++; continue; }
            try
            {
                using var file = new FileStream(path, FileMode.Open, FileAccess.ReadWrite, FileShare.None, 0);
                var now = file.Length <= MaxPhotoBytes + Chunk ? ReadAll(file) : Array.Empty<byte>();
                var hash = PhotoVault.Hash(now);
                if (hash != journal.After && hash != journal.Before)
                {
                    var made = JpegExif.Splice(original, new ExifSpan(journal.Start, journal.OldLength), journal.NewPart);
                    if (!IsHalfWritten(now, original, made)) { file.Dispose(); _vault.Hold(key); held++; continue; }
                    Overwrite(file, original, 0);
                    hash = PhotoVault.Hash(ReadAll(file));
                    if (hash != journal.Before) return (settled, held, false);
                }
                SetTimes(file, journal);
                _vault.Finish(key);
                settled.Add(new PhotoResult(PhotoOutcome.Done, Wrote: true, Path: path, CloudOnly: journal.CloudOnly, After: hash));
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return (settled, held, false); }
        }
        return (settled, held, true);
    }

    private string? FindAgain(string path) => _files.Find(path) is (PcLookup.Ok, PcItemKind.File, { } full) ? full : null;

    /// <summary>True when every block is the old file's, the new file's, or not written yet (zeros): only our own write leaves that.</summary>
    public static bool IsHalfWritten(byte[] now, byte[] old, byte[] made)
    {
        if (now.Length < Math.Min(old.Length, made.Length) || now.Length > Math.Max(old.Length, made.Length)) return false;
        static bool Is(byte[] now, byte[] source, int at, int end)
        {
            for (var i = at; i < end; i++) if (now[i] != (i < source.Length ? source[i] : 0)) return false;
            return true;
        }
        for (int at = 0, end; at < now.Length; at = end)
        {
            end = Math.Min(now.Length, (at / Block + 1) * Block);
            // where one of the two files ends inside a block, the rest of that block may still be the other one's
            if (old.Length > at && old.Length < end) end = old.Length;
            if (made.Length > at && made.Length < end) end = made.Length;
            if (!Is(now, old, at, end) && !Is(now, made, at, end) && now.AsSpan(at, end - at).ContainsAnyExcept((byte)0)) return false;
        }
        return true;
    }
}
