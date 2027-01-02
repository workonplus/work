using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Win32.SafeHandles;

namespace BasketDrop;

public enum CopyStage
{
    /// <summary>The photo may be half written. Nothing else is written before this is settled.</summary>
    Writing,
    /// <summary>Written and read again; waiting until OneDrive has it.</summary>
    Waiting,
    /// <summary>Uploaded and right. The copy stays until a person presses [사본 지우기].</summary>
    Kept,
    /// <summary>The photo is not what was written here, or cannot be found. A person decides.</summary>
    Held,
    /// <summary>A person decided; stays until [사본 지우기].</summary>
    Reviewed,
    /// <summary>Being deleted on purpose.</summary>
    Deleting,
}

/// <summary>One write of one photo. Next to it lies the whole photo as it was before (<c>.old</c>).</summary>
/// <param name="Id">File name of the record and its copy: never used twice, so a later write never replaces an earlier copy.</param>
/// <param name="Path">Null when the record could not be read and only the copy is left.</param>
/// <param name="Before">SHA-256 of the copy.</param>
/// <param name="After">SHA-256 the photo must have when the write is complete.</param>
/// <param name="Expected">What it must be once uploaded: After, or Before when it was put back.</param>
/// <param name="NewPart">The Exif part that was written.</param>
/// <param name="CloudOnly">The photo was only in the cloud before, so its space is given back after the upload.</param>
/// <param name="Step">The size of the turn it was written in (0 = all).</param>
/// <param name="Restored">The write was broken off or failed and was settled from this copy: it stays until a person deletes it, whatever the turn.</param>
public sealed record PhotoCopy(string Id, string? Path, string Before, string After, string Expected, byte[] NewPart,
    DateTime CreatedUtc, DateTime WrittenUtc, bool CloudOnly, int Step, Guid Turn, long Number, CopyStage Stage, DateTimeOffset? MissingSince = null, bool Restored = false);

/// <summary>What is needed to make a photo exactly the first file again. Kept after the write, for [되돌리기].</summary>
/// <param name="Before">SHA-256 of the first file.</param>
/// <param name="Afters">SHA-256 of every version this program made from it.</param>
/// <param name="Part">The first file's Exif part (empty = it had none).</param>
/// <param name="Placed">The places written here, as hashes: tells our own place from one the camera or another program wrote.</param>
/// <param name="Mixed">The first file already had a place written here (another program saved the photo in between), so going back takes the place out instead.</param>
public sealed record PhotoKeep(string Before, IReadOnlyList<string> Afters, byte[] Part, IReadOnlyList<string> Placed, bool Mixed);

/// <summary>A record for going back cannot be read. Nothing is written without one, so the worker stops and says so.</summary>
public sealed class PhotoRecordException : Exception { }

/// <summary>
/// The safety copies of '사진 위치 적기' (docs/design/photo-location.md 3절, 6·7번), in this app's own folder on this PC.
/// Everything is pushed to the disk before the photo is touched. A copy is only ever deleted on purpose: after the photo was
/// uploaded and read again from the disk, and for the first turns only when a person presses the button.
/// </summary>
public sealed class PhotoVault
{
    private const int AftersKept = 20;
    private readonly string _copies, _keep;
    private readonly object _gate = new();
    private Dictionary<string, PhotoCopy>? _all;

    public PhotoVault(string root)
    {
        _copies = Path.Combine(root, "copies");
        _keep = Path.Combine(root, "keep");
        ReturnedFolder = Path.Combine(root, "returned");
    }

    /// <summary>Where a copy is put when the photo's own folder is not known any more.</summary>
    public string ReturnedFolder { get; }

    public static string Hash(ReadOnlySpan<byte> bytes) => Convert.ToHexString(SHA256.HashData(bytes));

    public static string KeyOf(string item) => Hash(Encoding.UTF8.GetBytes(item))[..40];

    // ---- to the disk and from the disk, not only to and from memory ----

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool MoveFileExW(string from, string to, uint flags);

    /// <summary>
    /// Written next to its place, pushed to the disk, renamed, and the rename pushed to the disk too: when this returns, a
    /// power cut can no longer take the name away.
    /// </summary>
    private static void Save(string path, byte[] bytes)
    {
        WriteTemp(path, bytes);
        Rename(path);
    }

    private static void WriteTemp(string path, byte[] bytes)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        using var f = new FileStream(path + ".tmp", FileMode.Create, FileAccess.Write, FileShare.None);
        f.Write(bytes);
        f.Flush(true);
    }

    private static void Rename(string path)
    {
        if (OperatingSystem.IsWindows())
        {
            const uint replace = 1, writeThrough = 8;
            if (!MoveFileExW(path + ".tmp", path, replace | writeThrough)) throw new IOException("rename", Marshal.GetHRForLastWin32Error());
        }
        else File.Move(path + ".tmp", path, true);
        using var f = new FileStream(path, FileMode.Open, FileAccess.Write, FileShare.Read); // the same file by its new name
        f.Flush(true);
    }

    /// <summary>SHA-256 of the file as the disk has it: Windows' memory of the file is passed by (FILE_FLAG_NO_BUFFERING).</summary>
    public static unsafe string HashFromDisk(string path)
    {
        const int piece = 1024 * 1024, border = 4096;
        using var file = File.OpenHandle(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, (FileOptions)0x20000000);
        using var sha = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        var memory = NativeMemory.AlignedAlloc(piece, border);
        try
        {
            var span = new Span<byte>(memory, piece);
            for (long at = 0, length = RandomAccess.GetLength(file); at < length;)
            {
                var n = RandomAccess.Read(file, span, at);
                if (n <= 0) throw new IOException("short read");
                sha.AppendData(span[..n]);
                at += n;
                if (at < length && n % border != 0) throw new IOException("short read");
            }
        }
        finally { NativeMemory.AlignedFree(memory); }
        return Convert.ToHexString(sha.GetHashAndReset());
    }

    // ---- records for going back ----

    private string KeepFile(string key) => Path.Combine(_keep, key[..2], key + ".json");

    private static bool IsHash(string? s) => s is { Length: 64 } && s.All(char.IsAsciiHexDigitUpper);

    public PhotoKeep? Kept(string key)
    {
        byte[] bytes;
        try { bytes = File.ReadAllBytes(KeepFile(key)); }
        catch (Exception e) when (e is FileNotFoundException or DirectoryNotFoundException) { return null; }
        try
        {
            var keep = JsonSerializer.Deserialize<PhotoKeep>(bytes);
            if (keep != null && IsHash(keep.Before) && keep.Part != null && keep.Afters != null && keep.Afters.All(IsHash) && keep.Placed != null && keep.Placed.All(IsHash)) return keep;
        }
        catch (JsonException) { }
        throw new PhotoRecordException();
    }

    /// <summary>A record of another first file is not replaced; it gets a number behind its name and stays.</summary>
    public void SaveKeep(string key, PhotoKeep keep, PhotoKeep? before)
    {
        var file = KeepFile(key);
        if (before != null && before.Before != keep.Before)
        {
            var n = 1;
            while (File.Exists($"{file}.{n}")) n++;
            File.Copy(file, $"{file}.{n}");
        }
        Save(file, JsonSerializer.SerializeToUtf8Bytes(keep with { Afters = Newest(keep.Afters), Placed = Newest(keep.Placed) }));
    }

    /// <summary>Each only once, at the place where it came last: what counts now is never pushed out by what was tried before.</summary>
    private static List<string> Newest(IReadOnlyList<string> all) => all.Reverse().Distinct().Take(AftersKept).Reverse().ToList();

    // ---- copies ----

    private string RecordFile(string id) => Path.Combine(_copies, id + ".json");
    private string OldFile(string id) => Path.Combine(_copies, id + ".old");

    private static PhotoCopy? ReadRecord(string file, string id)
    {
        try
        {
            var c = JsonSerializer.Deserialize<PhotoCopy>(File.ReadAllBytes(file));
            return c != null && c.Id == id && IsHash(c.Before) && IsHash(c.After) && IsHash(c.Expected) && c.NewPart != null && Enum.IsDefined(c.Stage)
                && (c.Path != null || c.Stage is CopyStage.Held or CopyStage.Reviewed or CopyStage.Deleting) ? c : null;
        }
        catch (Exception e) when (e is JsonException or FileNotFoundException) { return null; }
    }

    /// <summary>
    /// Reads the folder once. A record whose last rename did not reach the disk is read from its ".tmp"; a copy without any
    /// readable record is never thrown away: it is held for a person.
    /// </summary>
    private Dictionary<string, PhotoCopy> Load()
    {
        if (_all != null) return _all;
        var all = new Dictionary<string, PhotoCopy>();
        var ids = Directory.Exists(_copies) ? Directory.GetFiles(_copies).Select(f => Path.GetFileName(f).Split('.')[0]).Distinct().ToList() : new();
        foreach (var id in ids)
        {
            var c = ReadRecord(RecordFile(id), id) ?? ReadRecord(RecordFile(id) + ".tmp", id);
            if (c == null)
            {
                var old = File.Exists(OldFile(id)) ? OldFile(id) : OldFile(id) + ".tmp";
                var hash = File.Exists(old) ? Hash(File.ReadAllBytes(old)) : Hash(default);
                c = new PhotoCopy(id, null, hash, hash, hash, Array.Empty<byte>(), default, default, false, 1, Guid.Empty, 0, CopyStage.Held);
                Save(RecordFile(id), JsonSerializer.SerializeToUtf8Bytes(c));
            }
            all[id] = c;
        }
        _all = all;
        foreach (var c in all.Values.Where(c => c.Stage == CopyStage.Deleting).ToList()) Delete(c);
        return all;
    }

    public IReadOnlyList<PhotoCopy> Copies(params CopyStage[] stages)
    {
        lock (_gate) return Load().Values.Where(c => stages.Contains(c.Stage)).OrderBy(c => c.Number).ToList();
    }

    /// <summary>For the menu: what is known without reading the disk.</summary>
    public int Count(params CopyStage[] stages)
    {
        lock (_gate) return _all?.Values.Count(c => stages.Contains(c.Stage)) ?? 0;
    }

    public long NextNumber()
    {
        lock (_gate) return Load().Values.Select(c => c.Number).DefaultIfEmpty(0).Max() + 1;
    }

    /// <summary>
    /// The record (not yet under its name), the whole first file, read back from the disk and compared, then the record's name.
    /// Only after this may the photo be written. Wherever the power goes, the record or its ".tmp" says which photo it was.
    /// </summary>
    public void Begin(PhotoCopy copy, byte[] original)
    {
        lock (_gate)
        {
            var all = Load();
            if (all.ContainsKey(copy.Id) || File.Exists(OldFile(copy.Id))) throw new IOException("copy exists");
            WriteTemp(RecordFile(copy.Id), JsonSerializer.SerializeToUtf8Bytes(copy));
            all[copy.Id] = copy;
            Save(OldFile(copy.Id), original);
            if (HashFromDisk(OldFile(copy.Id)) != copy.Before) throw new IOException("backup differs");
            Rename(RecordFile(copy.Id));
        }
    }

    public void Put(PhotoCopy copy)
    {
        lock (_gate)
        {
            Save(RecordFile(copy.Id), JsonSerializer.SerializeToUtf8Bytes(copy));
            Load()[copy.Id] = copy;
        }
    }

    /// <summary>The whole first file, or null when the copy is not exactly that any more.</summary>
    public byte[]? Original(PhotoCopy copy)
    {
        foreach (var file in new[] { OldFile(copy.Id), OldFile(copy.Id) + ".tmp" })
        {
            try
            {
                var bytes = File.ReadAllBytes(file);
                if (bytes.Length > 0 && Hash(bytes) == copy.Before) return bytes;
            }
            catch (Exception e) when (e is FileNotFoundException or DirectoryNotFoundException) { }
        }
        return null;
    }

    /// <summary>On purpose only. The record says so first and goes last, so a copy never stands alone.</summary>
    public void Delete(PhotoCopy copy)
    {
        lock (_gate)
        {
            if (copy.Stage != CopyStage.Deleting) Put(copy with { Stage = CopyStage.Deleting });
            foreach (var file in new[] { OldFile(copy.Id), OldFile(copy.Id) + ".tmp", RecordFile(copy.Id) + ".tmp", RecordFile(copy.Id) }) File.Delete(file);
            Load().Remove(copy.Id);
        }
    }
}
