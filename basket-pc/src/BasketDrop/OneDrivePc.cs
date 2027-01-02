using System.ComponentModel;
using System.Runtime.InteropServices;
using Microsoft.Win32;
using Microsoft.Win32.SafeHandles;

namespace BasketDrop.App;

/// <summary>
/// What '사진 위치 적기' asks Windows about OneDrive: where the personal account's folder is, whether a photo is only in the
/// cloud, and whether the cloud has the file as it is now (Cloud Files API, cldapi.dll). It opens photos for their attributes only.
/// </summary>
internal sealed class OneDrivePc : IOneDrivePc
{
    private const string PersonalKey = @"Software\Microsoft\OneDrive\Accounts\Personal";
    private const int RecallOnOpen = 0x40000, RecallOnDataAccess = 0x400000, Pinned = 0x80000, Unpinned = 0x100000;
    private const int MoreData = unchecked((int)0x800700EA);

    [DllImport("cldapi.dll")]
    private static extern int CfGetPlaceholderInfo(SafeFileHandle file, int infoClass, byte[] info, int length, out int returned);

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern SafeFileHandle CreateFileW(string name, uint access, uint share, IntPtr security, uint disposition, uint flags, IntPtr template);

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetFileAttributesW(string name, uint attributes);

    [StructLayout(LayoutKind.Sequential, Pack = 4)] // BY_HANDLE_FILE_INFORMATION: its times are pairs of 32-bit numbers
    private struct FileInformation
    {
        public uint Attributes;
        public long Created, Accessed, Written;
        public uint Volume, SizeHigh, SizeLow, Links, IndexHigh, IndexLow;
    }

    [DllImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GetFileInformationByHandle(SafeFileHandle file, out FileInformation info);

    public string? Home()
    {
        using var key = Registry.CurrentUser.OpenSubKey(PersonalKey);
        return (key?.GetValue("UserFolder") as string)?.TrimEnd('\\');
    }

    public bool IsCloudOnly(string path) =>
        ((int)File.GetAttributes(path) & ((int)FileAttributes.Offline | RecallOnOpen | RecallOnDataAccess)) != 0;

    public bool? IsUploaded(string path)
    {
        const uint readAttributes = 0x80, shareAll = 7, openExisting = 3;
        using var file = CreateFileW(path, readAttributes, shareAll, IntPtr.Zero, openExisting, 0, IntPtr.Zero);
        if (file.IsInvalid) return null;
        try
        {
            // CF_PLACEHOLDER_BASIC_INFO: pin state, then in-sync state (1 = the cloud has it). The file's own number after them may not fit.
            var info = new byte[8192];
            var result = CfGetPlaceholderInfo(file, 0, info, info.Length, out _);
            return result is 0 or MoreData ? BitConverter.ToInt32(info, 4) == 1 : null;
        }
        catch (Exception e) when (e is DllNotFoundException or EntryPointNotFoundException) { return null; }
    }

    /// <summary>The same as Explorer's [공간 확보] and `attrib -p +u`.</summary>
    public void FreeUpSpace(string path)
    {
        var now = (int)File.GetAttributes(path);
        if (!SetFileAttributesW(path, (uint)(now & ~Pinned | Unpinned))) throw new IOException("attributes", new Win32Exception());
    }

    public long FreeBytes(string path)
    {
        try { return new DriveInfo(path).AvailableFreeSpace; }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or ArgumentException) { return 0; }
    }

    public int Names(SafeFileHandle file) => GetFileInformationByHandle(file, out var info) ? (int)info.Links : 0;
}
