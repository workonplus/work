using Xunit;

namespace BasketDrop.Tests;

public class IconRefreshTests : IDisposable
{
    private readonly string _root = Path.Combine(Path.GetTempPath(), "bd-icon-" + Guid.NewGuid().ToString("N"));
    private string Start => Path.Combine(_root, "start");
    private string Desk => Path.Combine(_root, "desk");

    public IconRefreshTests()
    {
        Directory.CreateDirectory(Start);
        Directory.CreateDirectory(Desk);
    }

    public void Dispose()
    {
        if (Directory.Exists(_root)) Directory.Delete(_root, true);
    }

    [Fact]
    public void A_pc_that_never_refreshed_is_due_once_and_then_not()
    {
        var s = new AppSettings();
        Assert.True(IconRefresh.Due(s));
        s.IconRevision = IconRefresh.Revision;
        Assert.False(IconRefresh.Due(s));
    }

    [Fact]
    public void The_revision_survives_a_restart_and_older_settings_files_start_at_zero()
    {
        var path = Path.Combine(_root, "settings.json");
        File.WriteAllText(path, "{\"AutoStart\":true,\"AutoStartDecided\":true}");
        var store = new SettingsStore(path);
        Assert.Equal(0, store.Load().IconRevision);
        var s = store.Load();
        s.IconRevision = IconRefresh.Revision;
        store.Save(s);
        Assert.False(IconRefresh.Due(new SettingsStore(path).Load()));
    }

    [Fact]
    public void Only_the_current_name_shortcuts_that_exist_are_touched()
    {
        File.WriteAllText(Path.Combine(Start, RenamedShortcuts.NewFileName), "");
        File.WriteAllText(Path.Combine(Desk, "노조+ 파일 올리기.lnk"), "");
        var links = IconRefresh.Shortcuts([Start, Desk, "", Path.Combine(_root, "missing")]);
        Assert.Equal([Path.Combine(Start, RenamedShortcuts.NewFileName)], links);
    }

    [Fact]
    public void The_icon_is_the_dog_picture_of_the_app_and_the_program_refreshes_shortcuts()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir != null && !Directory.Exists(Path.Combine(dir.FullName, "src", "BasketDrop"))) dir = dir.Parent;
        var root = dir?.FullName ?? throw new InvalidOperationException("basket-pc root not found");
        // BRAND-복둥닷컴: one source, the web app's own picture (face 00) on ink; the old W drawing is gone and shortcuts refresh once more.
        var make = File.ReadAllText(Path.Combine(root, "tools", "make-icon.py"));
        Assert.Contains("\"app\" / \"icons\" / \"faces\" / \"00.png\"", make);
        Assert.True(File.Exists(Path.Combine(root, "..", "app", "icons", "faces", "00.png")));
        Assert.Contains("INK = (0x2B, 0x2F, 0x36, 255)", make);
        Assert.False(File.Exists(Path.Combine(root, "icon", "basket-icon.svg")));
        Assert.Equal(3, IconRefresh.Revision);
        var tray = File.ReadAllText(Path.Combine(root, "src", "BasketDrop", "TrayApp.cs"));
        Assert.Contains("ShellIcons.RefreshOnce(", tray);
    }
}
