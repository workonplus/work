using System.Diagnostics;
using System.Runtime.InteropServices;
using BasketDrop.App;
using Microsoft.Win32.SafeHandles;
using Xunit;

namespace BasketDrop.Tests;

/// <summary>
/// '사진 위치 적기' on a real Windows disk: real folder links, hidden folders, second names, dates and the Cloud Files state.
/// The OneDrive folder is a test folder that Windows itself is told to treat as a cloud folder; OneDrive is not involved.
/// </summary>
public sealed class OneDrivePcTests : IDisposable
{
    private static readonly (double, double) Here = (35.1, 129.04);
    private readonly string _root = Path.Combine(AppContext.BaseDirectory, "photo-" + Guid.NewGuid().ToString("N")[..8]);
    private readonly string _home;
    private bool _registered;

    public OneDrivePcTests()
    {
        _home = Path.Combine(_root, "cloud");
        Directory.CreateDirectory(_home);
        Assert.False(PcPath.IsBlocked(PcPath.Parse(_root)!)); // otherwise nothing below would mean anything
    }

    public void Dispose()
    {
        if (_registered) CfUnregisterSyncRoot(_home);
        foreach (var d in Directory.GetDirectories(_home)) if (new DirectoryInfo(d).LinkTarget != null) Directory.Delete(d);
        Directory.Delete(_root, true);
    }

    /// <summary>The real answers, except where OneDrive's folder is.</summary>
    private sealed class Pc(string home) : IOneDrivePc
    {
        private readonly OneDrivePc _real = new();
        public string? Home() => home;
        public bool IsCloudOnly(string path) => _real.IsCloudOnly(path);
        public bool? IsUploaded(string path) => _real.IsUploaded(path);
        public void FreeUpSpace(string path) => _real.FreeUpSpace(path);
        public long FreeBytes(string path) => _real.FreeBytes(path);
        public int Names(SafeFileHandle file) => _real.Names(file);
    }

    private PhotoResult Handle(PhotoTodo row)
    {
        var w = new PhotoPlaceWriter(new PcFiles(null), new Pc(_home), new PhotoVault(Path.Combine(_root, "own")));
        return w.Handle(w.Roots(_home, "")!, row);
    }

    private byte[] Put(string path)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        var photo = ParityPhotos.Named("II thumbnail, no place");
        File.WriteAllBytes(path, photo);
        return photo;
    }

    [Fact]
    public void In_a_cloud_folder_the_photo_keeps_its_number_and_dates_and_is_seen_as_waiting_for_upload()
    {
        RegisterCloudFolder();
        var path = Path.Combine(_home, "a.jpg");
        var photo = Put(path);
        var (made, written) = (new DateTime(2019, 1, 2, 3, 4, 5, DateTimeKind.Utc), new DateTime(2020, 2, 3, 4, 5, 6, DateTimeKind.Utc));
        File.SetCreationTimeUtc(path, made);
        File.SetLastWriteTimeUtc(path, written);
        var pc = new OneDrivePc();
        Assert.Null(pc.IsUploaded(path)); // the cloud does not know this file yet
        Assert.Equal(PhotoOutcome.OneDriveOff, Handle(PhotoBench.Row("a.jpg", photo, Here)).Outcome);
        MakeCloudFile(path);
        Assert.Equal(true, pc.IsUploaded(path));
        Assert.False(pc.IsCloudOnly(path));
        var number = CloudNumber(path);

        var r = Handle(PhotoBench.Row("a.jpg", photo, Here));
        Assert.Equal((PhotoOutcome.Done, true), (r.Outcome, r.Wrote));
        Assert.Equal(35.1, JpegExif.Read(File.ReadAllBytes(path)).Meta!.Lat);
        Assert.Equal(false, pc.IsUploaded(path)); // a change of this kind is something to upload
        Assert.Equal(number, CloudNumber(path));
        Assert.Equal((made, written), (File.GetCreationTimeUtc(path), File.GetLastWriteTimeUtc(path)));

        // the copy is there until the cloud has the photo and the disk was read again
        var vault = new PhotoVault(Path.Combine(_root, "own"));
        var w = new PhotoPlaceWriter(new PcFiles(null), new Pc(_home), vault);
        Assert.Empty(w.LookAtUploads().Uploaded);
        Assert.Equal(photo, vault.Original(vault.Copies(CopyStage.Waiting).Single()));
        using (var file = new FileStream(path, FileMode.Open, FileAccess.ReadWrite, FileShare.None))
            Assert.Equal(0, CfSetInSyncState(file.SafeFileHandle, 1, 0, IntPtr.Zero)); // as OneDrive does after its upload
        Assert.Single(w.LookAtUploads().Uploaded);
        Assert.Empty(Directory.GetFiles(Path.Combine(_root, "own", "copies")));

        Assert.True(Handle(PhotoBench.Row("a.jpg", photo)).Undone);
        Assert.Equal(photo, File.ReadAllBytes(path));
        Assert.Equal((made, written), (File.GetCreationTimeUtc(path), File.GetLastWriteTimeUtc(path)));

        pc.FreeUpSpace(path);
        Assert.Equal(0x100000, (int)File.GetAttributes(path) & 0x180000); // "online only" is asked for, "always keep" is off
    }

    [Theory]
    [InlineData(1)]
    [InlineData(4095)]
    [InlineData(4096)]
    [InlineData(4097)]
    [InlineData(1024 * 1024)]
    [InlineData(3 * 1024 * 1024 + 5)]
    public void The_disk_is_read_past_the_memory_of_Windows_whatever_the_size(int size)
    {
        var bytes = new byte[size];
        new Random(size).NextBytes(bytes);
        var path = Path.Combine(_root, "x.bin");
        File.WriteAllBytes(path, bytes);
        Assert.Equal(PhotoVault.Hash(bytes), PhotoVault.HashFromDisk(path));
    }

    [Fact]
    public void Folder_links_hidden_folders_and_second_names_are_refused()
    {
        RegisterCloudFolder();
        var outside = Path.Combine(_root, "outside", "a.jpg");
        var photo = Put(outside);
        var link = Process.Start(new ProcessStartInfo("cmd.exe", $"/c mklink /J \"{Path.Combine(_home, "link")}\" \"{Path.GetDirectoryName(outside)}\"") { CreateNoWindow = true, UseShellExecute = false })!;
        link.WaitForExit();
        Assert.True(File.Exists(Path.Combine(_home, "link", "a.jpg")));
        Assert.Equal(PhotoWhy.NoFile, Handle(PhotoBench.Row("a.jpg", photo, Here, new[] { "link" })).Why);

        Put(Path.Combine(_home, "hidden", "a.jpg"));
        File.SetAttributes(Path.Combine(_home, "hidden"), FileAttributes.Directory | FileAttributes.Hidden);
        Assert.Equal(PhotoWhy.NoFile, Handle(PhotoBench.Row("a.jpg", photo, Here, new[] { "hidden" })).Why);

        using (var file = File.OpenRead(outside)) Assert.Equal(1, new OneDrivePc().Names(file.SafeFileHandle));
        Assert.True(CreateHardLinkW(Path.Combine(_root, "second.jpg"), outside, IntPtr.Zero));
        using (var file = File.OpenRead(outside)) Assert.Equal(2, new OneDrivePc().Names(file.SafeFileHandle));
        Assert.Equal(photo, File.ReadAllBytes(outside));
    }

    [Fact]
    public void Task_Manager_shows_the_name_the_check_list_says()
    {
        // docs/qa/photo-places-pc-check.md 라.2: Windows shows the file description in [프로세스].
        Assert.Equal("BasketDrop", FileVersionInfo.GetVersionInfo(typeof(OneDrivePc).Assembly.Location).FileDescription);
    }

    [Fact]
    public void The_result_window_opens_with_the_names_in_it()
    {
        string? shown = null;
        var thread = new Thread(() =>
        {
            using var form = new PhotoResultForm("적음 1장\na.jpg");
            _ = form.Handle;
            shown = form.Controls.OfType<System.Windows.Forms.TextBox>().Single(t => t.ReadOnly).Text;
        });
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
        thread.Join();
        Assert.Equal("적음 1장\r\na.jpg", shown);
    }

    [Fact]
    public void Free_space_is_read_and_an_unknown_drive_counts_as_full()
    {
        Assert.True(new OneDrivePc().FreeBytes(_home) > 0);
        Assert.Equal(0, new OneDrivePc().FreeBytes(""));
    }

    // ---- Cloud Files API, only to make the test folder ----

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool CreateHardLinkW(string name, string existing, IntPtr security);

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct Registration
    {
        public int Size;
        [MarshalAs(UnmanagedType.LPWStr)] public string Name;
        [MarshalAs(UnmanagedType.LPWStr)] public string Version;
        public IntPtr RootIdentity;
        public int RootIdentityLength;
        public IntPtr FileIdentity;
        public int FileIdentityLength;
        public Guid Provider;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct Policies
    {
        public int Size;
        public ushort Hydration, HydrationModifier, Population, PopulationModifier;
        public int InSync, HardLink, Management;
    }

    [DllImport("cldapi.dll", CharSet = CharSet.Unicode)]
    private static extern int CfRegisterSyncRoot(string path, in Registration registration, in Policies policies, int flags);
    [DllImport("cldapi.dll", CharSet = CharSet.Unicode)]
    private static extern int CfUnregisterSyncRoot(string path);
    [DllImport("cldapi.dll")]
    private static extern int CfConvertToPlaceholder(SafeFileHandle file, byte[] identity, int length, int flags, IntPtr usn, IntPtr overlapped);
    [DllImport("cldapi.dll")]
    private static extern int CfGetPlaceholderInfo(SafeFileHandle file, int infoClass, byte[] info, int length, out int returned);

    [DllImport("cldapi.dll")]
    private static extern int CfSetInSyncState(SafeFileHandle file, int state, int flags, IntPtr usn);

    private void RegisterCloudFolder()
    {
        var registration = new Registration { Size = Marshal.SizeOf<Registration>(), Name = "BasketDropTest", Version = "1", Provider = Guid.NewGuid() };
        var policies = new Policies { Size = Marshal.SizeOf<Policies>(), Hydration = 2, Population = 3 };
        Assert.Equal(0, CfRegisterSyncRoot(_home, registration, policies, 0));
        _registered = true;
    }

    private static void MakeCloudFile(string path)
    {
        using var file = new FileStream(path, FileMode.Open, FileAccess.ReadWrite, FileShare.None);
        Assert.Equal(0, CfConvertToPlaceholder(file.SafeFileHandle, new byte[] { 1, 2, 3 }, 3, 1, IntPtr.Zero, IntPtr.Zero)); // 1 = mark as in sync
    }

    private static string CloudNumber(string path)
    {
        using var file = File.OpenRead(path);
        var info = new byte[8192];
        Assert.Equal(0, CfGetPlaceholderInfo(file.SafeFileHandle, 0, info, info.Length, out var length));
        return Convert.ToHexString(info.AsSpan(8, length - 8)); // file number, folder number and the cloud's own name for it
    }
}
