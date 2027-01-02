using System.Security.Cryptography;

namespace BasketDrop;

/// <summary>Reasons a photo was not written; the exact words the server accepts.</summary>
public static class PhotoWhy
{
    public const string NotJpeg = "not_jpeg", NoExif = "no_exif", XmpLocation = "xmp_location", TooBig = "too_big",
        NoFile = "no_file", Changed = "changed", CheckFailed = "check_failed", WriteFailed = "write_failed";

    /// <summary>Only for the result window (the server gets check_failed): the camera keeps another picture in the file whose place would be lost.</summary>
    public const string Preview = "preview";

    public static readonly IReadOnlyList<string> All = new[] { NotJpeg, NoExif, XmpLocation, TooBig, NoFile, Changed, CheckFailed, WriteFailed };

    /// <summary>Known from the kind of photo, so it says nothing about this PC and does not count towards stopping.</summary>
    public static bool IsExpected(string why) => why is NotJpeg or NoExif or XmpLocation or TooBig or Preview;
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
    /// <summary>A photo could not be put back yet. Nothing else may be written until it is.</summary>
    Broken,
}

/// <param name="Wrote">The file's bytes changed, so OneDrive has something to upload.</param>
/// <param name="Undone">It is exactly the first file again.</param>
/// <param name="Shown">A nearer reason for the result window; the server gets Why.</param>
public sealed record PhotoResult(PhotoOutcome Outcome, string? Why = null, bool Wrote = false, bool Undone = false,
    string? Path = null, bool CloudOnly = false, string? Shown = null);

/// <summary>Places in a write where the tests pull the plug.</summary>
public enum PhotoStep { Kept, BackedUp, Chunk, Written, Verified, TimesSet, Closed, Confirmed, GivingBack }

/// <summary>How a held copy was given back.</summary>
public enum PhotoReturn { InPlace, NextToIt, InReturnedFolder, NoCopy, NotNow }

/// <summary>
/// '사진 위치 적기' for one photo (docs/design/photo-location.md 3절, 여덟 단계). The only code in this program that changes a
/// file that already exists, and it can change one thing: the place inside a JPG under the OneDrive folder. Whatever the server
/// sends, the path is built here from plain names, every folder on the way is checked on disk (<see cref="PcFiles"/>: no
/// links, no hidden or system folders), and the new bytes are made here from the file itself. A place the camera or another
/// program wrote is never replaced and never taken out.
/// </summary>
public sealed class PhotoPlaceWriter
{
    public const long MaxPhotoBytes = 200L * 1024 * 1024;
    private const int Block = 512, Chunk = 64 * 1024;
    private const int DownloadTries = 3, RewriteTries = 3;
    /// <summary>How long a photo that cannot be found is looked for before a person is asked.</summary>
    public static readonly TimeSpan Patience = TimeSpan.FromMinutes(10);

    private readonly IPcFiles _files;
    private readonly IOneDrivePc _pc;
    private readonly PhotoVault _vault;
    private readonly Action<PhotoStep>? _step;
    private readonly Func<DateTimeOffset> _now;
    private readonly Func<string, string> _disk;
    private readonly Dictionary<string, int> _downloads = new();

    public PhotoPlaceWriter(IPcFiles files, IOneDrivePc pc, PhotoVault vault, Action<PhotoStep>? step = null, Func<DateTimeOffset>? now = null,
        Func<string, string>? disk = null)
    {
        _disk = disk ?? PhotoVault.HashFromDisk;
        _now = now ?? (() => DateTimeOffset.UtcNow);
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

    /// <param name="step">The size of the turn, kept with the copy.</param>
    public PhotoResult Handle(IReadOnlyList<string> roots, PhotoTodo row, int step = 0, Guid turn = default)
    {
        if (Path.GetExtension(row.Name).ToLowerInvariant() is not (".jpg" or ".jpeg")) return new(PhotoOutcome.Fail, PhotoWhy.NotJpeg);
        if (Locate(roots, row) is not { } path) return new(PhotoOutcome.Fail, PhotoWhy.NoFile);
        var key = PhotoVault.KeyOf(row.Item);
        var keep = _vault.Kept(key);
        var cloudOnly = false;
        PhotoCopy? begun = null;
        PhotoResult r;
        try
        {
            var length = new FileInfo(path).Length;
            if (length > MaxPhotoBytes) return new(PhotoOutcome.Fail, PhotoWhy.TooBig);
            if (length != row.Size && keep == null) return new(PhotoOutcome.Fail, PhotoWhy.Changed); // told before anything is downloaded
            if (_pc.IsUploaded(path) == null) return new(PhotoOutcome.OneDriveOff);
            cloudOnly = _pc.IsCloudOnly(path);
            if (cloudOnly && Download(path, key) is { } stop) return stop;
            using var file = new FileStream(path, FileMode.Open, FileAccess.ReadWrite, FileShare.None, 0);
            r = Change(file, path, key, row, keep, cloudOnly, step, turn, ref begun);
        }
        catch (Exception e) when (begun == null && e is UnauthorizedAccessException) { r = new(PhotoOutcome.Fail, PhotoWhy.WriteFailed); }
        catch (Exception e) when (begun == null && e is FileNotFoundException or DirectoryNotFoundException) { return new(PhotoOutcome.Fail, PhotoWhy.NoFile); }
        catch (Exception e) when (begun == null && e is IOException) { r = new(PhotoOutcome.Skip); } // open in another program; nothing was written
        if (begun != null && r.Outcome != PhotoOutcome.Broken) r = Confirm(begun, r);
        return r with { Path = path, CloudOnly = cloudOnly };
    }

    /// <summary>
    /// The file is closed: read it once more, from the disk this time. Only then is the write over; the copy stays until the
    /// upload. When the note about that cannot be kept, the write still counts, and the next photo waits until it is settled.
    /// </summary>
    private PhotoResult Confirm(PhotoCopy copy, PhotoResult r)
    {
        _step?.Invoke(PhotoStep.Closed);
        try { if (_disk(copy.Path!) != copy.Expected) return new(PhotoOutcome.Broken); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return new(PhotoOutcome.Broken); }
        _step?.Invoke(PhotoStep.Confirmed);
        try { _vault.Put(copy with { Stage = CopyStage.Waiting }); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        return r;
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

    private static string PlaceHash(string key, double lat, double lon) =>
        PhotoVault.Hash(System.Text.Encoding.UTF8.GetBytes(string.Create(System.Globalization.CultureInfo.InvariantCulture, $"{key} {lat:F5} {lon:F5}")));

    private PhotoResult Change(FileStream file, string path, string key, PhotoTodo row, PhotoKeep? keep, bool cloudOnly, int step, Guid turn, ref PhotoCopy? begun)
    {
        if (_pc.Names(file.SafeFileHandle) != 1) return new(PhotoOutcome.Fail, PhotoWhy.NoFile);
        var now = ReadAll(file);
        var hash = PhotoVault.Hash(now);

        // 2. the same file as in the list (size and sha1, both), or a version this program made from it (the list may not have caught up yet)
        var ours = keep != null && (hash == keep.Before || keep.Afters.Contains(hash));
        var listed = now.Length == row.Size && row.Sha1 != null && Convert.ToHexString(SHA1.HashData(now)).Equals(row.Sha1, StringComparison.OrdinalIgnoreCase);
        if (!listed && !ours) return new(PhotoOutcome.Fail, PhotoWhy.Changed);

        // 4. the new bytes, in memory
        var (meta, unreadable) = JpegExif.Read(now);
        if (meta == null) return new(PhotoOutcome.Fail, WhyOf(unreadable!));
        if (JpegExif.Span(now) is not { } span) return new(PhotoOutcome.Fail, PhotoWhy.NotJpeg);
        var wanted = row.Lat is { } la && row.Lon is { } lo ? (la, lo) : ((double Lat, double Lon)?)null;
        if (wanted is { } w ? JpegExif.Near(meta.Lat, w.Lat) && JpegExif.Near(meta.Lon, w.Lon) : meta.Lat == null && hash == (keep?.Before ?? hash)) return new(PhotoOutcome.Done);
        // A place in a file nobody here made is the camera's or another program's: hands off, unless it is the very place written here before.
        var place = meta.Lat is { } a && meta.Lon is { } o ? PlaceHash(key, a, o) : null;
        if (!ours && place != null && keep?.Placed.Contains(place) != true) return new(PhotoOutcome.Fail, PhotoWhy.Changed);

        var first = now;
        if (ours)
        {
            first = JpegExif.Replace(now, keep!.Part);
            if (first == null || PhotoVault.Hash(first) != keep.Before) throw new PhotoRecordException();
        }
        var mixed = ours ? keep!.Mixed : place != null;
        byte[] made;
        var undone = false;
        if (wanted == null && !mixed)
        {
            if (!ours) return new(PhotoOutcome.Done); // another program saved it without a place
            made = first;
            undone = true;
        }
        else
        {
            var (bytes, fail) = JpegExif.WritePlace(first, wanted, addExif: true);
            if (bytes == null) return new(PhotoOutcome.Fail, WhyOf(fail!));
            var part = JpegExif.Span(bytes)!.Value;
            // a longer or shorter Exif part moves every other picture in the file
            if (part.Length != JpegExif.Span(first)!.Value.Length && JpegExif.NotePointsOutside(first)) return new(PhotoOutcome.Fail, PhotoWhy.CheckFailed, Shown: PhotoWhy.Preview);
            if (JpegExif.Replace(first, bytes.AsSpan(part.Start, part.Length).ToArray()) is not { } whole) return new(PhotoOutcome.Fail, PhotoWhy.CheckFailed, Shown: PhotoWhy.Preview);
            if (!OnlyThePlaceDiffers(first, whole, wanted)) return new(PhotoOutcome.Fail, PhotoWhy.CheckFailed);
            made = whole;
        }
        // 5. against the file as it is on the disk right now
        if (!JpegExif.SameOutsideExif(now, made) || JpegExif.Span(made) is not { } madeSpan) return new(PhotoOutcome.Fail, PhotoWhy.CheckFailed);
        var after = PhotoVault.Hash(made);
        if (after == hash) return new(PhotoOutcome.Done);

        // 6. what is needed to go back, on the disk first
        if (!undone)
        {
            var placed = (keep?.Placed ?? Array.Empty<string>()).ToList();
            if (place != null) placed.Add(place); // the one in the file now is ours here, and stays known
            if (wanted is { } to) placed.Add(PlaceHash(key, to.Lat, to.Lon));
            _vault.SaveKeep(key, ours ? keep! with { Afters = keep.Afters.Append(hash).Append(after).ToList(), Placed = placed }
                : new PhotoKeep(hash, new[] { after }, now.AsSpan(span.Start, span.Length).ToArray(), placed, mixed), keep);
        }
        _step?.Invoke(PhotoStep.Kept);
        var number = _vault.NextNumber();
        var copy = new PhotoCopy($"{key}-{number}", path, hash, after, after, made.AsSpan(madeSpan.Start, madeSpan.Length).ToArray(),
            File.GetCreationTimeUtc(file.SafeFileHandle), File.GetLastWriteTimeUtc(file.SafeFileHandle), cloudOnly, step, turn, number, CopyStage.Writing);
        try { _vault.Begin(copy, now); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            try { _vault.Delete(copy); } // the photo has not been touched
            catch (Exception x) when (x is IOException or UnauthorizedAccessException) { }
            return new(PhotoOutcome.Fail, PhotoWhy.WriteFailed);
        }
        begun = copy;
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
                SetTimes(file, copy);
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return new(PhotoOutcome.Broken); }
            begun = copy with { Expected = hash, Restored = true };
            return new(PhotoOutcome.Fail, PhotoWhy.WriteFailed, Wrote: true);
        }
        _step?.Invoke(PhotoStep.Verified);
        try { SetTimes(file, copy); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { } // the photo is right; only its date is new
        _step?.Invoke(PhotoStep.TimesSet);
        return new(PhotoOutcome.Done, Wrote: true, Undone: undone);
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

    private static void SetTimes(FileStream file, PhotoCopy copy)
    {
        File.SetCreationTimeUtc(file.SafeFileHandle, copy.CreatedUtc);
        File.SetLastWriteTimeUtc(file.SafeFileHandle, copy.WrittenUtc);
    }

    // ---- after the program or the PC went off in the middle ----

    /// <summary>
    /// Settles every write that began: a complete one is kept, a half one becomes the first file again. A file that is neither
    /// was changed by somebody else since; it is left alone and the copy is held for a person. A photo that cannot be found is
    /// looked for again for a while first.
    /// </summary>
    /// <returns>How many were settled and newly held, and false in Clear while one cannot be settled yet (then nothing new may be written).</returns>
    public (int Settled, int Held, bool Clear) Recover(string? home)
    {
        int settled = 0, held = 0;
        foreach (var copy in _vault.Copies(CopyStage.Writing))
        {
            if (home == null || _files.Find(home) is not (PcLookup.Ok, PcItemKind.Folder, { } top)) return (settled, held, false);
            if (!Inside(top, copy.Path!)) { Hold(copy); held++; continue; }
            if (FindAgain(copy.Path!) is not { } path)
            {
                if (!StillMissing(copy)) return (settled, held, false);
                Hold(copy);
                held++;
                continue;
            }
            try
            {
                var hash = PutBack(copy, path, Put.WhenHalf);
                // right in Windows' memory and wrong on the disk: written again from the copy, a few times, then a person is asked
                for (var n = 0; hash != null && _disk(path) != hash; n++) hash = n < RewriteTries ? PutBack(copy, path, Put.Always) : null;
                if (hash == null) { Hold(copy); held++; continue; }
                _vault.Put(copy with { Expected = hash, Stage = CopyStage.Waiting, MissingSince = null, Restored = true });
                settled++;
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return (settled, held, false); }
        }
        return (settled, held, true);
    }

    private static bool Inside(string top, string path) =>
        path.StartsWith(top.TrimEnd('\\', '/') + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase);

    private void Hold(PhotoCopy copy) => _vault.Put(copy with { Stage = CopyStage.Held });

    /// <summary>True when it has been missing long enough to ask a person. The first time is written down.</summary>
    private bool StillMissing(PhotoCopy copy)
    {
        if (copy.MissingSince is { } since && since <= _now()) return _now() - since > Patience;
        _vault.Put(copy with { MissingSince = _now() });
        return false;
    }

    /// <summary>When the first file is written back: only over a half-written one, also over a complete write, or also over itself.</summary>
    private enum Put { WhenHalf, AlsoWhenWhole, Always }

    /// <summary>
    /// The hash the file has afterwards: After or Before, or null when it is somebody else's and was not touched.
    /// </summary>
    private string? PutBack(PhotoCopy copy, string path, Put when)
    {
        using var file = new FileStream(path, FileMode.Open, FileAccess.ReadWrite, FileShare.None, 0);
        var now = file.Length <= MaxPhotoBytes + Chunk ? ReadAll(file) : Array.Empty<byte>();
        var hash = PhotoVault.Hash(now);
        if ((hash == copy.Before && when != Put.Always) || (hash == copy.After && when == Put.WhenHalf)) { SetTimes(file, copy); return hash; }
        if (_vault.Original(copy) is not { } original) return null;
        if (hash != copy.After && hash != copy.Before && (JpegExif.Replace(original, copy.NewPart) is not { } made || !IsHalfWritten(now, original, made))) return null;
        Overwrite(file, original, 0);
        if (PhotoVault.Hash(ReadAll(file)) != copy.Before) throw new IOException("not put back");
        SetTimes(file, copy);
        return copy.Before;
    }

    private string? FindAgain(string path) => _files.Find(path) is (PcLookup.Ok, PcItemKind.File, { } full) ? full : null;

    // ---- after the write: the upload ----

    /// <summary>
    /// Looks at the photos that wait for OneDrive. One that is uploaded is read once more from the disk: right = its copy has
    /// done its work (deleted in the turn for all, kept for a person in the smaller turns), anything else = held for a person.
    /// </summary>
    public (IReadOnlyList<PhotoCopy> Uploaded, IReadOnlyList<PhotoCopy> Held, int Freed) LookAtUploads()
    {
        var uploaded = new List<PhotoCopy>();
        var held = new List<PhotoCopy>();
        var freed = 0;
        foreach (var photo in _vault.Copies(CopyStage.Waiting).GroupBy(c => c.Path!, StringComparer.OrdinalIgnoreCase))
        {
            var copies = photo.ToList(); // in the order they were written: the first holds the oldest version, the last says what the file must be
            var last = copies[^1];
            try
            {
                if (!File.Exists(photo.Key))
                {
                    if (!StillMissing(last)) continue;
                    HoldOldest(copies, held);
                    continue;
                }
                if (last.MissingSince != null) { last = last with { MissingSince = null }; _vault.Put(last); copies[^1] = last; }
                if (_pc.IsUploaded(photo.Key) != true) continue;
                if (_disk(photo.Key) != last.Expected) { HoldOldest(copies, held); continue; }
                if (copies.Any(c => c.CloudOnly)) { _pc.FreeUpSpace(photo.Key); freed++; }
                foreach (var c in copies)
                {
                    if (c.Step == 0 && !c.Restored) _vault.Delete(c);
                    else _vault.Put(c with { Stage = CopyStage.Kept, MissingSince = null });
                    uploaded.Add(c);
                }
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { } // looked at again next time
        }
        return (uploaded, held, freed);
    }

    private void HoldOldest(List<PhotoCopy> copies, List<PhotoCopy> held)
    {
        foreach (var c in copies.Skip(1)) _vault.Put(c with { Stage = CopyStage.Kept });
        Hold(copies[0]);
        held.Add(copies[0]);
    }

    // ---- a person decides about a held copy ----

    /// <summary>
    /// Gives the first file back. Into the photo itself only when its bytes are still ours (or half ours); otherwise as a new
    /// file next to it, so nothing anybody else saved is lost.
    /// </summary>
    public (PhotoReturn How, string? Path) GiveBack(PhotoCopy copy)
    {
        try
        {
            var home = _pc.Home() is { } h && _files.Find(h) is (PcLookup.Ok, PcItemKind.Folder, { } top) ? top : null;
            var known = home != null && copy.Path != null && Inside(home, copy.Path);
            if (known && FindAgain(copy.Path!) is { } path && PutBack(copy, path, Put.AlsoWhenWhole) is { } hash)
            {
                if (hash != copy.Before || _disk(path) != hash) return (PhotoReturn.NotNow, null);
                _vault.Put(copy with { Stage = CopyStage.Reviewed });
                return (PhotoReturn.InPlace, path);
            }
            if (_vault.Original(copy) is not { } original) return (PhotoReturn.NoCopy, null);
            var folder = known ? Path.GetDirectoryName(copy.Path)! : null;
            if (folder == null || _files.Find(folder) is not (PcLookup.Ok, PcItemKind.Folder, _)) folder = null;
            Directory.CreateDirectory(folder ?? _vault.ReturnedFolder);
            var name = copy.Path == null ? "사진" : Path.GetFileNameWithoutExtension(copy.Path);
            var end = copy.Path == null ? ".jpg" : Path.GetExtension(copy.Path);
            for (var n = 1; ; n++)
            {
                var to = Path.Combine(folder ?? _vault.ReturnedFolder, $"{name} (처음 사진{(n == 1 ? "" : " " + n)}){end}");
                if (File.Exists(to)) continue;
                var whole = false;
                var file = new FileStream(to, FileMode.CreateNew, FileAccess.Write, FileShare.None); // ours from here on: nobody had this name
                try
                {
                    using (file)
                    {
                        file.Write(original, 0, original.Length / 2);
                        _step?.Invoke(PhotoStep.GivingBack);
                        file.Write(original, original.Length / 2, original.Length - original.Length / 2);
                        file.Flush(true);
                    }
                    whole = _disk(to) == copy.Before;
                }
                finally { if (!whole) File.Delete(to); } // a full disk leaves no cut photo behind
                if (!whole) return (PhotoReturn.NotNow, null);
                _vault.Put(copy with { Stage = CopyStage.Reviewed });
                return (folder == null ? PhotoReturn.InReturnedFolder : PhotoReturn.NextToIt, to);
            }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return (PhotoReturn.NotNow, null); }
    }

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
