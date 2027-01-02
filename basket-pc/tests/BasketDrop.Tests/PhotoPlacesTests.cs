using System.Security.Cryptography;
using System.Text;
using Microsoft.Win32.SafeHandles;
using Xunit;

namespace BasketDrop.Tests;

/// <summary>The plug is pulled: nothing in the program may catch this.</summary>
public sealed class PlugPulled : Exception { }

/// <summary>"C:\Cloud" is a folder of the test. Names are checked by the real rules, the disk is real.</summary>
public sealed class CloudFolder : IPcFiles, IOneDrivePc
{
    public const string HomePath = @"C:\Cloud";
    private readonly string _real;
    public CloudFolder(string real) { _real = real; Directory.CreateDirectory(real); }

    public HashSet<string> Blocked { get; } = new(); // stands for links and hidden folders; the real ones are in PhotoPlacesOnWindowsTests
    public HashSet<string> CloudOnly { get; } = new();
    public HashSet<string> NotUploaded { get; } = new();
    public List<string> Freed { get; } = new();
    public bool OneDriveRuns { get; set; } = true;
    public bool HomeKnown { get; set; } = true;
    public long Free { get; set; } = 500L * 1024 * 1024 * 1024;
    public int NamesOfFile { get; set; } = 1;
    public List<string> Asked { get; } = new();

    public IReadOnlyList<PcDrive> Drives() => Array.Empty<PcDrive>();
    public PcListing List(string? path) => throw new NotSupportedException();

    public (PcLookup Result, PcItemKind Kind, string? FullPath) Find(string? path)
    {
        Asked.Add(path ?? "");
        string real;
        if (path != null && path.StartsWith(_real, StringComparison.Ordinal)) real = path;
        else
        {
            var segs = PcPath.Parse(path);
            if (segs == null) return (PcLookup.BadPath, PcItemKind.None, null);
            Assert.Equal(new[] { "C:", "Cloud" }, segs.Take(2)); // never looks anywhere else
            real = Path.Combine(segs.Skip(2).Prepend(_real).ToArray());
        }
        if (Blocked.Any(b => real.Contains(b, StringComparison.Ordinal))) return (PcLookup.Blocked, PcItemKind.None, null);
        return Directory.Exists(real) ? (PcLookup.Ok, PcItemKind.Folder, real) : File.Exists(real) ? (PcLookup.Ok, PcItemKind.File, real) : (PcLookup.NotFound, PcItemKind.None, null);
    }

    public string? Home() => HomeKnown ? HomePath : null;
    public bool IsCloudOnly(string path) => CloudOnly.Contains(Path.GetFileName(path));
    public bool? IsUploaded(string path) => OneDriveRuns ? !NotUploaded.Contains(Path.GetFileName(path)) : null;
    public void FreeUpSpace(string path) => Freed.Add(Path.GetFileName(path));
    public long FreeBytes(string path) => Free;
    public int Names(SafeFileHandle file) => NamesOfFile;
}

public sealed class KeptLog : ILog
{
    public List<(LogCode Code, int Count)> Lines { get; } = new();
    public void Write(LogCode code, int count = 0) { lock (Lines) Lines.Add((code, count)); }
}

/// <summary>The server's list and its answers, in memory.</summary>
public sealed class FakePhotoApi : IPhotoPlacesApi
{
    public string Root { get; set; } = "";
    public bool FolderChosen { get; set; } = true;
    public List<PhotoTodo> Waiting { get; } = new();
    public List<(string Item, string? Why)> Reports { get; } = new();
    public List<int> Limits { get; } = new();
    public HashSet<Guid> Devices { get; } = new();
    public ApiOutcome Todo { get; set; } = ApiOutcome.Ok;
    public ApiOutcome Report { get; set; } = ApiOutcome.Ok;

    public List<string?> Folders { get; } = new();
    /// <summary>Photos that were lent or marked by the server.</summary>
    public HashSet<string> Lent { get; } = new();

    public Task<(ApiOutcome Outcome, PhotoTodoList? List)> TodoAsync(string token, Guid device, int limit, string? folder, CancellationToken ct)
    {
        Folders.Add(folder);
        Limits.Add(limit);
        Devices.Add(device);
        Assert.True(limit is >= 1 and <= 20);
        return Task.FromResult(Todo == ApiOutcome.Ok ? (Todo, Lend(Waiting.Where(w => folder == null || (w.Folders.Count > 0 && w.Folders[^1] == folder)).Take(limit).ToList())) : (Todo, (PhotoTodoList?)null));
    }

    private PhotoTodoList Lend(List<PhotoTodo> rows)
    {
        Lent.UnionWith(rows.Select(r => r.Item));
        return new PhotoTodoList(FolderChosen, Root, rows);
    }

    public Task<ApiOutcome> ReportAsync(string token, Guid device, PhotoTodo row, string? why, CancellationToken ct)
    {
        if (Report != ApiOutcome.Ok) return Task.FromResult(Report);
        Reports.Add((row.Item, why));
        Waiting.Remove(row);
        return Task.FromResult(ApiOutcome.Ok);
    }
}

public sealed class PhotoBench : IDisposable
{
    private static readonly DateTime Long = new(2020, 2, 3, 4, 5, 6, DateTimeKind.Utc);
    public TempDir Dir { get; } = new();
    public CloudFolder Cloud { get; }
    public FakePhotoApi Api { get; } = new();
    public KeptLog Log { get; } = new();
    public FixedAuth Auth { get; set; } = new(FakeJwts.Make("one"));
    public Action<PhotoStep>? Step { get; set; }
    public DateTimeOffset Now { get; set; } = new(2030, 1, 1, 0, 0, 0, TimeSpan.Zero);
    public string Own => Dir.Sub("own");
    public PhotoVault Vault => new(Own);

    public PhotoBench() { Cloud = new CloudFolder(Dir.Sub("cloud")); }

    public string PathOf(string name) => Path.Combine(Dir.Sub("cloud"), name.Replace('/', Path.DirectorySeparatorChar));

    public byte[] Put(string name, byte[] bytes)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(PathOf(name))!);
        File.WriteAllBytes(PathOf(name), bytes);
        File.SetLastWriteTimeUtc(PathOf(name), Long);
        return bytes;
    }

    public bool DateKept(string name) => File.GetLastWriteTimeUtc(PathOf(name)) == Long;

    public static PhotoTodo Row(string name, byte[] listed, (double, double)? place = null, string[]? folders = null, bool sha1 = true) =>
        new("F!" + Convert.ToHexString(Encoding.UTF8.GetBytes(name)), Guid.NewGuid().ToString(), place?.Item1, place?.Item2, folders ?? Array.Empty<string>(), name,
            listed.Length, sha1 ? Convert.ToHexString(SHA1.HashData(listed)) : null);

    /// <summary>What the disk says, when it differs from Windows' memory.</summary>
    public Func<string, string> Disk { get; set; } = PhotoVault.HashFromDisk;

    public PhotoPlaceWriter Writer() => new(Cloud, Cloud, Vault, s => Step?.Invoke(s), () => Now, p => Disk(p));

    /// <summary>As after a good test turn (and a good turn of ten): the next sizes are open.</summary>
    public PhotoBench Opened(bool ten = false)
    {
        Directory.CreateDirectory(Own);
        File.WriteAllText(Path.Combine(Own, "state.json"), System.Text.Json.JsonSerializer.Serialize(new PhotoBook
        {
            Accounts = { [""] = new PhotoMemory { TestWritten = true, TestUndone = true, TenDone = ten } },
        }));
        return this;
    }

    public IReadOnlyList<PhotoCopy> Copies(params CopyStage[] stages) => Vault.Copies(stages);

    public string[] CopyFiles() => Directory.Exists(Path.Combine(Own, "copies")) ? Directory.GetFiles(Path.Combine(Own, "copies")) : Array.Empty<string>();

    public PhotoResult Handle(PhotoTodo row, string root = "")
    {
        var w = Writer();
        return w.Handle(w.Roots(CloudFolder.HomePath, root)!, row);
    }

    public PhotoPlacesRunner Runner() => new(Api, Auth, Cloud, Cloud, Own, Log, () => Now, s => Step?.Invoke(s));

    public bool NothingUnfinished => Copies(CopyStage.Writing).Count == 0;

    /// <summary>A made-up photo with a real-size picture, so a write has several pieces.</summary>
    public static byte[] BigPhoto(string like = "II camera, no place", int picture = 400_000)
    {
        var small = ParityPhotos.Named(like);
        var rnd = new Random(5619);
        var extra = new byte[picture];
        rnd.NextBytes(extra);
        return small.AsSpan(0, small.Length - 2).ToArray().Concat(extra).Concat(small.AsSpan(small.Length - 2).ToArray()).ToArray();
    }

    public void Dispose() => Dir.Dispose();
}

/// <summary>One photo: docs/design/photo-location.md 3절, the eight steps.</summary>
public class PhotoPlaceWriterTests
{
    private static readonly (double, double) Here = (35.1, 129.04);

    [Theory]
    [InlineData("II camera, no place")]
    [InlineData("MM thumbnail, no place")]
    [InlineData("II place list without a place")]
    [InlineData("no Exif, JFIF")]
    public void Writes_the_place_and_nothing_else_and_goes_back_to_the_first_file(string kind)
    {
        using var b = new PhotoBench();
        var first = b.Put("a.jpg", PhotoBench.BigPhoto(kind));
        var r = b.Handle(PhotoBench.Row("a.jpg", first, Here));
        Assert.Equal((PhotoOutcome.Done, true, false), (r.Outcome, r.Wrote, r.Undone));
        var now = File.ReadAllBytes(b.PathOf("a.jpg"));
        Assert.Equal(JpegExif.WritePlace(first, Here, true).Bytes!, now);
        Assert.True(PhotoPlaceWriter.OnlyThePlaceDiffers(first, now, Here));
        Assert.True(b.DateKept("a.jpg"));
        Assert.True(b.NothingUnfinished);

        // another place, then out again. The server's list may still show the first size, or already the new one.
        var second = b.Handle(PhotoBench.Row("a.jpg", first, (-33.86514, 151.2099)));
        Assert.True(second.Wrote);
        Assert.Equal(JpegExif.WritePlace(first, (-33.86514, 151.2099), true).Bytes!, File.ReadAllBytes(b.PathOf("a.jpg")));
        var undone = b.Handle(PhotoBench.Row("a.jpg", File.ReadAllBytes(b.PathOf("a.jpg"))));
        Assert.Equal((PhotoOutcome.Done, true, true), (undone.Outcome, undone.Wrote, undone.Undone));
        Assert.Equal(first, File.ReadAllBytes(b.PathOf("a.jpg")));
        Assert.True(b.DateKept("a.jpg"));

        // and once more after going back, while the list still shows the version in between
        Assert.True(b.Handle(PhotoBench.Row("a.jpg", now, Here)).Wrote);
        Assert.Equal(now, File.ReadAllBytes(b.PathOf("a.jpg")));
        Assert.True(b.NothingUnfinished);
    }

    [Fact]
    public void Asked_again_for_the_same_it_writes_nothing()
    {
        using var b = new PhotoBench();
        var first = b.Put("a.jpg", ParityPhotos.Named("II camera, no place"));
        Assert.True(b.Handle(PhotoBench.Row("a.jpg", first, Here)).Wrote);
        b.Step = _ => throw new PlugPulled();
        var again = b.Handle(PhotoBench.Row("a.jpg", first, Here));
        Assert.Equal((PhotoOutcome.Done, false), (again.Outcome, again.Wrote));
        var bare = b.Put("b.jpg", ParityPhotos.Named("II camera, no place"));
        var nothing = b.Handle(PhotoBench.Row("b.jpg", bare));
        Assert.Equal((PhotoOutcome.Done, false), (nothing.Outcome, nothing.Wrote)); // no place to take out
    }

    [Fact]
    public void A_file_that_is_not_the_listed_one_is_not_touched()
    {
        using var b = new PhotoBench();
        var photo = ParityPhotos.Named("II camera, no place");
        var other = (byte[])photo.Clone();
        other[^20] ^= 1; // same size, another picture
        b.Put("a.jpg", other);
        b.Step = _ => throw new PlugPulled();
        Assert.Equal(PhotoWhy.Changed, b.Handle(PhotoBench.Row("a.jpg", photo, Here)).Why);
        Assert.Equal(PhotoWhy.Changed, b.Handle(PhotoBench.Row("a.jpg", photo.Append((byte)0).ToArray(), Here)).Why);
        // without a sha1 in the list the same size alone is not enough
        Assert.Equal(PhotoWhy.Changed, b.Handle(PhotoBench.Row("a.jpg", other, Here, sha1: false)).Why);
        Assert.Equal(other, File.ReadAllBytes(b.PathOf("a.jpg")));
    }

    [Fact]
    public void A_photo_edited_by_somebody_else_after_the_write_loses_only_the_place_on_undo()
    {
        using var b = new PhotoBench();
        var first = b.Put("a.jpg", ParityPhotos.Named("II camera, no place"));
        b.Handle(PhotoBench.Row("a.jpg", first, Here));
        var edited = File.ReadAllBytes(b.PathOf("a.jpg"));
        edited[^20] ^= 1;
        b.Put("a.jpg", edited);
        Assert.Equal(PhotoWhy.Changed, b.Handle(PhotoBench.Row("a.jpg", first)).Why); // the list does not know this file yet
        var r = b.Handle(PhotoBench.Row("a.jpg", edited));
        Assert.Equal((PhotoOutcome.Done, true, false), (r.Outcome, r.Wrote, r.Undone));
        var now = File.ReadAllBytes(b.PathOf("a.jpg"));
        Assert.Null(JpegExif.Read(now).Meta!.Lat);
        Assert.True(PhotoPlaceWriter.OnlyThePlaceDiffers(edited, now, null)); // the other program's change is still there
        // the record of the very first file is not thrown away for the newer one
        Assert.Equal(2, Directory.GetFiles(Path.Combine(b.Own, "keep"), "*", SearchOption.AllDirectories).Length);
        // a new place and out again: back to the file without a place, never to the one in between that had ours
        Assert.True(b.Handle(PhotoBench.Row("a.jpg", now, (1.5, 2.5))).Wrote);
        Assert.True(b.Handle(PhotoBench.Row("a.jpg", now)).Wrote);
        Assert.Null(JpegExif.Read(File.ReadAllBytes(b.PathOf("a.jpg"))).Meta!.Lat);
    }

    [Theory]
    [InlineData("II phone, place")]
    [InlineData("MM thumbnail, place")]
    public void A_place_nobody_here_wrote_is_never_replaced_and_never_taken_out(string kind)
    {
        using var b = new PhotoBench();
        var photo = b.Put("a.jpg", ParityPhotos.Named(kind));
        b.Step = _ => throw new PlugPulled();
        Assert.Equal(PhotoWhy.Changed, b.Handle(PhotoBench.Row("a.jpg", photo, Here)).Why);
        Assert.Equal(PhotoWhy.Changed, b.Handle(PhotoBench.Row("a.jpg", photo)).Why);
        b.Step = null;
        // also when a photo written here comes back with another place in it
        var mine = b.Put("b.jpg", ParityPhotos.Named("II camera, no place"));
        Assert.True(b.Handle(PhotoBench.Row("b.jpg", mine, Here)).Wrote);
        b.Put("b.jpg", photo);
        Assert.Equal(PhotoWhy.Changed, b.Handle(PhotoBench.Row("b.jpg", photo, Here)).Why);
        Assert.Equal(PhotoWhy.Changed, b.Handle(PhotoBench.Row("b.jpg", photo)).Why);
        Assert.Equal(photo, File.ReadAllBytes(b.PathOf("a.jpg")));
        Assert.Equal(photo, File.ReadAllBytes(b.PathOf("b.jpg")));
    }

    [Fact]
    public void A_record_for_going_back_that_cannot_be_read_stops_the_write()
    {
        using var b = new PhotoBench();
        var photo = b.Put("a.jpg", ParityPhotos.Named("II camera, no place"));
        var row = PhotoBench.Row("a.jpg", photo, Here);
        Assert.True(b.Handle(row).Wrote);
        var now = File.ReadAllBytes(b.PathOf("a.jpg"));
        var record = Directory.GetFiles(Path.Combine(b.Own, "keep"), "*.json", SearchOption.AllDirectories).Single();
        var good = File.ReadAllText(record);
        foreach (var bad in new[] { "{}", "null", "", "[1]", good[..40], good.Replace("\"Afters\":[", "\"Afters\":[null,") })
        {
            File.WriteAllText(record, bad);
            Assert.Throws<PhotoRecordException>(() => b.Handle(PhotoBench.Row("a.jpg", now, (1.5, 2.5))));
        }
        var other = System.Text.Json.JsonSerializer.Deserialize<PhotoKeep>(good)! with { Part = new byte[] { 1, 2, 3 } };
        File.WriteAllText(record, System.Text.Json.JsonSerializer.Serialize(other)); // readable, but not this photo's first part
        Assert.Throws<PhotoRecordException>(() => b.Handle(PhotoBench.Row("a.jpg", now)));
        Assert.Equal(now, File.ReadAllBytes(b.PathOf("a.jpg")));
    }

    [Theory]
    [InlineData("place in XMP", PhotoWhy.XmpLocation)]
    [InlineData("Exif full", PhotoWhy.TooBig)]
    [InlineData("broken Exif", PhotoWhy.CheckFailed)]
    [InlineData("not JPEG", PhotoWhy.NotJpeg)]
    [InlineData("cut JPEG", PhotoWhy.NotJpeg)]
    public void Photos_it_cannot_write_are_left_as_they_are(string kind, string why)
    {
        using var b = new PhotoBench();
        var photo = b.Put("a.jpg", ParityPhotos.Named(kind));
        b.Step = _ => throw new PlugPulled();
        Assert.Equal(why, b.Handle(PhotoBench.Row("a.jpg", photo, Here)).Why);
        Assert.Equal(photo, File.ReadAllBytes(b.PathOf("a.jpg")));
    }

    [Fact]
    public void Photos_with_more_pictures_are_written_whole_or_not_at_all()
    {
        using var b = new PhotoBench();
        var hdr = b.Put("hdr.jpg", JpegExifTests.TwoPictures());
        Assert.True(b.Handle(PhotoBench.Row("hdr.jpg", hdr, Here)).Wrote);
        Assert.True(b.Handle(PhotoBench.Row("hdr.jpg", hdr)).Undone);
        Assert.Equal(hdr, File.ReadAllBytes(b.PathOf("hdr.jpg")));
        b.Step = _ => throw new PlugPulled();
        foreach (var photo in new[] { JpegExifTests.TwoPictures(listFirst: true), JpegExifTests.NoteWithPreview(1) })
        {
            b.Put("x.jpg", photo);
            var r = b.Handle(PhotoBench.Row("x.jpg", photo, Here));
            Assert.Equal((PhotoWhy.CheckFailed, PhotoWhy.Preview), (r.Why, r.Shown));
            Assert.Equal(photo, File.ReadAllBytes(b.PathOf("x.jpg")));
        }
    }

    [Theory]
    [InlineData("a.png")]
    [InlineData("a.heic")]
    [InlineData("a.jpg.exe")]
    [InlineData("a")]
    public void Only_jpg_names_are_taken(string name)
    {
        using var b = new PhotoBench();
        var photo = b.Put(name, ParityPhotos.Named("II camera, no place"));
        Assert.Equal(PhotoWhy.NotJpeg, b.Handle(PhotoBench.Row(name, photo, Here)).Why);
        Assert.Equal(photo, File.ReadAllBytes(b.PathOf(name)));
    }

    [Fact]
    public void Nothing_the_server_sends_leads_out_of_the_OneDrive_folder()
    {
        using var b = new PhotoBench();
        var photo = ParityPhotos.Named("II camera, no place");
        File.WriteAllBytes(b.Dir.Sub("out.jpg"), photo);
        b.Put("in/a.jpg", photo);
        var w = b.Writer();
        var roots = w.Roots(CloudFolder.HomePath, "")!;
        foreach (var folders in new[] { new[] { ".." }, new[] { "in", "..", ".." }, new[] { "" }, new[] { "in\\.." }, new[] { "in/.." }, new[] { "C:" }, new[] { "in\\" }, new[] { "." }, new[] { "in " } })
            Assert.Equal(PhotoWhy.NoFile, w.Handle(roots, PhotoBench.Row("out.jpg", photo, Here, folders)).Why);
        foreach (var name in new[] { "..\\out.jpg", "../out.jpg", "C:\\out.jpg", "\\\\pc\\out.jpg", "out.jpg:x.jpg", "in\\a.jpg", "in/a.jpg", "*.jpg" })
            Assert.Equal(PhotoWhy.NoFile, w.Handle(roots, PhotoBench.Row(name, photo, Here)).Why);
        foreach (var root in new[] { "/..", "/in/../..", "/%2E%2E", "/in%5C..%5C..", "/in%2F..", "//", "in", "C:\\", "/../cloud" }) Assert.Null(w.Roots(CloudFolder.HomePath, root));
        foreach (var home in new[] { null, "", "C:\\", "C:", "\\\\pc\\share", "Cloud" }) Assert.Null(w.Roots(home, ""));
        b.Cloud.Blocked.Add("in");
        Assert.Equal(PhotoWhy.NoFile, w.Handle(roots, PhotoBench.Row("a.jpg", photo, Here, new[] { "in" })).Why);
        b.Cloud.Blocked.Clear();
        b.Cloud.NamesOfFile = 2; // the same file also has a name somewhere else
        Assert.Equal(PhotoWhy.NoFile, w.Handle(roots, PhotoBench.Row("a.jpg", photo, Here, new[] { "in" })).Why);
        Assert.Equal(photo, File.ReadAllBytes(b.Dir.Sub("out.jpg")));
        Assert.Equal(photo, File.ReadAllBytes(b.PathOf("in/a.jpg")));
    }

    [Fact]
    public void The_chosen_folder_is_found_with_and_without_percent_codes()
    {
        using var b = new PhotoBench();
        var photo = b.Put("사진 모음/여행/a.jpg", ParityPhotos.Named("II camera, no place"));
        foreach (var root in new[] { "/사진 모음", "/" + Uri.EscapeDataString("사진 모음") })
        {
            Assert.Equal(PhotoOutcome.Done, b.Handle(PhotoBench.Row("a.jpg", photo, Here, new[] { "여행" }), root).Outcome);
        }
        Assert.NotEqual(photo, File.ReadAllBytes(b.PathOf("사진 모음/여행/a.jpg")));
        // a folder whose real name has a percent sign
        photo = b.Put("100%25/a.jpg", ParityPhotos.Named("II camera, no place"));
        Assert.Equal(PhotoOutcome.Done, b.Handle(PhotoBench.Row("a.jpg", photo, Here), "/100%25").Outcome);
        // both readings exist and hold such a photo: it cannot be told which one is meant, so neither is written
        var both = b.Put("50%25/b.jpg", photo);
        b.Put("50%/b.jpg", photo);
        Assert.Equal(PhotoWhy.NoFile, b.Handle(PhotoBench.Row("b.jpg", both, Here), "/50%25").Why);
    }

    public static readonly PhotoStep[] Steps = { PhotoStep.Kept, PhotoStep.BackedUp, PhotoStep.Chunk, PhotoStep.Written, PhotoStep.Verified, PhotoStep.TimesSet };

    [Fact]
    public void The_plug_pulled_at_any_moment_leaves_the_first_file_or_the_finished_one()
    {
        var photo = PhotoBench.BigPhoto();
        var target = JpegExif.WritePlace(photo, Here, true).Bytes!;
        for (var undo = 0; undo < 2; undo++)
        {
            for (var at = 1; at <= 24; at++)
            {
                using var b = new PhotoBench();
                b.Put("a.jpg", photo);
                if (undo == 1) Assert.True(b.Handle(PhotoBench.Row("a.jpg", photo, Here)).Wrote);
                var (from, to) = undo == 1 ? (target, photo) : (photo, target);
                var count = 0;
                var pulled = false;
                b.Step = _ => { if (++count == at) { pulled = true; throw new PlugPulled(); } };
                var row = PhotoBench.Row("a.jpg", photo, undo == 1 ? null : Here);
                try { b.Handle(row); } catch (PlugPulled) { }
                b.Step = null;
                if (pulled)
                {
                    // the whole first version is on the disk before the first byte of the photo changes
                    if (!File.ReadAllBytes(b.PathOf("a.jpg")).SequenceEqual(from))
                        Assert.Contains(from, b.CopyFiles().Where(f => f.EndsWith(".old")).Select(File.ReadAllBytes), new SameBytes());
                }
                var (_, held, clear) = b.Writer().Recover(CloudFolder.HomePath);
                Assert.True(clear && held == 0, $"undo {undo} at {at}");
                var now = File.ReadAllBytes(b.PathOf("a.jpg"));
                Assert.True(now.SequenceEqual(from) || now.SequenceEqual(to), $"undo {undo} at {at}");
                Assert.True(b.DateKept("a.jpg"));
                Assert.True(b.NothingUnfinished);
                // and the work simply goes on
                Assert.Equal(PhotoOutcome.Done, b.Handle(row).Outcome);
                Assert.Equal(to, File.ReadAllBytes(b.PathOf("a.jpg")));
                // going back still works after any of these
                if (undo == 0) { b.Handle(PhotoBench.Row("a.jpg", photo)); Assert.Equal(photo, File.ReadAllBytes(b.PathOf("a.jpg"))); }
                if (!pulled) { Assert.True(at > 12); break; }
            }
        }
    }

    private sealed class SameBytes : IEqualityComparer<byte[]>
    {
        public bool Equals(byte[]? a, byte[]? b) => a!.AsSpan().SequenceEqual(b);
        public int GetHashCode(byte[] a) => 0;
    }

    /// <summary>Leaves the files of a write that stopped before its first byte; the test then writes what the disk may hold.</summary>
    private static (PhotoBench Bench, byte[] First, byte[] Made) Stopped(string kind = "II camera, no place")
    {
        var b = new PhotoBench();
        var first = b.Put("a.jpg", PhotoBench.BigPhoto(kind));
        b.Step = s => { if (s == PhotoStep.BackedUp) throw new PlugPulled(); };
        try { b.Handle(PhotoBench.Row("a.jpg", first, Here)); } catch (PlugPulled) { }
        b.Step = null;
        return (b, first, JpegExif.WritePlace(first, Here, true).Bytes!);
    }

    [Fact]
    public void After_a_power_cut_any_mix_of_old_new_and_empty_blocks_becomes_the_first_file()
    {
        var rnd = new Random(1);
        for (var round = 0; round < 25; round++)
        {
            var (b, first, made) = Stopped();
            using var _ = b;
            var torn = new byte[round % 2 == 0 ? made.Length : first.Length];
            for (var at = 0; at < torn.Length; at += 512)
            {
                var source = rnd.Next(3) switch { 0 => first, 1 => made, _ => Array.Empty<byte>() };
                for (var i = at; i < Math.Min(torn.Length, at + 512); i++) torn[i] = i < source.Length ? source[i] : (byte)0;
            }
            b.Put("a.jpg", torn);
            var (settled, held, clear) = b.Writer().Recover(CloudFolder.HomePath);
            Assert.Equal((1, 0, true), (settled, held, clear));
            Assert.Equal(first, File.ReadAllBytes(b.PathOf("a.jpg")));
            Assert.True(b.NothingUnfinished);
        }
    }

    private static byte[] HalfOf(byte[] first, byte[] made) => made.AsSpan(0, 65536).ToArray().Concat(first.AsSpan(65536).ToArray()).ToArray();

    [Theory]
    [InlineData(".json")]
    [InlineData(".old")]
    [InlineData(".json,.old")]
    public void A_rename_that_did_not_reach_the_disk_before_the_power_went_loses_nothing(string names)
    {
        var (b, first, made) = Stopped();
        using var _ = b;
        b.Put("a.jpg", HalfOf(first, made));
        foreach (var end in names.Split(','))
        {
            var file = b.CopyFiles().Single(f => f.EndsWith(end));
            File.Move(file, file + ".tmp"); // the disk never heard of the new name
        }
        var (settled, held, clear) = b.Writer().Recover(CloudFolder.HomePath);
        Assert.Equal((1, 0, true), (settled, held, clear));
        Assert.Equal(first, File.ReadAllBytes(b.PathOf("a.jpg")));
    }

    [Theory]
    [InlineData("gone")]
    [InlineData("{}")]
    [InlineData("half")]
    public void A_copy_without_a_readable_record_is_never_deleted_and_stops_everything(string record)
    {
        var (b, first, made) = Stopped();
        using var _ = b;
        b.Put("a.jpg", HalfOf(first, made));
        var file = b.CopyFiles().Single(f => f.EndsWith(".json"));
        if (record == "gone") File.Delete(file); else File.WriteAllText(file, record == "half" ? File.ReadAllText(file)[..50] : record);
        for (var start = 0; start < 2; start++)
        {
            Assert.True(b.Writer().Recover(CloudFolder.HomePath).Clear);
            var held = b.Copies(CopyStage.Held).Single();
            Assert.Null(held.Path);
            Assert.Equal(first, b.Vault.Original(held)!);
        }
        Assert.False(b.Runner().State == PhotoState.Working);
        // the person gets it back as a file of its own
        var (how, path) = b.Writer().GiveBack(b.Copies(CopyStage.Held).Single());
        Assert.Equal(PhotoReturn.InReturnedFolder, how);
        Assert.Equal(first, File.ReadAllBytes(path!));
    }

    [Fact]
    public void Recovery_never_writes_over_a_file_somebody_else_changed_and_keeps_the_copy()
    {
        var (b, first, _) = Stopped();
        using var _ = b;
        var theirs = (byte[])first.Clone();
        theirs[200_000] ^= 1;
        b.Put("a.jpg", theirs);
        Assert.Equal((0, 1, true), b.Writer().Recover(CloudFolder.HomePath));
        Assert.Equal(theirs, File.ReadAllBytes(b.PathOf("a.jpg")));
        var held = b.Copies(CopyStage.Held).Single();
        Assert.Equal(first, b.Vault.Original(held)!);
        // given back next to it: their version stays
        var (how, path) = b.Writer().GiveBack(held);
        Assert.Equal((PhotoReturn.NextToIt, b.PathOf("a (처음 사진).jpg")), (how, path));
        Assert.Equal(first, File.ReadAllBytes(path!));
        Assert.Equal(theirs, File.ReadAllBytes(b.PathOf("a.jpg")));
        Assert.Equal((0, 1), (b.Copies(CopyStage.Held).Count, b.Copies(CopyStage.Reviewed).Count));
    }

    [Fact]
    public void A_photo_that_is_gone_for_a_moment_is_looked_for_again_before_a_person_is_asked()
    {
        foreach (var comesBack in new[] { true, false })
        {
            var (b, first, made) = Stopped();
            using var _ = b;
            File.Delete(b.PathOf("a.jpg"));
            Assert.Equal((0, 0, false), b.Writer().Recover(CloudFolder.HomePath));
            b.Now += TimeSpan.FromMinutes(9);
            Assert.Equal((0, 0, false), b.Writer().Recover(CloudFolder.HomePath)); // also after a restart in between
            b.Now += TimeSpan.FromMinutes(2);
            if (comesBack) b.Put("a.jpg", HalfOf(first, made));
            Assert.Equal(comesBack ? (1, 0, true) : (0, 1, true), b.Writer().Recover(CloudFolder.HomePath));
            if (comesBack) { Assert.Equal(first, File.ReadAllBytes(b.PathOf("a.jpg"))); continue; }
            // it turns up half written after that: giving back heals the photo itself
            b.Put("a.jpg", HalfOf(first, made));
            Assert.Equal(PhotoReturn.InPlace, b.Writer().GiveBack(b.Copies(CopyStage.Held).Single()).How);
            Assert.Equal(first, File.ReadAllBytes(b.PathOf("a.jpg")));
        }
    }

    [Fact]
    public void Two_held_copies_of_one_photo_are_two_files()
    {
        using var b = new PhotoBench();
        for (var i = 0; i < 2; i++)
        {
            var photo = b.Put("a.jpg", PhotoBench.BigPhoto(picture: 300_000 + i));
            b.Step = s => { if (s == PhotoStep.BackedUp) throw new PlugPulled(); };
            try { b.Handle(PhotoBench.Row("a.jpg", photo, Here)); } catch (PlugPulled) { }
            b.Step = null;
            b.Put("a.jpg", ParityPhotos.Named("MM camera, no place"));
            Assert.Equal(1, b.Writer().Recover(CloudFolder.HomePath).Held);
        }
        Assert.Equal(new[] { 300_000, 300_001 }.Select(n => PhotoBench.BigPhoto(picture: n).Length), b.Copies(CopyStage.Held).Select(c => b.Vault.Original(c)!.Length));
    }

    [Fact]
    public void Recovery_waits_while_the_OneDrive_folder_or_the_file_cannot_be_opened()
    {
        var (b, first, made) = Stopped();
        using var _ = b;
        b.Put("a.jpg", HalfOf(first, made));
        Assert.False(b.Writer().Recover(null).Clear);
        using (new FileStream(b.PathOf("a.jpg"), FileMode.Open, FileAccess.ReadWrite, FileShare.None))
            Assert.False(b.Writer().Recover(CloudFolder.HomePath).Clear);
        Assert.False(b.NothingUnfinished);
        Assert.True(b.Writer().Recover(CloudFolder.HomePath).Clear);
        Assert.Equal(first, File.ReadAllBytes(b.PathOf("a.jpg")));
    }

    [Fact]
    public void A_damaged_copy_is_never_used()
    {
        var (b, first, made) = Stopped();
        using var _ = b;
        var torn = HalfOf(first, made);
        b.Put("a.jpg", torn);
        var copy = b.CopyFiles().Single(f => f.EndsWith(".old"));
        var bytes = File.ReadAllBytes(copy);
        bytes[9] ^= 1;
        File.WriteAllBytes(copy, bytes);
        Assert.Equal(1, b.Writer().Recover(CloudFolder.HomePath).Held);
        Assert.Equal(torn, File.ReadAllBytes(b.PathOf("a.jpg")));
        Assert.Equal(PhotoReturn.NoCopy, b.Writer().GiveBack(b.Copies(CopyStage.Held).Single()).How);
    }

    [Fact]
    public void The_copy_stays_until_the_upload_is_seen_and_the_disk_is_read_again()
    {
        using var b = new PhotoBench();
        b.Cloud.NotUploaded.Add("a.jpg");
        var first = b.Put("a.jpg", PhotoBench.BigPhoto());
        // step 0 (all): the copy goes by itself, but not before
        Assert.True(b.Handle(PhotoBench.Row("a.jpg", first, Here)).Wrote);
        Assert.Empty(b.Writer().LookAtUploads().Uploaded);
        Assert.Equal(first, b.Vault.Original(b.Copies(CopyStage.Waiting).Single())!);
        b.Cloud.NotUploaded.Clear();
        Assert.Single(b.Writer().LookAtUploads().Uploaded);
        Assert.Empty(b.CopyFiles());

        // uploaded, but the file is another one now: held
        var second = b.Put("b.jpg", PhotoBench.BigPhoto());
        Assert.True(b.Handle(PhotoBench.Row("b.jpg", second, Here)).Wrote);
        Assert.True(b.Handle(PhotoBench.Row("b.jpg", second, (1.5, 2.5))).Wrote); // written twice before the upload
        b.Put("b.jpg", ParityPhotos.Named("MM camera, no place"));
        Assert.Equal(second, b.Vault.Original(b.Writer().LookAtUploads().Held.Single())!); // the oldest version is the one to keep
    }

    [Fact]
    public void A_disk_that_gives_back_other_bytes_than_it_was_given_is_noticed_while_the_copy_is_there()
    {
        using var b = new PhotoBench();
        var first = b.Put("a.jpg", PhotoBench.BigPhoto());
        b.Step = s =>
        {
            if (s != PhotoStep.Closed) return;
            var bytes = File.ReadAllBytes(b.PathOf("a.jpg"));
            bytes[300_000] = 0; bytes[300_001] ^= 1; // right in memory a moment ago, wrong on the disk
            File.WriteAllBytes(b.PathOf("a.jpg"), bytes);
        };
        Assert.Equal(PhotoOutcome.Broken, b.Handle(PhotoBench.Row("a.jpg", first, Here)).Outcome);
        Assert.Equal(1, b.Writer().Recover(CloudFolder.HomePath).Held);
        Assert.Equal(first, b.Vault.Original(b.Copies(CopyStage.Held).Single())!);
    }

    [Fact]
    public void Right_in_memory_and_wrong_on_the_disk_is_written_again_from_the_copy_and_held_when_that_does_not_help()
    {
        foreach (var wrongTimes in new[] { 1, 3, 100 })
        {
            using var b = new PhotoBench();
            var first = b.Put("a.jpg", PhotoBench.BigPhoto());
            var asked = 0;
            b.Disk = p => asked++ < wrongTimes ? new string('0', 64) : PhotoVault.HashFromDisk(p);
            Assert.Equal(PhotoOutcome.Broken, b.Handle(PhotoBench.Row("a.jpg", first, Here)).Outcome);
            var chunks = 0;
            b.Step = s => { if (s == PhotoStep.Chunk) chunks++; };
            var (settled, held, clear) = b.Writer().Recover(CloudFolder.HomePath);
            Assert.True(clear); // never waits for ever
            Assert.Equal(wrongTimes < 100 ? (1, 0) : (0, 1), (settled, held));
            Assert.Equal(wrongTimes > 1, chunks > 0); // written again, not only looked at again
            if (wrongTimes > 1) Assert.Equal(first, File.ReadAllBytes(b.PathOf("a.jpg")));
            if (held == 1) Assert.Equal(first, b.Vault.Original(b.Copies(CopyStage.Held).Single())!);
        }
    }

    [Fact]
    public void The_copy_of_a_photo_that_had_to_be_settled_stays_for_a_person_also_in_the_turn_for_all()
    {
        // broken off half way, then put back
        var (b, first, made) = Stopped();
        using var _ = b;
        b.Put("a.jpg", HalfOf(first, made));
        Assert.Equal((1, 0, true), b.Writer().Recover(CloudFolder.HomePath));
        Assert.Equal(0, b.Copies(CopyStage.Waiting).Single().Step);
        Assert.Single(b.Writer().LookAtUploads().Uploaded);
        Assert.Equal(first, b.Vault.Original(b.Copies(CopyStage.Kept).Single())!);

        // failed and put back at once
        var second = b.Put("b.jpg", PhotoBench.BigPhoto());
        var chunks = 0;
        b.Step = s => { if (s == PhotoStep.Chunk && ++chunks == 3) throw new IOException("disk"); };
        Assert.Equal(PhotoWhy.WriteFailed, b.Handle(PhotoBench.Row("b.jpg", second, Here)).Why);
        b.Step = null;
        Assert.Single(b.Writer().LookAtUploads().Uploaded);
        Assert.Equal(2, b.Copies(CopyStage.Kept).Count);
    }

    [Fact]
    public void Failed_tries_never_push_the_present_version_out_of_the_record()
    {
        using var b = new PhotoBench();
        var first = b.Put("a.jpg", ParityPhotos.Named("II camera, no place"));
        Assert.True(b.Handle(PhotoBench.Row("a.jpg", first, Here)).Wrote);
        var now = File.ReadAllBytes(b.PathOf("a.jpg"));
        b.Step = s => { if (s == PhotoStep.Kept) throw new IOException("disk"); };
        for (var i = 0; i < 60; i++) // the same place again and again, then many others
            Assert.Equal(PhotoOutcome.Skip, b.Handle(PhotoBench.Row("a.jpg", now, (1.5 + Math.Max(0, i - 30), 2.5))).Outcome);
        b.Step = null;
        var record = b.Vault.Kept(PhotoVault.KeyOf(PhotoBench.Row("a.jpg", now).Item))!;
        Assert.Contains(PhotoVault.Hash(now), record.Afters);
        Assert.Equal(record.Afters.Count, record.Afters.Distinct().Count());
        Assert.True(record.Afters.Count <= 20 && record.Placed.Count <= 20);
        // the list still shows the first size, so only the record knows this version
        Assert.True(b.Handle(PhotoBench.Row("a.jpg", first)).Undone);
        Assert.Equal(first, File.ReadAllBytes(b.PathOf("a.jpg")));
    }

    [Fact]
    public void A_full_disk_while_giving_back_leaves_no_cut_photo_and_touches_no_other_file()
    {
        var (b, first, _) = Stopped();
        using var _ = b;
        var theirs = b.Put("a.jpg", ParityPhotos.Named("MM camera, no place"));
        var taken = b.Put("a (처음 사진).jpg", ParityPhotos.Named("II phone, place")); // somebody's own file with that name
        Assert.Equal(1, b.Writer().Recover(CloudFolder.HomePath).Held);
        var names = Directory.GetFiles(b.Dir.Sub("cloud")).Order().ToList();
        b.Step = s => { if (s == PhotoStep.GivingBack) throw new IOException("disk full"); };
        Assert.Equal(PhotoReturn.NotNow, b.Writer().GiveBack(b.Copies(CopyStage.Held).Single()).How);
        Assert.Equal(names, Directory.GetFiles(b.Dir.Sub("cloud")).Order().ToList());
        Assert.Equal(theirs, File.ReadAllBytes(b.PathOf("a.jpg")));
        Assert.Equal(taken, File.ReadAllBytes(b.PathOf("a (처음 사진).jpg")));
        b.Step = null;
        Assert.Equal(b.PathOf("a (처음 사진 2).jpg"), b.Writer().GiveBack(b.Copies(CopyStage.Held).Single()).Path);
    }

    [Fact]
    public void Written_but_the_note_about_it_failed_counts_as_written_and_is_settled_before_anything_else()
    {
        using var b = new PhotoBench();
        var first = b.Put("a.jpg", ParityPhotos.Named("II camera, no place"));
        var w = b.Writer();
        string? record = null;
        b.Step = s =>
        {
            if (s != PhotoStep.Confirmed) return;
            record = b.CopyFiles().Single(f => f.EndsWith(".json"));
            File.Delete(record);
            Directory.CreateDirectory(record); // cannot be replaced
        };
        var r = w.Handle(w.Roots(CloudFolder.HomePath, "")!, PhotoBench.Row("a.jpg", first, Here));
        Assert.Equal((PhotoOutcome.Done, true), (r.Outcome, r.Wrote));
        Assert.False(w.Recover(CloudFolder.HomePath).Clear);
        Directory.Delete(record!);
        Assert.True(w.Recover(CloudFolder.HomePath).Clear);
        Assert.True(b.NothingUnfinished);
    }

    [Fact]
    public void A_write_that_fails_half_way_is_put_back_at_once()
    {
        using var b = new PhotoBench();
        var photo = b.Put("a.jpg", PhotoBench.BigPhoto());
        var chunks = 0;
        b.Step = s => { if (s == PhotoStep.Chunk && ++chunks == 3) throw new IOException("disk"); };
        var r = b.Handle(PhotoBench.Row("a.jpg", photo, Here));
        Assert.Equal((PhotoOutcome.Fail, PhotoWhy.WriteFailed), (r.Outcome, r.Why));
        Assert.Equal(photo, File.ReadAllBytes(b.PathOf("a.jpg")));
        Assert.True(b.DateKept("a.jpg"));
        Assert.True(b.NothingUnfinished);
        // and when putting it back fails too, the copy stays until it works
        b.Step = s => { if (s == PhotoStep.Chunk && ++chunks > 5) throw new IOException("disk"); };
        Assert.Equal(PhotoOutcome.Broken, b.Handle(PhotoBench.Row("a.jpg", photo, Here)).Outcome);
        Assert.False(b.NothingUnfinished);
        b.Step = null;
        Assert.True(b.Writer().Recover(CloudFolder.HomePath).Clear);
        Assert.Equal(photo, File.ReadAllBytes(b.PathOf("a.jpg")));
    }

    [Fact]
    public void A_photo_open_in_another_program_waits_and_a_stopped_OneDrive_stops_everything()
    {
        using var b = new PhotoBench();
        var photo = b.Put("a.jpg", ParityPhotos.Named("II camera, no place"));
        using (new FileStream(b.PathOf("a.jpg"), FileMode.Open, FileAccess.ReadWrite, FileShare.None))
            Assert.Equal(PhotoOutcome.Skip, b.Handle(PhotoBench.Row("a.jpg", photo, Here)).Outcome);
        b.Cloud.OneDriveRuns = false;
        Assert.Equal(PhotoOutcome.OneDriveOff, b.Handle(PhotoBench.Row("a.jpg", photo, Here)).Outcome);
        Assert.Equal(photo, File.ReadAllBytes(b.PathOf("a.jpg")));
    }

    [Fact]
    public void The_last_check_sees_any_other_difference()
    {
        var from = ParityPhotos.Named("II thumbnail, no place");
        var made = JpegExif.WritePlace(from, Here, true).Bytes!;
        Assert.True(PhotoPlaceWriter.OnlyThePlaceDiffers(from, made, Here));
        Assert.False(PhotoPlaceWriter.OnlyThePlaceDiffers(from, made, (35.2, 129.04)));
        Assert.False(PhotoPlaceWriter.OnlyThePlaceDiffers(from, made, null));
        foreach (var word in new[] { "2026:10:01 19:00:00", "SYNTH", "Cam 1" })
        {
            var bad = (byte[])made.Clone();
            bad[bad.AsSpan().IndexOf(Encoding.ASCII.GetBytes(word))]++;
            Assert.False(PhotoPlaceWriter.OnlyThePlaceDiffers(from, bad, Here));
        }
        var picture = (byte[])made.Clone();
        picture[^5] ^= 1;
        Assert.False(PhotoPlaceWriter.OnlyThePlaceDiffers(from, picture, Here));
    }
}

/// <summary>The worker: how far it goes, when it rests, when it stops.</summary>
public class PhotoPlacesRunnerTests
{
    private static readonly (double, double) Here = (35.1, 129.04);

    private static void Add(PhotoBench b, int count, string kind = "II camera, no place", string prefix = "p", string? folder = null)
    {
        for (var i = 0; i < count; i++)
        {
            var name = $"{prefix}{i}.jpg";
            var photo = b.Put(folder == null ? name : folder + "/" + name, ParityPhotos.Named(kind));
            b.Api.Waiting.Add(PhotoBench.Row(name, photo, Here, folder == null ? null : new[] { folder }));
        }
    }

    private static async Task Run(PhotoPlacesRunner r, int rounds = 40)
    {
        for (var i = 0; i < rounds; i++) if (await r.RunOnceAsync(default) > TimeSpan.Zero) return;
    }

    private static int Changed(PhotoBench b, string folder = "") =>
        Directory.GetFiles(Path.Combine(b.Dir.Sub("cloud"), folder)).Count(f => JpegExif.Read(File.ReadAllBytes(f)).Meta?.Lat != null);

    private static (bool, bool, bool, bool) Open(PhotoPlacesRunner r) => (r.CanStart(PhotoPlacesRunner.Test), r.CanStart(10), r.CanStart(200), r.CanStart(0));

    [Fact]
    public async Task It_is_off_until_a_person_turns_it_on()
    {
        using var b = new PhotoBench();
        Add(b, 3);
        var r = b.Runner();
        Assert.Equal(PhotoState.Off, r.State);
        await Run(r);
        Assert.Empty(b.Api.Limits); // the server is not even asked
        Assert.Equal(0, Changed(b));
    }

    [Fact]
    public async Task The_test_writes_only_the_test_folder_and_opens_the_next_size_after_writing_and_going_back()
    {
        using var b = new PhotoBench();
        Add(b, 60, prefix: "real"); // thousands may already have a place on the map
        Add(b, 10, prefix: "t", folder: PhotoPlacesRunner.TestFolder);
        var firsts = Enumerable.Range(0, 10).Select(i => File.ReadAllBytes(b.PathOf($"{PhotoPlacesRunner.TestFolder}/t{i}.jpg"))).ToList();
        var r = b.Runner();
        Assert.Equal((true, false, false, false), Open(r));
        foreach (var step in new[] { 10, 200, 0, 11 }) Assert.False(r.Start(step));
        Assert.True(r.Start(PhotoPlacesRunner.Test));
        await Run(r);
        Assert.Equal((PhotoState.Finished, 10, 0), (r.State, Changed(b, PhotoPlacesRunner.TestFolder), Changed(b)));
        Assert.True(b.Api.Folders.All(f => f == PhotoPlacesRunner.TestFolder));
        Assert.Equal(10, b.Api.Lent.Count); // no real photo was borrowed or marked
        Assert.True(b.Api.Reports.All(x => x.Why == null) && b.Api.Reports.Count == 10); // and nothing was said about them
        Assert.Equal((true, false, false, false), Open(r)); // going back is not tried yet

        for (var i = 0; i < 5; i++) b.Api.Waiting.Add(PhotoBench.Row($"t{i}.jpg", File.ReadAllBytes(b.PathOf($"{PhotoPlacesRunner.TestFolder}/t{i}.jpg")), null, new[] { PhotoPlacesRunner.TestFolder }));
        Assert.True(r.Start(PhotoPlacesRunner.Test));
        await Run(r);
        Assert.Equal((PhotoState.Finished, 5), (r.State, r.Look(m => m.Turn.Undone)));
        for (var i = 0; i < 5; i++) Assert.Equal(firsts[i], File.ReadAllBytes(b.PathOf($"{PhotoPlacesRunner.TestFolder}/t{i}.jpg")));
        await Run(r);
        Assert.Equal((true, true, false, false), Open(r));
        Assert.Equal((true, true, false, false), Open(b.Runner()));
        Assert.Equal((0, 60), (Changed(b), b.Api.Waiting.Count));
    }

    [Fact]
    public async Task A_turn_stopped_and_another_begun_while_a_photo_is_written_leaves_the_first_list_at_once()
    {
        using var b = new PhotoBench().Opened(ten: true);
        Add(b, 40, prefix: "real");
        Add(b, 3, prefix: "t", folder: PhotoPlacesRunner.TestFolder);
        var r = b.Runner();
        r.Start(200);
        var seen = 0;
        b.Step = s =>
        {
            if (s != PhotoStep.Written || ++seen != 4) return;
            r.Stop();
            Assert.True(r.Start(PhotoPlacesRunner.Test));
        };
        await Run(r);
        Assert.Equal((PhotoState.Finished, 4, 3), (r.State, Changed(b), Changed(b, PhotoPlacesRunner.TestFolder)));
        Assert.Equal((3, 7), r.Look(m => (m.Turn.Written, m.Turn.Left))); // the fourth was not taken from the test's number
    }

    [Fact]
    public async Task The_photos_of_a_turn_are_named_on_this_PCs_screen_only()
    {
        using var b = new PhotoBench().Opened();
        Add(b, 12, folder: "여행");
        var r = b.Runner();
        Assert.Empty(r.TurnPhotos());
        r.Start(10);
        await Run(r);
        Assert.Equal(Enumerable.Range(0, 10).Select(i => b.PathOf($"여행/p{i}.jpg")), r.TurnPhotos());
        Assert.Equal(10, b.Runner().TurnPhotos().Count); // also after a restart
        Assert.Contains("p3.jpg   (", PhotoWords.Photos(r.TurnPhotos()));
        Assert.Equal("", PhotoWords.Photos(Array.Empty<string>()));
        r.Start(10);
        Assert.Empty(r.TurnPhotos()); // a new turn begins empty
    }

    [Fact]
    public async Task Ten_then_two_hundred_then_the_rest_each_pressed_by_a_person()
    {
        using var b = new PhotoBench().Opened();
        Add(b, 230);
        var r = b.Runner();
        Assert.True(r.Start(10));
        await Run(r);
        Assert.Equal((PhotoState.Finished, 10, 10), (r.State, Changed(b), b.Api.Reports.Count));
        await Run(r);
        Assert.Equal(10, Changed(b)); // it stays stopped

        r = b.Runner(); // also after a restart
        await Run(r);
        Assert.Equal((PhotoState.Finished, 10), (r.State, Changed(b)));
        Assert.Equal((true, true, true, false), Open(r));
        Assert.True(r.Start(200));
        Assert.Equal(0, r.Look(m => m.Turn.Handled)); // a new turn counts from zero
        await Run(r);
        await Run(r);
        Assert.Equal((210, 200), (Changed(b), r.Look(m => m.Turn.Written)));
        Assert.True(r.Start(0));
        await Run(r);
        Assert.Equal((230, true), (Changed(b), r.On)); // stays on for photos that come later
        Assert.Single(b.Api.Devices);
        // the copies of the counted turns are all there until a person deletes them; those of the last turn went after the upload
        Assert.Equal((210, 210), (b.Copies(CopyStage.Kept).Count, r.Deletable));
        Assert.Equal(210, await r.DeleteCopiesAsync(default));
        Assert.Empty(b.CopyFiles());
    }

    [Fact]
    public async Task A_turn_that_wrote_nothing_or_is_not_uploaded_yet_opens_nothing()
    {
        using var b = new PhotoBench().Opened();
        Add(b, 10, "place in XMP", "x");
        Add(b, 10);
        var r = b.Runner();
        r.Start(10);
        await Run(r);
        await Run(r);
        Assert.Equal((PhotoState.Finished, false), (r.State, r.CanStart(200)));
        for (var i = 0; i < 10; i++) b.Cloud.NotUploaded.Add($"p{i}.jpg");
        r.Start(10);
        await Run(r);
        Assert.Equal((PhotoState.Finished, 10, false), (r.State, Changed(b), r.CanStart(200)));
        Assert.Equal(TimeSpan.FromMinutes(1), await r.RunOnceAsync(default)); // looks again soon
        b.Cloud.NotUploaded.Clear();
        await Run(r);
        Assert.True(r.CanStart(200));
    }

    [Fact]
    public async Task A_photo_that_is_another_one_after_the_upload_stops_everything_until_a_person_decides()
    {
        foreach (var giveBack in new[] { true, false })
        {
            using var b = new PhotoBench().Opened();
            Add(b, 30);
            b.Cloud.NotUploaded.Add("p0.jpg");
            var r = b.Runner();
            r.Start(10);
            b.Step = s =>
            {
                if (s != PhotoStep.Kept || b.Api.Reports.Count != 3) return;
                b.Put("p0.jpg", ParityPhotos.Named("MM camera, no place"));
                b.Cloud.NotUploaded.Clear();
            };
            await Run(r);
            Assert.Equal((PhotoState.CopyHeld, 4, 1, 1), (r.State, b.Api.Reports.Count, r.Held, r.Look(m => m.Turn.Different)));
            Assert.Equal((false, false, false, false), Open(r));
            await Run(r);
            Assert.Equal(4, b.Api.Reports.Count);
            Assert.Equal((PhotoState.CopyHeld, false), (b.Runner().State, b.Runner().Start(10))); // also after a restart
            var held = (await r.HeldCopiesAsync(default)).Single();
            if (giveBack) Assert.Equal(PhotoReturn.NextToIt, (await r.GiveBackAsync(held, default)).How);
            else await r.LeaveAsync(held, default);
            Assert.Equal((PhotoState.Off, 0, true, false), (r.State, r.Held, r.CanStart(10), r.CanStart(200)));
        }
    }

    [Fact]
    public async Task The_limit_survives_a_restart_and_a_lost_answer_in_the_middle()
    {
        using var b = new PhotoBench().Opened();
        Add(b, 30);
        var r = b.Runner();
        r.Start(10);
        b.Api.Report = ApiOutcome.NotReached; // written, but the server never hears of it
        await r.RunOnceAsync(default);
        Assert.Equal((1, PhotoState.NoNetwork), (Changed(b), r.State));
        b.Api.Report = ApiOutcome.Ok;
        var steps = 0;
        b.Step = s => { if (s == PhotoStep.Written && ++steps == 4) throw new PlugPulled(); };
        await Assert.ThrowsAsync<PlugPulled>(() => Run(r));
        b.Step = null;
        r = b.Runner();
        Assert.True(r.On);
        await Run(r);
        Assert.Equal(PhotoState.Finished, r.State);
        Assert.True(Changed(b) <= 10, $"{Changed(b)}");
        Assert.True(b.Api.Reports.All(x => x.Why == null));
    }

    [Fact]
    public async Task Another_account_finds_it_off_and_has_to_begin_with_the_test()
    {
        using var b = new PhotoBench().Opened(ten: true);
        Add(b, 30);
        var r = b.Runner();
        r.Start(10);
        await Run(r);
        Assert.Equal(10, Changed(b));
        r.Start(200);
        b.Auth = new FixedAuth("h." + Convert.ToBase64String(Encoding.UTF8.GetBytes("{\"sub\":\"somebody else\"}")).TrimEnd('=') + ".s");
        r = b.Runner();
        Assert.True(r.On);
        await Run(r);
        Assert.Equal((PhotoState.AccountChanged, 10, false), (r.State, Changed(b), r.On));
        Assert.Equal((true, false, false, false), Open(r));
        // the first one comes back: still off, but what was earned is there
        b.Auth = new FixedAuth(FakeJwts.Make("one"));
        r = b.Runner();
        await Run(r);
        Assert.Equal((PhotoState.AccountChanged, 10), (r.State, Changed(b)));
        Assert.Equal((true, true, true, false), Open(r));
        // a sign-in that does not say who it is writes nothing
        r.Start(10);
        b.Auth = new FixedAuth("TOKEN");
        r = b.Runner();
        await Run(r);
        Assert.Equal((PhotoState.LoginNeeded, 10), (r.State, Changed(b)));
    }

    [Fact]
    public async Task Five_in_a_row_stop_it_but_known_kinds_do_not_count()
    {
        using var b = new PhotoBench().Opened();
        Add(b, 7, "place in XMP", "x");
        Add(b, 1, prefix: "ok");
        Add(b, 9, prefix: "gone");
        for (var i = 0; i < 9; i++) File.Delete(b.PathOf($"gone{i}.jpg"));
        var r = b.Runner();
        r.Start(10);
        await Run(r);
        Assert.Equal(PhotoState.Finished, r.State); // 7 known + 1 written + 2 missing = ten, only two in a row
        r.Start(10);
        await Run(r);
        Assert.Equal(PhotoState.FiveFailed, r.State);
        Assert.Equal(2, b.Api.Waiting.Count);
        Assert.Equal(5, r.Look(m => m.Turn.NotWritten[PhotoWhy.NoFile]));
        Assert.Contains("연달아 5장", r.Look(m => PhotoWords.State(r.State, m)));
        await Run(r);
        Assert.Equal(2, b.Api.Waiting.Count); // until a person presses again
    }

    [Fact]
    public async Task It_rests_when_space_is_low_when_uploads_pile_up_and_when_something_is_missing()
    {
        using var b = new PhotoBench().Opened(ten: true);
        Add(b, 30);
        for (var i = 0; i < 30; i++) b.Cloud.NotUploaded.Add($"p{i}.jpg");
        var r = b.Runner();
        r.Start(200);

        b.Cloud.Free = PhotoPlacesRunner.MinFreeBytes - 1;
        await r.RunOnceAsync(default);
        Assert.Equal((PhotoState.NoSpace, 0), (r.State, b.Api.Limits.Count));
        b.Cloud.Free = PhotoPlacesRunner.MinFreeBytes;

        b.Cloud.HomeKnown = false;
        await r.RunOnceAsync(default);
        Assert.Equal(PhotoState.OneDriveMissing, r.State);
        b.Cloud.HomeKnown = true;
        b.Api.Root = "/not here";
        await r.RunOnceAsync(default);
        Assert.Equal((PhotoState.OneDriveMissing, 0), (r.State, b.Api.Reports.Count)); // not "every photo is missing"
        b.Api.Root = "";
        b.Api.FolderChosen = false;
        await r.RunOnceAsync(default);
        Assert.Equal(PhotoState.NoFolderOnWeb, r.State);
        b.Api.FolderChosen = true;
        b.Api.Todo = ApiOutcome.LoginRequired;
        await r.RunOnceAsync(default);
        Assert.Equal((PhotoState.LoginNeeded, 1), (r.State, b.Auth.Rejected));
        b.Api.Todo = ApiOutcome.Ok;
        b.Cloud.OneDriveRuns = false;
        await r.RunOnceAsync(default);
        Assert.Equal((PhotoState.OneDriveOff, 0), (r.State, b.Api.Reports.Count));
        b.Cloud.OneDriveRuns = true;

        await Run(r);
        Assert.Equal((PhotoState.WaitingUpload, 21), (r.State, Changed(b))); // more than twenty are still going up
        b.Cloud.NotUploaded.Clear();
        await Run(r);
        Assert.Equal((30, 30, 0), (Changed(b), r.Look(m => m.Turn.Uploaded), r.Look(m => m.Turn.Different)));
    }

    [Fact]
    public async Task A_photo_only_in_the_cloud_gives_its_space_back_after_the_upload_and_not_before()
    {
        using var b = new PhotoBench().Opened();
        Add(b, 2);
        Add(b, 1, "place in XMP", "x");
        b.Cloud.CloudOnly.Add("p0.jpg");
        b.Cloud.CloudOnly.Add("x0.jpg");
        b.Cloud.NotUploaded.Add("p0.jpg");
        var r = b.Runner();
        r.Start(10);
        await Run(r);
        Assert.Equal(new[] { "x0.jpg" }, b.Cloud.Freed); // downloaded for nothing: given back right away
        b.Cloud.NotUploaded.Clear();
        await Run(r);
        Assert.Equal(new[] { "x0.jpg", "p0.jpg" }, b.Cloud.Freed);
        Assert.Equal((2, 2), r.Look(m => (m.Turn.Uploaded, m.Turn.Freed)));
    }

    [Fact]
    public async Task A_half_written_photo_is_settled_at_the_next_start_even_when_it_is_off_and_signed_out()
    {
        using var b = new PhotoBench().Opened();
        var photo = b.Put("a.jpg", PhotoBench.BigPhoto());
        b.Api.Waiting.Add(PhotoBench.Row("a.jpg", photo, Here));
        var r = b.Runner();
        r.Start(10);
        var chunks = 0;
        b.Step = s => { if (s == PhotoStep.Chunk && ++chunks == 3) throw new PlugPulled(); };
        await Assert.ThrowsAsync<PlugPulled>(() => r.RunOnceAsync(default));
        b.Step = null;
        Assert.NotEqual(photo, File.ReadAllBytes(b.PathOf("a.jpg")));
        r.Stop();
        b.Auth = new FixedAuth(null);
        r = b.Runner();
        await r.RunOnceAsync(default);
        Assert.Equal(photo, File.ReadAllBytes(b.PathOf("a.jpg")));
        Assert.Equal(PhotoState.Off, r.State);
        Assert.Contains((LogCode.PhotoRecovered, 0), b.Log.Lines);
    }

    [Fact]
    public async Task No_photo_is_begun_while_one_is_not_settled()
    {
        using var b = new PhotoBench().Opened();
        Add(b, 3);
        var r = b.Runner();
        r.Start(10);
        string? record = null;
        b.Step = s =>
        {
            if (s != PhotoStep.Confirmed || record != null) return;
            record = b.CopyFiles().Single(f => f.EndsWith(".json"));
            File.Delete(record);
            Directory.CreateDirectory(record);
        };
        await Run(r);
        await Run(r);
        Assert.Equal((PhotoState.Settling, 1, 1), (r.State, Changed(b), r.Look(m => m.Turn.Written)));
        Assert.Equal((b.Api.Waiting.Count, b.Api.Reports.Single().Why), (2, null)); // told as written
        Directory.Delete(record!);
        await Run(r);
        Assert.Equal(3, Changed(b));
    }

    [Fact]
    public async Task No_photo_is_begun_when_the_servers_ten_minutes_are_nearly_over_or_after_stop()
    {
        using var b = new PhotoBench().Opened();
        Add(b, 5);
        var r = b.Runner();
        r.Start(10);
        b.Step = s => { if (s == PhotoStep.Verified) b.Now += TimeSpan.FromMinutes(5); };
        await r.RunOnceAsync(default);
        Assert.Equal((2, 1), (Changed(b), b.Api.Limits.Count));
        b.Step = s => { if (s == PhotoStep.Kept) r.Stop(); };
        await Run(r);
        Assert.Equal((3, PhotoState.Off), (Changed(b), r.State)); // the one in hand is finished, no other is begun
    }

    [Fact]
    public async Task Trouble_is_shown_and_never_ends_the_worker_quietly()
    {
        using var b = new PhotoBench().Opened();
        Add(b, 2);
        var key = PhotoVault.KeyOf(b.Api.Waiting[0].Item);
        Directory.CreateDirectory(Path.Combine(b.Own, "keep", key[..2]));
        File.WriteAllText(Path.Combine(b.Own, "keep", key[..2], key + ".json"), "{}");
        var r = b.Runner();
        r.Start(10);
        using var stop = new CancellationTokenSource();
        var loop = r.RunAsync(stop.Token);
        for (var i = 0; i < 200 && r.On; i++) await Task.Delay(25);
        Assert.Equal((PhotoState.RecordBroken, false, 0), (r.State, loop.IsCompleted, Changed(b)));
        Assert.Contains("되돌리기 기록", r.Look(m => PhotoWords.State(r.State, m)));
        // anything nobody thought of stops it too
        b.Step = _ => throw new PlugPulled();
        File.Delete(Path.Combine(b.Own, "keep", key[..2], key + ".json"));
        Assert.True(r.Start(10));
        for (var i = 0; i < 200 && r.On; i++) await Task.Delay(25);
        Assert.Equal((PhotoState.Unexpected, false), (r.State, loop.IsCompleted));
        stop.Cancel();
        await loop;
    }

    [Theory]
    [InlineData("{}")]
    [InlineData("{\"Account\":null,\"Accounts\":{\"\":{\"On\":true,\"TenDone\":true}}}")]
    [InlineData("{\"Account\":\"\",\"Accounts\":{\"\":{\"On\":true,\"TwoHundredDone\":true,\"Turn\":null}},\"ToFree\":[]}")]
    [InlineData("not json")]
    public void A_broken_state_file_means_off_and_the_test_first(string text)
    {
        using var b = new PhotoBench();
        Directory.CreateDirectory(b.Own);
        File.WriteAllText(Path.Combine(b.Own, "state.json"), text);
        var r = b.Runner();
        Assert.Equal((PhotoState.Off, false), (r.State, r.On));
        Assert.Equal((true, false, false, false), Open(r));
    }

    [Fact]
    public async Task Nothing_written_to_the_log_or_the_counts_names_a_photo()
    {
        using var b = new PhotoBench().Opened();
        Add(b, 3, prefix: "비밀이름");
        var log = new FileLog(b.Dir.Sub("log.txt"));
        var r = new PhotoPlacesRunner(b.Api, b.Auth, b.Cloud, b.Cloud, b.Own, log, () => b.Now);
        r.Start(10);
        await Run(r);
        await r.DeleteCopiesAsync(default);
        var text = File.ReadAllText(b.Dir.Sub("log.txt"));
        Assert.Contains("PhotoWritten", text);
        foreach (var line in text.Split('\n', StringSplitOptions.RemoveEmptyEntries))
            Assert.True(System.Text.RegularExpressions.Regex.IsMatch(line.Trim(), @"^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d [A-Za-z]+ \d+$"), line);
        foreach (var file in Directory.GetFiles(b.Own, "*", SearchOption.AllDirectories))
        {
            var all = Path.GetFileName(file) + File.ReadAllText(file);
            foreach (var word in new[] { "비밀이름", "\\uBE44", "35.1", "129.04" }) Assert.DoesNotContain(word, all);
        }
        Assert.DoesNotContain("비밀이름", r.Look(m => PhotoWords.Result(r.State, m, r.Waiting, r.Deletable, r.Held)));
    }
}

/// <summary>The two calls to the server.</summary>
public class PhotoPlacesApiTests
{
    private const string Rev = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
    private static readonly string Good = $$"""{"on":true,"root":"/사진","rows":[["A!1","{{Rev}}",35.1,129.04,["여행"],"a.jpg",700,"{{new string('A', 40)}}"],["A!2","{{Rev}}",null,null,[],"b.jpg",701,null]]}""";

    [Fact]
    public async Task Asks_and_reports_in_the_agreed_shape()
    {
        using var server = new FakeServer(c => new Reply { Body = c.RequestLine.Contains("todo") ? Good : "1" });
        using var api = new HttpPhotoPlacesApi(server.BaseUrl, "PUBLIC-KEY");
        var device = Guid.NewGuid();
        var (outcome, list) = await api.TodoAsync("TOKEN", device, 20, null, default);
        Assert.Equal(ApiOutcome.Ok, outcome);
        Assert.Equal(("/사진", 2), (list!.Root, list.Rows.Count));
        Assert.Equal((35.1, 129.04, "a.jpg", 700L), (list.Rows[0].Lat, list.Rows[0].Lon, list.Rows[0].Name, list.Rows[0].Size));
        Assert.Null(list.Rows[1].Lat);
        Assert.Equal(ApiOutcome.Ok, await api.ReportAsync("TOKEN", device, list.Rows[0], null, default));
        Assert.Equal(ApiOutcome.Ok, await api.ReportAsync("TOKEN", device, list.Rows[1], PhotoWhy.NoFile, default));
        var sent = server.Requests.Select(q => Encoding.UTF8.GetString(q.Body)).ToList();
        Assert.StartsWith("POST /rest/v1/rpc/app_photo_user_places_todo ", server.Requests[0].RequestLine);
        Assert.StartsWith("POST /rest/v1/rpc/app_photo_user_places_report ", server.Requests[1].RequestLine);
        Assert.Equal(("Bearer TOKEN", "PUBLIC-KEY"), (server.Requests[0].Headers["Authorization"], server.Requests[0].Headers["apikey"]));
        Assert.Equal($$"""{"p_device":"{{device}}","p_limit":20}""", sent[0]);
        Assert.Equal($$"""{"p_device":"{{device}}","p_rows":[["A!1","{{Rev}}","done",null]]}""", sent[1]);
        Assert.Equal($$"""{"p_device":"{{device}}","p_rows":[["A!2","{{Rev}}","fail","no_file"]]}""", sent[2]);
    }

    [Fact]
    public async Task The_test_asks_for_one_folder_and_refuses_an_answer_with_any_other()
    {
        using var server = new FakeServer(_ => new Reply { Body = Good });
        using var api = new HttpPhotoPlacesApi(server.BaseUrl);
        var device = Guid.NewGuid();
        Assert.Equal(ApiOutcome.Rejected, (await api.TodoAsync("T", device, 10, "여행", default)).Outcome); // the second row lies elsewhere
        Assert.StartsWith("POST /rest/v1/rpc/app_photo_user_places_todo_folder ", server.Requests[0].RequestLine);
        using var sent = System.Text.Json.JsonDocument.Parse(server.Requests[0].Body);
        Assert.Equal((10, "여행", 3), (sent.RootElement.GetProperty("p_limit").GetInt32(), sent.RootElement.GetProperty("p_folder").GetString(), sent.RootElement.EnumerateObject().Count()));
        using var only = new FakeServer(_ => new Reply { Body = Good.Replace("null,null,[]", "null,null,[\"집\",\"여행\"]") });
        using var second = new HttpPhotoPlacesApi(only.BaseUrl);
        Assert.Equal(2, (await second.TodoAsync("T", device, 10, "여행", default)).List!.Rows.Count);
    }

    [Theory]
    [InlineData("35.1", "95.1")]
    [InlineData("129.04", "null")]
    [InlineData("129.04", "\"x\"")]
    [InlineData("A!1", "A!2")]
    [InlineData("A!1", "a b")]
    [InlineData("\"a.jpg\",700", "\"a.jpg\"")]
    [InlineData("700", "\"700\"")]
    [InlineData("[\"여행\"]", "[1]")]
    [InlineData("AAAAAAAA\"", "\"")]
    [InlineData("\"/사진\"", "null")]
    [InlineData("\"on\":true", "\"on\":1")]
    [InlineData("{", "[")]
    public void An_answer_in_any_other_shape_is_refused_whole(string part, string other)
    {
        Assert.NotNull(HttpPhotoPlacesApi.Parse(Good, 20));
        Assert.Null(HttpPhotoPlacesApi.Parse(Good.Replace(part, other), 20));
        Assert.Null(HttpPhotoPlacesApi.Parse(Good, 1)); // more than was asked for
    }

    [Theory]
    [InlineData(401, ApiOutcome.LoginRequired)]
    [InlineData(400, ApiOutcome.Rejected)]
    [InlineData(404, ApiOutcome.Rejected)]
    [InlineData(500, ApiOutcome.NotReached)]
    [InlineData(302, ApiOutcome.Rejected)]
    public async Task Refusals_are_told_apart(int status, ApiOutcome expected)
    {
        using var server = new FakeServer(_ => new Reply { Status = status, ExtraHeader = status == 302 ? "Location: http://127.0.0.1:9/" : null });
        using var api = new HttpPhotoPlacesApi(server.BaseUrl);
        Assert.Equal(expected, (await api.TodoAsync("T", Guid.NewGuid(), 1, null, default)).Outcome);
        Assert.Single(server.Requests);
    }

    [Fact]
    public async Task No_server_is_no_network()
    {
        using var api = new HttpPhotoPlacesApi($"http://127.0.0.1:{FakeServer.UnusedPort()}");
        Assert.Equal(ApiOutcome.NotReached, (await api.TodoAsync("T", Guid.NewGuid(), 1, null, default)).Outcome);
    }
}
