using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace BasketDrop;

/// <summary>A write that has begun. While this file exists the photo may be half written and <c>.old</c> holds the whole first file.</summary>
/// <param name="Before">SHA-256 of the file before the write.</param>
/// <param name="After">SHA-256 it must have after the write.</param>
/// <param name="Start">Where the replaced part begins; <paramref name="OldLength"/> bytes there became <paramref name="NewPart"/>.</param>
/// <param name="CloudOnly">The photo was only in the cloud before, so its space is given back later.</param>
public sealed record PhotoJournal(string Key, string Path, string Before, string After, int Start, int OldLength, byte[] NewPart,
    DateTime CreatedUtc, DateTime WrittenUtc, bool CloudOnly);

/// <summary>What is needed to make a photo exactly the first file again. Kept after the write, for [되돌리기].</summary>
/// <param name="Before">SHA-256 of the first file; null when the first file is not known (then only the place can be taken out).</param>
/// <param name="Afters">SHA-256 of every version this program made from it.</param>
public sealed record PhotoKeep(string? Before, IReadOnlyList<string> Afters, int Start, byte[] Part);

/// <summary>
/// The safety copies of '사진 위치 적기' (docs/design/photo-location.md 3절, 6·7번), in this app's own folder on this PC.
/// Everything is pushed to the disk before the photo is touched. File names are hashes; the photo's path is only inside the
/// journal of a write that has not finished.
/// </summary>
public sealed class PhotoVault
{
    private const int AftersKept = 20;
    private readonly string _work, _keep, _held;

    public PhotoVault(string root)
    {
        _work = Path.Combine(root, "work");
        _keep = Path.Combine(root, "keep");
        _held = Path.Combine(root, "held");
    }

    public static string Hash(byte[] bytes) => Convert.ToHexString(SHA256.HashData(bytes));

    public static string KeyOf(string item) => Hash(Encoding.UTF8.GetBytes(item))[..40];

    /// <summary>Written next to its place, pushed to the disk, then renamed: the name never stands for a half-written file.</summary>
    private static void Save(string path, byte[] bytes)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        var tmp = path + ".tmp";
        using (var f = new FileStream(tmp, FileMode.Create, FileAccess.Write, FileShare.None))
        {
            f.Write(bytes);
            f.Flush(true);
        }
        File.Move(tmp, path, true);
    }

    private static T? Load<T>(string path) where T : class
    {
        try { return JsonSerializer.Deserialize<T>(File.ReadAllBytes(path)); }
        catch (Exception e) when (e is JsonException or FileNotFoundException or DirectoryNotFoundException) { return null; }
    }

    private string KeepFile(string key) => Path.Combine(_keep, key[..2], key + ".json");

    public PhotoKeep? Kept(string key) => Load<PhotoKeep>(KeepFile(key));

    public void SaveKeep(string key, PhotoKeep keep) =>
        Save(KeepFile(key), JsonSerializer.SerializeToUtf8Bytes(keep with { Afters = keep.Afters.TakeLast(AftersKept).ToList() }));

    /// <summary>The whole first file, read back and compared, then the journal. Only after this may the photo be written.</summary>
    public void Begin(PhotoJournal journal, byte[] original)
    {
        var old = Path.Combine(_work, journal.Key + ".old");
        Save(old, original);
        if (Hash(File.ReadAllBytes(old)) != journal.Before) throw new IOException("backup differs");
        Save(Path.Combine(_work, journal.Key + ".json"), JsonSerializer.SerializeToUtf8Bytes(journal));
    }

    /// <summary>The journal goes first, so a journal never exists without its copy.</summary>
    public void Finish(string key)
    {
        File.Delete(Path.Combine(_work, key + ".json"));
        File.Delete(Path.Combine(_work, key + ".old"));
    }

    /// <summary>Writes that began and did not finish. Copies without a journal belong to a photo that was never touched.</summary>
    public IReadOnlyList<(string Key, PhotoJournal? Journal, byte[]? Original)> Unfinished()
    {
        if (!Directory.Exists(_work)) return Array.Empty<(string, PhotoJournal?, byte[]?)>();
        var found = new List<(string, PhotoJournal?, byte[]?)>();
        foreach (var file in Directory.GetFiles(_work, "*.json"))
        {
            var key = Path.GetFileNameWithoutExtension(file);
            var journal = Load<PhotoJournal>(file);
            var old = Path.Combine(_work, key + ".old");
            var original = File.Exists(old) ? File.ReadAllBytes(old) : null;
            if (journal != null && (journal.Key != key || original == null || Hash(original) != journal.Before)) journal = null;
            found.Add((key, journal, original));
        }
        foreach (var file in Directory.GetFiles(_work))
            if (!file.EndsWith(".json", StringComparison.Ordinal) && !File.Exists(Path.ChangeExtension(file.Replace(".tmp", ""), ".json"))) File.Delete(file);
        return found;
    }

    /// <summary>A photo somebody else changed meanwhile, or that is gone: nothing is written over it and the copy is kept for a person.</summary>
    public void Hold(string key)
    {
        Directory.CreateDirectory(_held);
        foreach (var end in new[] { ".old", ".json" })
        {
            var from = Path.Combine(_work, key + end);
            if (File.Exists(from)) File.Move(from, Path.Combine(_held, key + end), true);
        }
    }

    public int HeldCount => Directory.Exists(_held) ? Directory.GetFiles(_held, "*.old").Length : 0;
}
