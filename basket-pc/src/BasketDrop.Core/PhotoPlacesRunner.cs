namespace BasketDrop;

/// <summary>What '사진 위치 적기' is doing. The number is what the log shows.</summary>
public enum PhotoState
{
    Off = 0,
    Working = 1,
    /// <summary>Nothing to do now; asks again in ten minutes.</summary>
    Idle = 2,
    // waiting, goes on by itself
    LoginNeeded = 10, NoNetwork = 11, ServerRefused = 12, NoFolderOnWeb = 13, OneDriveMissing = 14, OneDriveOff = 15,
    NoSpace = 16, WaitingUpload = 17, Settling = 18,
    // stopped, a person turns it on again
    Finished = 30, FiveFailed = 31, CopyHeld = 32, NotSaved = 33,
}

/// <summary>A written photo OneDrive has not uploaded yet, or a downloaded one whose space is given back.</summary>
public sealed record PhotoUpload(string Path, bool CloudOnly, string? After);

/// <summary>Kept next to the queue on this PC. No photo name, number or place; paths only of photos still uploading.</summary>
public sealed class PhotoMemory
{
    public Guid Device { get; set; }
    public bool On { get; set; }
    /// <summary>How many photos this turn does: 10, 200, or 0 for all.</summary>
    public int Step { get; set; }
    public int Left { get; set; }
    public int Streak { get; set; }
    /// <summary>A turn of ten (two hundred) came to its end, so the menu offers the next size.</summary>
    public bool TenDone { get; set; }
    public bool TwoHundredDone { get; set; }
    public PhotoState Stopped { get; set; }
    public int Written { get; set; }
    public int Undone { get; set; }
    public int AlreadyRight { get; set; }
    public Dictionary<string, int> NotWritten { get; set; } = new();
    public int Uploaded { get; set; }
    public int Freed { get; set; }
    /// <summary>Uploaded, but the file is no longer the one written here.</summary>
    public int OtherAfterUpload { get; set; }
    public int Recovered { get; set; }
    public List<PhotoUpload> Uploads { get; set; } = new();
}

/// <summary>
/// The worker behind the tray menu [사진 위치 적기] (docs/design/photo-location.md 3절). Off until a person turns it on, and the
/// person also decides how far it goes: ten photos, then two hundred, then the rest. It asks the server for work, hands the
/// photos one by one to <see cref="PhotoPlaceWriter"/> and tells the server only "written" or a fixed reason.
/// </summary>
public sealed class PhotoPlacesRunner
{
    public const int Ask = 20, MaxUploading = 20, StopAfter = 5;
    public const long MinFreeBytes = 10L * 1024 * 1024 * 1024;
    public static readonly TimeSpan Every = TimeSpan.FromMinutes(10);
    /// <summary>The server lends the photos for ten minutes; no photo is begun when that is nearly over.</summary>
    private static readonly TimeSpan Lease = TimeSpan.FromMinutes(8);

    private readonly IPhotoPlacesApi _api;
    private readonly IAuthProvider _auth;
    private readonly IOneDrivePc _pc;
    private readonly IPcFiles _files;
    private readonly PhotoPlaceWriter _writer;
    private readonly PhotoVault _vault;
    private readonly string _memoryFile, _root;
    private readonly ILog _log;
    private readonly Func<DateTimeOffset> _now;
    private readonly object _gate = new();
    private readonly SemaphoreSlim _one = new(1, 1);
    private readonly SemaphoreSlim _wake = new(0);
    private readonly PhotoMemory _m;
    private PhotoState _state;

    /// <summary>The state or a count changed (any thread).</summary>
    public event Action? Changed;

    public PhotoPlacesRunner(IPhotoPlacesApi api, IAuthProvider auth, IOneDrivePc pc, IPcFiles files, string root, ILog log,
        Func<DateTimeOffset>? now = null, Action<PhotoStep>? step = null)
    {
        _api = api;
        _auth = auth;
        _pc = pc;
        _files = files;
        _root = root;
        _vault = new PhotoVault(root);
        _writer = new PhotoPlaceWriter(files, pc, _vault, step);
        _memoryFile = Path.Combine(root, "state.json");
        _log = log;
        _now = now ?? (() => DateTimeOffset.UtcNow);
        _m = AtomicFile.ReadJson<PhotoMemory>(_memoryFile) ?? new PhotoMemory();
        _state = _m.On ? PhotoState.Idle : _m.Stopped;
    }

    // ---- what the menu reads and presses ----

    public PhotoState State { get { lock (_gate) return _state; } }
    public bool On { get { lock (_gate) return _m.On; } }

    public T Look<T>(Func<PhotoMemory, T> read) { lock (_gate) return read(_m); }
    public int Held => _vault.HeldCount;

    /// <summary>Two hundred only after a turn of ten, all only after a turn of two hundred.</summary>
    public bool CanStart(int step)
    {
        lock (_gate) return !_m.On && step switch { 10 => true, 200 => _m.TenDone, 0 => _m.TwoHundredDone, _ => false };
    }

    public bool Start(int step)
    {
        lock (_gate)
        {
            if (!CanStart(step)) return false;
            if (_m.Device == Guid.Empty) _m.Device = Guid.NewGuid();
            _m.On = true;
            _m.Step = _m.Left = step;
            _m.Streak = 0;
            _m.Stopped = PhotoState.Off;
            if (!Save()) return false;
            _state = PhotoState.Idle;
        }
        _log.Write(LogCode.PhotoOn, step);
        Changed?.Invoke();
        Wake();
        return true;
    }

    /// <summary>Stops after the photo that is being written, never in the middle of one.</summary>
    public void Stop() => Stop(PhotoState.Off);

    private void Stop(PhotoState why)
    {
        lock (_gate)
        {
            if (!_m.On) return;
            _m.On = false;
            _m.Stopped = why;
            if (why == PhotoState.Finished && _m.Step == 10) _m.TenDone = true;
            if (why == PhotoState.Finished && _m.Step == 200) _m.TwoHundredDone = true;
            Save();
            _state = why;
        }
        _log.Write(LogCode.PhotoState, (int)why);
        Changed?.Invoke();
    }

    public void Wake() => _wake.Release();

    /// <summary>When the counts cannot be kept, the limit could be forgotten: then it does not run at all.</summary>
    private bool Save()
    {
        try { AtomicFile.WriteJson(_memoryFile, _m); return true; }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            _m.On = false;
            _m.Stopped = _state = PhotoState.NotSaved;
            _log.Write(LogCode.Error);
            return false;
        }
    }

    private TimeSpan Rest(PhotoState state, TimeSpan? delay = null)
    {
        bool changed;
        lock (_gate)
        {
            if (!_m.On && state != PhotoState.Settling) state = _m.Stopped;
            changed = _state != state;
            _state = state;
        }
        if (changed) { _log.Write(LogCode.PhotoState, (int)state); Changed?.Invoke(); }
        return delay ?? Every;
    }

    // ---- the loop ----

    public async Task RunAsync(CancellationToken ct)
    {
        var delay = TimeSpan.Zero;
        while (!ct.IsCancellationRequested)
        {
            try
            {
                if (delay > TimeSpan.Zero) await _wake.WaitAsync(delay, ct).ConfigureAwait(false);
                while (_wake.Wait(0, CancellationToken.None)) { }
                delay = await RunOnceAsync(ct).ConfigureAwait(false);
            }
            catch (OperationCanceledException) when (ct.IsCancellationRequested) { return; }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException or InvalidOperationException or System.Security.SecurityException)
            {
                _log.Write(LogCode.Error);
                delay = Every;
            }
        }
    }

    /// <summary>Waits until no photo is being written, for the program's end. What does not finish is settled at the next start.</summary>
    public bool WaitUntilQuiet(TimeSpan limit)
    {
        if (!_one.Wait(limit)) return false;
        _one.Release();
        return true;
    }

    /// <summary>One round: settle, look at the uploads, ask for up to twenty photos, write them. Returns when to come back.</summary>
    public async Task<TimeSpan> RunOnceAsync(CancellationToken ct)
    {
        await _one.WaitAsync(ct).ConfigureAwait(false);
        try { return await RoundAsync(ct).ConfigureAwait(false); }
        finally { _one.Release(); }
    }

    private async Task<TimeSpan> RoundAsync(CancellationToken ct)
    {
        // Also when it is off and when nobody is signed in: a half-written photo is never left waiting for a menu.
        if (!Settle()) return Rest(PhotoState.Settling, TimeSpan.FromMinutes(1));
        LookAtUploads();
        StopWhenDue(); // the last one of a turn was counted, but the program ended before it stopped
        if (!On) return Rest(PhotoState.Off);

        if (WhyNotNow() is { } wait) return wait;
        string? token;
        try { token = await _auth.GetAccessTokenAsync(ct).ConfigureAwait(false); }
        catch (AuthUnavailableException) { return Rest(PhotoState.NoNetwork); }
        if (token == null) return Rest(PhotoState.LoginNeeded);

        int limit;
        Guid device;
        lock (_gate)
        {
            limit = _m.Step == 0 ? Ask : Math.Min(Ask, _m.Left);
            device = _m.Device;
        }
        var asked = _now();
        var (outcome, list) = await _api.TodoAsync(token, device, limit, ct).ConfigureAwait(false);
        if (outcome != ApiOutcome.Ok) return Refused(outcome);
        if (!list!.On) return Rest(PhotoState.NoFolderOnWeb);
        if (list.Rows.Count == 0) return Rest(PhotoState.Idle);
        if (_writer.Roots(_pc.Home(), list.Root) is not { } roots) return Rest(PhotoState.OneDriveMissing);

        var handled = 0;
        foreach (var row in list.Rows)
        {
            if (!On || ct.IsCancellationRequested) return Rest(PhotoState.Off);
            if (_now() - asked > Lease) return TimeSpan.Zero; // asks again; the same photos come back
            if (WhyNotNow() is { } later) return later;
            Rest(PhotoState.Working);
            var r = _writer.Handle(roots, row);
            if (r.Outcome == PhotoOutcome.Broken)
            {
                Count(new PhotoResult(PhotoOutcome.Fail, PhotoWhy.WriteFailed)); // not told to the server; five in a row stop it all the same
                return Settle() ? TimeSpan.Zero : Rest(PhotoState.Settling, TimeSpan.FromMinutes(1));
            }
            if (r.Outcome == PhotoOutcome.OneDriveOff) return Rest(PhotoState.OneDriveOff);
            Count(r);
            if (r.Outcome == PhotoOutcome.Skip) continue;
            handled++;
            var told = await _api.ReportAsync(token, device, row, r.Why, ct).ConfigureAwait(false);
            StopWhenDue();
            LookAtUploads();
            if (told != ApiOutcome.Ok) return Refused(told); // the photo is asked for again later and is found already right
        }
        if (!On) return Rest(PhotoState.Off);
        return handled > 0 && list.Rows.Count == limit ? TimeSpan.Zero : Rest(PhotoState.Idle);
    }

    private TimeSpan Refused(ApiOutcome outcome)
    {
        if (outcome == ApiOutcome.LoginRequired) _auth.MarkAccessTokenRejected();
        return Rest(outcome switch { ApiOutcome.LoginRequired => PhotoState.LoginNeeded, ApiOutcome.Rejected => PhotoState.ServerRefused, _ => PhotoState.NoNetwork });
    }

    private TimeSpan? WhyNotNow()
    {
        if (_pc.Home() is not { } home || _files.Find(home) is not (PcLookup.Ok, PcItemKind.Folder, { } full)) return Rest(PhotoState.OneDriveMissing);
        // the copies are written to this app's own folder, which may be on another drive
        if (_pc.FreeBytes(full) < MinFreeBytes || _pc.FreeBytes(_root) < MinFreeBytes) return Rest(PhotoState.NoSpace);
        LookAtUploads();
        return Look(m => m.Uploads.Count(u => u.After != null)) > MaxUploading ? Rest(PhotoState.WaitingUpload, TimeSpan.FromMinutes(2)) : null;
    }

    private void Count(PhotoResult r)
    {
        lock (_gate)
        {
            if (r.Path != null && (r.Wrote || r.CloudOnly))
            {
                var before = _m.Uploads.Find(u => u.Path == r.Path);
                _m.Uploads.RemoveAll(u => u.Path == r.Path);
                _m.Uploads.Add(new PhotoUpload(r.Path, r.CloudOnly || before is { CloudOnly: true }, r.Wrote ? r.After : before?.After));
            }
            if (r.Outcome != PhotoOutcome.Skip)
            {
                if (_m.Step != 0) _m.Left--;
                if (r.Why is { } why)
                {
                    _m.NotWritten[why] = _m.NotWritten.GetValueOrDefault(why) + 1;
                    if (!PhotoWhy.IsExpected(why)) _m.Streak++;
                }
                else
                {
                    _m.Streak = 0;
                    if (r.Undone) _m.Undone++;
                    else if (r.Wrote) _m.Written++;
                    else _m.AlreadyRight++;
                }
            }
            Save();
        }
        if (r.Outcome == PhotoOutcome.Skip) return;
        if (r.Why is { } code) _log.Write(LogCode.PhotoNotWritten, PhotoWhy.All.ToList().IndexOf(code) + 1);
        else _log.Write(r.Undone ? LogCode.PhotoUndone : LogCode.PhotoWritten);
        Changed?.Invoke();
    }

    private void StopWhenDue()
    {
        var (streak, done) = Look(m => (m.Streak >= StopAfter, m.Step != 0 && m.Left <= 0));
        if (streak) Stop(PhotoState.FiveFailed);
        else if (done) Stop(PhotoState.Finished);
    }

    /// <summary>False while a photo from an unfinished write cannot be settled yet.</summary>
    private bool Settle()
    {
        var (settled, held, clear) = _writer.Recover(_pc.Home());
        foreach (var r in settled)
        {
            _log.Write(LogCode.PhotoRecovered);
            lock (_gate)
            {
                _m.Recovered++;
                _m.Uploads.RemoveAll(u => u.Path == r.Path);
                _m.Uploads.Add(new PhotoUpload(r.Path!, r.CloudOnly, r.After));
                Save();
            }
        }
        if (held > 0)
        {
            _log.Write(LogCode.PhotoHeld, held);
            Stop(PhotoState.CopyHeld);
        }
        return clear;
    }

    /// <summary>Uploaded photos leave the list; those that were only in the cloud become "online only" again.</summary>
    private void LookAtUploads()
    {
        List<PhotoUpload> waiting;
        lock (_gate) waiting = _m.Uploads.ToList();
        var changed = false;
        foreach (var u in waiting)
        {
            var gone = !File.Exists(u.Path);
            try
            {
                if (!gone && _pc.IsUploaded(u.Path) != true) continue;
                var other = false;
                if (!gone && u.After != null && !_pc.IsCloudOnly(u.Path))
                {
                    using var file = new FileStream(u.Path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
                    other = Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(file)) != u.After;
                }
                if (!gone && u.CloudOnly) _pc.FreeUpSpace(u.Path);
                lock (_gate)
                {
                    _m.Uploads.Remove(u);
                    if (!gone && u.After != null) _m.Uploaded++;
                    if (!gone && u.CloudOnly) _m.Freed++;
                    if (other) _m.OtherAfterUpload++;
                }
                changed = true;
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { } // looked at again next time
        }
        if (!changed) return;
        lock (_gate) Save();
        Changed?.Invoke();
    }
}

/// <summary>The words the menu and the result window show. Counts only.</summary>
public static class PhotoWords
{
    public static string State(PhotoState state, PhotoMemory m) => state switch
    {
        PhotoState.Off => "꺼짐",
        PhotoState.Working or PhotoState.Idle when m.Step != 0 => $"{(state == PhotoState.Working ? "적는 중" : "켜짐 · 적을 사진 기다리는 중")} · {m.Left}장 남음",
        PhotoState.Working => "적는 중",
        PhotoState.Idle => "켜짐 · 적을 사진 기다리는 중",
        PhotoState.LoginNeeded => "쉬는 중 · 로그인이 필요해요",
        PhotoState.NoNetwork => "쉬는 중 · 인터넷 연결을 기다려요",
        PhotoState.ServerRefused => "쉬는 중 · 서버가 아직 받지 않아요",
        PhotoState.NoFolderOnWeb => "쉬는 중 · 복둥닷컴에서 고른 원드라이브 사진 폴더가 없어요",
        PhotoState.OneDriveMissing => "쉬는 중 · 이 PC에서 원드라이브 사진 폴더를 찾지 못했어요",
        PhotoState.OneDriveOff => "쉬는 중 · 원드라이브가 꺼져 있거나 멈춰 있어요",
        PhotoState.NoSpace => "쉬는 중 · 빈 공간이 10GB보다 적어요",
        PhotoState.WaitingUpload => "쉬는 중 · 원드라이브에 올라가기를 기다려요",
        PhotoState.Settling => "쉬는 중 · 쓰다 만 사진을 되살리려고 기다려요",
        PhotoState.Finished => $"{m.Step}장을 하고 멈췄어요",
        PhotoState.FiveFailed => "멈췄어요 · 연달아 5장을 못 적었어요",
        PhotoState.CopyHeld => "멈췄어요 · 확인할 사진이 있어요",
        _ => "멈췄어요 · 이 PC에 기록을 남기지 못했어요",
    };

    public static string Why(string why) => why switch
    {
        PhotoWhy.NotJpeg => "JPG 아님",
        PhotoWhy.NoExif => "사진 정보 칸 없음",
        PhotoWhy.XmpLocation => "다른 자리에 위치가 있음",
        PhotoWhy.TooBig => "사진 정보가 너무 큼",
        PhotoWhy.NoFile => "PC에 파일 없음",
        PhotoWhy.Changed => "파일이 다름",
        PhotoWhy.CheckFailed => "확인이 안 맞아 안 적음",
        _ => "쓰지 못함",
    };

    public static string Result(PhotoState state, PhotoMemory m, int held)
    {
        var lines = new List<string>
        {
            State(state, m), "",
            $"적음 {m.Written}장",
            $"처음 파일 그대로 되돌림 {m.Undone}장",
            $"이미 맞아서 그대로 둠 {m.AlreadyRight}장",
            $"못 적음 {m.NotWritten.Values.Sum()}장",
        };
        lines.AddRange(m.NotWritten.Where(x => x.Value > 0).Select(x => $"   {Why(x.Key)} {x.Value}장"));
        lines.Add("");
        lines.Add($"원드라이브에 올라감 {m.Uploaded}장 · 기다리는 중 {m.Uploads.Count(u => u.After != null)}장");
        lines.Add($"다시 온라인 전용으로 돌림 {m.Freed}장");
        if (m.OtherAfterUpload > 0) lines.Add($"올라간 뒤 내용이 달라짐 {m.OtherAfterUpload}장");
        if (m.Recovered > 0) lines.Add($"쓰다 멈춘 뒤 정리함 {m.Recovered}장");
        if (held > 0) lines.Add($"따로 둔 원본 사본 {held}장");
        return string.Join("\n", lines);
    }
}
